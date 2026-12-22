/**
 * The 9 PM text, without a browser, Google or WhatsApp: which nights it goes out, how far ahead it looks, thank-yous /
 * replies / check-ins for people who replied, follow-up #2 timed from follow-up #1, and calendar-event matching.
 *   npm run check:night
 */
import { LABELS, digestMessages, isTextDay, nextTextDay, nightMessages, type DigestItem } from "../src/lib/digestFormat";
import { bankHealth, healthColor } from "../src/lib/bankHealth";
import { bankWork } from "../src/lib/bankWork";
import { chatCount, chatRecords, chatsToCheck, isThankYouText, thanksEvidence, withEvidence } from "../src/lib/chatEvidence";
import { callPatches, chatsIn } from "../src/lib/calendarDay";
import { programKind, summerOf, targetSummer } from "../src/lib/programs";
import { appState } from "../src/lib/nightProgress";
import { isBankFirm } from "../src/lib/processTracker";
import { canonBank } from "../src/lib/banks";
import { nightPlan, relationshipItem } from "../src/lib/reminders";
import { laterDate, laterMentions, reminderRows, dueReminders, standing, todoFor, todoRows, referrers, isAckOnly, setWarmAlerts, warmAlertOn, type Triage } from "../src/lib/thinkAbout";
import { addressIsPerson } from "../src/lib/nameMatch";
import { buildLedger, otherPersonOnAddress } from "../src/lib/mailLedger";
import type { MailMsg } from "../src/lib/replyTracking";
import { earliestSend, nextAction } from "../src/lib/followups";
import { DEFAULT_SEND_WINDOW, planBatch, planSends, zonedDate } from "../src/lib/sendWindow";
import { matchEvent } from "../src/lib/calendarMatch";
import { latestIso } from "../src/lib/util";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { TEXT_PRESETS, pickBanks, type TextLayout } from "../src/lib/textLayout";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

// Text nights: every night (owner, 2026-11-21; it was Mon–Thu). Oct 19, 2026 is a Monday.
check("every night is a text night", ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"].every(isTextDay));
check("Monday night looks through Tuesday", nextTextDay("2026-10-19") === "2026-10-20", nextTextDay("2026-10-19"));
check("Thursday night looks through Friday", nextTextDay("2026-10-22") === "2026-10-23", nextTextDay("2026-10-22"));

const base: Contact = {
  id: "s:MS:28", name: "Michael Bender", firstName: "Michael", lastName: "Bender", bank: "Morgan Stanley", region: "NY", location: "NY",
  position: "Analyst", email: "michael.bender@morganstanley.com", linkedin: "", comment: "", status: "followed_up", source: "sheet", followUps: 1, history: [],
};
const local = (s: string) => new Date(s).toISOString();

// The reported bug: first email 10/1, follow-up #1 10/13 → follow-up #2 is due 10/20 (7 days after #1), not overdue since 10/8.
const fu = DEFAULT_SETTINGS.followUp;
const mb = { ...base, sentAt: local("2026-10-01T17:00:00"), lastTouchAt: local("2026-10-13T06:00:00") };
const a = nextAction(mb, fu);
check("follow-up #2 is timed from follow-up #1", a.label === "Follow-up #2" && a.due!.toISOString().slice(0, 10) === addDaysIso("2026-10-13T06:00:00", fu.nextAfterDays), `${a.label} ${a.due?.toISOString()}`);
// A re-import of a Contacted cell saved before the follow-up ("10/1/2026") must not move the last touch back.
check("re-import keeps the later last-touch date", latestIso(local("2026-10-01T00:00:00"), mb.lastTouchAt) === mb.lastTouchAt);

// People who replied.
const replied = { ...base, status: "replied" as const, sentAt: local("2026-10-01T17:00:00"), repliedAt: local("2026-10-03T10:00:00") };
const mon = "2026-10-19";
const horizon = new Date("2026-10-20T23:59:59.999");
const label = (c: Contact, day = mon, h = horizon) => relationshipItem(c, day, h)?.label ?? "(none)";
check("call today, not thanked → thank-you tonight", label({ ...replied, status: "call_scheduled", call: { at: local("2026-10-19T14:00:00"), eventId: "e", link: "", invited: true }, lastEmailedAt: local("2026-10-18T10:00:00") }) === LABELS.thankToday);
check("call today, emailed after → nothing / check-in later", label({ ...replied, status: "call_scheduled", call: { at: local("2026-10-19T14:00:00"), eventId: "e", link: "", invited: true }, lastEmailedAt: local("2026-10-19T20:00:00") }) === "(none)");
check("call 3 days ago, never thanked → thank-you owed", label({ ...replied, call: { at: local("2026-10-16T14:00:00"), eventId: "e", link: "", invited: true }, lastEmailedAt: local("2026-10-15T10:00:00") }) === LABELS.thankOwed);
check("logged chat today counts as a call", label({ ...replied, chats: [{ id: "x", at: local("2026-10-19T12:00:00") }], lastEmailedAt: local("2026-10-10T10:00:00") }) === LABELS.thankToday);
check("they wrote after your last email → reply owed", label({ ...replied, lastEmailedAt: local("2026-10-15T10:00:00"), lastHeardAt: local("2026-10-17T10:00:00") }) === LABELS.replyOwed);
// Replied, you answered, no chat yet: "went quiet" after 4 days (owner, 2026-11-21: Colin Bryant at DB); after a chat: check in at 7.
const chatted = { ...replied, chats: [{ id: "old", at: local("2026-10-05T12:00:00") }] };
check("after a chat, last email 9 days ago → check in", label({ ...chatted, lastEmailedAt: local("2026-10-10T10:00:00"), lastHeardAt: local("2026-10-09T10:00:00") }) === LABELS.checkIn);
check("after a chat, last email 6 days ago, due tomorrow → in tonight's text (not day of)", label({ ...chatted, lastEmailedAt: local("2026-10-13T10:00:00"), lastHeardAt: local("2026-10-12T10:00:00") }) === LABELS.checkIn);
check("after a chat, last email 4 days ago → not yet", label({ ...chatted, lastEmailedAt: local("2026-10-15T10:00:00"), lastHeardAt: local("2026-10-14T10:00:00") }) === "(none)");
check("no chat yet, last email 9 days ago → went quiet", label({ ...replied, lastEmailedAt: local("2026-10-10T10:00:00"), lastHeardAt: local("2026-10-09T10:00:00") }) === LABELS.quiet);
check("no chat yet, last email 3 days ago, due tomorrow → went quiet tonight", label({ ...replied, lastEmailedAt: local("2026-10-16T10:00:00"), lastHeardAt: local("2026-10-15T10:00:00") }) === LABELS.quiet);
check("last email 2 days ago → not yet", label({ ...replied, lastEmailedAt: local("2026-10-17T10:00:00"), lastHeardAt: local("2026-10-16T10:00:00") }) === "(none)");
check("referred → no more check-ins", label({ ...replied, lastEmailedAt: local("2026-10-01T10:00:00"), referral: { at: local("2026-10-05T10:00:00") } }) === "(none)");
check("marked done → nothing", label({ ...replied, status: "done", lastEmailedAt: local("2026-10-01T10:00:00") }) === "(none)");
check("call still ahead → nothing to chase", label({ ...replied, status: "call_scheduled", call: { at: local("2026-10-22T14:00:00"), eventId: "e", link: "", invited: true }, lastEmailedAt: local("2026-10-01T10:00:00") }) === "(none)");
check("cold outreach isn't a check-in", label({ ...base, status: "sent", sentAt: local("2026-10-01T10:00:00") }) === "(none)");

// Info sessions: people met tonight get a thank-you line until it's sent or queued.
const met = { ...base, status: "new" as const, followUps: 0, metAt: [{ sessionId: "ev1", at: local("2026-10-19T18:00:00") }] };
check("met at an info session today, nothing sent → info-session thank-you", label(met) === LABELS.infoSession, label(met));
check("info-session thank-you already queued → not listed", label({ ...met, status: "drafted", serverSend: { draftId: "d", step: 0, sendAt: local("2026-10-19T21:05:00"), queuedAt: local("2026-10-19T20:00:00") } }) === "(none)");

// Text layout: thank-yous first, the tracker reminder at the end.
const msgs = digestMessages(
  [
    { contactId: "1", name: "A", label: "Follow-up #1" },
    { contactId: "2", name: "B", label: LABELS.checkIn },
    { contactId: "3", name: "C", label: LABELS.thankToday },
  ],
  ["📝 Update the tracker"],
);
const text = msgs.join("\n");
check("sections: thank-you, check-in, follow-up, then extras", text.indexOf("Thank-you") < text.indexOf("Check in") && text.indexOf("Check in") < text.indexOf("Follow-up #1") && text.trim().endsWith("📝 Update the tracker"), text);

// Three messages (owner, 2026-11-21): big banks, to-do, outreach; each section capped with "+N more" and a link.
const many: DigestItem[] = [
  ...Array.from({ length: 25 }, (_, i) => ({ contactId: `f${i}`, name: `Follow ${i}`, label: "Follow-up #1" })),
  ...Array.from({ length: 20 }, (_, i) => ({ contactId: `k${i}`, name: `Check ${i}`, label: LABELS.checkIn })),
  ...Array.from({ length: 21 }, (_, i) => ({ contactId: `o${i}`, name: `Bank ${i}: SF 0/2`, label: LABELS.fillOffices })),
  { contactId: "r1", name: "Reply Person", email: "r@x.com", label: LABELS.replyOwed },
  { contactId: "t1", name: "Thank Person", label: LABELS.thankToday },
  { contactId: "p1", name: "Jane (GS) at 10:00 AM", label: LABELS.prepTomorrow },
];
const progress = {
  at: "2026-10-19T20:00:00Z",
  banks: [
    { bank: "Goldman Sachs", score: 100, column: "First round", chats: 3, emailed: 4, live: 1, app: "applied" as const, next: "Reply to Jane" },
    { bank: "Citi", score: null, chats: 0, emailed: 0, live: 0 },
    { bank: "Barclays", score: 15, chats: 0, emailed: 3, live: 0, app: "open" as const },
  ],
  tips: ["Nobody emailed yet at Citi: start there."],
  week: { emails: 6, replies: 2, chats: 1 },
};
const three = nightMessages({ items: many, progress, app: "https://x.app", todoExtra: ["📝 Update the tracker"], outreachExtra: ["Already scheduled before tomorrow night: 4"] });
check("three messages: big banks, to-do, outreach", three.length === 3 && three[0].startsWith("📊") && three[1].startsWith("✅") && three[2].startsWith("📬"), three.map((m) => m.slice(0, 12)).join(" | "));
check("big banks: colors, column, app, next step, tips", /🟢 Goldman Sachs \(First round\): 3 chats · applied → Reply to Jane/.test(three[0]) && /⚪ Citi: nobody emailed/.test(three[0]) && /🔴 Barclays/.test(three[0]) && /Do better/.test(three[0]), three[0]);
check("to-do holds thank-you, reply, check-in, prep; not follow-ups", /Thank-you/.test(three[1]) && /They wrote back/.test(three[1]) && /Check in/.test(three[1]) && /Calls tomorrow/.test(three[1]) && !/Follow-up #1/.test(three[1]), three[1]);
check("outreach holds follow-ups, then offices, ends with the scheduled line", /Follow-up #1\* \(25\)/.test(three[2]) && three[2].indexOf("Follow-up #1") < three[2].indexOf("Offices to fill") && three[2].trim().endsWith("Already scheduled before tomorrow night: 4"), three[2]);
check("sections capped at 8 with +N more", /\+17 more: https:\/\/x.app\/followups/.test(three[2]) && /\+12 more/.test(three[1]) && /\+13 more: https:\/\/x.app\/coverage/.test(three[2]), three[2]);
check("each message fits one WhatsApp send (≤1500)", three.every((m) => m.length <= 1500), three.map((m) => m.length).join(","));
check("nothing to say → no messages", nightMessages({ items: [], app: "x" }).length === 0);

// Bank health (Process tracker colors + the Big banks emoji).
const hb = (over: Partial<Contact>[]) => bankHealth(over.map((o, i) => ({ ...base, id: `h${i}`, status: "new" as const, sentAt: undefined, followUps: 0, ...o })));
check("nobody emailed → no score (white)", hb([{}]).score === null && healthColor(null).tone === "none");
check("emailed, no chat → 30 (neutral)", hb([{ status: "sent", sentAt: local("2026-10-01T10:00:00") }]).score === 30);
check("all moved on with no reply → red", (hb([{ status: "ignored", sentAt: local("2026-10-01T10:00:00") }]).score ?? 99) < 30);
check("two chats → green", (hb([{ status: "done", sentAt: local("2026-10-01T10:00:00"), chats: [{ id: "1", at: local("2026-10-05T10:00:00") }, { id: "2", at: local("2026-10-09T10:00:00") }] }]).score ?? 0) >= 60);
check("referral from a VP → 100", hb([{ status: "done", position: "Vice President", sentAt: local("2026-10-01T10:00:00"), referral: { at: local("2026-10-05T10:00:00") } }]).score === 100);
check("referral from an analyst → 88+", (hb([{ status: "done", position: "Analyst", sentAt: local("2026-10-01T10:00:00"), referral: { at: local("2026-10-05T10:00:00") } }]).score ?? 0) >= 88);

// Counting chats (owner, 2026-11-21): two chats at Bank of America, Eli Sanchez and Charles Kirby both calendar guests,
// both thanked in one email chain. It showed one chat.
{
  const eli = { ...base, id: "eli", name: "Eli Sanchez", bank: "Bank of America", email: "eli.sanchez@bofa.com", status: "replied" as const, repliedAt: local("2026-10-20T10:00:00") };
  const charles = { ...base, id: "charles", name: "Charles Kirby", bank: "Bank of America", email: "charles.kirby@bofa.com", status: "replied" as const, repliedAt: local("2026-10-21T10:00:00") };
  const cold = { ...base, id: "cold", name: "Pat Cold", bank: "Bank of America", email: "pat.cold@bofa.com", status: "sent" as const };
  const ev = { id: "ev1", title: "Nathan <> BofA", start: local("2026-10-28T15:00:00"), end: local("2026-10-28T15:30:00"), allDay: false, attendees: ["eli.sanchez@bofa.com", "charles.kirby@bofa.com"] };
  const chats = chatsIn([ev], [eli, charles, cold], "Nathan");
  check("an event with two bank guests is a chat with each", JSON.stringify(chats[0]?.contactIds?.slice().sort()) === JSON.stringify(["charles", "eli"]), chats);
  const patches = callPatches(chats, [eli, charles], Date.parse("2026-11-21T00:00:00Z"));
  check("both get the chat recorded", patches.length === 2 && patches.every((p) => p.patch.chatEvidence?.length === 1), patches);
  const withCal = [eli, charles].map((c) => ({ ...c, ...patches.find((p) => p.id === c.id)!.patch }));
  const sent = [
    { id: "m1", email: "eli.sanchez@bofa.com", at: Date.parse(local("2026-10-28T20:00:00")) },
    { id: "m2", email: "charles.kirby@bofa.com", at: Date.parse(local("2026-10-29T09:00:00")) },
    { id: "m3", email: "pat.cold@bofa.com", at: Date.parse(local("2026-10-29T09:00:00")) },
  ];
  const thanks = thanksEvidence(sent, [...withCal, cold]);
  check("thank-yous count for people who'd replied, never a cold email", thanks.map((t) => t.id).sort().join() === "charles,eli", thanks);
  const final = withCal.map((c) => ({ ...c, chatEvidence: withEvidence(c, thanks.find((t) => t.id === c.id)!.add) }));
  check("a thank-you the day after the call is the same chat (1 each)", final.every((c) => chatCount(c) === 1), final.map((c) => chatCount(c)));
  check("Bank of America: 2 chats", bankHealth(final).chats === 2, bankHealth(final));
  const thanksOnly = { ...eli, call: undefined, chatEvidence: [{ at: local("2026-11-10T10:00:00"), source: "thanks" as const, ref: "m9" }] };
  const NOW = Date.parse("2026-11-22T12:00:00Z");
  check("a thank-you with no calendar event or notes isn't counted: it's asked about", chatCount(thanksOnly, NOW) === 0 && chatsToCheck(thanksOnly, NOW).length === 1, chatRecords(thanksOnly, NOW));
  const yes = { ...thanksOnly, chatVerdicts: { [chatsToCheck(thanksOnly, NOW)[0].day]: "yes" as const } };
  check("…you say yes → counted", chatCount(yes, NOW) === 1 && chatsToCheck(yes, NOW).length === 0);
}

// Bank coverage's "What to do here" (owner, 2026-11-22): someone who replied, got your answer and went quiet is a
// nudge, never "Send a thank-you".
{
  const now = Date.now();
  const quietOne: Contact = { ...base, id: "q1", name: "Aisha Patel", firstName: "Aisha", bank: "Jefferies", email: "aisha@x.com", status: "replied", sentAt: new Date(now - 25 * 86_400_000).toISOString(), repliedAt: new Date(now - 22 * 86_400_000).toISOString(), lastHeardAt: new Date(now - 22 * 86_400_000).toISOString(), lastEmailedAt: new Date(now - 6 * 86_400_000).toISOString() };
  const w = bankWork({ name: "Jefferies", contacts: [quietOne], allContacts: [quietOne], banks: {}, followUp: DEFAULT_SETTINGS.followUp, now });
  check("went quiet → a nudge on the bank, not a thank-you", !w.todos.some((t) => t.kind === "thank") && w.todos.some((t) => t.kind === "check_in"), w.todos.map((t) => t.label));
}

// A chat set up outside email (owner, 2026-11-22: Rohan Desai at BMO wasn't on Warm follow-ups): no email reply ever,
// a calendar chat, your thank-you 10 days ago → a check-in, not nothing.
{
  const now = Date.now();
  const callAt = new Date(now - 11 * 86_400_000).toISOString();
  const rohan: Contact = { ...base, id: "rd", name: "Rohan Desai", bank: "BMO", email: "rohan.desai@bmo.com", status: "call_scheduled", sentAt: undefined, call: { at: callAt, eventId: "evR", link: "", invited: false }, chatEvidence: [{ at: callAt, source: "calendar", ref: "evR" }], lastEmailedAt: new Date(now - 10 * 86_400_000).toISOString() };
  const row = todoFor(rohan, now);
  check("chat with no email reply, thanked 10 days ago → check-in on Warm follow-ups", row?.kind === "check_in" && Date.parse(row.due) <= now, row && { kind: row.kind, due: row.due });
  check("…and Everyone explains it", standing(rohan, now).engaged && standing(rohan, now).listed, standing(rohan, now));
  check("status Done says why it's off the list", /Done/.test(standing({ ...rohan, status: "done" }, now).text));
}

// Warm reminders only for the people you pick (owner, 2026-12-16: "rohan desai, luke sommer are good; else is chill").
{
  const now = Date.now();
  const callAt = new Date(now - 11 * 86_400_000).toISOString();
  const warm: Contact = { ...base, id: "w1", name: "Other Person", bank: "BMO", email: "other.person@bmo.com", status: "call_scheduled", sentAt: undefined, call: { at: callAt, eventId: "evW", link: "", invited: false }, chatEvidence: [{ at: callAt, source: "calendar", ref: "evW" }], lastEmailedAt: new Date(now - 10 * 86_400_000).toISOString() };
  check("everyone (default): a warm to-do shows", !todoFor(warm, now)?.hidden);
  setWarmAlerts("picked");
  const quiet = todoFor(warm, now);
  check("only picked: someone not picked is quiet (kept on the page, off the text and To-do)", quiet?.hidden?.reason === "quiet", quiet?.hidden);
  check("…and the 9 PM text leaves them out", relationshipItem(warm, new Date(now).toLocaleDateString("en-CA"), new Date(now + 2 * 86_400_000)) === null);
  check("…someone you turned on (Rohan) still shows", !todoFor({ ...warm, warmAlert: "on" }, now)?.hidden && warmAlertOn({ warmAlert: "on" }));
  setWarmAlerts("everyone");
  check("everyone: someone you turned off is quiet", todoFor({ ...warm, warmAlert: "off" }, now)?.hidden?.reason === "quiet");
}

// Reconciling calendar + email (owner, 2026-11-22: "UBS with Joe Romagnoli is only 1 — idk how you found 3").
{
  const NOW = Date.parse("2026-11-22T12:00:00Z");
  const joe: Contact = { ...base, id: "joe", name: "Joe Romagnoli", bank: "UBS", email: "joe.romagnoli@ubs.com", status: "replied", repliedAt: local("2026-10-28T10:00:00") };
  const one = {
    ...joe,
    call: { at: local("2026-11-03T16:00:00"), eventId: "evB", link: "", invited: false },
    chatEvidence: [
      // Rescheduled: the first event and the real one, two days apart.
      { at: local("2026-11-01T16:00:00"), source: "calendar" as const, ref: "evA" },
      { at: local("2026-11-03T16:00:00"), source: "calendar" as const, ref: "evB" },
      // The thank-you, sent as a new email the same evening.
      { at: local("2026-11-03T20:00:00"), source: "thanks" as const, ref: "t:thread1" },
    ],
    // A sheet row whose Date cell was typed days later.
    chats: [{ id: "sheet:UBS:5", at: local("2026-11-08T00:00:00"), source: "spreadsheet" }],
  };
  check("rescheduled event + call + thank-you + sheet row = ONE chat, confirmed", chatCount(one, NOW) === 1 && chatRecords(one, NOW)[0].state === "confirmed", chatRecords(one, NOW));
  check("…and nothing to ask", chatsToCheck(one, NOW).length === 0);
  check("a logged 'email' or 'info session' entry isn't a chat", chatCount({ ...joe, chats: [{ id: "e", at: local("2026-11-02T10:00:00"), kind: "email" }, { id: "i", at: local("2026-11-05T10:00:00"), kind: "info_session" }] }, NOW) === 0);
  const calOnly = (at: string) => ({ ...joe, chatEvidence: [{ at: local(at), source: "calendar" as const, ref: "ev" }] });
  check("on the calendar in the last 3 days, no thank-you yet → likely (counted)", chatRecords(calOnly("2026-11-21T10:00:00"), NOW)[0].state === "likely" && chatCount(calOnly("2026-11-21T10:00:00"), NOW) === 1);
  check("on the calendar 2 weeks ago, no thank-you or notes → asked, not counted", chatRecords(calOnly("2026-11-05T10:00:00"), NOW)[0].state === "check" && chatCount(calOnly("2026-11-05T10:00:00"), NOW) === 0);
  const resolvedThanks = { ...calOnly("2026-11-05T10:00:00"), resolved: { at: local("2026-11-06T10:00:00"), note: "Already thanked" } };
  check("…your 'Already thanked' resolve is the thank-you → confirmed", chatRecords(resolvedThanks, NOW)[0].state === "confirmed");
  const no = { ...calOnly("2026-11-05T10:00:00"), chatVerdicts: { [chatRecords(calOnly("2026-11-05T10:00:00"), NOW)[0].day]: "no" as const } };
  check("you say no → never counted or asked again", chatCount(no, NOW) === 0 && chatsToCheck(no, NOW).length === 0);
  const two = { ...joe, chatEvidence: [{ at: local("2026-10-20T10:00:00"), source: "thanks" as const, ref: "t:a" }, { at: local("2026-10-22T10:00:00"), source: "thanks" as const, ref: "t:b" }] };
  check("two thank-you threads a few days apart with no meeting = one question, not two chats", chatRecords(two, NOW).length === 1);
  const sent = [
    { id: "m1", threadId: "th", email: "joe.romagnoli@ubs.com", at: Date.parse(local("2026-11-03T20:00:00")) },
    { id: "m2", threadId: "th", email: "joe.romagnoli@ubs.com", at: Date.parse(local("2026-11-12T09:00:00")) },
  ];
  const ev = thanksEvidence(sent, [joe]);
  check("one thank-you per thread ('Thanks again!' later in the chain is the same one)", ev[0]?.add.length === 1 && ev[0].add[0].ref === "t:th", ev);
  // The words: a thank-you for a chat, never an ask or the cold-email close.
  for (const t of [
    "Hi Joe, thank you so much for taking the time to chat with me today!",
    "Thanks again for the call yesterday, I really appreciated your advice.",
    "It was great speaking with you this afternoon.",
    "Thank you for speaking with me about UBS's tech group.",
  ])
    check(`thank-you: "${t.slice(0, 40)}…"`, isThankYouText(t));
  for (const t of [
    "Would you have time to chat sometime next week?",
    "Looking forward to our call on Thursday!",
    "Thank you for your time, and I look forward to hearing from you soon!",
    "Just following up on my previous email. Do you have time to talk?",
  ])
    check(`not a thank-you: "${t.slice(0, 40)}…"`, !isThankYouText(t));
}

// Summer Analyst vs insight programs (owner, 2026-11-21: JP Morgan showed Applied from an insight program).
{
  check("insight program", programKind({ role: "2027 Early Insight Program - Investment Banking" }) === "insight");
  check("sophomore program", programKind({ role: "Sophomore Summer Analyst Program 2027" }) === "insight");
  check("summer analyst", programKind({ role: "2028 Investment Banking Summer Analyst - New York" }) === "sa");
  check("your override wins", programKind({ role: "Early Insight", program: "sa" }) === "sa");
  check("summer from the title", summerOf({ role: "Summer Analyst 2028" }) === 2028 && summerOf({ role: "IB Summer Analyst '28" }) === 2028 && summerOf({ role: "Summer Analyst" }) === undefined);
  check("class of 2029 recruits for Summer 2028", targetSummer("2029-06-15") === 2028 && targetSummer(["", "Class of 2029"]) === 2028);
  const jobs = [
    { company: "JP Morgan", status: "submitted" as const, role: "Early Insight Program 2027" },
    { company: "Goldman Sachs", status: "submitted" as const, role: "2028 Summer Analyst" },
    { company: "Evercore", status: "submitted" as const, role: "Summer Analyst 2027" },
  ];
  const row = (name: string) => ({ key: canonBank(name), applied: [] });
  check("JPM insight program is not an application for Summer 2028", appState(row("JP Morgan"), jobs, { cycle: 2028, target: 2028 }) === undefined);
  check("…but it is on the Summer 2027 board", appState(row("JP Morgan"), jobs, { cycle: 2027, target: 2028 }) === "applied");
  check("GS 2028 summer analyst counts", appState(row("Goldman Sachs"), jobs, { cycle: 2028, target: 2028 }) === "applied");
  check("a 2027 summer analyst doesn't count for 2028", appState(row("Evercore"), jobs, { cycle: 2028, target: 2028 }) === undefined);
  check("RCLCO isn't a bank; Piper Sandler is", !isBankFirm({ key: canonBank("RCLCO") }, { added: [] }) && isBankFirm({ key: canonBank("Piper Sandler"), tier: "Middle Market" }, { added: [] }));
  check("…unless you say so", isBankFirm({ key: canonBank("RCLCO") }, { added: [], firmKind: { [canonBank("RCLCO")]: "bank" } }));
}

// Calendar matching.
const people = [
  { contactId: "1", name: "Elixa Kim", email: "elixa.kim@bank.com" },
  { contactId: "2", name: "Michael Bender", email: "michael.bender@morganstanley.com" },
  { contactId: "3", name: "Michael Chen", email: "mchen@x.com" },
];
const ev = (summary: string, attendees: string[] = [], description = "") => ({ summary, description, attendees });
check("attendee email", matchEvent(ev("Coffee chat", ["elixa.kim@bank.com"]), people)?.contactId === "1");
check("first name in the dashboard's invite title", matchEvent(ev("Nathan<>Elixa Coffee Chat"), people, { firstName: "Nathan" })?.contactId === "1");
check("full name in the title", matchEvent(ev("Call w/ Michael Bender (MS)"), people)?.contactId === "2");
check("ambiguous first name → no match", matchEvent(ev("Call with Michael"), people) === null);
check("unrelated event → no match", matchEvent(ev("Econ 101 midterm"), people) === null);

// Scheduling. "Now" = Mon 10/19/2026 noon PT; window 9–11 AM their time, Tue–Thu.
const ET = "America/New_York";
const now = zonedDate(2026, 10, 19, 12, 0, "America/Los_Angeles");
const etDay = (d?: Date) => d?.toLocaleDateString("en-US", { timeZone: ET, weekday: "short", month: "numeric", day: "numeric" }) ?? "(none)";
// Will Yi (Evercore NY): first 10/7, follow-up #1 Thu 10/15 9:20 AM ET → #2 at least 6 days later (Wed 10/21 at the
// earliest; the planner picks 6, 7 or 8 days at random, owner 2026-10-20), never Tue 10/20.
const will = { ...base, id: "will", name: "Will Yi", bank: "Evercore", sentAt: "2026-10-07T14:29:00Z", lastTouchAt: "2026-10-15T13:20:00Z", followUps: 1 };
const nb = (c: Contact) => earliestSend(c, fu, c.followUps + 1);
const willAt = planSends([will], DEFAULT_SEND_WINDOW, { now, jitter: () => 0, notBefore: nb }).get("will");
check("Will Yi's follow-up #2 waits at least 6 days (Wed at the earliest, not Tue)", etDay(willAt) === "Wed, 10/21", etDay(willAt));
const willNoSpacing = planSends([will], DEFAULT_SEND_WINDOW, { now, jitter: () => 0 }).get("will");
check("(without the spacing it was Tue, the reported bug)", etDay(willNoSpacing) === "Tue, 10/20", etDay(willNoSpacing));
// Gmail's lastEmailedAt wins over a stale lastTouchAt.
const stale = { ...will, lastTouchAt: will.sentAt, lastEmailedAt: "2026-10-15T13:20:00Z" };
check("spacing uses Gmail's last-emailed date even if lastTouchAt went stale", etDay(nb(stale)) === "Wed, 10/21", etDay(nb(stale)));
// A picked day that's too soon is flagged in the batch preview.
const pick = planBatch([will], { day: { mode: "date", date: "2026-10-20" }, time: { mode: "spread" }, basis: "recipient", gap: 4 }, DEFAULT_SEND_WINDOW, new Map(), now, nb).get("will");
check("picking Tue for Will warns 'too soon'", /too soon/.test(pick?.warn ?? ""), pick?.warn);
// Tara Goel (PJT NY): #2 due Tue 10/20 with 20 NY sends already queued Tue 9–11 AM ET: no cap any more, so still Tue.
const tara = { ...base, id: "tara", name: "Tara Goel", bank: "PJT Partners", sentAt: "2026-10-02T00:00:00Z", lastTouchAt: "2026-10-13T13:09:01Z", followUps: 1 };
const tueFull = Array.from({ length: 20 }, (_, i) => zonedDate(2026, 10, 20, 9, i * 6, ET));
const why = new Map<string, string>();
const taraAt = planSends([tara], DEFAULT_SEND_WINDOW, { now, jitter: () => 0, notBefore: nb, taken: tueFull, why }).get("tara");
check("Tara still goes Tue with 20 already queued (no cap), 3+ min from each", etDay(taraAt) === "Tue, 10/20" && tueFull.every((t) => Math.abs(t.getTime() - taraAt!.getTime()) >= 3 * 60_000), etDay(taraAt));
check("…and the reason says the gap", /Tue, 7 days after your last email/.test(why.get("tara") ?? ""), why.get("tara"));
const taraFree = planSends([tara], DEFAULT_SEND_WINDOW, { now, jitter: () => 0, notBefore: nb }).get("tara");
check("with room on Tue, Tara goes Tue (due that morning)", etDay(taraFree) === "Tue, 10/20", etDay(taraFree));

// Things to think about (owner, 2026-11-21).
const said = new Date("2026-11-03T10:00:00");
check("'reach out in January' (said in Nov) → Jan 5 next year", laterDate("Feel free to reach out in January.", said)?.due === "2027-01-05", laterDate("Feel free to reach out in January.", said));
check("'after the new year' → Jan 5", laterDate("Let's reconnect after the new year", said)?.due === "2027-01-05");
check("'mid-February' → Feb 15", laterDate("ping me mid-February", said)?.due === "2027-02-15");
check("'in a few weeks' → +3 weeks", laterDate("check back in a few weeks", said)?.due === "2026-11-24", laterDate("check back in a few weeks", said));
check("'after Thanksgiving' → the Monday after", laterDate("follow up after Thanksgiving", said)?.due === "2026-11-30", laterDate("follow up after Thanksgiving", said));
check("'next spring' → Mar 1", laterDate("touch base next spring", said)?.due === "2027-03-01");
check("'you may want…' is not May", laterMentions("You may want to reach out to our recruiter.", said).length === 0);
check("a month with no reach-out wording is ignored", laterMentions("I joined the team in January after two years at Lazard.", said).length === 0);
const busy = laterMentions("Our team is heads-down on a deal through December, so feel free to reach out in January and we can find 20 minutes.", said);
check("'busy through December, so reach out in January' → January, not December", busy.length === 1 && busy[0].due === "2027-01-05" && busy[0].phrase === "January", busy);
check("notes: 'told me to reach out in January' is found", laterMentions("Great chat. He told me to reach out in January once staffing settles.", said).length === 1);
const colin = { ...replied, id: "colin", name: "Colin Bryant", bank: "Deutsche Bank", email: "colin.bryant@db.com", lastHeardAt: "2026-11-10T15:00:00Z", lastEmailedAt: "2026-11-11T02:00:00Z" };
const nov16 = Date.parse("2026-11-16T12:00:00Z");
const q = todoFor(colin, nov16);
check("Colin Bryant (replied, you answered, no chat) → went quiet, nudge due", q?.kind === "quiet" && !q.chatted && Date.parse(q.due) <= nov16, q);
check("…a call ahead → not quiet", todoFor({ ...colin, call: { at: "2026-11-20T18:00:00Z", eventId: "e", link: "", invited: true } }, nov16) === null);
const owed = { ...colin, lastHeardAt: "2026-11-15T15:00:00Z", lastReply: { at: "2026-11-15T15:00:00Z", messageId: "m1", text: "Thanks Nathan, happy to chat. Reach out in January and we can find time.", needsReply: true } };
const ur = todoFor(owed, nov16);
check("they wrote after you → reply, with their message, 'last day'", ur?.kind === "reply" && ur.age === "day" && /happy to chat/.test(ur.text ?? "") && !ur.hidden, ur);
check("…done by hand settles the reply (a nudge comes later if they go quiet)", todoFor({ ...owed, handledAt: "2026-11-16T00:00:00Z" }, nov16)?.kind === "quiet");
check("filler only: 'Thanks Nathan, good luck!' / 'You're welcome. Best, Maya'", isAckOnly("Thanks Nathan, good luck!") && isAckOnly("You're welcome.\nBest,\nMaya") && !isAckOnly("Thanks Nathan, happy to chat. Reach out in January."));
check("…an older stored text isn't shown as this email", todoFor({ ...owed, lastReply: { ...owed.lastReply, at: "2026-11-01T00:00:00Z" } }, nov16)?.text === undefined);

// Accuracy pass 2 (owner, 2026-11-22).
check("Jess Zhang ≠ jacob.zhang@ (different first name in the mailbox)", !addressIsPerson({ name: "", email: "jacob.zhang@evercore.com" }, "Jess", "Zhang"));
check("Jess Zhang ≠ 'Jacob Zhang' <jzhang@> (display name wins)", !addressIsPerson({ name: "Jacob Zhang", email: "jzhang@evercore.com" }, "Jess", "Zhang"));
check("Jess Zhang = jessica.zhang@ / jzhang@ with no name", addressIsPerson({ name: "", email: "jessica.zhang@evercore.com" }, "Jess", "Zhang") && addressIsPerson({ name: "", email: "jzhang@evercore.com" }, "Jess", "Zhang"));
check("Isaiah De La Cruz = IDeLaCruz@, 'Zhu, Kevin' = Kevin Zhu, Mike = Michael", addressIsPerson({ name: "", email: "idelacruz@x.com" }, "Isaiah", "De La Cruz") && addressIsPerson({ name: "Zhu, Kevin", email: "kz@x.com" }, "Kevin", "Zhu") && addressIsPerson({ name: "Mike Smith", email: "ms@x.com" }, "Michael", "Smith"));
check("names Gmail shows on the address flag someone else", otherPersonOnAddress("Jess Zhang", "jacob.zhang@evercore.com", ["Jacob Zhang"]) === "Jacob Zhang" && otherPersonOnAddress("Kevin Zhu", "kevin.zhu@x.com", ["Zhu, Kevin"]) === undefined);
const me = "me@ucla.edu";
const A = (email: string, name = "") => ({ name, email });
const msg = (id: string, at: string, from: string, to: string[], subject: string, sent = false, thread = "t1"): MailMsg => ({ id, threadId: thread, at: Date.parse(at), labels: sent ? ["SENT"] : ["INBOX"], from: A(from), to: to.map((x) => A(x)), cc: [], bcc: [], subject, snippet: subject });
const ryanP = { contactId: "ryan", name: "Ryan Kowlowski", emails: ["ryan.k@bank.com"] };
const ryanMsgs = [
  msg("1", "2026-11-01T10:00:00Z", me, ["ryan.k@bank.com"], "UCLA Student Seeking to Connect", true),
  msg("2", "2026-11-02T10:00:00Z", "ryan.k@bank.com", [me], "Re: UCLA Student Seeking to Connect"),
  msg("3", "2026-11-03T09:00:00Z", "ryan.k@bank.com", [me], "Accepted: Coffee chat @ Tue", false, "t2"),
  msg("4", "2026-11-06T20:00:00Z", me, ["ryan.k@bank.com"], "Thank you!", true, "t3"),
  msg("5", "2026-11-07T10:00:00Z", "ryan.k@bank.com", ["club-list@ucla.edu"], "Firm recruiting event", false, "t4"),
];
const led = buildLedger(ryanP, ryanMsgs, [me]);
check("ledger: the calendar 'Accepted:' and a list email aren't replies", led.messages.filter((m) => m.dir === "in").map((m) => m.id).join() === "2", led.messages);
check("ledger: a thank-you in a new thread is your latest email (Ryan, Joe)", led.messages[led.messages.length - 1].id === "4" && led.messages[led.messages.length - 1].dir === "out");
const ryan = { ...replied, id: "ryan", name: "Ryan Kowlowski", email: "ryan.k@bank.com", lastHeardAt: "2026-11-07T10:00:00Z", lastEmailedAt: "2026-11-01T10:00:00Z", mail: { checkedAt: "2026-11-08T00:00:00Z", messages: led.messages } };
check("…so Ryan isn't 'they wrote back' (his newest real email is older than your thank-you)", todoFor(ryan, Date.parse("2026-11-08T12:00:00Z"))?.kind !== "reply", todoFor(ryan, Date.parse("2026-11-08T12:00:00Z")));
const sherrick = { ...owed, id: "sh", name: "Sherrick Murdock", resolved: { at: "2026-11-16T00:00:00Z", note: "Already thanked" } };
check("Resolve: off the list until they write again", todoFor(sherrick, nov16) === null && todoFor({ ...sherrick, lastHeardAt: "2026-11-17T00:00:00Z" }, Date.parse("2026-11-18T00:00:00Z"))?.kind === "reply");
const lev = { ...colin, id: "lev", name: "Lev Afonine" };
const referred = { ...base, id: "ref1", name: "Someone New", referredBy: { contactId: "lev", name: "Lev Afonine", at: "2026-11-05T00:00:00Z" } };
const levRow = todoRows([lev, referred], nov16).find((r) => r.c.id === "lev");
check("Lev Afonine already referred you → his nudge is filtered (rule), not deleted", levRow?.hidden?.reason === "referral_done", levRow);
check("…and not in the 9 PM text", relationshipItem(lev, "2026-11-16", new Date("2026-11-17T23:59:59"), referrers([lev, referred])) === null);
{
  // Warm follow-ups: your top 10 first (recruiting taste, owner 2026-12-13).
  const twoRows = todoRows([{ ...owed, id: "w1", bank: "Piper Sandler" }, { ...owed, id: "w2", bank: "Evercore", lastHeardAt: "2026-11-01T00:00:00Z" }], nov16);
  if (twoRows.length === 2) {
    const tail = twoRows[1].c;
    const t = { version: 1 as const, updatedAt: "", offices: [], firms: [{ key: canonBank(tail.bank), name: tail.bank, teams: [] }] };
    check("warm list: a top-10 bank's row comes first", todoRows([{ ...owed, id: "w1", bank: "Piper Sandler" }, { ...owed, id: "w2", bank: "Evercore", lastHeardAt: "2026-11-01T00:00:00Z" }], nov16, t)[0].c.id === tail.id);
  } else check("warm list has two rows to order", false, twoRows.length);
}
const tri = (t: Partial<Triage>) => ({ ...owed, lastReply: { ...owed.lastReply, text: "Thanks again Nathan, best of luck with recruiting." }, triage: { key: "reply:m1", at: "", needed: false, reason: "conversation_closed", why: "Wrapped up.", confidence: 0.9, ...t } });
check("AI: a sure 'conversation closed' is filtered out", todoFor(tri({}), nov16)?.hidden?.by === "ai" || todoFor(tri({}), nov16)?.hidden?.by === "rule", todoFor(tri({}), nov16));
const triQ = { ...tri({}), lastReply: { ...owed.lastReply, text: "Great chatting. Are you free Thursday at 2pm for a quick call?" } };
check("AI says closed but they asked for a time → stays listed (safeguard)", !todoFor(triQ, nov16)?.hidden);
const notSure = { ...tri({ confidence: 0.6 }), lastReply: { ...owed.lastReply, text: "Appreciate it, talk soon and keep me posted on how the process goes for you over the coming weeks." } };
check("AI not sure (0.6) → stays listed", !todoFor(notSure, nov16)?.hidden, todoFor(notSure, nov16));
check("'Keep it on my list' beats the AI and the rules", !todoFor(tri({ kept: true }), nov16)?.hidden);
check("a short 'thanks, good luck' reply is filtered by rule without AI", todoFor({ ...owed, lastReply: { ...owed.lastReply, text: "Thanks Nathan, good luck!" } }, nov16)?.hidden?.reason === "acknowledgement_only");
check("hidden items stay out of the 9 PM text too", relationshipItem(tri({}), "2026-11-16", new Date("2026-11-17T23:59:59")) === null);
const thankOwed = { ...colin, chats: [{ id: "c1", at: "2026-11-14T15:00:00Z" }], lastEmailedAt: "2026-11-10T00:00:00Z" };
check("a thank-you owed is listed on the page (same as the text)", todoFor(thankOwed, nov16)?.kind === "thank" && relationshipItem(thankOwed, "2026-11-16", new Date("2026-11-17T23:59:59")) !== null);
const rr = reminderRows([owed], {});
check("their 'reach out in January' becomes a found reminder for Jan 5", rr.length === 1 && rr[0].due === "2027-01-05" && rr[0].found && rr[0].contactId === "colin", rr);
const rrDone = reminderRows([owed], { [rr[0].id]: { id: rr[0].id, due: rr[0].due, note: rr[0].note, createdAt: "", done: "2026-11-16T00:00:00Z", source: "found" } });
check("…marking it done sticks", !!rrDone[0].done && dueReminders(rrDone, "2027-02-01").length === 0);
const manual = reminderRows([], { man_1: { id: "man_1", due: "2026-12-01", note: "Email Evercore SF", bank: "Evercore", createdAt: "", source: "manual" } });
check("a reminder you added is listed", manual.length === 1 && manual[0].note === "Email Evercore SF" && !manual[0].found);
const planR = nightPlan([], {}, fu, 40, manual);
check("…and goes in the 9 PM text the night before it's due", (planR["2026-11-30"]?.items ?? []).some((i) => i.label === LABELS.reminder && /Evercore: Email Evercore SF/.test(i.name)) || new Date() > new Date("2026-11-30"), planR["2026-11-30"]);

function addDaysIso(iso: string, n: number) {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ---- 9 PM text builder (owner, 2026-11-24): your own messages, blocks, presets ---- */
{
  const pb = (bank: string, score: number | null, tier: number, extra: Record<string, unknown> = {}) => ({ bank, score, chats: score && score >= 44 ? 2 : 0, emailed: 3, live: 1, tier, urgency: 50 - tier * 5, ...extra });
  const all = [pb("Goldman Sachs", 60, 0, { starred: true }), pb("Evercore", 25, 1), pb("Lazard", 35, 1), pb("Houlihan Lokey", null, 2), pb("Moelis", 70, 1, { app: "applied" })];
  const progress = { at: new Date().toISOString(), banks: all.slice(0, 2), all, tips: ["Reply within a day."], week: { emails: 5, replies: 2, chats: 1 } };
  const items: DigestItem[] = [
    { contactId: "a", name: "Jane Park", email: "jane@gs.com", label: LABELS.replyOwed },
    { contactId: "b", name: "Tom Li", email: "tom@ms.com", label: LABELS.checkIn },
    { contactId: "c", name: "Ann Wu", email: "ann@jef.com", label: "Follow-up #1" },
    { contactId: "d", name: "Evercore", label: LABELS.fillOffices },
  ];
  const base = { items, progress, app: "https://x.test", maxLen: 1400 };
  const std = nightMessages(base);
  check("no layout → today's text, unchanged", JSON.stringify(nightMessages({ ...base, layout: undefined })) === JSON.stringify(std));
  check("red banks only", pickBanks(all, { type: "banks", preset: "needs_help", colors: ["red"] }).map((b) => b.bank).join() === "Evercore", pickBanks(all, { type: "banks", preset: "needs_help", colors: ["red"] }).map((b) => b.bank));
  check("top tier by prestige, max 2", pickBanks(all, { type: "banks", preset: "top_tier", max: 2 }).map((b) => b.bank).join() === "Goldman Sachs,Evercore", pickBanks(all, { type: "banks", preset: "top_tier", max: 2 }).map((b) => b.bank));
  check("most urgent first", pickBanks(all, { type: "banks", preset: "urgent" })[0].bank === "Goldman Sachs");
  check("starred only", pickBanks(all, { type: "banks", preset: "starred" }).map((b) => b.bank).join() === "Goldman Sachs");
  check("going well = green", pickBanks(all, { type: "banks", preset: "going_well" }).every((b) => (b.score ?? 0) >= 44));
  for (const [id, p] of Object.entries(TEXT_PRESETS)) {
    if (!p.layout) continue;
    const m = nightMessages({ ...base, layout: p.layout });
    check(`preset "${p.label}" renders, no empty message`, m.length >= 1 && m.every((x) => x.trim().length > 0), { id, m });
  }
  const mustDo: TextLayout = { messages: [{ blocks: [{ type: "todo", preset: "must_do" }] }] };
  const md = nightMessages({ ...base, layout: mustDo }).join("\n");
  check("must-do: replies yes, check-ins no", md.includes("Jane Park") && !md.includes("Tom Li"), md);
  const namesOnly = nightMessages({ ...base, layout: { messages: [{ blocks: [{ type: "todo", preset: "names_only" }] }] } }).join("\n");
  check("names only: no emails", namesOnly.includes("Jane Park") && !namesOnly.includes("jane@gs.com"), namesOnly);
  const split = nightMessages({ ...base, layout: { messages: [{ blocks: [{ type: "banks", preset: "urgent" }] }, { blocks: [{ type: "cold", preset: "followups" }] }] } });
  check("two messages → two texts; cold follow-ups without offices", split.length === 2 && split[1].includes("Ann Wu") && !split[1].includes("Offices to fill"), split);
  check("an empty block is skipped, an empty message isn't sent", nightMessages({ ...base, items: [], layout: { messages: [{ blocks: [{ type: "todo", preset: "everything" }] }, { blocks: [{ type: "banks", preset: "starred" }] }] } }).length === 1);
  const warm = nightMessages({ ...base, progress: { ...progress, warm: [{ name: "Maya Okafor", bank: "Goldman Sachs", lastAt: new Date(Date.now() - 40 * 86_400_000).toISOString() }, { name: "Raj", bank: "Lazard", lastAt: new Date().toISOString() }] }, layout: { messages: [{ blocks: [{ type: "warm", preset: "not_heard", days: 30 }] }] } }).join("\n");
  check("warm: haven't heard from in 30+ days, by bank", warm.includes("Maya Okafor") && warm.includes("Goldman Sachs") && !warm.includes("Raj"), warm);
}

/* ---------------- Big banks = your top 10, in your order (recruiting taste, owner 2026-12-13) ---------------- */
{
  const { bigBanks } = await import("../src/lib/nightProgress");
  const row = (name: string, tier: string) => ({ key: canonBank(name), name, tier, bucket: "reached" }) as unknown as Parameters<typeof bigBanks>[0][number];
  const rows = [row("Goldman Sachs", "Bulge Bracket"), row("Evercore", "Elite Boutique"), row("Houlihan Lokey", "Middle Market"), row("Lazard", "Elite Boutique")];
  const taste = { version: 1 as const, updatedAt: "", offices: [], firms: [{ key: canonBank("Houlihan Lokey"), name: "Houlihan Lokey", teams: [] }, { key: canonBank("Goldman Sachs"), name: "Goldman Sachs", teams: [] }] };
  const names = bigBanks(rows, {}, taste).map((r) => r.name);
  check("Big banks = your top 10 in your order (a middle-market bank included)", JSON.stringify(names) === '["Houlihan Lokey","Goldman Sachs"]', names);
  check("no top 10 = bulge brackets + elite boutiques", bigBanks(rows, {}, null).length === 3);
}

{
  // The sync body carries your top 10 (kept on the server account for later notifications).
  const { SyncBody } = await import("../src/lib/serverSyncBody");
  const firm = (i: number) => ({ key: `bank ${i}`, name: `Bank ${i}`, teams: ["Tech"] });
  const body = (n: number) => ({ tz: "America/New_York", sends: [], taste: { firms: Array.from({ length: n }, (_, i) => firm(i)), offices: ["SF"] } });
  check("sync body accepts a top 10", SyncBody.safeParse(body(10)).success);
  check("sync body refuses 11", !SyncBody.safeParse(body(11)).success);
  check("…and a null taste (cleared)", SyncBody.safeParse({ ...body(0), taste: null }).success);
  check("sync body accepts an ntfy topic", SyncBody.safeParse({ ...body(0), ntfy: { server: "https://ntfy.sh", topic: "coverage-abcdefghijkl" } }).success);
  check("…refuses a topic ntfy wouldn't take", !SyncBody.safeParse({ ...body(0), ntfy: { server: "https://ntfy.sh", topic: "my topic" } }).success);
  check("…and null (ntfy off)", SyncBody.safeParse({ ...body(0), ntfy: null }).success);
  const bot = { token: `123456789:${"A".repeat(35)}`, chat: "42" };
  check("sync body: a Telegram bot, null, and not a half token", SyncBody.safeParse({ ...body(0), telegram: bot }).success && SyncBody.safeParse({ ...body(0), telegram: null }).success && !SyncBody.safeParse({ ...body(0), telegram: { token: "abc", chat: "42" } }).success);
}

{
  // CallMeBot echoes the whole text, then says "Message queued" (owner, 2026-12-17: only the first 160 chars were
  // checked, so every real send counted as failed and the next hour sent the first message again).
  const { callMeBotReply } = await import("../src/lib/callMeBot");
  const long = "📊 *Big banks*%0A" + "🟢 Bank of America (First round): 4 chats → Confirm an intro from William%0A".repeat(18);
  const ok = callMeBotReply(`<html><body><p>Message to: +14255550123</p><p>Text to send: ${long}</p><p><b>Message queued.</b> You will receive it in a few seconds.</p></body></html>`);
  check("a long echoed text, then Message queued = sent", ok.ok);
  check("…its note is the status, not the echo, and has no phone number", ok.words.startsWith("Message queued") && !/4255550123/.test(ok.words));
  const bad = callMeBotReply(`<p>Message to: +14255550123</p><p>Text to send: ${long}</p><p>APIKey is invalid. You need to get a new one.</p>`);
  check("an invalid key after the echo = failed", !bad.ok && /APIKey is invalid/.test(bad.words));
  check("a bare refusal = failed", !callMeBotReply("You have exceeded the limit of messages").ok);
}

// ntfy for the 9 PM text (owner, 2026-12-18: CallMeBot "You have 0 messages left… subscribe").
{
  const { channelsOf, plainForNtfy, ntfyTitle, sendEverywhere, channelNote, redact, ntfyFor } = await import("../src/lib/nightChannels");
  check("channels: ntfy first, then WhatsApp", JSON.stringify(channelsOf({ ntfy: {}, whatsapp: {} })) === '["ntfy","whatsapp"]');
  check("channels: none without either", channelsOf({}).length === 0);
  check("channels: Telegram before both", JSON.stringify(channelsOf({ telegram: {}, ntfy: {}, whatsapp: {} })) === '["telegram","ntfy","whatsapp"]');
  {
    // Telegram (owner, 2026-12-22: the CallMeBot limit). Made-up token.
    const { telegramFor, telegramHtml, chatFrom, telegramProblem, telegramCall } = await import("../src/lib/telegram");
    const token = `123456789:${"A".repeat(35)}`;
    const tg = { token, chat: "42" };
    check("telegram: token + chat → on; off when turned off or half set up", JSON.stringify(telegramFor({ keys: { telegramToken: ` ${token} `, telegramChat: "42" } })) === JSON.stringify(tg) && telegramFor({ keys: { telegramToken: token, telegramChat: "42" }, alerts: { telegramNight: false } }) === null && telegramFor({ keys: { telegramToken: token } }) === null && telegramFor({ keys: {} }) === null);
    const html = telegramHtml("📊 *Big banks*\n• AT&T <x>: _Due soon_, 2*3*4 a_b_c https://x.com/person?id=s_a_b");
    check("telegram: bold / italic only for our markers, the rest escaped", html === "📊 <b>Big banks</b>\n• AT&amp;T &lt;x&gt;: <i>Due soon</i>, 2*3*4 a_b_c https://x.com/person?id=s_a_b", html);
    check("telegram: the private chat you pressed Start in, never a group", chatFrom([{ message: { chat: { id: -5, type: "group" }, date: 9 } }, { message: { chat: { id: 42, type: "private" }, date: 5 } }]) === "42" && chatFrom([]) === undefined);
    check("telegram: errors say what to do", /BotFather/.test(telegramProblem(401)) && /press Start/.test(telegramProblem(400, "Bad Request: chat not found")) && /Restart/.test(telegramProblem(403, "Forbidden: bot was blocked by the user")));
    const real = globalThis.fetch;
    const calls: { url: string; body: { chat_id?: string; text?: string } }[] = [];
    globalThis.fetch = (async (u: string, i: RequestInit) => (calls.push({ url: u, body: JSON.parse(String(i.body)) }), new Response(JSON.stringify(calls.length === 1 ? { ok: true, result: {} } : { ok: false, description: "Unauthorized" }), { status: calls.length === 1 ? 200 : 401 }))) as typeof fetch;
    const { telegramSend } = await import("../src/lib/telegram");
    await telegramSend(tg, "*Hi*");
    const err = await telegramCall(token, "getMe").then(() => "", (e: Error) => e.message);
    globalThis.fetch = real;
    check("telegram: sent to your chat; a refusal throws without the token", calls[0].body.chat_id === "42" && calls[0].body.text === "<b>Hi</b>" && !!err && !err.includes("AAAA"), err);
  }
  check("channels: ntfy alone", JSON.stringify(channelsOf({ ntfy: {} })) === '["ntfy"]');
  const plain = plainForNtfy("📊 *Big banks*\n• *Follow-up #2* (3): Jane Doe\n2*3*4 stays\n_Due_ soon");
  check("ntfy text: *bold* / _italic_ markers come off, the words stay", plain === "📊 Big banks\n• Follow-up #2 (3): Jane Doe\n2*3*4 stays\nDue soon", plain);
  check("ntfy title = first line without markers", ntfyTitle("\n*Tonight* list\nmore") === "Tonight list", ntfyTitle("\n*Tonight* list\nmore"));
  check("errors lose the topic", !redact("403 forbidden for coverage-abc123xyz", ["coverage-abc123xyz"]).includes("abc123xyz"));

  // WhatsApp out of messages, ntfy fine: every message counts as sent; the note names both, never the text.
  type Ch = "telegram" | "ntfy" | "whatsapp";
  const tallies = new Map();
  const sentVia: string[] = [];
  let all = true;
  for (const msg of ["msg one", "msg two", "msg three"])
    all &&= await sendEverywhere(["ntfy", "whatsapp"], async (ch: Ch) => {
      if (ch === "whatsapp") throw new Error("CallMeBot: You have 0 messages left");
      sentVia.push(`${ch}:${msg}`);
    }, tallies, ["coverage-topic"]);
  check("ntfy ok + WhatsApp failing = all 3 messages sent", all && sentVia.length === 3, sentVia);
  const note = channelNote("2026-12-18", 3, [...tallies.values()]);
  check("note says ntfy sent and WhatsApp failed with CallMeBot's reason", /ntfy: sent/.test(note) && /WhatsApp: failed \(CallMeBot: You have 0 messages left\)/.test(note), note);
  check("note never has the message text", !/msg (one|two|three)/.test(note), note);
  let waTries = 0;
  const t2 = new Map();
  for (let r = 0; r < 2; r++) await sendEverywhere(["ntfy", "whatsapp"], async (ch: Ch) => { if (ch === "whatsapp") { waTries++; throw new Error("down"); } }, t2);
  check("a channel that failed isn't tried again for the next messages", waTries === 1, waTries);

  // Both down: not sent (the tick frees tonight and the part counter stays put).
  const t3 = new Map();
  const none = await sendEverywhere(["ntfy", "whatsapp"], async (ch: Ch) => { throw new Error(`${ch} down`); }, t3);
  check("both channels failing = not sent", !none);
  const n3 = channelNote("2026-12-18", 2, [...t3.values()]);
  check("…and the note names both failures", /ntfy: failed \(ntfy down\)/.test(n3) && /WhatsApp: failed \(whatsapp down\)/.test(n3), n3);

  // Partial: WhatsApp took message 1, then failed.
  const t4 = new Map();
  let k = 0;
  for (let r = 0; r < 2; r++) await sendEverywhere(["whatsapp"], async () => { if (k++ > 0) throw new Error("limit"); return "Message queued"; }, t4);
  const n4 = channelNote("2026-12-18", 2, [...t4.values()]);
  check("partial: '1 of 2, then failed'", /WhatsApp: 1 of 2, then failed \(limit\)/.test(n4), n4);

  {
    const keys = { ntfyTopic: "coverage-abcdefghijkl", ntfyServer: "https://ntfy.sh/" };
    check("sync body: a topic → { server, topic }", JSON.stringify(ntfyFor({ keys })) === '{"server":"https://ntfy.sh","topic":"coverage-abcdefghijkl"}', ntfyFor({ keys }));
    check("sync body: no topic → null", ntfyFor({ keys: { ntfyTopic: "" } }) === null);
    check("sync body: 9 PM text turned off for ntfy → null", ntfyFor({ keys, alerts: { ntfyNight: false } }) === null);
    check("sync body: a topic ntfy refuses (spaces) → null", ntfyFor({ keys: { ntfyTopic: "my topic" } }) === null);
    check("sync body: an http server → null", ntfyFor({ keys: { ntfyTopic: "coverage-x1y2z3", ntfyServer: "http://example.com" } }) === null);
  }
}

console.log(failed ? `\n${failed} failed` : "\nall night-text checks passed");
process.exit(failed ? 1 : 0);
