/**
 * Coffee chats on your Google Calendar (app/calendar), pure so scripts can test it: which events are chats, who they
 * were with, and what to write onto the contact (`contact.call`) so the evening text and Follow-ups know about them.
 * Info sessions are left to lib/infoSessions.ts (they have their own list).
 */

import type { Contact, Status } from "./types";
import { couldBeWith } from "./calendarMatch";
import { withEvidence } from "./chatEvidence";
import { chatLike, meetingReader, type MeetingAnswer, type MeetingKind } from "./meetingKind";
import type { MeetingMail } from "./meetingWords";
import { isRecruiter } from "./recruiters";

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  link?: string;
  /** Other people's emails (not yours), at most 8: a full list means a group event. */
  attendees: string[];
  /** Who sent the invite (`self` = you). */
  organizer?: { email?: string; self?: boolean };
  /** The description as plain text (≤ 600 characters), read for "Interview", never stored. */
  about?: string;
}

export interface CalendarChat extends CalendarEvent {
  /** The contact it was with, when we can tell (the first guest, for one-line lists). */
  contactId?: string;
  /**
   * Every contact on it (owner, 2026-11-21): a chat with two bankers as guests (Eli Sanchez and Charles Kirby at
   * Bank of America) is a chat with each of them. It used to count for the first guest only.
   */
  contactIds?: string[];
  /** What it is and why (lib/meetingKind.ts); undefined = a chat you sent the invite for. */
  kind?: MeetingKind;
  why?: string;
  /** The bank, when nobody you track is on it. */
  firm?: string;
  /** False = a best guess (To verify asks you). */
  sure?: boolean;
  signs?: string[];
  round?: string;
  summer?: number;
}

/**
 * Your events sorted into coffee chats, interviews with a firm (HR screeners too: `kind`), and the ones left out that
 * could be taken for a chat (with the reason). An invite you sent from the dashboard (`contact.call`) is a chat with that
 * person unless its guest list says otherwise; everything else goes by lib/meetingKind.ts. `known`: what the emails around
 * each event say, and what you said it was (lib/meetings.ts keeps both).
 */
export function meetingsIn(events: CalendarEvent[], contacts: Contact[], myFirstName?: string, known: { mails?: Record<string, MeetingMail | undefined>; answers?: Record<string, MeetingAnswer | undefined> } = {}) {
  const byEvent = new Map(contacts.filter((c) => c.call?.eventId).map((c) => [c.call!.eventId, c]));
  const people = contacts.map((c) => ({ contactId: c.id, name: c.name, email: c.email || undefined, aliases: c.aliases, bank: c.bank, engaged: engaged(c), notEvents: c.notEvents, recruiter: isRecruiter(c) }));
  const read = meetingReader({ people, myFirstName });
  const chats: CalendarChat[] = [];
  const interviews: CalendarChat[] = [];
  const leftOut: CalendarChat[] = [];
  for (const e of events) {
    const answer = known.answers?.[e.id];
    const own = byEvent.get(e.id);
    if (!answer && own?.call?.invited && !e.allDay && couldBeWith(e, own) && !own.notEvents?.includes(e.id)) {
      chats.push({ ...e, contactId: own.id });
      continue;
    }
    const m = read({ ...e, mail: known.mails?.[e.id], answer });
    const ids = m.people.map((p) => p.contactId);
    const item: CalendarChat = { ...e, contactId: ids[0], contactIds: ids.length ? ids : undefined, kind: m.kind, why: m.why, firm: m.firm, sure: m.sure, signs: m.signs, round: m.round, summer: m.summer };
    if (m.kind === "chat") chats.push(item);
    else if ((m.kind === "interview" || m.kind === "screen") && m.thank) interviews.push(item);
    else if (answer || known.mails?.[e.id] || (!e.allDay && m.kind !== "info" && chatLike(e.title))) leftOut.push(item);
  }
  return { chats, interviews, leftOut };
}

/** Just the coffee chats (what counts as "talked to"). */
export const chatsIn = (events: CalendarEvent[], contacts: Contact[], myFirstName?: string) => meetingsIn(events, contacts, myFirstName).chats;

/** Wrote back, met you (session / logged chat), or got an invite you sent: a first-name match can be them. */
export const engaged = (c: Contact) => !!(c.repliedAt || c.lastHeardAt || c.chats?.length || c.metAt?.length || c.call?.invited || c.referral || c.referredBy);

/** Statuses a call moves up to "call scheduled" (same as logging a chat on /log). */
export const BEFORE_CALL: Status[] = ["new", "drafted", "sent", "followed_up", "replied"];

/**
 * What to change on each contact after a sync: `call` = their next upcoming chat, else the latest one that happened
 * (that's what the 9 PM thank-you and Follow-ups read), and status up to call_scheduled. Untouched when nothing changes.
 */
export function callPatches(chats: CalendarChat[], contacts: Contact[], now = Date.now()) {
  const byPerson = new Map<string, CalendarChat[]>();
  for (const c of chats) for (const id of c.contactIds ?? (c.contactId ? [c.contactId] : [])) byPerson.set(id, [...(byPerson.get(id) ?? []), c]);
  const out: { id: string; patch: Partial<Contact> }[] = [];
  for (const [id, list] of byPerson) {
    const c = contacts.find((x) => x.id === id);
    if (!c) continue;
    const ahead = list.filter((e) => Date.parse(e.start) > now).sort((a, b) => a.start.localeCompare(b.start));
    const past = list.filter((e) => Date.parse(e.start) <= now).sort((a, b) => b.start.localeCompare(a.start));
    const e = ahead[0] ?? past[0];
    const patch: Partial<Contact> = {};
    // Every chat that happened is kept (chatEvidence.ts counts them), not just the latest one on `call`.
    const evidence = withEvidence(c, past.map((x) => ({ at: x.start, source: "calendar" as const, ref: x.id })));
    if (evidence) patch.chatEvidence = evidence;
    // Keep a call the dashboard scheduled that's still ahead, unless the calendar has that same event at a new time.
    if (c.call && c.call.eventId !== e.id && Date.parse(c.call.at) > now && Date.parse(e.start) <= now) {
      if (evidence) out.push({ id, patch });
      continue;
    }
    if (c.call?.eventId !== e.id || Date.parse(c.call.at) !== Date.parse(e.start))
      patch.call = { at: e.start, eventId: e.id, link: e.link ?? (c.call?.eventId === e.id ? c.call.link : ""), invited: c.call?.eventId === e.id ? c.call.invited : false };
    if (BEFORE_CALL.includes(c.status)) patch.status = "call_scheduled";
    if (Object.keys(patch).length) out.push({ id, patch });
  }
  return out;
}

/**
 * Calls a calendar sync put on the wrong person: their `call` is an event we just read that, matched again, isn't a chat
 * with them (the guest list has someone else's email, or it's an interview / group event). The call comes off, and a "Call scheduled" it caused goes back to
 * what their emails say (replied / followed up / sent / new), unless they have a logged conversation.
 */
export function wrongCalls(events: CalendarEvent[], chats: CalendarChat[], contacts: Contact[]) {
  const seen = new Set(events.map((e) => e.id));
  const owner = new Map(chats.map((c) => [c.id, new Set(c.contactIds ?? (c.contactId ? [c.contactId] : []))]));
  const out: { id: string; patch: Partial<Contact>; guests: string[] }[] = [];
  for (const c of contacts) {
    const id = c.call?.eventId;
    if (!id || !seen.has(id) || owner.get(id)?.has(c.id)) continue;
    const patch: Partial<Contact> = { call: undefined };
    if (c.status === "call_scheduled" && !c.chats?.length)
      patch.status = c.repliedAt ? "replied" : c.followUps > 0 ? "followed_up" : c.sentAt ? "sent" : c.draft ? "drafted" : "new";
    out.push({ id: c.id, patch, guests: events.find((e) => e.id === id)?.attendees ?? [] });
  }
  return out;
}

/** A finished chat you haven't logged yet (no conversation on /log since it started). */
export function needsLog(e: CalendarChat, c: Contact | undefined, now = Date.now()) {
  if (!c || Date.parse(e.end) > now) return false;
  // Logged that day or later (a chat logged on /log is dated by day, not by the minute).
  const day = new Date(e.start);
  day.setHours(0, 0, 0, 0);
  return !(c.chats ?? []).some((x) => Date.parse(x.at) >= day.getTime());
}

/** Their LinkedIn profile, else a LinkedIn people search for them (the one-tap "connect" link). */
export function linkedinFor(c: Pick<Contact, "linkedin" | "name" | "bank">) {
  if (c.linkedin && /linkedin\.com\/in\//i.test(c.linkedin)) return c.linkedin;
  const u = new URL("https://www.linkedin.com/search/results/people/");
  u.searchParams.set("keywords", `${c.name} ${c.bank}`.trim());
  return u.toString();
}
