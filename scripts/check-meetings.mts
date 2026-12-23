/**
 * Chat / not chat: what each calendar event is (lib/meetingKind.ts), on made-up events in the shapes of the owner's real
 * ones (no real titles, names or addresses here: the repo is public). Usage: npm run check:meetings
 */
import { chatsIn, meetingsIn, callPatches, wrongCalls, type CalendarEvent } from "../src/lib/calendarDay";
import { meetingReader } from "../src/lib/meetingKind";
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

console.log(failed ? `\n${failed} failed` : "\nall meeting checks passed");
process.exit(failed ? 1 : 0);
