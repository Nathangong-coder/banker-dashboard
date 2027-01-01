import "server-only";
import { LABELS, jobRunLine, nextTextDay, type CallPerson, type DigestItem } from "../digestFormat";
import { meetingReader, type MeetingAnswer } from "../meetingKind";
import { getSends, localNow, type Account } from "./accounts";
import { trackStates, type TrackState } from "./gmailTrack";
import { accessToken, listEvents, plainText } from "./google";
import { planItems } from "./tonight";

/** What tonight's list holds, for the 9 PM text (api/server/tick) and the digest email (digestMail.ts): one reading for both. */

export const timeIn = (tz: string, at: Date) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(at);
const shortDay = (iso: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "numeric", day: "numeric" }).format(new Date(iso));

/**
 * Calls from Google Calendar (owner, 2026-11-21: the text "isn't syncing with gcal"; it only read today's events):
 * - the last 7 days: a matched person with no email to them since the call started → thank-you (today's) / thank-you
 *   still owed (earlier days), interviews too; a chat / interview with nobody you track only for today, by its title;
 * - tomorrow: each call or interview → "Calls tomorrow: prep".
 * What counts is lib/meetingKind.ts: group events, clubs, friends and errands are left out.
 * Fails soft: the text still goes out without them, with a note.
 */
export async function calendarItems(a: Account, day: string, tracked: Record<string, TrackState> = {}): Promise<{ items: DigestItem[]; met: CallPerson[]; note?: string }> {
  if (!a.google?.calendar) return { items: [], met: [] };
  try {
    const now = Date.now();
    const events = (await listEvents(await accessToken(a), new Date(now - 7 * 86_400_000).toISOString(), new Date(now + 40 * 3600_000).toISOString())).filter((e) => !e.allDay);
    const tomorrow = localNow(a.tz, new Date(now + 24 * 3600_000)).day;
    const people = a.people ?? [];
    const items: DigestItem[] = [];
    const met: CallPerson[] = [];
    const listed = new Set<string>();
    const answers = answersOf(a);
    const read = meetingReader({ people, banks: [...(a.applied?.banks ?? []), ...(a.openings?.banks ?? [])].map((b) => b.name) });
    for (const e of events) {
      const at = new Date(e.start);
      const eDay = localNow(a.tz, at).day;
      const m = read(eventOf(e, answers));
      const interview = m.kind === "interview" || m.kind === "screen";
      if (m.kind !== "chat" && !interview) continue;
      if (eDay === tomorrow && at.getTime() > now) {
        // An interview is one line by its title; a chat is one per person.
        const who = !interview && m.people.length ? m.people.map((p) => ({ id: p.contactId, name: `${p.name}${p.bank ? ` (${p.bank})` : ""}` })) : [{ id: `cal:${e.id}`, name: e.summary || "Call" }];
        for (const w of who) {
          if (listed.has(`prep:${w.id}`)) continue;
          listed.add(`prep:${w.id}`);
          items.push({ contactId: w.id, name: `${w.name} at ${timeIn(a.tz, at)}`.slice(0, 200), label: LABELS.prepTomorrow });
        }
        continue;
      }
      if (at.getTime() > now || (interview && !m.thank)) continue;
      for (const p of m.people) {
        if (!interview && eDay === day && !met.some((x) => x.contactId === p.contactId)) met.push({ contactId: p.contactId, name: p.name, bank: p.bank, linkedin: p.linkedin });
        // Thanked = any email to them after the call started (Gmail, read by the server when it can), or done by hand.
        const thanked = [p.thankedAt, tracked[p.contactId]?.result.lastEmailedAt].filter(Boolean).sort().pop();
        if ((thanked && thanked >= e.start) || listed.has(p.contactId)) continue;
        listed.add(p.contactId);
        items.push({ contactId: p.contactId, name: p.name, email: p.email, label: eDay === day ? LABELS.thankToday : LABELS.thankOwed });
      }
      if (!m.people.length && eDay === day) items.push({ contactId: `cal:${e.id}`, name: e.summary || "Untitled call", email: e.attendees[0], label: LABELS.thankToday });
    }
    return { items, met };
  } catch (e) {
    return { items: [], met: [], note: `(Couldn't read Google Calendar: ${(e as Error).message.slice(0, 80)})` };
  }
}

export type Listed = Awaited<ReturnType<typeof listEvents>>[number];
/** What the dashboard (or you) already sorted each event as; the server's own rules cover the rest. */
export const answersOf = (a: Account) => new Map((a.meetings ?? []).map((m) => [m.id, m.kind]));
export const eventOf = (e: Listed, answers: Map<string, MeetingAnswer>) => ({ id: e.id, title: e.summary, allDay: e.allDay, attendees: e.attendees, organizer: e.organizer, about: plainText(e.description).slice(0, 600), answer: answers.get(e.id) });

export interface Night {
  items: DigestItem[];
  /** People you talked to today with no chat logged yet. */
  toLog: CallPerson[];
  /** A call today with nobody Coverage tracks. */
  unnamedCalls: boolean;
  /** Emails already scheduled before tomorrow night. */
  ahead: number;
  calendarNote?: string;
  /** Said when the plan is old (it's only refreshed while Coverage is open somewhere). */
  stale?: string;
  jobLine?: string;
  /** "(as of Mon 11/17)" when the banks' numbers are old. */
  progressNote?: string;
}

export async function gatherNight(a: Account, app: string, day: string): Promise<Night> {
  const tracked = a.google?.read ? await trackStates(a.id) : {};
  const plan = a.digests[day];
  const sends = Object.values(await getSends(a.id));
  const cal = await calendarItems(a, day, tracked);
  const calIds = new Set(cal.items.map((i) => i.contactId));
  const fromPlan = planItems(a, day, tracked, sends, calIds, true);
  const items = [...cal.items, ...fromPlan.items];
  const until = nextTextDay(day);
  const queued = sends.filter((s) => {
    if (s.status !== "queued") return false;
    const d = localNow(a.tz, new Date(s.sendAt)).day;
    return d > day && d <= until;
  }).length;

  // Everyone you talked to today: on the calendar, or a call / chat the dashboard knows about (thank-you items).
  const people = a.people ?? [];
  const met = [...cal.met];
  for (const it of items)
    if (it.label === LABELS.thankToday && !met.some((m) => m.contactId === it.contactId)) {
      const p = people.find((x) => x.contactId === it.contactId);
      if (p) met.push({ contactId: p.contactId, name: p.name, bank: p.bank, linkedin: p.linkedin });
    }
  // Already logged today's conversation on the dashboard: no need to ask.
  const toLog = met.filter((m) => {
    const at = people.find((p) => p.contactId === m.contactId)?.loggedAt;
    return !at || localNow(a.tz, new Date(at)).day < day;
  });
  const planAge = a.planAt ? Date.now() - Date.parse(a.planAt) : Infinity;
  const progressAge = a.progress ? Date.now() - Date.parse(a.progress.at) : Infinity;
  return {
    items,
    toLog,
    unnamedCalls: !met.length && items.some((i) => i.label === LABELS.thankToday),
    ahead: Math.max(queued, plan?.queued ?? 0),
    calendarNote: cal.note,
    stale: !plan || planAge > 3 * 86_400_000 ? `Coverage last synced ${a.planAt ? shortDay(a.planAt, a.tz) : "a while ago"}: open it (${app}) so replies, check-ins and follow-ups here are current.` : undefined,
    jobLine: jobRunLine(a.jobRun, day, app) ?? undefined,
    progressNote: a.progress && progressAge > 36 * 3600_000 ? `(as of ${shortDay(a.progress.at, a.tz)})` : undefined,
  };
}
