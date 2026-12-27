import { AUTO_REPLY, CALENDAR } from "./replyTracking";
import { firstNames, type Person } from "./replyIntro";
import type { ReplyDraft, ReplyRead } from "./smartReply";

/**
 * Reply alerts (owner, 2026-12-26: "often times you need to reply to bankers within 15 minutes. call me or text me
 * anytime a banker emails me… can it then send my availability"). The pure half: which emails count, who decides whether
 * one is about your availability, and what the alert says. The server half is lib/server/replyAlert.ts; both are covered
 * by `npm run check:replyalert`.
 *
 * Nothing is sent to a banker without you: a reply goes out when you press Send (on the page or by keypress on the
 * call), or, only if you turned it on, by itself some minutes after an alert reached you.
 */

/* ---------------- is it about when you're free? ---------------- */

export type About = "availability" | "other";
export type Judge = "rules" | "jev" | "ai";

export interface Decision {
  about: About;
  /** Everyone who was asked agrees (and at least Jev or an AI model was asked). Not sure = nothing can go out in one tap. */
  sure: boolean;
  /** Who was asked. */
  by: Judge[];
  /** One sentence for you. */
  why: string;
}

/** Jev's answer counts from this confidence up. */
export const JEV_SURE = 0.7;

export const ABOUT_QUESTION = {
  type: "choice" as const,
  instructions:
    "A student asked an investment banker for a networking call. STATE holds the banker's newest email (and the student's email before it). What does the banker's email need from the student next?",
  criteria: {
    availability: "Setting up, confirming, moving or cancelling a call or meeting now: they ask when the student is free, suggest or accept a day or time, or ask to reschedule.",
    other: "Anything else: a question about the student, advice, an introduction to someone, a resume request, get in touch in a later month, a no, or only thanks.",
  },
};

/** What the fixed rules say: a time to confirm or times to offer. */
export const rulesAbout = (r: Pick<ReplyRead, "kind">): About => (r.kind === "confirm" || r.kind === "offer" ? "availability" : "other");

/** Does the AI model still have to be asked? When Jev isn't there, isn't sure, or says otherwise than the rules. */
export const needsTieBreak = (rules: About, jev?: { about: About; confidence: number }) => !jev || jev.confidence < JEV_SURE || jev.about !== rules;

const SAYS: Record<About, string> = { availability: "about when you're free", other: "not about when you're free" };
const LIST = (j: Judge[]) => j.map((x) => (x === "jev" ? "Jev" : x === "ai" ? "the AI model" : "the fixed rules")).join(" and ");

/**
 * Two of three have to agree, and one of the two has to be Jev or a model. Otherwise it's "not sure": still flagged with
 * the likelier reading, but never ready to send.
 */
export function decideAbout(rules: About, jev?: { about: About; confidence: number }, ai?: { about: About }): Decision {
  const by: Judge[] = ["rules", ...(jev ? (["jev"] as const) : []), ...(ai ? (["ai"] as const) : [])];
  const votes: { who: Judge; about: About }[] = [
    { who: "rules", about: rules },
    ...(jev && jev.confidence >= JEV_SURE ? [{ who: "jev" as const, about: jev.about }] : []),
    ...(ai ? [{ who: "ai" as const, about: ai.about }] : []),
  ];
  if (votes.length === 1)
    return { about: rules, sure: false, by, why: by.length === 1 ? `Looks ${SAYS[rules]}, but only the fixed rules read it (no Jev or AI answer)` : `Looks ${SAYS[rules]}, but Jev wasn't sure` };
  const side = (a: About) => votes.filter((v) => v.about === a);
  const [yes, no] = [side("availability"), side("other")];
  if (yes.length === no.length) {
    // One against one: the reading by a model is the likelier one.
    const about = votes[votes.length - 1].about;
    return { about, sure: false, by, why: `Probably ${SAYS[about]}: ${LIST(side(about).map((v) => v.who))} says so, ${LIST(side(about === "other" ? "availability" : "other").map((v) => v.who))} ${votes[0].about === about ? "doesn't" : "don't"}` };
  }
  const won = yes.length > no.length ? yes : no;
  const about = won[0].about;
  return { about, sure: true, by, why: `${SAYS[about][0].toUpperCase()}${SAYS[about].slice(1)} (${LIST(won.map((v) => v.who))} agree)` };
}

/* ---------------- which emails count ---------------- */

export interface MailHead {
  subject: string;
  labels: string[];
  /** Header names in lower case. */
  headers: Record<string, string | undefined>;
  from: { name: string; email: string };
}

const ROBOT = /^(?:no-?reply|do-?not-?reply|notifications?|alerts?|calendar|mailer-daemon|postmaster|newsletters?|marketing|news|updates?|surveys?|events?|bounces?)\b|(?:^|[._+-])no-?reply(?:$|[._+-])/i;

/** Why an email never rings you, or null when it counts. */
export function skipReason(m: MailHead): string | null {
  if (m.labels.some((l) => ["DRAFT", "SPAM", "TRASH", "CHAT"].includes(l))) return "not a received email";
  if (m.labels.includes("SENT")) return "you sent it";
  const h = m.headers;
  if (h["list-unsubscribe"] || h["list-id"] || /bulk|list|junk/i.test(h["precedence"] ?? "")) return "a mailing list";
  if (/^auto-(?:replied|generated|notified)/i.test(h["auto-submitted"] ?? "") || h["x-autoreply"] || h["x-autorespond"] || AUTO_REPLY.test(m.subject.replace(/^(?:re|fwd?):\s*/i, ""))) return "an automatic reply";
  if (ROBOT.test(m.from.email.split("@")[0] ?? "")) return "an automatic address";
  if (/^(?:accepted|tentatively accepted|tentative)\b.*:/i.test(m.subject)) return "they accepted your invite";
  return null;
}
/** A calendar message (an invite, a new time, a no): it alerts you, but there's no reply to write. */
export const isCalendarMail = (subject: string) => CALENDAR.test(subject);

/* ---------------- your settings ---------------- */

export interface AlertConfig {
  on: boolean;
  /** Phone call, from Coverage's shared number or your own Twilio one. */
  call: boolean;
  /** Text messages from it too (US carriers block them until the number is registered). */
  sms: boolean;
  /** Pushover, as an emergency: repeats until you open it. */
  pushover: boolean;
  /** The channels your 9 PM text uses (Telegram, ntfy, WhatsApp). */
  texts: boolean;
  /** Your own quiet hours, whole hours in your zone (from 23 to 7): no call and no emergency then. null = any time. */
  quiet: { from: number; to: number } | null;
  /** Send a sure availability reply by itself this many minutes after an alert reached you. 0 = never. */
  autoAfter: number;
}
export const DEFAULT_ALERTS: AlertConfig = { on: false, call: true, sms: false, pushover: true, texts: true, quiet: null, autoAfter: 0 };
export const AUTO_CHOICES = [0, 5, 10, 15] as const;

export function inQuiet(q: AlertConfig["quiet"], hour: number): boolean {
  if (!q || q.from === q.to) return false;
  return q.from < q.to ? hour >= q.from && hour < q.to : hour >= q.from || hour < q.to;
}

/* ---------------- one email waiting on you ---------------- */

export type ReplyState = "waiting" | "sent" | "drafted" | "answered" | "dismissed";
export type StepName = "sent" | "noticed" | "read" | "decided" | "drafted" | "alerted" | "approved" | "delivered";
export type AlertChannel = "call" | "sms" | "pushover" | "telegram" | "ntfy" | "whatsapp";

export interface ReplyItem {
  id: string;
  /** Gmail's ids. */
  msgId: string;
  threadId: string;
  /** Message-ID header, for the reply's In-Reply-To. */
  inReplyTo?: string;
  subject: string;
  from: { name: string; email: string };
  cc: string[];
  /** The same people with their addresses, so a reply can go to them. */
  copied?: Person[];
  contactId?: string;
  bank: string;
  text: string;
  /** When they sent it / when Coverage saw it. */
  receivedAt: string;
  seenAt: string;
  about: About;
  sure: boolean;
  why: string;
  by: Judge[];
  quote?: string;
  /** "calendar" = an invite or a change to one; "thanks" = only thanks; "group" = not written to you alone: no reply is drafted. */
  noReply?: "calendar" | "thanks" | "group";
  draft?: { subject: string; body: string; kind: ReplyDraft["kind"] | "suggested" | "intro"; /** They introduced you: it goes to these people, with the sender in Bcc. */ intro?: Person[]; resume: boolean; at?: string; tz: string; notes: string[]; writtenBy: "template" | "ai"; model?: string };
  /** May be sent in one tap (canOneTap). */
  oneTap: boolean;
  state: ReplyState;
  doneAt?: string;
  /** How it went out: your tap, the call's keypad, or by itself. */
  doneBy?: "page" | "call" | "auto";
  alerts: { channel: AlertChannel; ok: boolean; note?: string }[];
  pushReceipt?: string;
  callTries?: number;
  autoAt?: string;
  error?: string;
  /** How Coverage saw it: Gmail told it right away, or it was found on a check (the hourly run, an open dashboard). */
  via: "instant" | "check";
  /** Your own test: goes to your own address only. */
  test?: { nonce: string; kind: TestKind };
  steps: { step: StepName; at: string }[];
}

/**
 * Ready to send without opening it: sure it's about your availability, your calendar was read, nothing left to fill in,
 * and every word is your template's (an AI-written sentence is always read by you first).
 */
export const canOneTap = (o: { about: About; sure: boolean; busyRead: boolean; draft?: { kind: string; writtenBy: string }; problems: string[] }) =>
  o.about === "availability" && o.sure && o.busyRead && o.draft?.writtenBy === "template" && (o.draft.kind === "confirm" || o.draft.kind === "offer") && !o.problems.length;

const nameOf = (i: Pick<ReplyItem, "from" | "bank">) => `${i.from.name || i.from.email}${i.bank ? ` at ${i.bank}` : ""}`;
const need = (i: Pick<ReplyItem, "about" | "sure" | "noReply" | "draft">) =>
  i.noReply === "calendar" ? "a calendar change" : i.noReply === "thanks" ? "just thanks, no reply needed" : i.noReply === "group" ? "a group email" : i.draft?.intro?.length ? "an introduction to someone" : i.about === "availability" ? (i.draft?.kind === "confirm" ? "about a time for a call" : "about when you're free") : "not about your availability";

/** The push / text: who, what it needs, what's ready. Never the email itself (it can show on a locked screen). */
export function alertText(i: ReplyItem, url: string): { title: string; body: string } {
  const ready = i.noReply
    ? "Open it to see."
    : i.oneTap
      ? i.autoAt
        ? "Your reply is written and goes out by itself unless you stop it."
        : "Your reply is written. Check it and press Send."
      : i.draft
        ? "A suggested reply is waiting for you to check."
        : "No reply written yet.";
  const about = `${i.sure || i.draft?.intro ? "" : "not sure, but looks like "}${need(i)}`;
  return { title: `${i.test ? "TEST: " : ""}${nameOf(i)} emailed you`, body: `${about[0].toUpperCase()}${about.slice(1)}. ${ready}\n${url}` };
}

/* ---------------- the phone call ---------------- */

const ZONE_WORDS: Record<string, string> = { ET: "Eastern", CT: "Central", MT: "Mountain", PT: "Pacific" };
/** An email as it's read out: no links, addresses or list dashes, times said in full. */
export function spoken(text: string, max = 700): string {
  const s = text
    .replace(/https?:\/\/\S+/g, "a link")
    .replace(/\S+@\S+\.\S+/g, "an email address")
    .replace(/\s*–\s*/g, " to ")
    .replace(/(?<=\d(?::\d\d)?\s?(?:AM|PM)? to \d{1,2}(?::\d\d)?\s?(?:AM|PM)|\d\s?(?:AM|PM))\s+(ET|CT|MT|PT)\b/g, (_, z: string) => ` ${ZONE_WORDS[z]}`)
    .replace(/^\s*-\s+/gm, "")
    .replace(/[*_#<>[\]]/g, "")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/([.!?,:])\s*\.(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, "")}. The rest is in Coverage.`;
}

/** The reply without its greeting and signature: what the call reads before "press 2 to send it". */
export function middleOf(body: string): string {
  const ps = body.split(/\n\s*\n/);
  const off = ps.findIndex((p) => /^(?:best|sincerely|regards|kind regards|warm regards|thanks|cheers)[^\n]{0,12},\s*(?:\n|$)/i.test(p.trim()));
  return (off > 0 ? ps.slice(0, off) : ps).filter((p, n) => !(n === 0 && /^(?:hi|hello|hey|dear)\b[^\n]*$/i.test(p.trim()))).join("\n");
}

export type CallStep = "answer" | "hear" | "sent" | "left" | "gone" | "failed" | "again";
/**
 * What the call says. The first line is only who and where (voicemail may get it); their email and your reply are read
 * out only after you press 1, and 2 sends only a reply you've just heard.
 */
export function callScript(step: CallStep, i: ReplyItem): { say: string[]; keys: boolean } {
  const menu = i.oneTap ? "Press 1 to hear it and your reply. Press 3 to leave it for later." : "Press 1 to hear it. Press 3 to leave it for later.";
  if (step === "gone") return { say: ["This one is already taken care of. Goodbye."], keys: false };
  if (step === "left") return { say: ["Okay. It's waiting in Coverage. Goodbye."], keys: false };
  if (step === "sent") return { say: ["Sent. Goodbye."], keys: false };
  if (step === "failed") return { say: ["That didn't go out. Open Coverage to see why. Goodbye."], keys: false };
  if (step === "again") return { say: [`Sorry, I didn't get that. ${menu}`], keys: true };
  if (step === "answer") return { say: [`${i.test ? "This is a test. " : ""}Coverage here. ${nameOf(i)} just emailed you.`, menu], keys: true };
  const say = [`They wrote: ${spoken(i.text)}`];
  if (i.noReply) say.push(`${i.noReply === "calendar" ? "It's a calendar change" : "It's only a note"}, so there is no reply to send. Goodbye.`);
  else if (i.oneTap && i.draft) say.push(`Your reply says: ${spoken(middleOf(i.draft.body))}`, `Press 2 to send it now. Press 1 to hear it again. ${i.autoAt ? "It goes out by itself soon unless you press 3." : "Press 3 to leave it for later."}`);
  else if (i.draft?.intro?.length) say.push(`They introduced you to ${firstNames(i.draft.intro)}. A reply to ${firstNames(i.draft.intro)} is in Coverage for you to check. Goodbye.`);
  else if (i.about === "availability") say.push("It looks like it's about when you're free, but the reply needs a look first. Open Coverage to check it and send. Goodbye.");
  else say.push("This one isn't about your availability, so nothing will be sent. A suggested reply is in Coverage for you to check. Goodbye.");
  return { say, keys: i.oneTap };
}

/* ---------------- the test you can run ---------------- */

export type TestKind = "availability" | "other" | "intro" | "custom";
/** A made-up banker: the test emails are from you, to you. */
export const TEST_BANKER = { name: "Jordan Ellis", firstName: "Jordan", lastName: "Ellis", bank: "Example Partners", region: "NY" as const, location: "New York" };
/** The colleague in the introduction test. Their address is your own, so that reply comes to you too. */
export const TEST_INTRO = "Casey Moore";
export const TEST_EMAILS: Record<Exclude<TestKind, "custom">, string> = {
  availability: "Thanks for reaching out, happy to chat. Could you send over a few times that work for you next week? Afternoons are best on my end.\n\nBest,\nJordan\n\nJordan Ellis\nAssociate, Example Partners\nNew York, NY",
  other: "Thanks for reaching out. Before we find time, can you tell me a bit about why you're interested in investment banking, and which groups you're looking at?\n\nBest,\nJordan\n\nJordan Ellis\nAssociate, Example Partners\nNew York, NY",
  intro: "Thanks for reaching out! I'm copying my colleague Casey, who went through this process two years ago and would be a great person to talk to.\n\nBest,\nJordan\n\nJordan Ellis\nAssociate, Example Partners\nNew York, NY",
};
export const testSubject = (nonce: string) => `Coverage test ${nonce}`;
/** The nonce of a test email (never of a reply to one). */
export const testNonce = (subject: string) => subject.trim().match(/^Coverage test ([a-z0-9]{8})$/)?.[1];

export const STEP_LABEL: Record<StepName, string> = {
  sent: "Test email sent",
  noticed: "Coverage noticed it",
  read: "Read",
  decided: "Decided what it's about",
  drafted: "Reply written",
  alerted: "You were alerted",
  approved: "You said send",
  delivered: "Reply sent",
};
/** Seconds from the first step to each one. */
export function stepTimes(steps: ReplyItem["steps"]) {
  const t0 = Date.parse(steps[0]?.at ?? "");
  return steps.map((s) => ({ step: s.step, label: STEP_LABEL[s.step], after: Math.max(0, Math.round((Date.parse(s.at) - t0) / 100) / 10) }));
}
