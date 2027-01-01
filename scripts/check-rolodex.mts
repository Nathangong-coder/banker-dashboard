/**
 * Rolodex (owner, 2026-12-15: "take in data and create a rolodex of contacts for people that did respond to me (that
 * will be important later)"): everyone who wrote back, met you or referred you, strongest tie first.
 *   npm run check:rolodex
 */
import { withoutInterviewer, type MeetingRec } from "../src/lib/meetings";
import { filterRolodex, groupOf, rolodex, rolodexCsv, rolodexLeftOut, rolodexStats, sectionsOf } from "../src/lib/rolodex";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const now = Date.parse("2026-12-15T18:00:00Z");
const p = (id: string, extra: Partial<Contact> = {}): Contact => ({
  id, name: `Person ${id}`, firstName: "Pat", lastName: id, bank: "Evercore", region: "SF", location: "SF", team: "Tech",
  position: "Analyst", email: `${id}@evercore.com`, linkedin: "", comment: "", status: "sent", source: "manual", followUps: 0, history: [],
  sentAt: "2026-11-01T17:00:00Z", lastEmailedAt: "2026-11-01T17:00:00Z", ...extra,
});

const people: Contact[] = [
  p("cold"), // emailed, never answered
  p("replied", { status: "replied", repliedAt: "2026-11-03T17:00:00Z", lastHeardAt: "2026-11-03T17:00:00Z", lastReply: { at: "2026-11-03T17:00:00Z", messageId: "m1", text: "Happy to chat next week.", summary: "Offered to chat next week" } }),
  p("talked", { bank: "Moelis", status: "call_scheduled", repliedAt: "2026-11-02T17:00:00Z", lastHeardAt: "2026-11-02T17:00:00Z", chats: [{ id: "k1", at: "2026-11-06T17:00:00Z", kind: "coffee_chat", notes: "Great chat about TMT" } as never] }),
  p("referrer", { bank: "Moelis", status: "done", repliedAt: "2026-10-20T17:00:00Z", lastHeardAt: "2026-12-01T17:00:00Z", referral: { at: "2026-12-05T17:00:00Z", to: [{ name: "Jamie Fox" }], source: "gmail" } }),
  p("ledger", { mail: { checkedAt: "2026-12-10T00:00:00Z", messages: [
    { id: "o1", threadId: "t", at: "2026-11-01T17:00:00Z", dir: "out", subject: "Hi", snippet: "" },
    { id: "i1", threadId: "t", at: "2026-11-04T17:00:00Z", dir: "in", subject: "Re: Hi", snippet: "Sure" },
  ] } }),
  p("someoneelse", { repliedAt: "2026-11-03T17:00:00Z", mail: { checkedAt: "2026-12-10T00:00:00Z", messages: [], otherPerson: "Jacob Zhang" } }),
  p("declined", { status: "ignored", repliedAt: "2026-11-05T17:00:00Z", lastHeardAt: "2026-11-05T17:00:00Z", outcome: { kind: "declined", confirmed: true } as never }),
  p("statusonly", { status: "replied" }),
];

const r = rolodex(people, now);
const ids = r.map((e) => e.c.id);
check("everyone who wrote back, met you or referred you; not the cold one or a mismatched address", ["replied", "talked", "referrer", "ledger", "declined", "statusonly"].every((x) => ids.includes(x)) && !ids.includes("cold") && !ids.includes("someoneelse"), ids);
check("strongest tie first: referred you, then talked, then replied", ids[0] === "referrer" && ids[1] === "talked" && r.slice(2).every((e) => e.tie === "replied"), r.map((e) => [e.c.id, e.tie]));
check("replied ones newest contact first", (() => { const rs = r.filter((e) => e.tie === "replied" && e.lastContact); return rs.every((e, i) => !i || rs[i - 1].lastContact! >= e.lastContact!); })(), r.map((e) => [e.c.id, e.lastContact]));
const ref = r.find((e) => e.c.id === "referrer")!;
check("referrer: who they referred you to", ref.referredTo.join() === "Jamie Fox", ref);
const talked = r.find((e) => e.c.id === "talked")!;
check("talked: one chat, its day, its note", talked.chats === 1 && !!talked.lastChat?.startsWith("2026-11-06") && talked.note === "Great chat about TMT", talked);
const led = r.find((e) => e.c.id === "ledger")!;
check("first reply from the conversation, emails both ways counted", !!led.firstReply?.startsWith("2026-11-04") && led.exchanges === 2, led);
check("replied: their last email's summary as the note", r.find((e) => e.c.id === "replied")!.note === "Offered to chat next week");
check("declined is listed and says so", r.find((e) => e.c.id === "declined")!.flags.includes("Declined"), r.find((e) => e.c.id === "declined"));
check("status Replied with no date is still listed (marked by hand)", r.find((e) => e.c.id === "statusonly")!.firstReply === undefined);

check("filter by text: name, bank, team", filterRolodex(r, { q: "moelis" }).length === 2 && filterRolodex(r, { q: "person replied" }).length === 1);
check("filter by tie", filterRolodex(r, { group: "talked" }).map((e) => e.c.id).join() === "talked");
const csv = rolodexCsv(r);
const lines = csv.trim().split("\n");
check("CSV: header + one row each", lines.length === r.length + 1 && lines[0].startsWith("Name,Bank,"), lines.slice(0, 2));
check("CSV: a comma or quote inside a value doesn't break the row", rolodexCsv(rolodex([p("x", { name: 'Lee, "Al"', status: "replied" })], now)).includes('"Lee, ""Al"""'));

check("a referral counts as contact (last contact = the referral day)", ref.lastContact?.startsWith("2026-12-05") === true, ref.lastContact);
const booked = rolodex([p("booked", { status: "call_scheduled", repliedAt: "2026-11-30T17:00:00Z", call: { at: "2026-12-17T20:00:00Z", eventId: "e", link: "", invited: true } as never })], now)[0];
check("a call still ahead: listed as replied, with the call", booked?.tie === "replied" && booked.callAhead?.startsWith("2026-12-17") === true, booked);
check("their reply date counts as contact when the conversation wasn't read", booked?.lastContact?.startsWith("2026-11-30") === true, booked?.lastContact);

// Round 2 (owner, 2026-12-16): careers inboxes and interview coordinators out; people who passed your resume along =
// "Referred you"; your own marks win.
const msg = (dir: "in" | "out", subject: string, snippet: string, at = "2026-12-09T17:00:00Z") => ({ id: subject + dir + at, threadId: "t", at, dir, subject, snippet });
const r2 = rolodex([
  p("ftpcareers", { name: "Ftpcareers", firstName: "Ftpcareers", lastName: "", email: "ftpcareers@ftpartners.com", status: "replied", repliedAt: "2026-12-15T17:00:00Z" }),
  p("campus", { name: "Campusrecruitingcoordinator", email: "campusrecruitingcoordinator@ftpartners.com", status: "replied", repliedAt: "2026-12-15T17:00:00Z" }),
  p("falk", { name: "Lauren Falk", bank: "Mizuho", email: "lauren.falk@mizuhogroup.com", status: "replied", repliedAt: "2026-12-01T17:00:00Z", mail: { checkedAt: "x", messages: [msg("in", "2028 Technology First Round Interview- San Francisco Office", "Hello, please confirm your availability"), msg("out", "Re: Interview Confirmation", "Thanks for confirming. Yes, this time works"), msg("in", "2028 San Francisco Second Round Interview", "Hope this email finds you well")] } }),
  p("mary", { name: "Mary Bryan", bank: "Morgan Stanley", status: "replied", lastHeardAt: "2026-12-09T17:00:00Z", mail: { checkedAt: "x", messages: [msg("in", "RE: Fellow CFA Member Seeking to Connect", "Thank you for reaching out! I got your message via Chelsea"), msg("out", "Re: Fellow CFA Member Seeking to Connect", "Thank you for reaching out & for logging my resume; I really appreciate it.")] } }),
  p("chelsea", { name: "Chelsea Nacker", bank: "Morgan Stanley", status: "replied", repliedAt: "2026-12-09T17:00:00Z", mail: { checkedAt: "x", messages: [msg("out", "Re: Fellow CFA Member Seeking to Connect", "Thank you so much for forwarding my resume to the recruiting team.")] } }),
  p("emma", { name: "Emma Torry", bank: "Piper Sandler", status: "replied", repliedAt: "2026-10-27T17:00:00Z", rolodex: "referred" }),
  p("hidden", { status: "replied", repliedAt: "2026-11-03T17:00:00Z", rolodex: "hide" }),
  p("keptrecruiter", { name: "Lauren Kept", email: "lauren.kept@mizuhogroup.com", status: "replied", rolodex: "show", mail: { checkedAt: "x", messages: [msg("in", "Interview Confirmation", "Your interview is confirmed")] } }),
], now);
const t2 = Object.fromEntries(r2.map((e) => [e.c.id, e.tie]));
check("careers / recruiting inboxes are left out", !t2.ftpcareers && !t2.campus, t2);
check("an interview coordinator (only interview-scheduling emails) is in, under HR", r2.find((e) => e.c.id === "falk")?.circle === "hr", t2);
check("passing your resume along = Referred you (Mary: logged it; Chelsea: forwarded it)", t2.mary === "referred" && t2.chelsea === "referred", t2);
check("your own mark: Referred you (Emma Torry), hidden, or kept despite the rules", t2.emma === "referred" && !t2.hidden && t2.keptrecruiter === "replied", t2);
const left = rolodexLeftOut([p("falk2", { name: "Lauren Falk", email: "lauren.falk@mizuhogroup.com", status: "replied", mail: { checkedAt: "x", messages: [msg("in", "Interview Confirmation", "confirmed")] } }), p("hid", { status: "replied", rolodex: "hide" })], now);
check("left out are listed with why (so you can put them back)", left.map((x) => x.why).join("|") === "Removed by you", left);
check("the referral evidence is shown as the note", r2.find((e) => e.c.id === "chelsea")?.note?.includes("forwarding my resume") === true, r2.find((e) => e.c.id === "chelsea")?.note);

// It sorts itself (owner, 2027-01-01): networking, interviewers, HR; everyone once.
const iv = (at: string, x: object = {}) => [{ at, ref: `ev:${at}`, kind: "interview" as const, round: "First round", ...x }];
const INT = "2026-12-03T18:00:00Z";
const r3 = rolodex([
  // Wrote first to set the interview up; you answered, then thanked them.
  p("wrotefirst", { status: "replied", sentAt: "2026-11-30T17:00:00Z", repliedAt: "2026-11-29T17:00:00Z", interviews: iv(INT), mail: { checkedAt: "x", messages: [msg("in", "Your interview with our team", "Are you free Thursday?", "2026-11-29T17:00:00Z"), msg("out", "Re: Your interview with our team", "Thursday works", "2026-11-30T17:00:00Z"), msg("out", "Thank you", "Thank you for the interview", "2026-12-03T22:00:00Z"), msg("in", "Re: Thank you", "Great meeting you", "2026-12-04T17:00:00Z")] } }),
  // On the invite, never emailed you.
  p("silent", { status: "new", sentAt: undefined, lastEmailedAt: undefined, interviews: iv(INT) }),
  // Answered your cold email a month earlier, then interviewed you.
  p("knew", { status: "replied", repliedAt: "2026-11-03T17:00:00Z", interviews: iv(INT) }),
  // Ignored your cold email, then interviewed you.
  p("ignoredyou", { interviews: iv(INT) }),
  p("chatted", { interviews: iv(INT), chats: [{ id: "k", at: "2026-11-06T17:00:00Z", kind: "coffee_chat", notes: "x" } as never] }),
  p("lena", { position: "Campus Recruiter", status: "replied", repliedAt: "2026-11-03T17:00:00Z", interviews: iv(INT, { scheduler: true }) }),
  p("lenacold", { position: "Campus Recruiter" }),
  p("screen", { interviews: iv("2026-11-20T18:00:00Z", { kind: "screen", round: undefined }) }),
  p("ahead", { interviews: iv("2026-12-20T18:00:00Z") }),
  p("unsure", { interviews: iv(INT, { ref: "ev:unsure" }) }),
  p("filed", { bank: "Moelis", status: "replied", repliedAt: "2026-11-03T17:00:00Z", rolodexAs: "hr" }),
], now, { "ev:unsure": { id: "ev:unsure", at: INT, title: "", kind: "interview", sure: false, why: "", people: ["unsure"] } });
const g3 = Object.fromEntries(r3.map((e) => [e.c.id, groupOf(e)]));
check("they wrote first about the interview = Interviewed you, not Replied", g3.wrotefirst === "interviewer", g3);
check("an interviewer who never emailed you is in", g3.silent === "interviewer" && g3.ignoredyou === "interviewer", g3);
check("someone who answered your outreach first, or had a chat with you, stays under networking", g3.knew === "replied" && g3.chatted === "talked", g3);
check("recruiters and HR screeners are under HR; one who never answered isn't in", g3.lena === "hr" && g3.screen === "hr" && !g3.lenacold, g3);
check("an interview still ahead, or one you haven't confirmed, doesn't count", !g3.ahead && !g3.unsure, g3);
check("where you file someone wins", g3.filed === "hr", g3);
const s3 = rolodexStats(r3);
check("the numbers add up: everyone in one group", Object.values(s3.groups).reduce((a, b) => a + b, 0) === s3.people && s3.people === r3.length, s3);
check("networking / interviewers / HR, and who's both", s3.network === 2 && s3.groups.interviewer === 3 && s3.groups.hr === 3 && s3.knewAndInterviewed === 2 && s3.banks === 2, s3);
const b3 = sectionsOf(r3, "bank");
check("by bank: most people first, with what they are", b3[0].title === "Evercore" && b3[0].hint === "1 talked, 1 replied, 3 interviewed you, 2 HR" && b3.reduce((a, x) => a + x.rows.length, 0) === r3.length, b3.map((x) => [x.title, x.hint]));
const rec = (id: string, x: Partial<MeetingRec> = {}): MeetingRec => ({ id, at: INT, title: "", kind: "interview", sure: true, why: "", people: [], firm: "Evercore", ...x });
check("interviews with no interviewer saved are listed; a known one, a guess or one ahead isn't", withoutInterviewer({ a: rec("a"), b: rec(`ev:${INT}`), c: rec("c", { sure: false }), d: rec("d", { at: "2026-12-20T18:00:00Z" }) }, r3.map((e) => e.c), now).map((x) => x.id).join() === "a");

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
