/**
 * The daily digest email (src/lib/digestEmail.ts): what's in it, where each name goes, and the message Gmail gets.
 * Made-up people; no browser, no network. The server path (timer, once a day, retry) is `npm run check:digestemail:live`.
 *   npm run check:digestemail
 */
import { buildDigestEmail, digestMailFor, minutesOf } from "../src/lib/digestEmail";
import { LABELS, type DigestItem } from "../src/lib/digestFormat";
import { mime } from "../src/lib/server/mobile";
import { SyncBody } from "../src/lib/serverSyncBody";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const app = "https://x.app";
const it = (contactId: string, name: string, label: string): DigestItem => ({ contactId, name, label });
const items = [
  it("f1", "Flo Dune", "Follow-up #1"),
  it("a1", "Joe Made (UBS), or one of 4 others", LABELS.askReferral),
  it("t1", "Maya <b>Lee</b>", LABELS.thankToday),
  it("cal:ev1", "Coffee with someone", LABELS.thankToday),
  it("r1", "Rex Hale", LABELS.replyOwed),
  it("rem:1", "Reach out to Jo", LABELS.reminder),
  it("o1", "Evercore (SF)", LABELS.fillOffices),
];
const day = "2027-01-01";
const mail = buildDigestEmail({ day, items, banks: { t1: "Citi", r1: "Lazard", a1: "UBS" }, app })!;

eq("times", [minutesOf("21:30"), minutesOf("9:05"), minutesOf("24:00"), minutesOf("")], [1290, 545, undefined, undefined]);
eq("off until you turn it on; a broken time = 9:30 PM", [digestMailFor({}), digestMailFor({ digestEmail: { on: false, at: "21:30" } }), digestMailFor({ digestEmail: { on: true, at: "x" } })], [null, null, { at: 1290 }]);
eq("subject: counts and the day", mail.subject, "5 to do, 1 follow-up (Fri, Jan 1)");
eq("nothing to do = no email", buildDigestEmail({ day, items: [], app, notes: ["old list"] }), null);
const pos = ["Maya", "Rex Hale", "Joe Made", "Reach out to Jo", "Flo Dune"].map((n) => mail.text.indexOf(n));
eq("order: thank-yous, replies, application emails, reminders, follow-ups", pos.every((p, i) => p >= 0 && (!i || p > pos[i - 1])), true);
eq(
  "each name opens the page that does it",
  ["/thank-you?id=t1", "/smart-reply?id=r1", "/application-emails?id=a1", "/person?id=f1", "/coverage", "/reminders#digest-email"].filter((p) => !mail.html.includes(`${app}${p}"`) || !mail.text.includes(`${app}${p}`)),
  [],
);
eq("a calendar event or a reminder never links to a person page", /id=(?:cal|rem)/.test(mail.html), false);
eq("names are escaped", [mail.html.includes("<b>Lee</b>"), mail.html.includes("&lt;b&gt;Lee")], [false, true]);
eq("the bank next to the name, once", [mail.text.includes("Rex Hale · Lazard"), mail.text.includes("Joe Made (UBS), or one of 4 others · UBS")], [true, false]);
const many = buildDigestEmail({ day, items: Array.from({ length: 23 }, (_, i) => it(`f${i}`, `Person ${i}`, "Follow-up #2")), app })!;
eq("long lists are cut, with a link to the rest", [many.subject, many.text.includes(`+13 more: ${app}/followups`)], ["23 follow-ups (Fri, Jan 1)", true]);

const raw = mime({ to: "alex.kim@example.edu", subject: mail.subject, body: "", alt: { text: mail.text, html: mail.html } });
const html = Buffer.from(raw.split(/Content-Type: text\/html[^\n]*/)[1].split(/\r?\n\r?\n/)[1].replace(/\s/g, ""), "base64").toString();
eq("the message: to you, both versions, the HTML as built", [/^To: alex\.kim@example\.edu$/m.test(raw.replace(/\r/g, "")), raw.includes("text/plain"), html === mail.html], [true, true, true]);

const body = { tz: "America/Los_Angeles", digests: {}, sends: [] };
eq("the sync takes it, refuses a bad time", [SyncBody.safeParse({ ...body, digestEmail: { at: 1290 } }).success, SyncBody.safeParse({ ...body, digestEmail: null }).success, SyncBody.safeParse({ ...body, digestEmail: { at: 5000 } }).success], [true, true, false]);

console.log(failed ? `\n${failed} failed` : "\nAll good.");
process.exit(failed ? 1 : 0);
