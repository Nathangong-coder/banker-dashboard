/**
 * The two emails written on the go (/thank-you and /session-email; lib/thankYou.ts): session names cleaned to
 * "<Bank> Investment Banking Info Session", the info-session email = the owner's template word for word with their
 * note, the owner's subject, a chat thank-you that isn't the info-session email. Made-up people only.
 */
import { composeThankYou, recentSessions, metAt, sessionNameOf, whenWord } from "../src/lib/thankYou";
import { INFO_SESSION_SUBJECT_V1, INFO_SESSION_TEMPLATE } from "../src/lib/defaults";
import type { Contact, InfoSession } from "../src/lib/types";

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
};

// Session names: only the bank, whatever the calendar title says.
check("2028 SA + diversity + (note) stripped", sessionNameOf("Evercore 2028 SA Diversity Info Session (must go)", "Evercore") === "Evercore Investment Banking Info Session", sessionNameOf("Evercore 2028 SA Diversity Info Session (must go)", "Evercore"));
check("bare firm session", sessionNameOf("Houlihan Lokey Info Session", "Houlihan Lokey") === "Houlihan Lokey Investment Banking Info Session");
check("spelling fixed", sessionNameOf("Jeffries Summer Analyst Info Session", "Jeffries") === "Jefferies Investment Banking Info Session", sessionNameOf("Jeffries Summer Analyst Info Session", "Jeffries"));
check("a club keeps its title", sessionNameOf("Bruin Finance Society Banking Panel (Ackerman)", "Bruin Finance Society") === "Bruin Finance Society Banking Panel");

// The info-session email, from the owner's template (2026-12-24).
const me = { name: "Alex Kim", major: "Economics & Applied Mathematics", school: "UCLA" };
const now = new Date(2026, 11, 24, 21, 0);
const session = { title: "Evercore 2028 SA Info Session", start: new Date(2026, 11, 23, 17, 0).toISOString() };
const d = composeThankYou({ kind: "session", c: { name: "Priya Shah", bank: "Evercore" }, note: "how small deal teams give analysts more responsibility", me, templates: [], session, sessionName: sessionNameOf(session.title, "Evercore"), now });
check("subject = the owner's", d.subject === "Great Meeting You at Evercore Info Session!", d.subject);
check("opening line", d.body.includes("It was great meeting you at the Evercore Investment Banking Info Session yesterday."), d.body);
check("note in their sentence", d.body.includes("Thank you for sharing your experiences at Evercore, I especially liked your perspective on how small deal teams give analysts more responsibility!"), d.body);
check("no 2028 / SA in the email", !/2028|\bSA\b/.test(d.subject + d.body));
check("intro line", d.body.includes("My name is Alex Kim, and I'm an Economics & Applied Mathematics student at UCLA."), d.body);
check("ends Sincerely, Alex", d.body.trimEnd().endsWith("Sincerely,\nAlex"), d.body.slice(-40));
check("resume attached", d.resume);
const noNote = composeThankYou({ kind: "session", c: { name: "Priya Shah", bank: "Evercore" }, note: "", me, templates: [], session, sessionName: "Evercore Investment Banking Info Session", now });
check("no note: the line is dropped cleanly", noNote.body.includes("experiences at Evercore! All of you"), noNote.body);
const oldSaved = composeThankYou({ kind: "session", c: { name: "P S", bank: "Evercore" }, note: "", me, templates: [{ ...INFO_SESSION_TEMPLATE, subject: INFO_SESSION_SUBJECT_V1 }], session, sessionName: "x", now });
check("a saved copy on the first subject gets the owner's", oldSaved.subject === "Great Meeting You at Evercore Info Session!", oldSaved.subject);
const mine = composeThankYou({ kind: "session", c: { name: "P S", bank: "Evercore" }, note: "", me, templates: [{ ...INFO_SESSION_TEMPLATE, subject: "My own subject {{bank}}" }], session, sessionName: "x", now });
check("your own subject is kept", mine.subject === "My own subject Evercore", mine.subject);

// A chat thank-you is its own email.
const chat = composeThankYou({ kind: "chat", c: { name: "Marcus Chen", bank: "Evercore" }, note: "Evercore's small deal teams", me, templates: [], chatAt: new Date(2026, 11, 24, 15).toISOString(), now });
check("chat: not the info-session wording", !chat.body.includes("info session") && !chat.resume, chat.body);
check("chat: the note keeps its capital (a name)", chat.body.includes("hearing about Evercore's small deal teams."), chat.body);
check("chat: 'today'", chat.body.includes("speak with me today!"), chat.body);
const lower = composeThankYou({ kind: "chat", c: { name: "M C", bank: "X" }, note: "Their move into tech", me, templates: [], now });
check("chat: an ordinary first word is lowercased", lower.body.includes("hearing about their move into tech."), lower.body);
const ownChat = composeThankYou({ kind: "chat", c: { name: "M C", bank: "X" }, note: "", me, templates: [{ ...INFO_SESSION_TEMPLATE, id: "tpl_chat_thanks", subject: "Thanks {{first_name}}!", body: "Hi {{first_name}},\n\nMine.\n\nBest,\n{{my_first_name}}" }], now });
check("chat: your saved template wins", ownChat.subject === "Thanks M!" && ownChat.body.includes("Mine."), ownChat);

// Words and lists.
check("whenWord yesterday", whenWord(new Date(2026, 11, 23, 9).toISOString(), now) === "yesterday");
const s1 = { id: "a", start: new Date(2026, 11, 20).toISOString() } as InfoSession;
const s2 = { id: "b", start: new Date(2026, 10, 1).toISOString() } as InfoSession;
const s3 = { id: "c", start: new Date(2026, 11, 30).toISOString() } as InfoSession;
check("recent sessions: last 30 days, not future", JSON.stringify(recentSessions([s1, s2, s3], now.getTime()).map((s) => s.id)) === '["a"]');
const people = [{ id: "p", metAt: [{ sessionId: "a", at: "" }] }, { id: "q" }] as Contact[];
check("metAt", metAt(s1, people).map((c) => c.id).join() === "p");

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall quick email checks passed");
