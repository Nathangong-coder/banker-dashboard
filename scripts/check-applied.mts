/**
 * "You applied" texts sent by the server (src/lib/appliedWatch.ts): application emails → a new application at a firm on
 * your list → the text. Made-up emails in the wording firms' systems use. No browser, no network.
 *   npm run check:applied
 */
import { appliedTexts, type AppliedBlock } from "../src/lib/applied";
import { appliedKeys, appliedWatch, readConfirmation, type AppliedBank, type SeenApplication } from "../src/lib/appliedWatch";
import type { JobApplication } from "../src/lib/apply";
import { canonBank } from "../src/lib/banks";
import { buildCoverage, type CoverageSettings } from "../src/lib/coverage";
import { SyncBody } from "../src/lib/serverSyncBody";
import type { Contact } from "../src/lib/types";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};

const NAMES = ["Citi", "Evercore", "Jefferies", "Moelis & Company", "Goldman Sachs", "Raymond James", "Solomon Partners", "Mizuho", "Wells Fargo", "FT Partners", "Deutsche Bank", "Morgan Stanley", "Lincoln International", "TD Cowen", "Lazard"];
const banks: AppliedBank[] = NAMES.map((name) => ({ key: canonBank(name), name }));
const read = (from: string, subject: string, text: string) => readConfirmation({ from, subject, text }, banks);
const key = (...a: [string, string, string]) => read(...a)?.key ?? null;

// Which firm, whoever sends the email.
eq(
  "the firm: sender name, Workday / Oleeo address, own domain, subject, body",
  [
    key("Citi Human Resources <citi@myworkday.com>", "Thank you for your interest!", "Dear Sam, Thank you for taking the time to apply for the role of Investment Banking, Summer Analyst, 2028-26100000. We look forward to it."),
    key("noreply@moelis-careers.tal.net", "Application Update", "Thank you for applying to the 2028 Summer Analyst Program opportunity. We are reviewing your application."),
    key("campus@gs.com", "Your application", "We have received your application."),
    key("no-reply@us.greenhouse-mail.io", "Thank you for applying to Solomon Partners - Students & Graduates", "We have received your application."),
    key("no-reply@us.greenhouse-mail.io", "Thank you for applying", "Hi Sam, Thank you for your interest in the 2028 Summer Analyst position at Financial Technology Partners. Your application has been received."),
  ],
  ["citi", "moelis", "goldman sachs", "solomon", "ft"],
);
eq(
  "nobody on your list, or two firms and no telling which: nothing",
  [
    key("acme@myworkday.com", "Thank you for applying", "We received your application for the 2028 Summer Analyst position at Acme Capital."),
    key("no-reply@us.greenhouse-mail.io", "Thank you for applying", "We received your application. Our bankers joined from Lazard and Evercore."),
    key("acme@myworkday.com", "Thank you for applying", "We received your application. Ms. Lee, Technology and Key roles, The Technology Group, 1 Lincoln Center."),
  ],
  [null, null, null],
);

// A new application, not a no or a next step.
const JEF: [string, string] = ["noreply@jefferies.tal.net", "Jefferies Application Update"];
eq(
  "the same sender and subject: a confirmation counts, a rejection doesn't",
  [
    key(...JEF, "Thank you for applying to the 2028 Investment Banking Summer Analyst Program opportunity. We will reach out to you if you are selected to move forward in our process."),
    key(...JEF, "Thank you for applying to the 2028 Investment Banking Summer Analyst Program. After reviewing your application, we will not be proceeding with your candidacy."),
    key(...JEF, "Thank you very much for applying. After careful consideration, we are moving forward with other candidates."),
    key(...JEF, "Thank you for your application. I regret to inform you that we will not be progressing it."),
    key(...JEF, "Thank you for applying. Unfortunately, all of our positions are full."),
  ],
  ["jefferies", null, null, null, null],
);
eq(
  "boilerplate that only sounds like a no still counts",
  [
    key(...JEF, "We have received your application. Unfortunately, due to the volume of applications we can't reply to everyone."),
    key(...JEF, "We have received your application. If you are not selected for this position, keep an eye on our jobs page."),
    key(...JEF, "Your application has been successfully submitted. It will be taken into careful consideration. We will contact you to arrange an interview."),
  ],
  ["jefferies", "jefferies", "jefferies"],
);
const DB = "Deutsche Bank Early Careers <ye+db@yello.co>";
eq(
  "next steps, surveys, deadlines, unfinished applications, events, a banker's reply: nothing",
  [
    key(DB, "Invitation to our Online Assessment", "We received your application and are delighted that it has been progressed to the next stage."),
    key(DB, "Your application", "Thank you for applying. We would like to invite you to complete a video interview."),
    key(DB, "Feedback Survey", "Thank you for completing your application."),
    key(DB, "Your job application is incomplete!", "Thank you for your application. Please finish your application."),
    key(DB, "2028 Program Application Deadline", "Applications close Thursday. Submit your application now."),
    key(DB, "2028 program update", "Thank you again for applying. We have begun reviewing."),
    key("Jo Park <jo.park@evercore.com>", "Re: Coffee chat", "Thank you for applying, great to hear! We received your application."),
    key("news@extern.com", "if you keep hearing thank you for your interest", "How Lazard analysts got in"),
  ],
  Array(8).fill(null),
);
eq("an insight program: nothing", key("noreply@evercore.tal.net", "Evercore Application Update", "Thank you for applying to the Class of 2029: Investment Banking Insight Day program. We are reviewing it."), null);

// The role and summer.
const role = (...a: [string, string, string]) => [read(...a)?.role, read(...a)?.summer, read(...a)?.kind];
eq("role: the year stays, requisition numbers go", role("citi@myworkday.com", "Thank You", "We received your application for R243265 2028 M&A Summer Analyst | San Francisco position and appreciate it."), ["2028 M&A Summer Analyst San Francisco", 2028, "sa"]);
eq("role: Workday's posting line", role("mizuho@myworkday.com", "Thank you", "Your application has been successfully submitted. | Candidate - Job Posting : Sam Lee - R7499 2028 Investment Banking Summer Analyst - San Francisco (C787066) |"), ["2028 Investment Banking Summer Analyst - San Francisco", 2028, "sa"]);
eq("role: the line after 'following position'", role("WellsFargoHR <x@wellsfargo.com>", "Thank you for applying", "Thank you for your interest in Wells Fargo. We have received your application for the following position:\n\nR-588587 2028 Investment Banking Summer Internship – Early Careers (California)\n\nWe appreciate the time"), ["2028 Investment Banking Summer Internship – Early Careers (California)", 2028, "sa"]);
eq("role: none named", role("Raymond James <Workday@raymondjames.com>", "Thanks for applying!", "We've received your application and are reviewing it."), [undefined, undefined, "other"]);

// Opening alerts: which banks count as applied.
const NOW = Date.parse("2026-12-22T18:00:00Z");
const app = (k: string, more: Partial<SeenApplication> = {}): SeenApplication => ({ key: k, kind: "sa", summer: 2028, at: "2026-12-21T18:00:00Z", ...more });
eq("not 'not applied' in an opening alert: confirmed lately, this summer or no summer named", [...appliedKeys([app("citi"), app("lazard", { summer: undefined }), app("mizuho", { summer: 2027 }), app("evercore", { at: "2026-11-01T00:00:00Z" })], 2028, NOW)], ["citi", "lazard"]);

// The text.
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s:CITI:${20 + i}`, name: `Person Number ${i}`, why: "you talked" }));
const block = (firm: string, n: number): AppliedBlock => ({ firm, roles: ["2028 Investment Banking Summer Analyst"], day: "2026-12-21", people: people(n) });
eq("the text", appliedTexts([{ ...block("Citi", 1), people: [{ id: "s:CITI:20", name: "Maya Lee", why: "referred you" }] }], "https://x.app"), [
  { title: "Applied: Citi", text: "✅ *Applied: Citi* (2028 Investment Banking Summer Analyst), 12/21\nTell them and ask for a referral:\n• Maya Lee (referred you): https://x.app/application-emails?id=s%3ACITI%3A20", blocks: [{ ...block("Citi", 1), people: [{ id: "s:CITI:20", name: "Maya Lee", why: "referred you" }] }] },
]);
const many = appliedTexts([block("Citi", 8), block("Lazard", 8), block("Evercore", 0), block("Mizuho", 8)], "https://banker-dashboard.example.app");
eq("several firms: messages under 1,400 characters, every firm in one", [many.every((m) => m.text.length <= 1400), many.length > 1, many.flatMap((m) => m.blocks.map((b) => b.firm))], [true, true, ["Citi", "Lazard", "Evercore", "Mizuho"]]);

// What the dashboard pushes.
const contact = (id: string, name: string, bank: string, more: Partial<Contact> = {}) => ({ id, name, bank, email: "", position: "", location: "NY", region: "NY", team: "", linkedin: "", comment: "", status: "new", source: "manual", followUps: 0, history: [], ...more }) as unknown as Contact;
const contacts = [contact("1", "Kevin Zhu", "Citi", { status: "replied", sentAt: "2026-10-01T00:00:00Z", repliedAt: "2026-10-02T00:00:00Z" }), contact("2", "Ann Lee", "Citi"), contact("3", "Bo Ray", "Lazard"), contact("4", "Cy Fox", "Blackstone")];
const coverage = { hidden: [], added: [], includeStarter: false } as unknown as CoverageSettings;
const jobs = [{ id: "j", company: "Lazard", role: "2028 Investment Banking Summer Analyst", status: "submitted", url: "", summer: 2028 }] as unknown as JobApplication[];
const rows = buildCoverage({ contacts, tables: [], targets: [], coverage, banks: {}, followUp: { livePerBank: 2, firstAfterDays: 7, nextAfterDays: 7, maxFollowUps: 2, moveOnAfterDays: 7 } as never });
const w = appliedWatch({ rows, coverage, contacts, jobs, summer: 2028, text: true });
eq("who to tell (only people you've talked to), and firms the dashboard already has", w.banks.map((b) => [b.key, b.applied ?? false, b.people ?? []]).sort(), [
  ["blackstone", false, []],
  ["citi", false, [{ id: "1", name: "Kevin Zhu", why: "replied" }]],
  ["lazard", true, []],
]);
eq("the server accepts it", SyncBody.safeParse({ tz: "America/Los_Angeles", sends: [], applied: w }).success, true);

console.log(failed ? `\n${failed} failed` : "\nAll applied-text checks passed.");
process.exit(failed ? 1 : 0);
