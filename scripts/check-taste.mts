/**
 * Recruiting taste (owner, 2026-12-13): your top 10 banks and the teams at each.
 *   npm run check:taste
 */
import { canonBank } from "../src/lib/banks";
import { TASTE_MAX, addFirm, emptyTaste, inTaste, removeFirm, seedTaste, setFirmTeams, sortByTaste, starsOf, tasteRank, tasteTeams } from "../src/lib/taste";
import { fromDocs, toDocs } from "../src/lib/syncDocs";

let failed = 0;
const check = (what: string, ok: boolean, got: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `\n       got: ${JSON.stringify(got)}`}`);
};
const k = canonBank;

// Seed from 12 stars: keep 10, bulge brackets first.
const names = ["Goldman Sachs", "Evercore", "Houlihan Lokey", "Morgan Stanley", "Centerview Partners", "Jefferies", "Lazard", "PJT Partners", "Moelis & Company", "Piper Sandler", "JP Morgan", "Qatalyst Partners"];
const tiers: Record<string, string> = {};
for (const n of names) tiers[k(n)] = ["Goldman Sachs", "Morgan Stanley", "JP Morgan"].includes(n) ? "Bulge Bracket" : ["Houlihan Lokey", "Jefferies", "Piper Sandler"].includes(n) ? "Middle Market" : "Elite Boutique";
const seeded = seedTaste(
  names.map(k),
  tiers,
  { [k("Evercore")]: ["SF|Tech", "NY|Generalist"], [k("Goldman Sachs")]: ["SF|Tech"] },
  Object.fromEntries(names.map((n) => [k(n), n])),
);
check("seed keeps 10 of 12 stars", seeded.firms.length === TASTE_MAX, seeded.firms.length);
check("seed puts bulge brackets first", seeded.firms.slice(0, 3).every((f) => tiers[f.key] === "Bulge Bracket"), seeded.firms.map((f) => f.name));
check("seed drops middle market first", !seeded.firms.some((f) => f.name === "Piper Sandler") && !seeded.firms.some((f) => f.name === "Jefferies"), seeded.firms.map((f) => f.name));
check("seed teams come from your desks there", JSON.stringify(tasteTeams(seeded, k("Evercore"))) === JSON.stringify(["Tech", "Generalist"]), tasteTeams(seeded, k("Evercore")));
check("seed offices = the offices of your desks", JSON.stringify(seeded.offices) === JSON.stringify(["SF", "NY"]), seeded.offices);

// Same firm, two spellings.
let t = addFirm(emptyTaste(), { name: "Mizuho Greenhill" }).taste;
t = addFirm(t, { name: "Greenhill" }).taste;
check('"Mizuho Greenhill" and "Greenhill" are one firm', t.firms.length === 1 && inTaste(t, k("Greenhill")), t.firms);

// The 11th.
const full = addFirm(seeded, { name: "Citi" });
check("an 11th firm isn't added: full", full.full === true && full.taste === seeded && !inTaste(full.taste, k("Citi")));
const again = addFirm(seeded, { name: "Goldman Sachs" });
check("adding a firm already there changes nothing", again.taste === seeded && !again.full);

// Rank, teams, remove.
check("rank = position, else 99", tasteRank(seeded, seeded.firms[2].key) === 2 && tasteRank(seeded, k("Citi")) === 99);
const t2 = setFirmTeams(seeded, k("Evercore"), ["Tech"]);
check("teams per bank can be changed", JSON.stringify(tasteTeams(t2, k("Evercore"))) === '["Tech"]' && t2 !== seeded);
const t3 = removeFirm(seeded, k("Evercore"));
check("remove", !inTaste(t3, k("Evercore")) && t3.firms.length === 9);

// Sorting keeps everything else in its order.
const list = ["Wells Fargo", "Evercore", "Barclays", "Goldman Sachs", "UBS"];
const sorted = sortByTaste(seeded, list, k);
check("sortByTaste: taste first in taste order, the rest as they were", JSON.stringify(sorted) === JSON.stringify(["Goldman Sachs", "Evercore", "Wells Fargo", "Barclays", "UBS"]), sorted);
check("sortByTaste with no taste = unchanged", JSON.stringify(sortByTaste(null, list, k)) === JSON.stringify(list));
check("stars = the taste", Object.keys(starsOf(seeded)).length === 10 && starsOf(seeded)[k("Goldman Sachs")] === true);

// Sync round trip: its own s:taste doc.
const docs = toDocs({ taste: seeded, settings: {} });
check("taste syncs as its own doc", "s:taste" in docs);
check("round trip keeps taste", JSON.stringify(fromDocs(JSON.parse(JSON.stringify(docs))).taste) === JSON.stringify(seeded));

console.log(failed ? `\n${failed} check(s) failed` : "\nall taste checks passed");
process.exit(failed ? 1 : 0);
