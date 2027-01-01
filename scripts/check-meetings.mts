/**
 * Chat / not chat: what each calendar event is (lib/meetingKind.ts), on made-up events in the shapes of the owner's real
 * ones (no real titles, names or addresses here: the repo is public). Usage: npm run check:meetings
 */
import { chatsIn, meetingsIn, callPatches, wrongCalls, type CalendarEvent } from "../src/lib/calendarDay";
import { meetingReader } from "../src/lib/meetingKind";
import { chatCount, chatRecords, chatsToCheck, isThankYouText } from "../src/lib/chatEvidence";
import { interviewLinks, interviewStep, mailToRead, meetingPatches, recordMeetings, screenAt, thankBy, unnamedThanks, verifyRows, type MeetingRec, type Meetings } from "../src/lib/meetings";
import { isInterviewThanks, readMeetingMail, saysInterview, type MeetingMail } from "../src/lib/meetingWords";
import { columnFor, guessColumn } from "../src/lib/processTracker";
import { filterReason } from "../src/lib/outreachBoard";
import { todoFor } from "../src/lib/thinkAbout";
import { todoItems } from "../src/lib/todoList";
import { nextAction } from "../src/lib/followups";
import { upkeepPatches } from "../src/lib/contactUpkeep";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` → ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
};
const person = (id: string, name: string, bank: string, email: string, more: Partial<Contact> = {}) => ({ id, name, firstName: name.split(" ")[0], bank, email, status: "replied", repliedAt: "2026-10-01T10:00:00Z", followUps: 0, history: [], ...more }) as unknown as Contact;
const maya = person("maya", "Maya Lindqvist", "Evercore", "maya.lindqvist@evercore.com", { aliases: ["mlindqvist@evercore.com"] });
const omar = person("omar", "Omar Reyes", "Lazard", "omar.reyes@lazard.com");
const ryan = person("ryan", "Ryan Tolland", "KeyBanc", "ryan.tolland@key.com");
const cold = person("cold", "James Whitby", "Houlihan Lokey", "jwhitby@hl.com", { status: "sent", repliedAt: undefined });
const noMail = person("nomail", "Priya Anand", "Moelis", "", {});
const contacts = [maya, omar, ryan, cold, noMail];
const many = (n: number, last: string[] = []) => [...Array.from({ length: n - last.length }, (_, i) => `student${i}@ucla.edu`), ...last];

let n = 0;
const ev = (title: string, attendees: string[] = [], more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: `e${n++}`, title, start: "2026-11-10T18:00:00Z", end: "2026-11-10T18:30:00Z", allDay: false, attendees, ...more });
type Want = "chat" | "interview" | "no";
const read = (e: CalendarEvent): { got: Want; ids: string[]; why?: string; firm?: string } => {
  const m = meetingsIn([e], contacts, "Nathan");
  const hit = m.chats[0] ?? m.interviews[0];
  return { got: m.chats.length ? "chat" : m.interviews.length ? "interview" : "no", ids: hit?.contactIds ?? (hit?.contactId ? [hit.contactId] : []), why: (hit ?? m.leftOut[0])?.why, firm: hit?.firm };
};

const CASES: [Want, string, string[], string[]?][] = [
  // Chats
  ["chat", "Nathan <> Maya Coffee Chat", ["maya.lindqvist@evercore.com"], ["maya"]],
  ["chat", "SA28 Recruiting | Nathan <> Maya", ["mlindqvist@evercore.com"], ["maya"]],
  ["chat", "Quick sync", ["omar.reyes@lazard.com"], ["omar"]],
  ["chat", "Nathan <> Evercore / Lazard", ["maya.lindqvist@evercore.com", "omar.reyes@lazard.com"], ["maya", "omar"]],
  ["chat", "Evercore Coffee Chats", ["maya.lindqvist@evercore.com"], ["maya"]],
  ["chat", "Mock interview with Maya", ["maya.lindqvist@evercore.com"], ["maya"]],
  ["chat", "Nathan <> Priya Coffee Chat", ["priya.anand@moelis.com"], ["nomail"]],
  ["chat", "Coffee Chat with Sam", ["sam.holt@moelis.com"], []],
  ["chat", "Call with Omar Reyes", [], ["omar"]],
  ["chat", "Nathan x Maya", [], ["maya"]],
  ["chat", "CVP Coffee Chat", [], []],
  // Interviews: never a chat, a thank-you is owed
  ["interview", "Interview with Evercore - Students & Graduates", ["maya.lindqvist@evercore.com", "schedule@ats.example.com"], ["maya"]],
  ["interview", "Nathan: First Round Interview (Lazard)", ["omar.reyes@lazard.com", "x.y@lazard.com"], ["omar"]],
  ["interview", "Nathan: 2nd Round Interview (Moelis)", [], []],
  ["interview", "San Francisco - 2028 First Round Interview with Dana Cole", [], []],
  ["interview", "Lazard Superday", ["dana@lazard.com"], []],
  // Not chats
  ["no", "PWP HIREVUE", []],
  ["no", "Consulting Club Final Interviews", many(5)],
  ["no", "Investing Club interview", []],
  ["no", "Chase Kim - club interview", []],
  ["no", "Mock Interview Nathan <> James", ["james@g.ucla.edu"]],
  ["no", "Real Estate Academy: Kickoff Event", many(65, ["maya.lindqvist@evercore.com"])],
  ["no", "Zoom Fireside Chat with Head of Real Estate", many(8, ["maya.lindqvist@evercore.com"])],
  ["no", "Lazard Analyst Q&A | UCLA", ["omar.reyes@lazard.com"]],
  ["no", "Moelis Virtual Discovery Series", []],
  ["no", "Evercore: Ask the Analysts", []],
  ["no", "2028 SA Intro to Evercore", []],
  ["no", "Evercore Info Session", ["maya.lindqvist@evercore.com"]],
  ["no", "Ryan - club website Meeting", []],
  ["no", "Email Maya Lindqvist (from yesterday)", []],
  ["no", "Call for eye doctor", []],
  ["no", "Recalculate budget", []],
  ["no", "Club General Meeting", []],
  ["no", "Startup Club Coffee Chats", []],
  ["no", "Volunteer Day (meet up at 8:00)", []],
  ["no", "Nathan <> Leo Catch Up", ["leo@g.ucla.edu"]],
  ["no", "Coffee Chat", ["friend@gmail.com"]],
  ["no", "Coffee chat with Richard", []],
  ["no", "Startup Intro Call", ["founder@somestartup.io"]],
  ["no", "Market Research - James <> Nathan", []],
];
for (const [want, title, guests, ids] of CASES) {
  const r = read(ev(title, guests));
  check(`${want === "no" ? "not a chat" : want}: ${title} [${guests.length}]`, r.got === want && (!ids || ids.slice().sort().join() === r.ids.slice().sort().join()), r);
}
check("all-day is never a chat", read(ev("Nathan <> Maya Coffee Chat", ["maya.lindqvist@evercore.com"], { allDay: true })).got === "no");
check("a group event with only its title says why", meetingsIn([ev("Club Zoom Meeting", many(8))], contacts, "Nathan").leftOut[0]?.why === "8 or more other guests: a group event");

// An invite you sent stays theirs whatever the title; a marked "Not them" never comes back.
const invited = { ...maya, call: { at: "2026-11-10T18:00:00Z", eventId: "own", link: "", invited: true } } as Contact;
check("your own invite is a chat with them", chatsIn([ev("Talk recruiting", ["maya.lindqvist@evercore.com"], { id: "own" })], [invited], "Nathan")[0]?.contactId === "maya");
check("“Not them” stays off", !chatsIn([ev("Nathan <> Maya", [], { id: "nt" })], [{ ...maya, notEvents: ["nt"] } as Contact], "Nathan").length);

// An interview an earlier sync recorded as a call comes off, and isn't written again.
const iv = ev("Nathan: First Round Interview (Lazard)", ["omar.reyes@lazard.com"], { id: "iv" });
const had = { ...omar, status: "call_scheduled", call: { at: iv.start, eventId: "iv", link: "", invited: false } } as unknown as Contact;
const m = meetingsIn([iv], [had], "Nathan");
check("an interview recorded as a call comes off", wrongCalls([iv], m.chats, [had])[0]?.patch.status === "replied" && !callPatches(m.chats, [had]).length);

// The server's side: thank-you owed for a person at a firm, never for a recording or a club.
const srv = meetingReader({ people: [{ contactId: "omar", name: "Omar Reyes", bank: "Lazard", email: "omar.reyes@lazard.com" }], banks: ["Lazard"] });
check("server: interview with a banker owes a thank-you", srv({ title: "First Round Interview", attendees: ["omar.reyes@lazard.com"] }).thank === true);
check("server: HireVue owes nobody", srv({ title: "Lazard HireVue", attendees: [] }).thank === false);
check("server: club interview owes nobody", srv({ title: "Club final round interview", attendees: ["a@g.ucla.edu"] }).thank === false);

/* ---- What type of meeting (owner, 2026-12-24): title + who sent it + the emails that set it up ---- */

const H = 3_600_000;
const D = 24 * H;
const T = Date.parse("2026-11-10T18:00:00Z");
type Msg = { d: number; dir: "in" | "out"; subject: string; text: string };
const mailOf = (...threads: Msg[][]): MeetingMail => readMeetingMail(threads.map((t) => t.map((m) => ({ at: T + m.d * D, dir: m.dir, subject: m.subject, text: m.text }))), T);
const COLD: Msg[] = [
  { d: -12, dir: "out", subject: "Fellow Bruin Seeking to Connect", text: "Hi,\nI hope this email finds you well! If you happen to be available, I would love to have a call sometime." },
  { d: -8, dir: "in", subject: "Re: Fellow Bruin Seeking to Connect", text: "Happy to chat! First rounds are in January, so this is good timing. Does Tuesday work?\nBest,\nMaya" },
];
const THANKS_CHAT: Msg[] = [{ d: 0.1, dir: "out", subject: "Thanks for the Chat!", text: "Thank you for taking the time to chat with me today." }];
const THANKS_IV: Msg[] = [{ d: 0.05, dir: "out", subject: "Thank you", text: "Thank you for taking the time to interview me & chat about the group." }];
const TECHNICAL: Msg[] = [
  { d: -5, dir: "in", subject: "Lazard Palo Alto 2028 Summer Analyst - Technical Coffee Chat", text: "Dear Candidate,\nWe would like to schedule a 20-minute technical coffee chat with our team.\nBest,\nOmar" },
  { d: -4, dir: "out", subject: "Re: Lazard Palo Alto 2028 Summer Analyst - Technical Coffee Chat", text: "Wednesday works for me." },
];
const ROUND_ONE: Msg[] = [{ d: -6, dir: "in", subject: "Evercore next steps", text: "Hi,\nWe'd like to schedule a first round Zoom interview for our 2028 program.\nThanks,\nMaya" }];
const HR_CALL: Msg[] = [{ d: -4, dir: "in", subject: "KeyBanc introduction", text: "Hi,\nAre you free for a 15-minute call next week?\nRyan Tolland\nCampus Recruiting" }];

type Type = "chat" | "interview" | "screen" | "no";
interface TypeCase {
  want: Type;
  /** Should it be asked about? */
  ask?: boolean;
  name: string;
  title: string;
  guests: string[];
  organizer?: { email?: string; self?: boolean };
  about?: string;
  mail?: MeetingMail;
  round?: string;
}
const M = "maya.lindqvist@evercore.com";
const O = "omar.reyes@lazard.com";
const R = "ryan.tolland@key.com";
const TYPES: TypeCase[] = [
  { want: "chat", name: "you sent the invite", title: "Nathan <> Maya Coffee Chat", guests: [M], organizer: { self: true }, about: "Nathan (555-0100) to call Maya at 10 AM PT" },
  { want: "chat", name: "they sent it, from your cold email", title: "SA28 Recruiting | Nathan <> Maya", guests: [M], organizer: { email: M }, mail: mailOf(COLD, THANKS_CHAT) },
  { want: "chat", name: "“first rounds are in January” in their reply isn't an interview", title: "Quick call", guests: [M], organizer: { email: M }, mail: mailOf(COLD) },
  { want: "chat", name: "firm's tag in the title, no emails read", title: "EVR Coffee Chat | Nathan <> Maya", guests: [M], organizer: { email: M } },
  { want: "chat", name: "practice with a banker", title: "Mock interview with Maya", guests: [M], organizer: { email: M } },
  { want: "chat", name: "a calendly coffee chat", title: "Nathan and Omar: Coffee Chat", guests: [O], about: "Event Name: 20 Minute Meeting" },
  { want: "interview", round: "First round", name: "the title names the round", title: "Nathan: First Round Interview (Evercore)", guests: [M], organizer: { email: M }, mail: mailOf(ROUND_ONE) },
  { want: "interview", round: "First round", name: "neutral title, their email says first round", title: "Nathan / Maya", guests: [M], organizer: { email: M }, mail: mailOf(ROUND_ONE) },
  { want: "interview", name: "looks like a chat, email says “technical coffee chat”", title: "Nathan <> Omar | Lazard Tech IBK", guests: [O], organizer: { email: O }, about: "Looking forward to speaking!", mail: mailOf(TECHNICAL) },
  { want: "interview", name: "the same, after you thanked them for the interview", title: "Nathan <> Omar | Lazard Tech IBK", guests: [O], organizer: { email: O }, mail: mailOf(TECHNICAL, THANKS_IV) },
  { want: "interview", round: "Superday", name: "superday", title: "Lazard Superday", guests: [O] },
  { want: "interview", round: "Second round", name: "no guests at all", title: "Nathan: 2nd Round Interview (Moelis)", guests: [] },
  { want: "interview", round: "First round", name: "only the invite's description says it", title: "Nathan and Maya", guests: [M], organizer: { email: M }, about: "Event Name: First Round Interview" },
  { want: "interview", round: "First round", name: "a hiring system set it up", title: "First-round interview with Evercore", guests: ["schedule@evercore.greenhouse.io"], organizer: { email: "schedule@evercore.greenhouse.io" } },
  { want: "screen", name: "phone screen by its title", title: "Phone screen with Omar Reyes", guests: [O], organizer: { email: O } },
  { want: "screen", name: "recruiter call by its title", title: "Recruiter call: Lazard", guests: ["hr@lazard.com"], organizer: { email: "hr@lazard.com" } },
  { want: "screen", ask: true, name: "“interview”, no round, with a recruiter", title: "Interview with KeyBanc - Students & Graduates", guests: ["schedule@key.greenhouse.io", R], mail: mailOf(HR_CALL) },
  { want: "chat", ask: true, name: "a campus recruiter's “coffee chat”", title: "KeyBanc On-Campus Coffee Chat", guests: [R], organizer: { email: R }, mail: mailOf(HR_CALL) },
  { want: "interview", ask: true, name: "“interview” with no round named", title: "Lazard interview", guests: [O], organizer: { email: O } },
  { want: "no", name: "a club interview", title: "Investing Club interview", guests: ["a@g.ucla.edu"] },
  { want: "no", name: "a recorded interview", title: "Lazard HireVue", guests: [] },
  { want: "no", name: "good luck with your interviews", title: "Dinner", guests: ["friend@gmail.com"], about: "Good luck with your interviews!" },
];
const typeOf = (x: TypeCase, i: number) => {
  const e = ev(x.title, x.guests, { id: `t${i}`, organizer: x.organizer, about: x.about });
  const m = meetingsIn([e], contacts, "Nathan", { mails: { [e.id]: x.mail } });
  const hit = m.chats[0] ?? m.interviews[0];
  const got: Type = m.chats.length ? "chat" : m.interviews.length ? (hit.kind === "screen" ? "screen" : "interview") : "no";
  return { got, sure: hit ? hit.sure !== false : true, round: hit?.round, why: hit?.why, signs: hit?.signs };
};
let right = 0;
let sureWrong = 0;
let asked = 0;
TYPES.forEach((x, i) => {
  const r = typeOf(x, i);
  if (r.got === x.want) right++;
  else if (r.sure) sureWrong++;
  if (!r.sure) asked++;
  check(`${x.want}${x.ask ? " (asks)" : ""}: ${x.name}`, r.got === x.want && r.sure === !x.ask && (!x.round || r.round === x.round), r);
});

// Words
check("“an informational interview” isn't one", !saysInterview("Would you be open to an informational interview?", true));
check("“good luck with your interview” isn't one", !saysInterview("Good luck with your interview tomorrow!", true));
check("their email about interview prep isn't one", !saysInterview("Happy to help with interview prep any time.", true));
check("“thanks for the interview” is told from a chat", isInterviewThanks("Thanks again for speaking with me.", "Thanks for the Interview!") && !isInterviewThanks("Thank you for the advice on the interview process and for chatting with me."));
check("a chat's thank-you still counts", isThankYouText("Thank you for taking the time to chat with me today."));

/* ---- What it changes: chat count, thank-yous, Process, Outreach ---- */

const NOW = T + 5 * D;
const apply = (recs: Meetings, cs: Contact[]) => {
  const p = new Map(meetingPatches(recs, cs, { now: NOW, from: T - 30 * D }).map((x) => [x.id, x.patch]));
  return cs.map((c) => ({ ...c, ...(p.get(c.id) ?? {}) }) as Contact);
};
const window = { from: T - 30 * D, to: T + 30 * D, myFirstName: "Nathan" };
const first = ev("Nathan: First Round Interview (Lazard)", [O], { id: "r1", organizer: { email: O } });
const thanks = (at: number, about?: "interview") => ({ at: new Date(at).toISOString(), source: "thanks" as const, ref: `t:${at}${about ?? ""}`, ...(about ? { about } : {}) });
// The old mistake: an interview kept as a calendar chat, confirmed by "Thanks for the chat!".
const wrong = { ...omar, status: "call_scheduled", call: { at: first.start, eventId: "r1", link: "", invited: false }, chatEvidence: [{ at: first.start, source: "calendar", ref: "r1" }, thanks(T + H)] } as unknown as Contact;
check("before: the interview was counted as a chat", chatCount(wrong, NOW) === 1);
const recs1 = recordMeetings({ events: [first], contacts: [wrong], ...window });
const [fixed] = apply(recs1, [wrong]);
check("an interview comes off the chat count, its thank-you with it", chatCount(fixed, NOW) === 0 && !chatsToCheck(fixed, NOW).length && fixed.interviews?.[0].round === "First round" && !fixed.call && fixed.status === "replied", chatRecords(fixed, NOW));
check("reading the same calendar again changes nothing", recordMeetings({ events: [first], contacts: [fixed], saved: recs1, ...window }) === recs1 && !meetingPatches(recs1, [fixed], { now: NOW, from: T - 30 * D }).length);

// The interviewer isn't on the invite: thanked the same day, at that firm. A coffee chat weeks earlier still counts.
const blank = ev("Nathan: 2nd Round Interview (Lazard)", [], { id: "r2" });
const chatBefore = ev("Nathan <> Omar Coffee Chat", [O], { id: "cc", start: "2026-10-20T18:00:00Z", end: "2026-10-20T18:30:00Z", organizer: { self: true } });
const interviewer = { ...omar, chatEvidence: [thanks(Date.parse(chatBefore.start) + H), thanks(T + 2 * H)] } as unknown as Contact;
{
  // You said who interviewed you (they weren't on the invite): still there after the calendar is read again.
  const named: Meetings = { ...recs1, [first.id]: { ...recs1[first.id], people: [...recs1[first.id].people, "named"], added: ["named"] } };
  const after = recordMeetings({ events: [first], contacts: [fixed], saved: named, ...window });
  check("an interviewer you named stays when the calendar is read again", after[first.id].people.includes("named") && after === named, after[first.id]);
}
const recs2 = recordMeetings({ events: [blank, chatBefore], contacts: [interviewer], ...window });
const [after] = apply(recs2, [interviewer]);
check("same person: one coffee chat, one interview, each its own type", chatCount(after, NOW) === 1 && after.interviews?.length === 1 && after.interviews[0].ref === "r2", { r: chatRecords(after, NOW), i: after.interviews });
check("a colleague you thanked two days later isn't pulled in", !interviewLinks(recs2, [{ ...omar, id: "o2", chatEvidence: [thanks(T + 2.2 * D)] } as unknown as Contact]).size);

// A thank-you for an interview with nothing on the calendar: asked about, never counted.
const orphan = { ...ryan, chatEvidence: [thanks(T, "interview")] } as unknown as Contact;
const recs3 = recordMeetings({ events: [], contacts: [orphan], ...window });
check("“thanks for the interview” with no event is asked about", chatCount(orphan, NOW) === 0 && verifyRows(recs3, apply(recs3, [orphan]), NOW)[0]?.guess === "interview");

// Unsure: not counted, asked once (two bankers on it = one question); your answer sticks.
const both = ev("Nathan <> Omar | Lazard Tech IBK", [O, "dana.cole@lazard.com"], { id: "u1", organizer: { email: O } });
const dana = person("dana", "Dana Cole", "Lazard", "dana.cole@lazard.com");
const asked1: Meetings = recordMeetings({ events: [both], contacts: [omar, dana], ...window, saved: { u1: { id: "u1", at: both.start, title: both.title, kind: "no", sure: true, why: "", people: [], mail: { v: 1, started: "you", says: { kind: "interview", quote: "technical call" } } } } });
const u = apply(asked1, [omar, dana]);
const rows = verifyRows(asked1, u, NOW);
check("a meeting with mixed signs is asked about, once", rows.length === 1 && rows[0].contactIds.length === 2 && chatCount(u[0], NOW) === 0, rows);
const said = (kind: MeetingRec["kind"]): Meetings => ({ u1: { ...asked1.u1, kind, by: "you", sure: true } });
const yes = apply(said("chat"), u);
check("“coffee chat” counts it for both people", yes.every((c) => chatCount(c, NOW) === 1) && !verifyRows(said("chat"), yes, NOW).length);
const no = apply(said("interview"), yes);
check("changed to “interview”: comes off the count again", no.every((c) => chatCount(c, NOW) === 0 && c.interviews?.length === 1));
check("your answer survives the next calendar read", recordMeetings({ events: [both], contacts: no, saved: said("screen"), ...window }).u1.kind === "screen");
check("your answer survives the event being deleted", !!recordMeetings({ events: [], contacts: no, saved: said("chat"), ...window }).u1);

// Process + Outreach
const lazard = { key: "lazard", applied: [], allContacts: [omar] };
const cyc = { cycle: 2028, target: 2028 };
check("an interview puts the bank at First round", guessColumn(lazard, [], cyc, recs1) === "first");
check("an unsure one doesn't", guessColumn(lazard, [], cyc, { x: { ...recs1.r1, sure: false } }) !== "first" && guessColumn(lazard, [], cyc, asked1) !== "first");
check("a superday puts it at Superday", interviewStep({ x: { ...recs1.r1, round: "Superday" } }, "lazard", cyc) === "superday");
check("another summer's interview stays off this board", interviewStep({ x: { ...recs1.r1, summer: 2027 } }, "lazard", cyc) === undefined && interviewStep({ x: { ...recs1.r1, summer: 2027 } }, "lazard", { cycle: 2027, target: 2028 }) === "first");
check("your own placement still wins", columnFor(lazard, { processAt: { lazard: "offer" }, meetings: recs1 }, [], cyc).id === "offer");
check("a rejection beats an old interview", guessColumn(lazard, [{ company: "Lazard", status: "rejected", role: "2028 Summer Analyst", summer: 2028 } as never], cyc, recs1) === "closed");
const screen: Meetings = { s: { ...recs1.r1, id: "s", kind: "screen", round: undefined } };
check("an HR screener doesn't move the bank, but eases it off Outreach", interviewStep(screen, "lazard", cyc) === undefined && filterReason({ key: "lazard", column: "networking", screenAt: screenAt(screen, "lazard") }, [], undefined, NOW) === "screen");
check("first round still hides it from Outreach", filterReason({ key: "lazard", column: "first" }, [], undefined, NOW) === "running");

// Thank-you within 2 hours
const justEnded = Date.parse(first.end) + 10 * 60_000;
const t1 = todoFor(fixedAt(justEnded), justEnded);
function fixedAt(now: number) {
  const c = { ...omar, lastEmailedAt: "2026-11-05T10:00:00Z", sentAt: "2026-10-01T10:00:00Z" } as Contact;
  const p = meetingPatches(recs1, [c], { now });
  return { ...c, ...p[0]?.patch } as Contact;
}
check("interview thank-you is due 2 hours after it ends", t1?.kind === "thank" && t1.interview === true && t1.due === new Date(Date.parse(first.end) + 2 * H).toISOString(), t1);
check("it's on the to-do list right away, not once it's late", todoItems([fixedAt(justEnded)], {}, DEFAULT_SETTINGS.followUp, undefined, justEnded, undefined, recs1).some((i) => i.kind === "thank" && i.timed));
check("no interviewer on the invite: still asked to thank someone", unnamedThanks(recs2, [person("x", "Ann Poe", "Lazard", "ann.poe@lazard.com")], Date.parse(blank.end) + H)[0]?.id === "r2" && thankBy(recs2.r2) === new Date(Date.parse(blank.end) + 2 * H).toISOString());
const hr = person("hr", "Lena Holt", "Lazard", "lena.holt@lazard.com", { position: "Vice President, Human Resources" });
const hrEv = ev("2028 First Round Interview with Lena Holt", ["lena.holt@lazard.com"], { id: "hr1" });
const hrRecs = recordMeetings({ events: [hrEv], contacts: [hr], ...window });
check("HR who only set up a first round isn't owed the thank-you", hrRecs.hr1.kind === "interview" && apply(hrRecs, [hr])[0].interviews?.[0].scheduler === true && todoFor(apply(hrRecs, [hr])[0], justEnded)?.kind !== "thank");

const offset = { ...first, start: "2026-11-10T10:00:00-08:00", end: "2026-11-10T10:30:00-08:00" };
const morning = { ...omar, lastEmailedAt: "2026-11-10T15:00:00Z", sentAt: "2026-10-01T10:00:00Z" } as Contact;
const [m0] = meetingPatches(recordMeetings({ events: [offset], contacts: [morning], ...window }), [morning], { now: justEnded });
check("an email that morning isn't the thank-you (Google's times have an offset)", todoFor({ ...morning, ...m0.patch } as Contact, justEnded)?.kind === "thank");
const thanked = { ...fixedAt(justEnded), lastEmailedAt: new Date(justEnded).toISOString(), status: "sent" } as Contact;
const LATER = justEnded + 12 * D;
check("once thanked, an interviewer gets no nudge, cold follow-up or move-on", todoFor(thanked, LATER) === null && nextAction(thanked, DEFAULT_SETTINGS.followUp, undefined, new Date(LATER)).kind === "none" && !upkeepPatches([{ ...thanked, followUps: 2 }], DEFAULT_SETTINGS.followUp, {}, new Date(LATER)).some((x) => x.patch.status === "ignored"));

// Emails are read once per meeting, once more after it's over, and never for one you answered.
check("which meetings' emails to read", mailToRead([first, blank], {}, NOW).map((x) => x.id).join() === "r1" && !mailToRead([first], { r1: { ...recs1.r1, by: "you" } }, NOW).length && !mailToRead([first], { r1: { ...recs1.r1, mail: { v: 1 }, mailAt: new Date(NOW).toISOString() } }, NOW).length && mailToRead([first], { r1: { ...recs1.r1, mail: { v: 1 }, mailAt: new Date(T - D).toISOString() } }, NOW).length === 1);

const all = CASES.length + TYPES.length;
console.log(`\n${CASES.length} titles and ${TYPES.length} meetings with their emails (${all}). Of the ${TYPES.length}: ${right} right type, ${asked} asked about, ${sureWrong} wrong without asking.`);
console.log(failed ? `\n${failed} failed` : "\nall meeting checks passed");
process.exit(failed ? 1 : 0);
