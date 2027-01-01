/**
 * What every meeting with a banker was (owner, 2026-12-24: "really important that you can categorize what type of chat it
 * was… and an overridable but very accessible UI"). One record per calendar event, in `coverage.meetings` (one sync doc
 * each): coffee chat, interview, HR screener or neither, how sure Coverage is, and your answer when you gave one. An
 * answer beats every rule and is never re-read. Everything that counts chats or places a bank reads these. Pure;
 * `npm run check:meetings` covers it.
 *
 * A record with id "c:<contact>:<day>" has no calendar event: a thank-you email that says it was for an interview, or
 * your answer about a chat only an email showed.
 */
import { canonBank } from "./banks";
import { meetingsIn, type CalendarChat, type CalendarEvent } from "./calendarDay";
import { chatDayKey, chatsToCheck } from "./chatEvidence";
import type { MeetingAnswer } from "./meetingKind";
import { MAIL_V, type MeetingMail } from "./meetingWords";
import { personalDomain, domainOf } from "./offSheet";
import { programKind } from "./programs";
import { isRecruiter } from "./recruiters";
import type { Contact } from "./types";

export type { MeetingAnswer };

export interface MeetingRec {
  id: string;
  at: string;
  end?: string;
  title: string;
  kind: MeetingAnswer;
  /** You said so. */
  by?: "you";
  /** False = a best guess: you're asked, and until you answer it isn't counted as a chat and doesn't move the bank. */
  sure: boolean;
  why: string;
  signs?: string[];
  round?: string;
  summer?: number;
  /** Your contacts in it. */
  people: string[];
  /** Interviewers you named yourself (they weren't on the invite): kept when the calendar is read again. */
  added?: string[];
  firm?: string;
  /** What the emails that set it up say (never the emails themselves), and when they were read. */
  mail?: MeetingMail;
  mailAt?: string;
  /** The Process step this interview moved the bank from, so changing your answer puts it back. */
  moved?: { key: string; from: string };
  /** You thanked the interviewer (when nobody you track is on the invite). */
  done?: string;
}
export type Meetings = Record<string, MeetingRec>;
/** For a store selector's default (always the same object). */
export const NO_MEETINGS: Meetings = {};

/** An interview or screener on a contact (`contact.interviews`): never a chat, and a thank-you is owed. */
export interface InterviewLink {
  at: string;
  end?: string;
  ref: string;
  kind: "interview" | "screen";
  round?: string;
  /** HR who set it up, not who interviewed you: no thank-you asked for. */
  scheduler?: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A thank-you this soon after an interview at the same firm is for the interview (the interviewer often isn't on the invite). */
const SAME = 36 * HOUR;
export const THANK_WITHIN = 2 * HOUR;
/** When an interview's thank-you is due: 2 hours after it ends. */
export const thankBy = (x: { at: string; end?: string }) => new Date((Date.parse(x.end ?? "") || Date.parse(x.at) + HOUR / 2) + THANK_WITHIN).toISOString();

const isInterview = (r: MeetingRec) => r.kind === "interview" || r.kind === "screen";
/** Good enough to act on: you said so, or the signs agree. */
export const settled = (r: MeetingRec) => r.by === "you" || r.sure;
const firmKey = (r: MeetingRec, byId: Map<string, Contact>) => canonBank(r.firm ?? byId.get(r.people[0])?.bank ?? "");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clean = <T extends object>(o: T): T => {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
};

const utc = (iso: string) => new Date(iso).toISOString();

/** What the emails say and what you answered, per event, for calendarDay.ts#meetingsIn. */
export function knownOf(saved: Meetings = {}) {
  const mails: Record<string, MeetingMail | undefined> = {};
  const answers: Record<string, MeetingAnswer | undefined> = {};
  for (const r of Object.values(saved)) {
    if (r.mail) mails[r.id] = r.mail;
    if (r.by === "you") answers[r.id] = r.kind;
  }
  return { mails, answers };
}

/** Your thank-you emails already say "thanks for the interview" (contact.chatEvidence): as good as reading them again. */
function thanksMail(e: CalendarEvent, people: string[], byId: Map<string, Contact>): MeetingMail | undefined {
  const at = Date.parse(e.start);
  const hit = people.some((id) => byId.get(id)?.chatEvidence?.some((x) => x.about === "interview" && Date.parse(x.at) >= at && Date.parse(x.at) - at <= SAME));
  return hit ? { v: 0, thanks: "interview" } : undefined;
}

/**
 * Read a stretch of the calendar into records. Your answers stay; events that are gone from the calendar in that
 * stretch drop out (unless you answered them). Returns `saved` itself when nothing changed, so nothing re-syncs.
 */
export function recordMeetings(args: { events: CalendarEvent[]; contacts: Contact[]; saved?: Meetings; myFirstName?: string; from: number; to: number }): Meetings {
  const { events, contacts, saved = {}, from, to } = args;
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const out: Meetings = {};
  for (const r of Object.values(saved)) {
    const t = Date.parse(r.at);
    // Records without an event are worked out again below; anything outside this stretch is left alone.
    if (r.by === "you" || (!r.id.startsWith("c:") && (t < from || t > to))) out[r.id] = r;
  }
  const { mails, answers } = knownOf(saved);
  const first = meetingsIn(events, contacts, args.myFirstName, { mails, answers });
  // Thank-yous that say "interview" count as a sign too (read once more with them).
  let again = false;
  for (const m of first.chats) {
    const t = thanksMail(m, m.contactIds ?? (m.contactId ? [m.contactId] : []), byId);
    if (t && mails[m.id]?.thanks !== "interview") {
      mails[m.id] = { ...(mails[m.id] ?? t), thanks: "interview" };
      again = true;
    }
  }
  const read = again ? meetingsIn(events, contacts, args.myFirstName, { mails, answers }) : first;
  const put = (m: CalendarChat, kind: MeetingAnswer) => {
    const old = saved[m.id];
    const ids = m.contactIds ?? (m.contactId ? [m.contactId] : []);
    out[m.id] = clean<MeetingRec>({
      ...(old?.mail ? { mail: old.mail, mailAt: old.mailAt } : {}),
      ...(old?.moved ? { moved: old.moved } : {}),
      ...(old?.done ? { done: old.done } : {}),
      id: m.id,
      // UTC, like email dates: Google sends an offset, and the two are compared as text.
      at: utc(m.start),
      end: utc(m.end),
      title: m.title.slice(0, 160),
      kind,
      by: old?.by,
      sure: old?.by === "you" || m.sure !== false,
      why: (m.why ?? "You sent the invite").slice(0, 200),
      signs: m.signs?.length ? m.signs.slice(0, 6) : undefined,
      round: m.round,
      summer: m.summer,
      added: old?.added,
      people: [...new Set([...(ids.length ? ids : (old?.people ?? [])), ...(old?.added ?? [])])],
      firm: m.firm ?? byId.get(ids[0])?.bank ?? old?.firm,
    });
  };
  for (const m of read.chats) put(m, "chat");
  for (const m of read.interviews) put(m, m.kind === "screen" ? "screen" : "interview");
  // Kept only for what their emails said (so they aren't read again), or because you said "neither".
  for (const m of read.leftOut) if (answers[m.id] === "no" || saved[m.id]?.mail) put(m, "no");
  // A thank-you for an interview nothing on the calendar explains: ask about it.
  const links = interviewLinks(out, contacts);
  for (const c of contacts)
    for (const e of c.chatEvidence ?? []) {
      if (e.source !== "thanks" || e.about !== "interview") continue;
      const t = Date.parse(e.at);
      if (links.get(c.id)?.some((l) => t - Date.parse(l.at) <= SAME && t >= Date.parse(l.at) - DAY)) continue;
      const id = `c:${c.id}:${chatDayKey(e.at)}`;
      if (!out[id]) out[id] = clean<MeetingRec>({ id, at: e.at, title: "", kind: "interview", sure: false, why: "You thanked them for an interview, but it isn't on your calendar", people: [c.id], firm: c.bank || undefined });
    }
  return keep(saved, out);
}

/** `next`, with every unchanged record the same object as before (and `prev` itself when all are). */
function keep(prev: Meetings, next: Meetings): Meetings {
  let changed = Object.keys(prev).length !== Object.keys(next).length;
  for (const [id, r] of Object.entries(next)) {
    if (prev[id] && same(sorted(prev[id]), sorted(r))) next[id] = prev[id];
    else changed = true;
  }
  return changed ? next : prev;
}
const sorted = (r: MeetingRec) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Meetings whose emails haven't been read, or were read before the meeting's thank-you could have gone out. */
export function mailToRead(events: CalendarEvent[], saved: Meetings = {}, now = Date.now()) {
  const out: { id: string; at: string; emails: string[] }[] = [];
  for (const e of events) {
    if (e.allDay || e.attendees.length > 5) continue;
    const r = saved[e.id];
    if (r?.by === "you") continue;
    const emails = [...new Set([e.organizer?.self ? "" : (e.organizer?.email ?? ""), ...e.attendees].map((x) => x.toLowerCase()))].filter((x) => /^\S+@\S+\.\S+$/.test(x) && !personalDomain(domainOf(x)) && !/calendar\.google\.com$/.test(x)).slice(0, 4);
    if (!emails.length) continue;
    const settledAt = Date.parse(e.end) + 3 * HOUR;
    const stale = !!r?.mailAt && now > settledAt && Date.parse(r.mailAt) < settledAt;
    if (r?.mail?.v === MAIL_V && !stale) continue;
    out.push({ id: e.id, at: e.start, emails });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Who each interview was with: the people on it, and anyone there you thanked right after it. */
export function interviewLinks(recs: Meetings, contacts: Contact[]): Map<string, InterviewLink[]> {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const all = Object.values(recs);
  const interviews = all.filter(isInterview);
  const out = new Map<string, InterviewLink[]>();
  const add = (id: string, r: MeetingRec, scheduler?: boolean) => {
    if (out.get(id)?.some((x) => x.ref === r.id)) return;
    out.set(id, [...(out.get(id) ?? []), clean<InterviewLink>({ at: r.at, end: r.end, ref: r.id, kind: r.kind as "interview" | "screen", round: r.round, scheduler: scheduler || undefined })]);
  };
  for (const r of interviews) for (const id of r.people) if (byId.has(id)) add(id, r, r.kind === "interview" && isRecruiter(byId.get(id)!));
  if (interviews.length)
    for (const c of contacts) {
      const key = canonBank(c.bank);
      for (const e of c.chatEvidence ?? []) {
        if (e.source !== "thanks" || !key) continue;
        const t = Date.parse(e.at);
        const near = (r: MeetingRec) => t >= Date.parse(r.at) && t - Date.parse(r.at) <= SAME;
        const r = interviews.find((x) => near(x) && firmKey(x, byId) === key);
        // They also had a coffee chat with you in that time: the thank-you is for that one.
        if (r && !all.some((x) => x.kind === "chat" && x.people.includes(c.id) && near(x))) add(c.id, r);
      }
    }
  for (const l of out.values()) l.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

/** Interviews you've had where nobody who interviewed you is saved: HR sent the invite, or the interviewer isn't in the tracker. */
export function withoutInterviewer(recs: Meetings | undefined, contacts: Contact[], now = Date.now()): MeetingRec[] {
  const known = new Set(contacts.flatMap((c) => (c.interviews ?? []).filter((x) => !x.scheduler).map((x) => x.ref)));
  return Object.values(recs ?? {})
    .filter((r) => r.kind === "interview" && settled(r) && !!r.firm && Date.parse(r.at) <= now && !known.has(r.id))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** The status someone goes back to when a call turns out not to be one. */
export const statusWithoutCall = (c: Contact) => (c.repliedAt ? "replied" : c.followUps > 0 ? "followed_up" : c.sentAt ? "sent" : c.draft ? "drafted" : "new") as Contact["status"];

/**
 * What the records change on people: their interviews, their calendar chats (counted, or asked about), and a call that
 * wasn't a chat comes off. `from`: calendar chats after this that no record explains are gone from the calendar.
 */
export function meetingPatches(recs: Meetings, contacts: Contact[], opts: { now: number; from?: number }): { id: string; patch: Partial<Contact>; note?: string }[] {
  const links = interviewLinks(recs, contacts);
  const chats = new Map<string, NonNullable<Contact["chatEvidence"]>>();
  for (const r of Object.values(recs)) {
    if (r.kind !== "chat" || r.id.startsWith("c:") || Date.parse(r.at) > opts.now) continue;
    for (const id of r.people) chats.set(id, [...(chats.get(id) ?? []), clean({ at: r.at, source: "calendar" as const, ref: r.id, ok: r.by === "you" ? (true as const) : undefined, ask: settled(r) ? undefined : (true as const) })]);
  }
  const out: { id: string; patch: Partial<Contact>; note?: string }[] = [];
  for (const c of contacts) {
    const patch: Partial<Contact> = {};
    const iv = links.get(c.id);
    if (!same(iv ?? [], c.interviews ?? [])) patch.interviews = iv;
    const mine = chats.get(c.id) ?? [];
    const rest = (c.chatEvidence ?? []).filter((e) => e.source !== "calendar" || (!recs[e.ref] && !(opts.from !== undefined && Date.parse(e.at) >= opts.from && Date.parse(e.at) <= opts.now)));
    const ev = [...rest, ...mine].sort((a, b) => a.at.localeCompare(b.at)).slice(-60);
    if (!same(ev, c.chatEvidence ?? [])) patch.chatEvidence = ev.length ? ev : undefined;
    const r = c.call ? recs[c.call.eventId] : undefined;
    let note: string | undefined;
    if (r && r.kind !== "chat") {
      patch.call = undefined;
      if (c.status === "call_scheduled" && !c.chats?.length) patch.status = statusWithoutCall(c);
      note = r.kind === "no" ? "Calendar event not counted as a chat" : `${r.kind === "screen" ? "HR screener" : (r.round ?? "Interview")} on ${chatDayKey(r.at)}: not counted as a coffee chat`;
    }
    if (Object.keys(patch).length) out.push({ id: c.id, patch, note });
  }
  return out;
}

/** The Process step your interviews put a bank at: a superday / final round, else first round. Screeners don't move it. */
export function interviewStep(recs: Meetings | undefined, key: string, cyc?: { cycle: number; target: number }): "first" | "superday" | undefined {
  let step: "first" | "superday" | undefined;
  for (const r of Object.values(recs ?? {})) {
    if (r.kind !== "interview" || !settled(r) || canonBank(r.firm ?? "") !== key) continue;
    if (cyc && (r.summer ?? cyc.target) !== cyc.cycle) continue;
    if (programKind({ role: r.title }) === "insight") continue;
    if (/super ?day|final/i.test(r.round ?? "")) return "superday";
    step = "first";
  }
  return step;
}

/** Your latest HR screener at a bank: networking eases off there. */
export const screenAt = (recs: Meetings | undefined, key: string): string | undefined =>
  Object.values(recs ?? {})
    .filter((r) => r.kind === "screen" && settled(r) && canonBank(r.firm ?? "") === key)
    .map((r) => r.at)
    .sort()
    .pop();

/* ---- To verify ---- */

export interface VerifyRow {
  key: string;
  /** The calendar event's record, when there is one. */
  id?: string;
  contactIds: string[];
  at: string;
  end?: string;
  /** Who it was with. */
  who: string;
  firm?: string;
  title?: string;
  guess: MeetingAnswer;
  question: string;
  why: string;
}

const VERIFY_BACK = 120 * DAY;
const VERIFY_AHEAD = 14 * DAY;

/** "Was this a coffee chat?" (Yes = the best guess is right). */
export function questionFor(kind: MeetingAnswer, past: boolean, round?: string) {
  const be = past ? "Was" : "Is";
  if (kind === "screen") return `${be} this a call with HR or a recruiter?`;
  if (kind === "interview") return round ? `${be} this an interview (${round.toLowerCase()})?` : `${be} this a first-round interview?`;
  return `${be} this a coffee chat?`;
}

/**
 * Every meeting Coverage isn't sure about, newest first: the signs disagreed, or only one source shows it (on the
 * calendar with no thank-you, a thank-you with no meeting). One row per meeting, however many people were on it.
 */
export function verifyRows(recs: Meetings | undefined, contacts: Contact[], now = Date.now()): VerifyRow[] {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const out = new Map<string, VerifyRow>();
  const names = (ids: string[]) => ids.map((id) => byId.get(id)?.name).filter(Boolean).join(", ");
  for (const r of Object.values(recs ?? {})) {
    const t = Date.parse(r.at);
    if (settled(r) || t < now - VERIFY_BACK || t > now + VERIFY_AHEAD) continue;
    const people = r.people.filter((id) => byId.has(id));
    out.set(r.id, { key: r.id, id: r.id, contactIds: people, at: r.at, end: r.end, who: names(people) || r.firm || r.title, firm: r.firm, title: r.title || undefined, guess: r.kind, question: questionFor(r.kind, t <= now, r.round), why: r.why });
  }
  for (const c of contacts)
    for (const x of chatsToCheck(c, now)) {
      const ref = x.sources.find((s) => s.source === "calendar" || s.source === "call")?.ref;
      const known = ref ? out.get(ref) : undefined;
      if (known) {
        if (!known.contactIds.includes(c.id)) out.set(ref!, { ...known, contactIds: [...known.contactIds, c.id], who: `${known.who}, ${c.name}` });
        continue;
      }
      const r = ref ? recs?.[ref] : undefined;
      const key = r ? r.id : `c:${c.id}:${x.day}`;
      out.set(key, { key, id: r?.id, contactIds: r?.people.length ? r.people : [c.id], at: x.at, end: r?.end, who: r?.people.length ? names(r.people) || c.name : c.name, firm: c.bank || r?.firm, title: r?.title || undefined, guess: "chat", question: questionFor("chat", true), why: x.why });
    }
  return [...out.values()].sort((a, b) => b.at.localeCompare(a.at));
}

/** Interviews in the last 3 days with nobody you track on them, and no email to that firm since: thank whoever it was. */
export function unnamedThanks(recs: Meetings | undefined, contacts: Contact[], now = Date.now()): MeetingRec[] {
  const list = Object.values(recs ?? {}).filter((r) => r.kind === "interview" && !r.done && r.firm && Date.parse(r.end ?? r.at) <= now && now - Date.parse(r.at) <= 3 * DAY);
  if (!list.length) return [];
  const links = interviewLinks(recs!, contacts);
  return list.filter((r) => {
    if ([...links.values()].some((l) => l.some((x) => x.ref === r.id && !x.scheduler))) return false;
    const key = canonBank(r.firm!);
    return !contacts.some((c) => canonBank(c.bank) === key && [c.lastEmailedAt, c.handledAt].some((t) => t && t >= r.at));
  });
}
