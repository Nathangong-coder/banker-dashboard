/**
 * Application news (src/lib/appStage.ts + stageWatch.ts): interview, test to do, offer, a no → one text each, your
 * tracked jobs and your To-do. Made-up emails in the wording firms' systems use. No browser, no network.
 *   npm run check:stages
 */
import { readStage } from "../src/lib/appStage";
import { appliedWatch, type AppliedBank } from "../src/lib/appliedWatch";
import { kindOf } from "../src/lib/appEmails";
import type { JobApplication } from "../src/lib/apply";
import { canonBank } from "../src/lib/banks";
import { buildCoverage, type CoverageSettings } from "../src/lib/coverage";
import { SyncBody } from "../src/lib/serverSyncBody";
import { applyStages, dueSoon, isNews, stageTexts, stageTodos, type SeenStage } from "../src/lib/stageWatch";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};

const banks: AppliedBank[] = ["Citi", "Wells Fargo", "Moelis & Company", "Jefferies", "Lazard", "Barclays", "Solomon Partners", "Mizuho", "BMO", "Harris Williams", "Evercore", "JP Morgan", "Insight Partners"].map((name) => ({ key: canonBank(name), name }));
const SENT = "2026-11-10T18:00:00.000Z";
const read = (from: string, subject: string, text: string, at = SENT) => readStage({ from, subject, text, at }, banks);
const kind = (...a: [string, string, string]) => {
  const r = read(...a);
  return r ? `${r.kind} ${r.key}` : null;
};

// A no, an offer, and what only sounds like one.
eq(
  "rejections in the usual wordings",
  [
    kind("noreply@moelis-careers.tal.net", "Moelis Application Update", "Thank you for your interest. After careful review, we will not be proceeding with your application for the 2027 program at this time."),
    kind("noreply@jefferies.tal.net", "Jefferies Application Update", "After reviewing your application, we regret to inform you that we are moving forward with other candidates."),
    kind("BMO HR <hr.notifications@bmo.com>", "BMO - Summer 2028 Analyst - R1234567", "Unfortunately, we are not moving forward with your application."),
  ],
  ["rejection moelis", "rejection jefferies", "rejection bmo"],
);
eq(
  "not a no: reviewing, volume of applications, what happens if you aren't picked",
  [
    kind("noreply@evercore.tal.net", "Evercore Application Update", "Thank you for applying. We are reviewing your application and will be in touch."),
    kind("noreply@evercore.tal.net", "Evercore Application Update", "Due to the volume of applications we are unable to respond to everyone individually."),
    kind("noreply@evercore.tal.net", "Evercore Application Update", "If you are not selected for this program, you may apply to other roles."),
  ],
  [null, null, null],
);
eq(
  "an offer; never the small print or an offer of something else",
  [
    kind("campus@citi.com", "Your 2028 Summer Analyst offer", "We are delighted to offer you a position as a 2028 Investment Banking Summer Analyst."),
    kind("Wells Fargo Talent <no-reply@wellsfargo.com>", "Thank you for applying", "We received your application. This communication is not an offer of employment."),
    kind("campus@citi.com", "Next step", "We are pleased to offer you a first round interview."),
  ],
  ["offer citi", null, "interview citi"],
);

// Tests and their deadlines.
const due = (r: ReturnType<typeof read>) => (r ? [r.kind, r.key, r.due ?? null, r.dueText ?? null] : null);
eq(
  "tests: hours, days, a date with a time zone, none",
  [
    due(read("Lazard Campus <DO-NOT-REPLY@criteriacorp.com>", "Action Required - Lazard Online Assessment Invitation", "Please complete the assessment within 72 hours of receiving this email.")),
    due(read("Barclays <barclays@barclays.com>", "Invitation to complete an online assessment", "You have 5 calendar days to complete the assessment.")),
    due(read("Wells Fargo Talent <no-reply@wellsfargo.com>", "Invitation to submit a video interview", "Please complete your video interview. You have until 11/14/2026 7:38 PM Central Time. This is not an offer of employment.")),
    due(read("JPMorganChase <interviews@hirevue.com>", "Complete a JPMorganChase video interview", "Click below to start your interview.")),
  ],
  [
    ["assessment", "lazard", "2026-11-13T18:00:00.000Z", "72 hours"],
    ["assessment", "barclays", "2026-11-15T18:00:00.000Z", "5 days"],
    ["assessment", "wells fargo", "2026-11-15T01:38:00.000Z", "11/14/2026 7:38 PM Central Time"],
    ["assessment", "jp morgan", null, null],
  ],
);
eq("finished", kind("Lazard <x@criteriacorp.com>", "Lazard Assessment Completed", "Thank you."), "done lazard");
eq("“Insight” in a test's name isn't Insight Partners", kind("SHL <talentcentral@shl.com>", "Reminder to complete Skills Insight Assessment", "Please complete your assessment for Acme Bank."), null);

// Interviews: asking for times vs a time that's set.
const iv = (r: ReturnType<typeof read>) => (r ? [r.kind, r.key, r.round ?? null, r.when ?? null] : null);
eq(
  "interviews: invite, time set, reply that sets it, reply that doesn't",
  [
    iv(read("Pat Lee <pat.lee@solomonpartners.com>", "First Round Interview with Solomon Partners", "We would like to invite you to a first round interview. Please send us your availability.")),
    iv(read("Pat Lee <pat.lee@solomonpartners.com>", "First Round Interview with Solomon Partners", "Confirming your interview on Thursday (12/17) at 2pm ET.")),
    iv(read("Kim Doe <kim.doe@mizuhogroup.com>", "RE: Second Round Interview", "You are confirmed for Thursday December 3 rd at 10:30 am PST.")),
    iv(read("Kim Doe <kim.doe@mizuhogroup.com>", "RE: Second Round Interview", "Thanks, got it!")),
  ],
  [
    ["interview", "solomon", "First round", null],
    ["interview", "solomon", "First round", "Thursday (12/17) at 2pm ET"],
    ["interview", "mizuho", "Second round", "Thursday December 3rd at 10:30 am PST"],
    null,
  ],
);
eq(
  "never news: newsletter, student mock, survey, a firm not on your list",
  [
    kind("Prep Co <info@prepco.com>", "Superday questions from Evercore", "You are invited to interview prep. Evercore, Lazard…"),
    kind("Sam Roe <samroe@g.ucla.edu>", "First round interview with Lazard", "I'd like to schedule an interview mock with you."),
    kind("noreply@jefferies.tal.net", "Feedback survey", "Tell us about your interview."),
    kind("Acme <jobs@acmecapital.com>", "Interview invitation", "We would like to invite you to interview."),
  ],
  [null, null, null, null],
);
{
  const r = read("Doe, Jo <jdoe@harriswilliams.com>", "Harris Williams | Sophomore Summit Update", "We are unable to offer you a place. We encourage you to apply for our 2028 Summer Analyst roles.");
  eq("a no keeps the program it's about, not the one they point to next", [r?.kind, /summit/i.test(r?.role ?? ""), r?.summer ?? null], ["rejection", true, null]);
}
eq("the dashboard's own scan reads by the same rules", [kindOf("Update", "This is not an offer of employment. Thank you for applying."), kindOf("Invitation", "We'd like to invite you to interview.")], ["confirmation", "interview"]);

// One text per piece of news.
const H = 3_600_000;
const T0 = Date.parse(SENT);
const st = (o: Partial<SeenStage> & Pick<SeenStage, "id" | "kind">, h: number): SeenStage => ({ key: "lazard", at: new Date(T0 + h * H).toISOString(), ...o });
const invite = st({ id: "a", kind: "interview", round: "First round" }, 0);
const again = st({ id: "b", kind: "interview", round: "First round" }, 5);
const set = st({ id: "c", kind: "interview", round: "First round", when: "Thu at 2pm" }, 20);
const setAgain = st({ id: "d", kind: "interview", when: "Thu at 2pm" }, 30);
const moved = st({ id: "e", kind: "interview", round: "First round", when: "Fri at 9am" }, 40);
const second = st({ id: "f", kind: "interview", round: "Second round" }, 90);
const allIv = [invite, again, set, setAgain, moved, second];
eq("interview: invite, time, moved time, next round are news; repeats aren't", allIv.map((x) => isNews(x, allIv)), [true, false, true, false, true, true]);
const t1 = st({ id: "t1", kind: "assessment", due: new Date(T0 + 72 * H).toISOString(), dueText: "72 hours", told: true }, 0);
const t2 = st({ id: "t2", kind: "assessment", due: new Date(T0 + 70 * H).toISOString(), dueText: "Nov 13", told: true }, 40);
eq("a test's reminder email isn't news", [t1, t2].map((x) => isNews(x, [t1, t2])), [true, false]);
eq(
  "due soon: the day before, once, never after finishing",
  [dueSoon([t1], T0 + 40 * H).length, dueSoon([t1], T0 + 50 * H).length, dueSoon([{ ...t1, nudged: true }], T0 + 50 * H).length, dueSoon([t1, st({ id: "x", kind: "done" }, 30)], T0 + 50 * H).length, dueSoon([t1], T0 + 73 * H).length],
  [0, 1, 0, 0, 0],
);
{
  const bank = { name: "Lazard", people: [{ id: "s:LAZ:19", name: "Maya Lee", why: "referred you" }] };
  const texts = stageTexts([{ x: st({ id: "n", kind: "rejection", role: "Insight Day" }, 0), bank: { name: "BMO" } }, { x: t1, bank }, { x: { ...set }, bank }], "https://coverage.example", "America/Los_Angeles");
  eq("one message, interviews first, a no last, with who to ask", [texts.length, texts[0].text.indexOf("Interview set") < texts[0].text.indexOf("Test to do"), texts[0].text.indexOf("Test to do") < texts[0].text.indexOf("not moving forward"), texts[0].text.includes("Maya Lee (referred you)"), texts[0].title], [1, true, true, true, "Application news: Lazard, BMO"]);
  eq("the deadline in your time", texts[0].text.includes("Due Fri, 11/13 10 AM your time (they said 72 hours)."), true);
  const many = stageTexts(Array.from({ length: 30 }, (_, i) => ({ x: { ...set, id: `m${i}` }, bank })), "https://coverage.example", "UTC");
  eq("long runs split under the limit", [many.length > 1, many.every((m) => m.text.length <= 1400), many.reduce((n, m) => n + m.items.length, 0)], [true, true, 30]);
}

// Your tracked jobs.
const job = (o: Partial<JobApplication>): JobApplication => ({ id: "sa", company: "Lazard", role: "2028 Investment Banking Summer Analyst", url: "", status: "confirmed", summer: 2028, createdAt: "x", ...o });
let n = 0;
const go = (jobs: JobApplication[], xs: SeenStage[]) => applyStages(jobs, xs.map((x) => ({ ...x, firm: "Lazard" })), () => `new${n++}`);
eq("an interview moves the job on; the same email twice changes nothing", (() => { const once = go([job({})], [set]); return [once[0].status, once[0].emails?.length, go(once, [set]) === once]; })(), ["interview", 1, true]);
eq("a no to an insight day or another summer leaves the Summer Analyst application alone", [go([job({})], [st({ id: "r", kind: "rejection", role: "Sophomore Insight Day" }, 0)])[0].status, go([job({})], [st({ id: "r2", kind: "rejection", role: "2027 Summer Analyst", summer: 2027 }, 0)])[0].status, go([job({})], [st({ id: "r3", kind: "rejection", role: "2028 Summer Analyst", summer: 2028 }, 0)])[0].status], ["confirmed", "confirmed", "rejected"]);
eq("a no that names no program, with two applications there: left for you", go([job({}), job({ id: "b", role: "Insight Day" })], [st({ id: "r4", kind: "rejection" }, 0)]).map((j) => j.status), ["confirmed", "confirmed"]);
eq("an interview for something you never tracked adds it; a no doesn't", [go([], [invite]).map((j) => [j.company, j.status]), go([], [st({ id: "r5", kind: "rejection" }, 0)]).length], [[["Lazard", "interview"]], 0]);

// To-do.
const todo = (xs: SeenStage[]) => stageTodos(xs.map((x) => ({ ...x, firm: "Lazard" })), "America/Los_Angeles", T0 + 60 * H).map((t) => [t.id, t.due, !!t.done]);
eq("do the test by its day; ticked off once finished; answer an invite until the time is set", [todo([t1]), todo([t1, st({ id: "x", kind: "done" }, 30)]), todo([invite]), todo([invite, set])], [[["stage:t1", "2026-11-13", false]], [["stage:t1", "2026-11-13", true]], [["stage:a", "2026-11-10", false]], [["stage:a", "2026-11-10", true]]]);

// What the dashboard pushes: firms you applied to outside your list are watched too.
{
  const coverage = { added: [{ name: "Lazard", tier: "Elite Boutique", source: "added" }], hidden: [], showStarter: false } as unknown as CoverageSettings;
  const rows = buildCoverage({ contacts: [], tables: [], targets: [], coverage, banks: {}, followUp: { livePerBank: 2, firstAfterDays: 7, nextAfterDays: 7, maxFollowUps: 2, moveOnAfterDays: 7 } as never });
  const w = appliedWatch({ rows, coverage, contacts: [], jobs: [job({ company: "BDO Capital Advisors", id: "bdo" }), job({ company: "Acme", id: "sv", status: "saved" })], summer: 2028, text: false, news: true });
  eq("watch list: Lazard + BDO (applied), not a job you only saved", [w.news, w.banks.some((b) => b.name === "Lazard"), w.banks.find((b) => /BDO/.test(b.name))?.applied, w.banks.some((b) => b.name === "Acme")], [true, true, true, false]);
  eq("the server accepts it", SyncBody.shape.applied.safeParse(w).success, true);
}

console.log(failed ? `\n${failed} FAILED` : "\nAll application-news checks passed.");
process.exit(failed ? 1 : 0);
