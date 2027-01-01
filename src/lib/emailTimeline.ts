/**
 * One person's emails in order: what each one was, and which ONE email each of their replies answers (owner, 2027-01-01:
 * "people who reply to thanksgiving emails & extra replies shouldn't count… this should be purely analytics for cold-email").
 *
 * Before this, anyone who ever wrote back made their first email "answered": a reply to a holiday note months later, to a
 * thank-you after an interview, or to the second follow-up. Rules:
 *  - **Cold** = you wrote first, and nothing had happened between you yet: no reply, chat, interview, event, introduction or
 *    other kind of email before it. The first thing that does happen ends the cold emails for good.
 *  - **A reply answers one email**: the last one you sent before it, in the same thread when there is one. More replies to
 *    the same email change nothing.
 * Pure; the words are read by lib/emailTags.ts#tagSent. Covered by `npm run check:tags`.
 */
import type { Contact } from "./types";
import type { TaggedEmail } from "./emailTags";
import { chatRecords } from "./chatEvidence";

export type EmailKind = "first" | "followup" | "answer" | "checkin" | "thanks" | "interview" | "session" | "intro" | "holiday";
export const EMAIL_KINDS: { id: EmailKind; label: string; help: string }[] = [
  { id: "first", label: "First cold email", help: "The first email to someone you had no contact with." },
  { id: "followup", label: "Cold follow-up", help: "You wrote again before they ever answered." },
  { id: "answer", label: "Your answer", help: "You wrote back to something they sent, like picking a time." },
  { id: "checkin", label: "Later check-in", help: "You wrote again once the two of you had been in touch: a nudge, an update, another question." },
  { id: "thanks", label: "Thanks for a chat", help: "A thank-you after a coffee chat or call." },
  { id: "interview", label: "Thanks for an interview", help: "A thank-you after an interview." },
  { id: "session", label: "Info session email", help: "The email after you met at an info session or event." },
  { id: "intro", label: "After an intro", help: "Someone introduced or referred you, or you reminded them that you'd talked." },
  { id: "holiday", label: "Holiday note", help: "Happy Thanksgiving, happy holidays, happy New Year." },
];

export interface SentItem {
  m: TaggedEmail;
  kind: EmailKind;
  /** Cold emails: 0 = first, n = follow-up #n. */
  step: number;
  /** When they answered this one. */
  answeredAt?: string;
}

const DAY = 86_400_000;
const MEETING = new Set(["calendar", "call", "logged"]);
/** When you talked (chats you logged or that are on your calendar) or were interviewed by them. */
export function meetingsOf(c: Contact, now: number): { at: number; kind: "chat" | "interview" }[] {
  const chats = chatRecords(c, now)
    .filter((r) => (r.state === "confirmed" || r.state === "likely") && r.sources.some((x) => MEETING.has(x.source)))
    .map((r) => ({ at: Date.parse(r.sources.find((x) => MEETING.has(x.source))!.at), kind: "chat" as const }));
  const interviews = (c.interviews ?? []).map((x) => ({ at: Date.parse(x.at), kind: "interview" as const })).filter((x) => x.at <= now);
  return [...chats, ...interviews].sort((a, b) => a.at - b.at);
}

/** Undefined = their emails haven't been read from Gmail yet. */
export function timelineOf(c: Contact, now = Date.now()): SentItem[] | undefined {
  const emails = c.emailTags?.emails;
  if (!emails?.length) return undefined;
  const meetings = meetingsOf(c, now);
  let heard = (c.emailTags!.replies ?? []).map((r) => ({ at: Date.parse(r.at), iso: r.at, thread: r.thread }));
  // They answered some other way: from an address Coverage doesn't know, by phone, on LinkedIn. One answer, on that day.
  if (!heard.length) {
    const other = c.repliedAt ?? (meetings[0]?.kind === "chat" ? new Date(meetings[0].at).toISOString() : undefined);
    if (other) heard = [{ at: Date.parse(other), iso: other, thread: undefined }];
  }
  const sent = emails.map((m) => ({ m, t: Date.parse(m.at) })).sort((a, b) => a.t - b.t);
  const met = !!c.metAt?.length;
  const out: SentItem[] = [];
  let warm = met || !!c.referredBy;
  for (const [i, { m, t }] of sent.entries()) {
    const wrote = heard.some((r) => r.at < t);
    const since = i ? heard.some((r) => r.at < t && r.at > sent[i - 1].t) : wrote || !!m.re;
    // The same day counts only for a time before this email: "great talking today" comes after the call.
    const talked = meetings.some((x) => x.at < t);
    let kind: EmailKind;
    if (m.kind === "thanks" || m.kind === "interview") {
      const last = meetings.filter((x) => x.at < t && t - x.at < 4 * DAY).pop();
      kind = m.kind === "interview" || last?.kind === "interview" ? "interview" : "thanks";
    } else if (m.kind === "holiday") kind = "holiday";
    else if (since) kind = "answer";
    else if (m.kind === "session") kind = "session";
    else if (m.kind === "known") kind = "intro";
    else if (warm || wrote || talked) kind = !i && met ? "session" : !i && c.referredBy ? "intro" : "checkin";
    else kind = out.length ? "followup" : "first";
    const cold = kind === "first" || kind === "followup";
    if (!cold) warm = true;
    out.push({ m, kind, step: cold ? out.length : 0 });
  }
  for (const r of heard) {
    const before = out.filter((x) => Date.parse(x.m.at) < r.at);
    const it = before.filter((x) => r.thread && x.m.thread === r.thread).pop() ?? before.pop();
    if (it && !it.answeredAt) it.answeredAt = r.iso;
  }
  return out;
}

/** How the two of you got in touch. */
export type Origin = "cold" | "session" | "intro" | "them" | "known";
export const ORIGINS: { id: Origin; label: string }[] = [
  { id: "cold", label: "You emailed them cold" },
  { id: "session", label: "You met at an info session" },
  { id: "intro", label: "Someone introduced you" },
  { id: "them", label: "They wrote to you first" },
  { id: "known", label: "You'd talked before you emailed" },
];
export function originOf(c: Contact, items: SentItem[]): Origin {
  if (c.metAt?.length) return "session";
  if (c.referredBy) return "intro";
  const k = items[0]?.kind;
  return k === "first" ? "cold" : k === "session" ? "session" : k === "intro" ? "intro" : k === "answer" ? "them" : "known";
}

/** Local days between a meeting and the thank-you for it: what your calendar or notes say, else "today" / "yesterday" in the email. */
export function daysAfterMeeting(c: Contact, m: TaggedEmail, now: number): number | undefined {
  const t = Date.parse(m.at);
  const last = meetingsOf(c, now).filter((x) => x.at < t && t - x.at < 14 * DAY).pop();
  if (!last) return m.said;
  const midnight = (x: number) => new Date(x).setHours(0, 0, 0, 0);
  return Math.round((midnight(t) - midnight(last.at)) / DAY);
}
