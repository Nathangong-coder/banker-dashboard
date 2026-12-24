"use client";

/** Google Calendar → the Calendar page (app/calendar) and the people your coffee chats were with. */

import { create } from "zustand";
import { useStore } from "@/lib/store";
import type { Contact } from "@/lib/types";
import { serverCall } from "@/lib/serverSync";
import { callPatches, meetingsIn, wrongCalls, type CalendarEvent } from "@/lib/calendarDay";
import { knownOf, mailToRead, recordMeetings } from "@/lib/meetings";
import { applyMeetings } from "@/lib/meetingActions";
import type { MeetingMail } from "@/lib/meetingWords";
import { loadCalendarSessions } from "./InfoSessionActions";

const DAY = 86_400_000;
export const BACK = 21 * DAY;
export const AHEAD = 45 * DAY;

/** The last calendar read, kept while you move between pages (not saved: the next visit reads it again). */
export const useCal = create<{ events: CalendarEvent[]; syncedAt?: number; calendar?: boolean }>(() => ({ events: [] }));

type Read = { calendar: boolean; events: CalendarEvent[] };
const utc = (iso: string) => new Date(iso).toISOString();
/** Timed events in UTC (Google sends an offset; they're compared with email dates as text). All-day ones stay a date. */
async function readEvents(from: number, to: number): Promise<Read> {
  const r = await serverCall<Read>("/api/server/calendar", { from: new Date(from).toISOString(), to: new Date(to).toISOString() });
  return { ...r, events: (r.events ?? []).map((e) => (e.allDay ? e : { ...e, start: utc(e.start), end: utc(e.end) })) };
}
const myFirst = () => useStore.getState().settings.profile.name.trim().split(/\s+/)[0];

/** Sort a stretch of the calendar into chats, interviews and screeners (lib/meetings.ts) and put it into effect. */
function sortMeetings(events: CalendarEvent[], from: number, to: number, now: number) {
  const st = useStore.getState();
  return applyMeetings(recordMeetings({ events, contacts: st.contacts, saved: st.coverage.meetings, myFirstName: myFirst(), from, to }), { now, from });
}

let reading: Promise<number> | null = null;
/**
 * The emails around each meeting (api/server/meetings): who wrote first, whether they called it an interview, what your
 * thank-you called it. Each meeting is read once, and once more after it's over. Newest first, at most 48 a run.
 */
function readMeetingMails(events: CalendarEvent[], from: number, to: number): Promise<number> {
  reading ??= (async () => {
    const todo = mailToRead(events, useStore.getState().coverage.meetings).slice(0, 48);
    const byId = new Map(events.map((e) => [e.id, e]));
    let n = 0;
    for (let i = 0; i < todo.length; i += 12) {
      const r = await serverCall<{ read: boolean; items: { id: string; mail: MeetingMail }[]; left: string[] }>("/api/server/meetings", { meetings: todo.slice(i, i + 12) });
      if (!r.read) return n;
      const at = new Date().toISOString();
      useStore.getState().setCoverage((c) => {
        const m = { ...(c.meetings ?? {}) };
        for (const { id, mail } of r.items) {
          const e = byId.get(id)!;
          // Not a meeting so far: kept only for what its emails said.
          m[id] = { ...(m[id] ?? { id, at: e.start, end: e.end, title: e.title.slice(0, 160), kind: "no" as const, sure: true, why: "Not a chat", people: [] }), mail, mailAt: at };
        }
        return { ...c, meetings: m };
      });
      n += r.items.length;
      if (!r.items.length) break;
    }
    if (n) sortMeetings(events, from, to, Date.now());
    return n;
  })().finally(() => {
    reading = null;
  });
  return reading;
}

/** Read your Google Calendar (3 weeks back, ~6 ahead) and info sessions, and record the chats on the people they were with. */
export async function syncCalendar() {
  const now = Date.now();
  const [from, to] = [now - BACK, now + AHEAD];
  const [r] = await Promise.all([readEvents(from, to), loadCalendarSessions()]);
  const events = r.events ?? [];
  useCal.setState({ events, syncedAt: now, calendar: r.calendar });
  if (!r.calendar) return { calendar: r.calendar, chats: 0, updated: 0, unmatched: 0 };
  sortMeetings(events, from, to, now);
  // The emails take a few seconds: the page shows what the invites say meanwhile.
  void readMeetingMails(events, from, to).catch(() => undefined);
  const st = useStore.getState();
  const { chats, interviews, leftOut } = meetingsIn(events, st.contacts, myFirst(), knownOf(st.coverage.meetings));
  const patches = callPatches(chats.filter((c) => c.sure !== false), st.contacts, now);
  // Undo calls an earlier sync put on the wrong person, before recording the right ones.
  const wrong = wrongCalls(events, chats, st.contacts);
  // An interview, or a group event they were also on, is a real event with them: it just isn't a coffee chat.
  const notChat = new Map([...interviews, ...leftOut].flatMap((m) => (m.contactIds ?? []).map((id): [string, string] => [`${id}|${m.id}`, m.why ?? ""])));
  const group = new Map(leftOut.map((m) => [m.id, m.why ?? ""]));
  const callOf = new Map(st.contacts.map((c) => [c.id, c.call?.eventId ?? ""]));
  for (const { id, patch, guests } of wrong) {
    const why = notChat.get(`${id}|${callOf.get(id)}`) || group.get(callOf.get(id) ?? "");
    st.updateContact(id, patch, { at: new Date().toISOString(), type: "note", note: why ? `Calendar event not counted as a chat: ${why}` : guests.length ? `Calendar event removed: it wasn't with them (invite went to ${guests.join(", ")})` : "Calendar event removed: no guests, only a first name matched, and they never wrote back" });
  }
  for (const { id, patch } of patches) st.updateContact(id, patch, patch.call ? { at: new Date().toISOString(), type: "note", note: `Call on Google Calendar: ${new Date(patch.call.at).toLocaleString()}` } : undefined);
  return { calendar: r.calendar, chats: chats.length, updated: patches.length, unmatched: wrong.length };
}

/**
 * The last 120 days of your calendar and the next 45 (owner, 2026-11-21): every meeting with a banker is sorted (chat,
 * interview, HR screener) and recorded on each person in it, so the chat count sees all of them, not just the latest on
 * `call`. The calendar is the truth for this window: an event that was deleted, moved, or that they declined no longer
 * counts. Run from Shell at most every 6 hours (the Calendar page's sync sets calls and statuses).
 */
export async function backfillCalendarChats() {
  const now = Date.now();
  const [from, to] = [now - 119 * DAY, now + AHEAD];
  const r = await readEvents(from, to);
  if (!r.calendar) return 0;
  const events = r.events ?? [];
  let n = sortMeetings(events, from, to, now);
  const seen = new Set(events.map((e) => e.id));
  for (const c of useStore.getState().contacts) {
    // Their `call` points at an event that's gone from the calendar (deleted, or you declined it): it didn't happen.
    const gone = !!c.call && Date.parse(c.call.at) >= from && Date.parse(c.call.at) <= now && !seen.has(c.call.eventId);
    if (!gone) continue;
    useStore.getState().updateContact(c.id, { call: undefined }, { at: new Date().toISOString(), type: "note", note: "Call taken off: the event is no longer on your Google Calendar" });
    n++;
  }
  return n + (await readMeetingMails(events, from, to));
}

/**
 * "Not them": the calendar event on this person was someone else's (owner, 2026-10-28: "Market Research - James <>
 * Nathan" was a friend, not James Nichols). The call comes off, a "Call scheduled" it caused goes back to what the
 * emails say, and that event is never matched to them again.
 */
export function notThem(contactId: string) {
  const st = useStore.getState();
  const c = st.contacts.find((x) => x.id === contactId);
  const ev = c?.call?.eventId;
  if (!c || !ev) return;
  const patch: Partial<Contact> = { call: undefined, notEvents: [...new Set([...(c.notEvents ?? []), ev])].slice(-50) };
  if (c.status === "call_scheduled" && !c.chats?.length)
    patch.status = c.repliedAt ? "replied" : c.followUps > 0 ? "followed_up" : c.sentAt ? "sent" : c.draft ? "drafted" : "new";
  st.updateContact(contactId, patch, { at: new Date().toISOString(), type: "note", note: "Calendar event wasn't with them (marked by you)" });
}

/** "Done by hand": you thanked / answered them outside what the dashboard sees (a text, LinkedIn, an email it missed). */
export function markHandled(contactId: string) {
  useStore.getState().updateContact(contactId, { handledAt: new Date().toISOString() }, { at: new Date().toISOString(), type: "note", note: "Marked done by hand (thanked / messaged outside the dashboard)" });
}
