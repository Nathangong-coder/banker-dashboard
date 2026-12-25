/**
 * The phone app (mobile/): sign-in redirect rules, the email it puts in Gmail (MIME + the resume as the website stores it)
 * and the thank-you text it writes. No network, no Gmail.
 *   npm run check:mobile
 */
import { gzipSync } from "node:zlib";
import { appRedirect, decodeResume, mime, validChallenge } from "../src/lib/server/mobile";
import { compose, inviteText, owedThanks, sessionName, whenWord } from "../mobile/src/lib/compose";
import type { Contact, InfoSession } from "../mobile/src/lib/types";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const has = (name: string, text: string, part: string) => eq(name, text.includes(part), true);

// 1. Where a sign-in may send its code.
eq("app scheme allowed", appRedirect("coverage://auth"), "coverage://auth");
eq("Expo Go allowed", appRedirect("exp://192.168.1.5:8081/--/auth"), "exp://192.168.1.5:8081/--/auth");
eq("a website refused", appRedirect("https://evil.example/auth"), null);
eq("javascript: refused", appRedirect("javascript://alert(1)"), null);
eq("query / fragment refused", appRedirect("coverage://auth?next=https://evil.example"), null);
eq("challenge = 64 hex", [validChallenge("a".repeat(64)), validChallenge("xyz"), validChallenge(null)], [true, false, false]);

// 2. The resume blob, gzipped or not (lib/sync.ts#encodeBlob).
const pdf = Buffer.from("%PDF-1.4 fake resume");
const head = Buffer.from(JSON.stringify({ name: "Jane Doe Resume.pdf", type: "application/pdf" }));
const len = Buffer.alloc(4);
len.writeUInt32BE(head.length);
const stored = Buffer.concat([len, head, pdf]);
for (const gz of [false, true]) {
  const f = decodeResume(gz ? gzipSync(stored) : stored, gz);
  eq(`resume decoded (gz ${gz})`, [f.name, f.type, f.data.toString()], ["Jane Doe Resume.pdf", "application/pdf", pdf.toString()]);
}

// 3. The email: plain + HTML parts, subject encoded, the resume attached.
const raw = mime({ to: "maya@example.com", subject: "Thank you – Moelis info session", body: "Hi Maya,\n\nThanks!\n\nSincerely,\nJane\n\nJane Doe\n*Economics*", attachment: { name: "Resume.pdf", type: "application/pdf", data: pdf } });
has("To header", raw, "To: maya@example.com");
has("subject is encoded", raw, `Subject: =?UTF-8?B?${Buffer.from("Thank you – Moelis info session").toString("base64")}?=`);
has("plain + html", raw, "multipart/alternative");
has("resume attached", raw, 'filename="Resume.pdf"');
const html = Buffer.from(raw.split('Content-Type: text/html; charset="UTF-8"')[1].split("\r\n\r\n")[1].split("--")[0].replace(/\r\n/g, ""), "base64").toString();
has("major in italics in the HTML", html, "<i>Economics</i>");
eq("no resume → no mixed part", mime({ to: "a@b.co", subject: "Hi", body: "Hello" }).includes("multipart/mixed"), false);

// 4. The thank-you text: your note, your signature, nothing invented.
const profile = { name: "Jane Doe", school: "State University", year: "2029", major: "Economics", phone: "555-010-0199", linkedin: "linkedin.com/in/janedoe", email: "jane@state.edu" };
const now = Date.parse("2026-12-24T20:00:00Z");
const session: InfoSession = { id: "s1", title: "Moelis Info Session", firm: "Moelis", start: new Date(now - 2 * 3_600_000).toISOString(), end: new Date(now - 3_600_000).toISOString(), allDay: false, source: "manual", people: [] };
const s = compose({ kind: "session", name: "Jordan Lee", email: "jordan@moelis.com", bank: "Moelis", note: "How small deal teams give analysts more responsibility.", profile, templates: [], session });
has("session: greeting", s.body, "Hi Jordan,");
has("session: your note, lowercased, no period", s.body, "Moelis, I especially liked your perspective on how small deal teams give analysts more responsibility!");
has("session: right article", s.body, "I'm an Economics student at State University");
eq("session: resume", s.resume, true);
eq("session: subject", s.subject, "Great Meeting You at Moelis Info Session!");
eq("session: name cleaned to the bank", sessionName({ ...session, title: "Moelis 2028 SA Diversity Info Session (must go)" }), "Moelis Investment Banking Info Session");
eq("session: a club keeps its title", sessionName({ ...session, title: "Women in Finance Club Info Session", firm: "Women in Finance Club" }), "Women in Finance Club Info Session");
eq("session: an old saved subject moves to the new one", compose({ kind: "session", name: "Jordan Lee", email: "j@m.com", bank: "Moelis", note: "", profile, templates: [{ id: "tpl_infosession", name: "x", subject: "Thank you – {{bank}} info session", body: "Hi {{first_name}}," }], session }).subject, "Great Meeting You at Moelis Info Session!");
eq("session: a name keeps its capital", compose({ kind: "session", name: "Jordan Lee", email: "j@m.com", bank: "Moelis", note: "Evercore's tech group", profile, templates: [], session }).body.includes("perspective on Evercore's tech group"), true);
const inv = inviteText({ myName: "Jane Doe", myPhone: "555-010-0199", theirName: "Rohan Desai", theirPhone: "415-555-0100", at: new Date(now) });
eq("invite: title", inv.title, "Jane <> Rohan Coffee Chat");
has("invite: description", inv.description, "Jane (555-010-0199) to call Rohan (415-555-0100) at ");
has("signature after the sign-off", s.body, "Sincerely,\nJane\n\nJane Doe\nState University Class of 2029\n*Economics*\n555-010-0199 | [LinkedIn](https://linkedin.com/in/janedoe) | jane@state.edu");
eq("no blank left", /\{\{|\[\[/.test(s.body), false);
const noNote = compose({ kind: "session", name: "Jordan Lee", email: "j@m.com", bank: "Moelis", note: "", profile, templates: [], session });
has("no note → no perspective clause", noNote.body, "experiences at Moelis! All of you");
const chat = compose({ kind: "chat", name: "Maya Okafor", email: "maya@gs.com", bank: "Goldman Sachs", note: "Her move from consulting into tech M&A", profile, templates: [], chatAt: new Date(Date.now() - 60_000).toISOString() });
has("chat: when", chat.body, "speak with me today!");
has("chat: your note", chat.body, "I especially enjoyed hearing about her move from consulting into tech M&A.");
eq("chat: no resume", chat.resume, false);
const saved = compose({ kind: "session", name: "Jordan Lee", email: "j@m.com", bank: "Moelis", note: "x", profile, templates: [{ id: "tpl_infosession", name: "mine", subject: "Great meeting you, {{first_name}}", body: "Hi {{first_name}},\n\nMy own words{{bank}}[[AI: whatever]].\n\nSincerely,\n{{my_first_name}}" }], session });
eq("your saved template wins", [saved.subject, saved.body.split("\n")[2]], ["Great meeting you, Jordan", "My own wordsMoelis, I especially liked your perspective on x."]);
eq("when words", [whenWord(new Date(now).toISOString(), now), whenWord(new Date(now - 86_400_000).toISOString(), now)], ["today", "yesterday"]);

// 5. Who's owed a thank-you.
const people: Contact[] = [
  { id: "a", name: "Talked, no email", bank: "X", call: { at: new Date(now - 86_400_000).toISOString() } },
  { id: "b", name: "Talked, thanked", bank: "X", call: { at: new Date(now - 86_400_000).toISOString() }, lastEmailedAt: new Date(now - 3_600_000).toISOString() },
  { id: "c", name: "Chat ahead", bank: "X", call: { at: new Date(now + 86_400_000).toISOString() } },
  { id: "d", name: "Long ago", bank: "X", call: { at: new Date(now - 30 * 86_400_000).toISOString() } },
];
eq("owed thank-yous", owedThanks(people, now).map((c) => c.id), ["a"]);

console.log(failed ? `\n${failed} failed` : "\nall mobile checks passed");
process.exit(failed ? 1 : 0);
