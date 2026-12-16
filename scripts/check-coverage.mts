/**
 * The coverage page must react to the desks checked in the recruiting plan.
 *   npm run check:coverage -- "path/to/file.xlsx"
 * Prints the scoreboard (banks and desks) for: no desks / SF·Tech / NY·Generalist / both, and fails if any two match,
 * or if "no desks" differs from the unscoped list.
 */
import fs from "node:fs";
import { parseWorkbook } from "../src/lib/workbook";
import { buildCoverage, scoreboard, type ScoreUnit } from "../src/lib/coverage";
import { DESK_PRESETS, type DeskTarget } from "../src/lib/desks";
import { coverageInsights } from "../src/lib/insights";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { readOfficeMap, setOfficeMap } from "../src/lib/offices";
import { BANK_STAGES, bankStage, bankUrgency, bankWork } from "../src/lib/bankWork";

/* ---------------- bank types (owner, 2026-12-13: Process lanes, Bank coverage groups); no workbook needed ---------------- */
{
  const { BANK_TYPES, bankTypeOf, groupByType, laneSummary, laneOf, inProcess } = await import("../src/lib/bankTypes");
  const { STARTER_TARGETS, canonBank } = await import("../src/lib/banks");
  const gs = canonBank("Goldman Sachs");
  let bad = 0;
  const ok = (what: string, cond: boolean, got: unknown = "") => {
    if (!cond) bad++;
    console.log(`${cond ? "ok  " : "FAIL"} bank types: ${what}${cond ? "" : ` (got ${JSON.stringify(got)})`}`);
  };
  const none = {};
  const solomon = STARTER_TARGETS.find((t) => t.name === "Solomon Partners")?.tier;
  ok("Goldman Sachs = Bulge Bracket (no tier on the row)", bankTypeOf({ key: gs, tier: undefined }, none) === "Bulge Bracket", bankTypeOf({ key: gs, tier: undefined }, none));
  ok(`Solomon Partners = the built-in list's "${solomon}"`, bankTypeOf({ key: canonBank("Solomon Partners"), tier: undefined }, none) === solomon, bankTypeOf({ key: canonBank("Solomon Partners"), tier: undefined }, none));
  ok("the row's own tier (BB abbreviation)", bankTypeOf({ key: "x bank", tier: "BB" }, none) === "Bulge Bracket");
  ok("an unknown firm = Other firms", bankTypeOf({ key: "rclco", tier: undefined }, none) === "Other firms");
  ok("an unknown firm you marked a bank = Investment Bank", bankTypeOf({ key: "rclco", tier: undefined }, { firmKind: { rclco: "bank" } }) === "Investment Bank");
  ok("your tier (Corrections) wins", bankTypeOf({ key: gs, tier: "Bulge Bracket" }, { tierOf: { [gs]: "Elite Boutique" } }) === "Elite Boutique");
  ok("marked not a bank = Other firms", bankTypeOf({ key: gs, tier: "Bulge Bracket" }, { firmKind: { [gs]: "other" } }) === "Other firms");
  ok("PE tier", bankTypeOf({ key: "kkr", tier: "Private Equity" }, none) === "Private Equity");
  const g = groupByType(["o", "b", "e", "b2"], (x) => ({ o: "Other firms", b: "Bulge Bracket", e: "Elite Boutique", b2: "Bulge Bracket" })[x] as (typeof BANK_TYPES)[number]);
  ok("groups in the fixed order, empty ones dropped", JSON.stringify(g.map((x) => [x.type, x.items])) === JSON.stringify([["Bulge Bracket", ["b", "b2"]], ["Elite Boutique", ["e"]], ["Other firms", ["o"]]]), g);
  const s = laneSummary([
    { color: "a", step: "Networking" },
    { color: "a", step: "Applied" },
    { color: "b", step: "Networking" },
  ]);
  ok("lane summary counts colors and steps", JSON.stringify(s) === JSON.stringify({ byColor: [{ color: "a", n: 2 }, { color: "b", n: 1 }], byStep: [{ step: "Networking", n: 2 }, { step: "Applied", n: 1 }] }), s);
  // Owner, 2026-12-16: banks in a running process (BofA, Solomon, Mizuho at First round) or closed need no cold
  // outreach: out of the Bulge / EB / MM groups, into "Ongoing processes" (first) and "Closed" (last).
  ok("First round / Superday / Offer = Ongoing processes", ["first", "superday", "offer"].every((c) => laneOf({ key: gs, tier: undefined }, none, c) === "Ongoing processes"));
  ok("Closed = Closed", laneOf({ key: gs, tier: undefined }, none, "closed") === "Closed");
  ok("Networking / Applied keep the bank type", laneOf({ key: gs, tier: undefined }, none, "networking") === "Bulge Bracket" && laneOf({ key: gs, tier: undefined }, none, "applied") === "Bulge Bracket");
  ok("inProcess: first round onward and closed", inProcess("first") && inProcess("closed") && !inProcess("applied") && !inProcess(undefined));
  const g2 = groupByType(["c", "b", "o"], (x) => ({ c: "Closed", b: "Bulge Bracket", o: "Ongoing processes" })[x] as never);
  ok("Ongoing processes first, Closed last", JSON.stringify(g2.map((x) => x.type)) === JSON.stringify(["Ongoing processes", "Bulge Bracket", "Closed"]), g2.map((x) => x.type));
  if (bad) process.exit(1);
}

const file = process.argv[2];
if (!file) {
  console.log('(no workbook given: bank types only. Full check: npm run check:coverage -- "file.xlsx")');
  process.exit(0);
}
const b = fs.readFileSync(file);
const p = await parseWorkbook(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
// What the store does when the sheets load: the COVERAGE tab's offices drive "not offered" and office team guesses.
const offices = readOfficeMap(p.snapshots);
setOfficeMap(offices);
console.log(`COVERAGE tab: ${offices.size} banks with office data`);

const desk = (i: number, enabled = true): DeskTarget => ({ ...DESK_PRESETS[i], id: `d${i}`, enabled });
// DESK_PRESETS: SF Tech, LA Tech, NY Generalist, LA Generalist, Texas Energy.
const only = (...on: number[]) => DESK_PRESETS.map((_, i) => desk(i, on.includes(i)));
const views: [string, DeskTarget[]][] = [
  ["no desks", []],
  ["SF · Tech", only(0)],
  ["NY · Generalist", only(2)],
  ["all 5 desks", only(0, 1, 2, 3, 4)],
];

const base = { contacts: p.contacts, tables: p.tables, targets: p.targets, banks: {}, followUp: DEFAULT_SETTINGS.followUp };
const cov = (plan?: DeskTarget[]) => ({ hidden: [], added: [], includeStarter: false, plan });
const out: Record<string, string> = {};
for (const [name, plan] of views) {
  const rows = buildCoverage({ ...base, coverage: cov(plan) });
  const enabled = plan.filter((t) => t.enabled).length;
  const line = (unit: ScoreUnit) => {
    const s = scoreboard(rows, unit);
    return `${unit}: ${s.reached} reached / ${s.ready} ready / ${s.cold} cold of ${s.total} (${s.pct}%), replied ${s.replied}`;
  };
  out[name] = `${line("banks")} | ${enabled ? line("desks") : "desks: n/a"}`;
  console.log(`\n== ${name} (${rows.length} banks in view${enabled > 1 ? ", default unit: desks" : ""})`);
  console.log("  " + line("banks"));
  if (enabled) console.log("  " + line("desks"));
  for (const i of coverageInsights(rows, plan, p.contacts, DEFAULT_SETTINGS.followUp.livePerBank).slice(0, 4)) console.log(`  · ${i.text}`);
}

const unscoped = scoreboard(buildCoverage({ ...base, coverage: cov(undefined) }), "banks");
const noDesks = scoreboard(buildCoverage({ ...base, coverage: cov([]) }), "banks");
const values = Object.values(out);
if (JSON.stringify(unscoped) !== JSON.stringify(noDesks)) {
  console.error("\nNO-DESKS VIEW DIFFERS FROM THE UNSCOPED PAGE");
  process.exit(1);
}
if (new Set(values).size !== values.length) {
  console.error("\nTWO VIEWS HAVE THE SAME SCOREBOARD: the desks aren't scoping the page");
  process.exit(1);
}
console.log("\ncoverage scoping OK (4 different scoreboards, no-desks = today's page)");

// The ranked table (app/coverage): counts cover every contact at a bank, even with desks checked and no team set.
const scopedRows = buildCoverage({ ...base, coverage: cov(only(0, 1, 2, 3, 4)) });
const ranked = scopedRows
  .filter((r) => !r.notOffered)
  .map((r) => {
    const w = bankWork({ name: r.name, contacts: r.allContacts, allContacts: p.contacts, banks: {}, followUp: DEFAULT_SETTINGS.followUp });
    return { r, w, u: bankUrgency(r, w) };
  })
  .sort((a, b) => b.u.score - a.u.score);
console.log("\n== urgency (all 5 desks checked), top 15");
for (const { r, w, u } of ranked.slice(0, 15))
  console.log(`  ${String(u.score).padStart(3)} ${r.name.padEnd(26)} ${w.contacts} contacts · ${w.emailed} emailed · ${w.live} live · ${w.replied} replied · ${w.referrals} ref · ${w.outstanding} to do → ${w.next?.label ?? "-"}`);
for (const { r, w } of ranked) {
  const active = r.allContacts.filter((c) => c.status !== "ignored").length;
  if (w.contacts !== active || w.live > w.emailed) {
    console.error(`\nBANK WORK MISCOUNTS ${r.name}: ${w.contacts} of ${active} contacts, ${w.live} live of ${w.emailed} emailed`);
    process.exit(1);
  }
}
const stageCounts = Object.fromEntries(BANK_STAGES.map((st) => [st, ranked.filter((x) => bankStage(x.r.allContacts) === st).length]));
console.log(`board stages: ${BANK_STAGES.map((st) => `${st} ${stageCounts[st]}`).join(" · ")}`);
console.log("bank work OK (every contact counted, live ≤ emailed)");
