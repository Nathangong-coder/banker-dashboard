// Sectors beyond banking (owner, 2026-12-17): firm lists per tier, what searches and emails say, job filters. No browser.
import { canonBank } from "../src/lib/banks";
import { SECTORS, SECTOR_TARGETS, defaultFirmsFor, fieldFor, fieldForPerson, jobTermsFor, sectorGroups, sectorOfFirm, sectorPrestige, sectorsOf } from "../src/lib/sectors";
import { bankTypeOf } from "../src/lib/bankTypes";
import { firmGroups, newCycle, withSectors, type RecruitingProfile } from "../src/lib/onboarding";
import { bankSearchPlan, rewordSearches } from "../src/lib/peopleSearch";
import { isTargetRole, searchVariants } from "../src/lib/jobFinder";
import { rulesOf } from "../src/lib/jobReview";

let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) {
    failed++;
    if (detail !== undefined) console.log("     ", JSON.stringify(detail).slice(0, 400));
  }
};

/* ---------------- the lists ---------------- */
for (const s of SECTORS) {
  // There are only nine bulge brackets.
  check(`${s.label}: every tier has 12+ firms`, s.groups.every((g) => g.firms.length >= (g.id === "ib-bb" ? 9 : 12)), s.groups.map((g) => [g.title, g.firms.length]));
}
// Two different firms must never share a key (Citadel the fund vs Citadel Securities the market maker).
const seen = new Map<string, string>();
const clashes: string[] = [];
for (const s of SECTORS)
  for (const g of s.groups)
    for (const f of g.firms) {
      const k = canonBank(f.name);
      const was = seen.get(k);
      if (was && was !== f.name) clashes.push(`${was} / ${f.name} → ${k}`);
      seen.set(k, f.name);
    }
check("no two firms share a match key", !clashes.length, clashes);
check("Citadel and Citadel Securities are different firms", canonBank("Citadel") !== canonBank("Citadel Securities"));
check("every firm is a target with a tier", SECTOR_TARGETS.length > 150 && SECTOR_TARGETS.every((t) => !!t.tier));

/* ---------------- which sector a firm is ---------------- */
check("Blackstone = PE", sectorOfFirm("Blackstone") === "pe");
check("Jane Street = quant", sectorOfFirm("Jane Street") === "quant");
check("Sequoia = VC", sectorOfFirm("Sequoia Capital") === "vc");
check("Goldman Sachs = IB, Goldman Sachs Asset Management = AM", sectorOfFirm("Goldman Sachs") === "ib" && sectorOfFirm("Goldman Sachs Asset Management") === "am");
check("your tier wins over the list", sectorOfFirm("Blackstone", "Hedge Fund") === "hf");
check("a firm nobody knows has no sector", sectorOfFirm("Acme Widgets") === undefined && fieldFor("Acme Widgets") === "investment banking");
const cov = { tierOf: {}, firmKind: {} };
check("Process lanes: KKR under Private Equity, Two Sigma under Quant Trading, Point72 under Hedge Fund", bankTypeOf({ key: canonBank("KKR") }, cov) === "Private Equity" && bankTypeOf({ key: canonBank("Two Sigma") }, cov) === "Quant Trading" && bankTypeOf({ key: canonBank("Point72") }, cov) === "Hedge Fund");
check("…a VC firm is Venture Capital (was folded into PE)", bankTypeOf({ key: "x", tier: "Venture Capital" }, cov) === "Venture Capital");
check("mega funds rank above the lower middle market", (sectorPrestige("KKR") ?? 0) > (sectorPrestige("Huron Capital") ?? 1));
check("banks keep their own prestige rule", sectorPrestige("Evercore") === undefined);

/* ---------------- setup ---------------- */
check("no sectors chosen = investment banking", sectorsOf(undefined).join() === "ib" && sectorsOf({ sectors: [] }).join() === "ib");
check("IB sophomore default = bulge brackets (unchanged)", newCycle(2027, "sophomore").firms.includes("Goldman Sachs") && !newCycle(2027, "sophomore").firms.includes("Evercore"));
check("PE default = mega funds", newCycle(2028, "junior", ["pe"]).firms.includes("KKR") && !newCycle(2028, "junior", ["pe"]).firms.includes("Goldman Sachs"));
check("one sector: plain tier titles", sectorGroups(["ib"]).map((g) => g.title).join() === "Bulge Bracket,Elite Boutique,Middle Market");
check("two sectors: titles carry the sector", sectorGroups(["pe", "vc"])[0].title === "PE · Mega funds" && sectorGroups(["pe", "vc"]).some((g) => g.title === "VC · Tier 1"));
const local = sectorGroups(["vc"], ["Chicago"]).find((g) => g.id === "vc-local")!;
check("local VC funds: your office's city first", local.firms[0].name === "Hyde Park Venture Partners", local.firms.slice(0, 3));
const rp: RecruitingProfile = { year: "junior", gradYear: 2028, cycles: [{ ...newCycle(2027, "junior"), firms: ["Goldman Sachs", "Evercore", "My Own Fund"] }], focus: 2027, workAuth: "citizen", alsoWork: [] };
const both = withSectors(rp, ["ib", "pe"]);
check("adding PE adds the mega funds and keeps your banks", both.cycles[0].firms.includes("KKR") && both.cycles[0].firms.includes("Evercore"));
const peOnly = withSectors(both, ["pe"]);
check("dropping IB removes the built-in banks, keeps firms you typed", !peOnly.cycles[0].firms.includes("Goldman Sachs") && peOnly.cycles[0].firms.includes("My Own Fund") && peOnly.cycles[0].firms.includes("KKR"), peOnly.cycles[0].firms);
check("roles follow the sectors", peOnly.cycles[0].roles.join() === "Private equity");
check("firm picker offers only your sectors", firmGroups({ ...rp, sectors: ["quant"] }).every((g) => g.firms.every((f) => f.tier === "Quant Trading")));

/* ---------------- people searches ---------------- */
const pe = bankSearchPlan("Blackstone", [{ office: "NY", team: "Generalist" }], []).map((s) => s.keywords);
check("PE firm: searches say private equity, never investment banking", pe.some((k) => /private equity/.test(k)) && pe.every((k) => !/investment banking/.test(k)), pe);
const qt = bankSearchPlan("Jane Street", [{ office: "NY", team: "Generalist" }], [], ["analyst"]).map((s) => s.keywords);
check("quant firm: the level search is 'quantitative trader'", qt.some((k) => k.startsWith("quantitative trader")), qt);
const ib = bankSearchPlan("Moelis & Company", [{ office: "SF", team: "Tech" }], []).map((s) => s.keywords);
check("a bank's searches are unchanged", ib[0] === "tech investment banking Moelis San Francisco", ib);
check("rewording a fund's search uses its words", rewordSearches("KKR", [{ office: "NY", team: "Generalist" }], []).some((s) => /private equity/.test(s.keywords)));

/* ---------------- emails ---------------- */
check("a banking-only recruiter always says investment banking", fieldForPerson("Blackstone", ["ib"]) === "investment banking");
check("a PE recruiter writing to Blackstone says private equity", fieldForPerson("Blackstone", ["ib", "pe"]) === "private equity");
check("…and to a bank, investment banking", fieldForPerson("Evercore", ["ib", "pe"]) === "investment banking");
check("a VC-only recruiter writing to an unknown firm says venture capital", fieldForPerson("Acme Ventures", ["vc"]) === "venture capital");

/* ---------------- job search ---------------- */
check("banking filter unchanged for IB", isTargetRole("2027 Investment Banking Summer Analyst") && !isTargetRole("Software Engineer Intern"));
check("PE: 'Private Equity Summer Analyst' kept", isTargetRole("Private Equity Summer Analyst", "", ["pe"]));
check("quant: 'Quantitative Trader Intern' kept, 'Software Engineer Intern' dropped", isTargetRole("Quantitative Trader Intern", "", ["quant"]) && !isTargetRole("Software Engineer Intern", "", ["quant"]));
check("VC: a bare 'Summer Analyst' at a fund kept, 'Marketing Intern' dropped", isTargetRole("Summer Analyst", "", ["vc"]) && !isTargetRole("Marketing Intern", "", ["vc"]));
check("job terms lead with your sectors", jobTermsFor(["pe", "vc"])[0] === "private equity summer analyst" && jobTermsFor(["pe", "vc"])[1] === "venture capital intern");
check("LinkedIn variants for a quant recruiter are quant words", searchVariants("", [2027], new Date("2026-12-17"), ["quant"])[0].startsWith("quantitative trading intern"));
check("job review: quant roles are Apply for a quant recruiter", rulesOf(undefined, "2028-06", ["quant"]).roleTypes.find((t) => t.id === "quant")?.verdict === "apply");
check("…and still Skip on the owner's defaults", rulesOf(undefined, "2028-06").roleTypes.find((t) => t.id === "quant")?.verdict === "skip");
check("…a saved list is never changed", rulesOf({ roleTypes: [{ id: "quant", label: "Quant", covers: "", verdict: "skip" }] }, "2028-06", ["quant"]).roleTypes.find((t) => t.id === "quant")?.verdict === "skip");
check("defaults for a new cycle in two sectors", defaultFirmsFor("junior", ["vc", "hf"]).includes("Sequoia Capital") && defaultFirmsFor("junior", ["vc", "hf"]).includes("Citadel"));

console.log(failed ? `\n${failed} failed` : "\nall sector checks passed");
process.exit(failed ? 1 : 0);
