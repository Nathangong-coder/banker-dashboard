/**
 * Guided setup (owner, 2026-11-30): year → cycles, timelines, sponsorship flags, firms by market, what gets written.
 *   npm run check:onboarding
 */
import { boardsFrom, cyclesFor, defaultTimeline, desksFrom, dropNoSponsor, firmGroups, firmsToAdd, gradYearFor, hooksFrom, newCycle, phaseOf, rulesFrom, sponsorWarning, sponsorshipOf, type RecruitingProfile, type SetupAnswers } from "../src/lib/onboarding";
import { STARTER_TARGETS, canonBank } from "../src/lib/banks";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok ? `\n       got: ${JSON.stringify(detail)}` : ""}`);
};

const nov = new Date(2026, 10, 30);
check("a sophomore in Nov 2026 is the class of 2029", gradYearFor("sophomore", nov) === 2029, gradYearFor("sophomore", nov));
check("a freshman in Nov 2026 is the class of 2030", gradYearFor("freshman", nov) === 2030);
check("a senior in March 2027 graduates 2027", gradYearFor("senior", new Date(2027, 2, 1)) === 2027);
const soph = cyclesFor("sophomore", 2029, nov);
check("sophomore: Summer 2027 sophomore internship + Summer 2028 junior SA", JSON.stringify(soph) === JSON.stringify([{ summer: 2027, kind: "sophomore" }, { summer: 2028, kind: "junior" }]), soph);
check("freshman: no full-time yet", !cyclesFor("freshman", 2030, nov).some((c) => c.kind === "fulltime"), cyclesFor("freshman", 2030, nov));
check("junior: junior SA + full-time", cyclesFor("junior", 2028, nov).map((c) => c.kind).join() === "junior,fulltime", cyclesFor("junior", 2028, nov));
check("a summer already started is gone", !cyclesFor("junior", 2027, new Date(2026, 6, 1)).some((c) => c.summer === 2026));

const jt = defaultTimeline("junior", 2028);
check("junior SA 2028: network Sep 2026, apps Jan 2027", jt.network === "2026-09" && jt.apps === "2027-01", jt);
const st = defaultTimeline("sophomore", 2027);
check("sophomore 2027: apps open the fall before", st.apps === "2026-09", st);
check("Nov 2026: sophomore cycle is past networking (interviews)", phaseOf({ kind: "sophomore", summer: 2027, timeline: st }, nov).phase === "interviews", phaseOf({ kind: "sophomore", summer: 2027, timeline: st }, nov));
const jp = phaseOf({ kind: "junior", summer: 2028, timeline: jt }, nov);
check("…junior cycle is networking, applications next (Jan 2027)", jp.phase === "networking" && jp.next?.month === "2027-01", jp);

const intl: RecruitingProfile = { year: "sophomore", gradYear: 2029, cycles: [], focus: 2027, workAuth: "sponsor", homeCountry: "Canada", alsoWork: ["Canada"] };
check("Deutsche Bank flagged for someone needing sponsorship", sponsorWarning("Deutsche Bank", intl));
check("…and for 'DB' spelled differently", sponsorWarning("Deutsche Bank Securities", intl) || sponsorshipOf("Deutsche Bank", intl).value === "no");
check("never flagged for a citizen", !sponsorWarning("Deutsche Bank", { ...intl, workAuth: "citizen" }));
check("your own 'they sponsor' wins", !sponsorWarning("Deutsche Bank", { ...intl, sponsorship: { [canonBank("Deutsche Bank")]: "yes" } }));
check("dropNoSponsor removes Deutsche, keeps Goldman", JSON.stringify(dropNoSponsor(["Deutsche Bank", "Goldman Sachs"], intl)) === JSON.stringify(["Goldman Sachs"]));
const groups = firmGroups(intl);
check("Canada's firms come first, recommended", !!groups[0].recommended && groups[0].firms.some((f) => f.name === "TD Securities"), groups[0]);
check("…its PE firms only when you recruit for PE (owner, 2026-12-17: only what you recruit for)", !groups[0].firms.some((f) => f.tier === "Private Equity") && firmGroups({ ...intl, sectors: ["ib", "pe"] })[0].firms.some((f) => f.tier === "Private Equity"));
check("no market groups for a US-only student", firmGroups({ alsoWork: [], workAuth: "citizen" }).every((g) => !g.recommended));

const a = newCycle(2027, "sophomore");
const b = { ...newCycle(2028, "junior"), firms: ["Goldman Sachs", "Evercore", "TD Securities"], offices: ["NY", "Toronto"], teams: ["Generalist"] };
const boards = boardsFrom([a, b]);
const key = (n: string) => Object.keys(boards).find((k) => k.includes(n.toLowerCase().split(" ")[0]));
check("a firm in both cycles is on both boards", boards[key("Goldman")!] === "both", boards);
check("a firm in one cycle is on that board only", boards[key("Evercore")!] === 2028, boards);
const desks = desksFrom([a, b], (i) => `d${i}`);
const ny = desks.find((d) => d.location === "NY" && d.team === "Generalist");
check("NY Generalist desk covers both cycles' firms", !!ny && ny.banks.includes("Evercore") && ny.banks.includes("Citi"), desks);
check("Toronto desk only has the junior cycle's firms", desks.find((d) => d.location === "Toronto")?.banks.length === 3, desks);
const add = firmsToAdd([b], STARTER_TARGETS);
check("only firms not already known are added (TD, tier kept)", add.length === 1 && add[0].name === "TD Securities" && add[0].tier === "Investment Bank", add);

const ans: SetupAnswers = { name: "Sam Lee", school: "University of Toronto", nickname: "", schoolCity: "Toronto", major: "Commerce", email: "", phone: "", linkedin: "", hometown: "Vancouver", pitch: "", club: "", recruiting: intl };
const rules = rulesFrom(ans);
check("email rules use your school, not UCLA", rules.school.match.includes("Toronto") && !rules.school.match.includes("UCLA"), rules.school);
check("no Seattle / Chinese / volunteer hooks inherited", !rules.hometown.match.includes("Seattle") && !rules.heritage.word && !rules.volunteer.length, rules);
const hooks = hooksFrom(ans);
check("no pitch = no hook (never the owner's tech-deal sentence)", hooks.length === 1 && hooks[0].text === "" && hooks[0].fallback === true, hooks);

/* ---------------- Top 10 banks (recruiting taste, owner 2026-12-13) ---------------- */
{
  const { tasteFromSetup, withTopFirms } = await import("../src/lib/onboarding");
  const sophCycles = cyclesFor("sophomore", 2029, new Date("2026-12-13")).map((c) => ({ ...newCycle(c.summer, c.kind), offices: ["NY", "SF"], teams: ["Tech"], firms: ["Evercore"] }));
  const top = [
    { name: "Goldman Sachs", teams: ["Tech", "Generalist"] },
    { name: "Evercore", teams: ["Tech"] },
    { name: "Houlihan Lokey", teams: [] },
  ];
  const t = tasteFromSetup(top, sophCycles);
  check("setup's top banks become the taste, in order", JSON.stringify(t.firms.map((f) => f.name)) === JSON.stringify(["Goldman Sachs", "Evercore", "Houlihan Lokey"]), t.firms);
  check("each with its teams", JSON.stringify(t.firms[0].teams) === '["Tech","Generalist"]' && t.firms[2].teams.length === 0, t.firms);
  check("keys are canonBank", t.firms[0].key === canonBank("Goldman Sachs"));
  check("offices = your cycles' offices", JSON.stringify(t.offices) === '["NY","SF"]', t.offices);
  check("confirmed (you picked it)", !!t.confirmedAt && !t.seeded);
  const cyc = withTopFirms(sophCycles, top);
  check("top banks join every cycle's firms (no duplicates)", cyc.every((c) => c.firms.filter((f) => canonBank(f) === canonBank("Evercore")).length === 1 && c.firms.includes("Goldman Sachs") && c.firms.includes("Houlihan Lokey")), cyc.map((c) => c.firms));
  check("more than 10 are cut to 10", tasteFromSetup(Array.from({ length: 12 }, (_, i) => ({ name: `Bank ${i}`, teams: [] })), sophCycles).firms.length === 10);
}

console.log(failed ? `\n${failed} FAILED` : "\nall onboarding checks passed");
process.exit(failed ? 1 : 0);
