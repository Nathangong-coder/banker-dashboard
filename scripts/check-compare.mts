/**
 * npm run check:compare — the Comparison page's rules (lib/compare.ts), on made-up emails whose true effects are known:
 * the reasons add up, the planted effects come back, a school is judged by what its name adds, small groups are never
 * shown, and what one email would share holds nothing about who it was to.
 */
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { FEW, MIN_CROWD, MIN_STUDENTS, bySchool, byTie, compare, headline, pts, report, sameBanker, saysWhy, schoolNote, standing, toShared, type SharedEmail, type What } from "../src/lib/compare";
import { exampleEmails } from "../src/lib/compareExample";
import { emailRows } from "../src/lib/emailTags";
import { outcomes } from "../src/lib/emailInsights";
import { schoolOf } from "../src/lib/schools";
import type { Contact, Settings } from "../src/lib/types";

let failed = 0;
const ok = (cond: unknown, msg: string, got?: unknown) => {
  if (!cond) failed++;
  console.log(`${cond ? "✓" : "✗"} ${msg}${!cond && got !== undefined ? `\n    got ${JSON.stringify(got)}` : ""}`);
};
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;
const avg = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

console.log("— The gap and its reasons");
const runs = Array.from({ length: 12 }, (_, i) => exampleEmails(i + 1));
for (const what of ["replied", "opened"] as What[]) {
  const all = runs.map((r) => compare(r.mine, r.pool, what)!);
  ok(all.every((c) => near(c.others.rate + c.reasons.reduce((s, r) => s + r.points, 0), c.you.rate, 1e-9)), `${what}: the reasons add up to your rate, every time`);
  const of = (id: string) => avg(all.map((c) => c.reasons.find((r) => r.id === id)!.points));
  ok(of("when") < -0.01 && of("wording") > 0.005 && of("tie") > 0, `${what}: afternoons cost, tailoring and ties help (that is how the example was made)`, ["when", "wording", "tie"].map(of));
  ok(all.every((c) => c.tryNext?.dim === "hour" && /am/.test(c.tryNext.label)), `${what}: the one thing to try is mornings`, all.map((c) => c.tryNext?.label));
  ok(all.every((c) => near(c.fair, c.others.rate + c.reasons.filter((r) => r.id !== "rest").reduce((s, r) => s + r.points, 0), 1e-9)), `${what}: “everything else” is only what the model can't place`);
}
{
  const { mine, pool } = exampleEmails();
  ok(JSON.stringify(exampleEmails()) === JSON.stringify({ mine, pool }), "the example is the same every time");
  const one = pool.filter((e) => e.student === "michigan-0");
  const twin = compare(one.map((e) => ({ ...e, student: "you" })), pool, "replied")!;
  const flat = compare(pool.map((e) => ({ ...e, student: "you" })), pool, "replied")!;
  ok(flat.reasons.every((r) => Math.abs(r.points) < 0.002), "the same emails as everyone else: no reason has points", flat.reasons.map((r) => r.points));
  ok(twin.reasons.length === 6, "another student's emails work the same way");
  const school = compare(mine, pool.filter((e) => e.school === "ucla"), "replied")!;
  ok(!school.reasons.some((r) => r.id === "school"), "against your own school only, your school isn't a reason");
  const alone = compare(mine.map((e) => ({ ...e, school: "duke" })), pool, "replied")!;
  ok(!alone.schoolKnown && /Fewer than 5 other students/.test(saysWhy(alone.reasons.find((r) => r.id === "school")!, alone, "replied")), "nobody else from your school: it says so", saysWhy(alone.reasons.find((r) => r.id === "school")!, alone, "replied"));
  ok(compare([], pool, "replied") === undefined && compare(mine, pool.filter((e) => e.student < "berkeley-3"), "replied") === undefined, "no emails of yours, or too few students: nothing to show");
  const c = compare(mine, pool, "replied")!;
  ok(!/undefined|NaN|\{|\}/.test([headline(c, "replied"), ...c.reasons.map((r) => saysWhy(r, c, "replied"))].join(" ")), "the sentences are whole", headline(c, "replied"));
  ok(/could still be luck/.test(headline(c, "replied")) === !c.gapSure, "a gap that could be luck says so");
  ok(pts(0.014) === "+1 point" && pts(-0.026) === "−3 points" && pts(0.004) === "no change", "points are written plainly");
  const s = standing(mine, pool, "replied")!;
  ok(s.bins.reduce((n, b) => n + b.others, 0) === s.of && s.bins.filter((b) => b.you).length === 1, "every student is in one column, you in one");
  ok(MIN_CROWD >= 20 && standing(mine, pool.filter((e) => e.school === "ucla"), "replied") === undefined, "a handful of students is never drawn one by one");
}

console.log("— Fellow …, school by school");
{
  // Two schools whose name is worth the same, but whose alumni sit at banks that answer very differently.
  const make = (school: string, bank: string, base: number, lift: number): SharedEmail[] =>
    Array.from({ length: 8 }, (_, s) => Array.from({ length: 100 }, (_, i): SharedEmail => {
      const tie = i % 2 ? "same" : "none";
      const rate = base + (tie === "same" ? lift : 0);
      return { student: `${school}${s}`, school, bank, level: "Analyst", office: "New York", tie, wording: "template", hour: "8–10am", day: "Tue", replied: Math.floor(((i >> 1) + 1) * rate + 1e-9) > Math.floor((i >> 1) * rate + 1e-9) };
    })).flat();
  const pool = [...make("michigan", "Middle market", 0.3, 0.1), ...make("nyu", "Bulge bracket", 0.1, 0.1)];
  const rows = bySchool([], pool, "replied");
  const [m, v] = ["michigan", "nyu"].map((k) => rows.find((r) => r.key === k)!);
  ok(m.got.rate - v.got.rate > 0.15 && near(m.adds, v.adds, 0.03) && near(m.adds, 0.1, 0.03), "raw rates 20 points apart, but both names add the same 10", [m, v].map((r) => [r.got.rate, r.plain, r.adds]));
  ok(near(m.used, 0.5, 1e-9) && m.students === 8, "how often each school can use its name");
  const noise = runs.map((r) => bySchool(r.mine, r.pool, "replied"));
  ok(noise.every((x) => x.every((r) => r.students >= MIN_STUDENTS) && !x.some((r) => r.key === "georgetown")), "a school with 2 students is never shown");
  ok(noise.filter((x) => /small enough to be luck/.test(schoolNote(x))).length >= 6, "schools that hardly differ aren't ranked as if they did", noise.map(schoolNote));
  const far = bySchool([], [...pool, ...make("usc", "Middle market", 0.3, 0.45), ...make("texas", "Middle market", 0.3, 0.1), ...make("indiana", "Middle market", 0.3, 0.1)], "replied");
  ok(far[0].key === "usc" && /USC \(.*\) really stands apart/.test(schoolNote(far)), "one that really does is named", schoolNote(far));
  const ties = byTie(runs[0].mine, runs[0].pool, "replied");
  ok(ties.map((t) => t.tie).join() === "same,other,background" && ties[0].others!.adds > 0.03 && FEW === 8, "every kind of tie, yours and theirs");
}

console.log("— The same banker, two emails");
{
  const e = (student: string, banker: string, over: Partial<SharedEmail>): SharedEmail => ({ student, banker, school: "michigan", bank: "Bulge bracket", level: "Analyst", office: "New York", tie: "none", wording: "template", hour: "8–10am", day: "Tue", replied: false, ...over });
  const pool = Array.from({ length: 20 }, (_, i) => [e("a", `b${i}`, { tie: "same", replied: i < 12 }), e("b", `b${i}`, { school: "nyu", replied: i < 2 || i === 19 }), e("c", `b${i}`, { school: "nyu", replied: true })]).flat();
  const d = sameBanker([], pool, "replied").find((x) => x.id === "tie")!;
  ok(d.pairs === 20 && d.onlyA === 10 && d.onlyB === 1 && d.both === 2 && d.neither === 7, "each banker counts once, in one of four", d);
  ok(d.p < 0.05, "10 against 1 isn't luck", d.p);
  ok(sameBanker([], pool, "replied").find((x) => x.id === "hour")!.pairs === 0, "same time: nothing to compare");
  ok(sameBanker([], [e("a", "x", { tie: "same" }), e("a", "x", {})], "replied").every((x) => x.pairs === 0), "one student's two emails aren't a pair");
}

console.log("— What another student's browser gets");
{
  const { mine, pool } = exampleEmails();
  const ids = [...new Set(pool.map((e) => e.student))];
  const r = report(mine, pool)!;
  ok(r.students === ids.length && r.gap.all.replied!.c.reasons.length > 3 && r.schools.replied.length > 2 && r.duels.replied.length > 0, "everything the page draws comes from one report");
  const text = JSON.stringify(r);
  ok(![...ids, ...pool.map((e) => e.banker!).filter(Boolean)].some((x) => text.includes(`"${x}"`)), "no student's or banker's code is in it");
  ok(!report(mine, pool.filter((e) => ids.slice(0, MIN_STUDENTS - 1).includes(e.student))) && !report([], pool), "4 others, or nothing of yours: nothing at all");
  const my = mine[0].school;
  const mates = [...new Set(pool.filter((e) => e.school === my).map((e) => e.student))];
  const one = report(mine, pool.filter((e) => e.school !== my || e.student === mates[0]))!;
  ok(one.gap.all.replied && !one.gap.school.replied && !one.gap.others.replied, "one classmate: no split by school, or subtracting would show theirs");
  const [big, small] = [r.schools.replied[0].key, r.schools.replied[1].key].map((k) => pool.filter((e) => e.school === k));
  const few = report(mine.map((e) => ({ ...e, school: big[0].school })), [...big, ...small.filter((e) => e.student === small[0].student)]);
  ok(!few?.schools.replied.length, "one student at another school: the school next to it isn't shown either", few?.schools.replied);
}

console.log("— What one email would share");
{
  const S: Settings = { ...DEFAULT_SETTINGS, profile: { ...DEFAULT_SETTINGS.profile, name: "Alex Rivera", school: "University of California, Los Angeles", schoolNickname: "Bruin", email: "alex@example.edu" } };
  const c = { id: "c1", name: "Jordan Pike", firstName: "Jordan", lastName: "Pike", bank: "Northgate Capital", region: "NY", location: "NY", team: "Tech", position: "Investment Banking Analyst", email: "jordan@northgate.example", linkedin: "https://www.linkedin.com/in/jordanpike", comment: "secret note", status: "sent", sentAt: "2026-10-06T13:30:00Z", source: "sheet", followUps: 0, history: [], draft: { subject: "Fellow Bruin Seeking to Connect", body: "Hi Jordan,\n\nSeeing how you also went to UCLA, I wanted to reach out to you specifically to hear more about your journey.", updatedAt: "" } } as unknown as Contact;
  const [x] = toShared(emailRows([c], S, Date.parse("2026-12-01")), outcomes(new Map([["c1:0", true]])), S, new Map());
  const s = S.profile.school;
  ok(x && x.school === "ucla" && x.tie === "same" && x.wording === "template" && x.level === "Analyst" && x.hour === "8–10am" && x.day === "Tue" && x.replied === false && x.opened === true, "a first email in the shared form, on their clock", x);
  ok(Object.keys(x).sort().join() === "bank,day,hour,level,office,opened,replied,school,student,tie,wording", "only these fields", Object.keys(x));
  ok(!/jordan|pike|northgate|linkedin|secret|alex|rivera|example/i.test(JSON.stringify(x)), "no name, address, bank, note or text", x);
  ok(schoolOf(s) === "ucla" && schoolOf("UCLA") === "ucla" && schoolOf("University of Michigan") === "michigan" && schoolOf("Michigan State University") === "other" && schoolOf("University of Washington") === "washington" && schoolOf("Washington University in St. Louis") === "other" && schoolOf("Tiny College of Alex") === "other", "schools are matched to a fixed list; anything else is “other”");
}

console.log(failed ? `\n${failed} failed` : "\nAll comparison checks passed.");
process.exit(failed ? 1 : 0);
