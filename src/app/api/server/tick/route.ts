import { cleanLayout } from "@/lib/textLayout";
import { errorResponse } from "@/lib/server/http";
import { DIGEST_DAY, DIGEST_ERR, DIGEST_NOTE, DIGEST_PART, accountIds, appUrl, captureUrl, db, getSends, loadAccount, localNow, unseal, type Account } from "@/lib/server/accounts";
import { accessToken, infoSessionsOf, listEvents, plainText } from "@/lib/server/google";
import { verifyQstash } from "@/lib/server/jobs";
import { trackAccount, trackStates, type TrackState } from "@/lib/server/gmailTrack";
import { runApplied } from "@/lib/server/applied";
import { runOpenings } from "@/lib/server/openings";
import { ensureWatch } from "@/lib/server/gmailPush";
import { sweepDrafts } from "@/lib/server/draftSweep";
import { PgStore } from "@/lib/server/store";
import { planItems } from "@/lib/server/tonight";
import { sendWhatsApp } from "@/lib/server/whatsapp";
import { sendNtfy } from "@/lib/server/ntfy";
import { sendTelegram } from "@/lib/server/telegram";
import { channelNote, channelParts, channelsOf, sendEverywhere, type ChannelTally, type NightChannel } from "@/lib/nightChannels";
import { LABELS, TEXT_HOUR, afterCallLines, jobRunLine, nextTextDay, nightMessages, type CallPerson, type DigestItem } from "@/lib/digestFormat";
import { meetingReader, type MeetingAnswer } from "@/lib/meetingKind";
import { THANK_WITHIN } from "@/lib/meetings";
import { followUpTiming, reminderDue } from "@/lib/infoSessions";

export const maxDuration = 300;

/**
 * Calls from Google Calendar (owner, 2026-11-21: the text "isn't syncing with gcal"; it only read today's events):
 * - the last 7 days: a matched person with no email to them since the call started → thank-you (today's) / thank-you
 *   still owed (earlier days), interviews too; a chat / interview with nobody you track only for today, by its title;
 * - tomorrow: each call or interview → "Calls tomorrow: prep".
 * What counts is lib/meetingKind.ts: group events, clubs, friends and errands are left out.
 * Fails soft: the text still goes out without them, with a note.
 */
async function calendarItems(a: Account, day: string, tracked: Record<string, TrackState> = {}): Promise<{ items: DigestItem[]; met: CallPerson[]; note?: string }> {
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

type Listed = Awaited<ReturnType<typeof listEvents>>[number];
/** What the dashboard (or you) already sorted each event as; the server's own rules cover the rest. */
const answersOf = (a: Account) => new Map((a.meetings ?? []).map((m) => [m.id, m.kind]));
const eventOf = (e: Listed, answers: Map<string, MeetingAnswer>) => ({ id: e.id, title: e.summary, allDay: e.allDay, attendees: e.attendees, organizer: e.organizer, about: plainText(e.description).slice(0, 600), answer: answers.get(e.id) });

/**
 * After an interview (owner, 2026-12-24: "a thank-you email needed to be sent within 2 hours"): one text as soon as the
 * hourly run sees it has ended, with who to thank and by when. Not for HR's scheduling address, not once you've emailed
 * them, and not more than 2 hours after (the 9 PM text still lists it). Follows Reminders → Application news.
 */
async function interviewThanks(a: Account, app: string, events: Listed[]) {
  if (a.applied?.news === false) return 0;
  const now = Date.now();
  const ended = events.filter((e) => !e.allDay && Date.parse(e.end) <= now && now - Date.parse(e.end) < THANK_WITHIN);
  if (!ended.length) return 0;
  const people = a.people ?? [];
  const answers = answersOf(a);
  const read = meetingReader({ people, banks: [...(a.applied?.banks ?? []), ...(a.openings?.banks ?? [])].map((b) => b.name) });
  const tracked = a.google?.read ? await trackStates(a.id) : {};
  let sent = 0;
  for (const e of ended) {
    const m = read(eventOf(e, answers));
    if ((m.kind !== "interview" && m.kind !== "screen") || !m.thank) continue;
    const owed = m.people.filter((p) => ![p.thankedAt, tracked[p.contactId]?.result.lastEmailedAt].some((t) => t && Date.parse(t) >= Date.parse(e.start)));
    if (m.people.length && !owed.length) continue;
    const key = `ivthanks:${a.id}:${e.id}`;
    if ((await db().set(key, 1, { nx: true, ex: 259200 })) !== "OK") continue;
    const by = timeIn(a.tz, new Date(Date.parse(e.end) + THANK_WITHIN));
    const firm = m.firm ?? m.people[0]?.bank;
    const who = owed.length ? owed.map((p) => `${p.name}${p.email ? ` (${p.email})` : ""}`).join(", ") : `whoever interviewed you${firm ? ` at ${firm}` : ""}`;
    const text = `${m.kind === "screen" ? "HR call" : (m.round ?? "Interview")}${firm ? ` with ${firm}` : ""} just ended. Thank ${who} by ${by}. ${app}/owed`;
    if (await sendEverywhere(channelsOf(a), (ch) => sendOn(a, ch, "Coverage: thank-you due", text), new Map(), textSecrets(a))) sent++;
    else await db().del(key);
  }
  return sent;
}

const shortDay = (iso: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "numeric", day: "numeric" }).format(new Date(iso));

/**
 * The 9 PM text, every night (owner, 2026-11-21), as up to three messages (digestFormat.ts#nightMessages):
 * 📊 big banks (the dashboard's `progress`), ✅ to-do (calendar thank-yous for the last week, tomorrow's calls, and the
 * dashboard's plan: replies, check-ins, referrals), 📬 outreach (follow-ups, offices to fill). People the server has
 * emailed or followed up with since the dashboard last synced are left out. Returns whether a text went out.
 */
async function nightText(a: Account, app: string) {
  const id = a.id;
  const { day, hour } = localNow(a.tz);
  if (hour < TEXT_HOUR) return false;
  // Claim tonight first, so an overlapping run can't send it twice.
  const prev = await db().getset<string>(DIGEST_DAY(id), day);
  if (prev === day) return false;
  const tracked = a.google?.read ? await trackStates(id) : {};
  const plan = a.digests[day];
  const sends = Object.values(await getSends(id));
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
  const todoExtra: string[] = [];
  if (toLog.length || (!met.length && items.some((i) => i.label === LABELS.thankToday))) todoExtra.push(...afterCallLines(toLog, app, day));
  if (cal.note) todoExtra.push(cal.note);
  // The plan comes from the dashboard: say so when it's old (it's only refreshed while Coverage is open somewhere).
  const planAge = a.planAt ? Date.now() - Date.parse(a.planAt) : Infinity;
  if (!plan || planAge > 3 * 86_400_000)
    todoExtra.push(`⚠️ Coverage last synced ${a.planAt ? shortDay(a.planAt, a.tz) : "a while ago"}: open it (${app}) so replies, check-ins and follow-ups here are current.`);

  const outreachExtra: string[] = [];
  const ahead = Math.max(queued, plan?.queued ?? 0);
  if (ahead) outreachExtra.push(`Already scheduled before tomorrow night: ${ahead}`);
  const jobLine = jobRunLine(a.jobRun, day, app);
  if (jobLine) outreachExtra.push(jobLine);

  const progressAge = a.progress ? Date.now() - Date.parse(a.progress.at) : Infinity;
  const messages = nightMessages({
    items,
    progress: a.progress,
    progressNote: a.progress && progressAge > 36 * 3600_000 ? `(as of ${shortDay(a.progress.at, a.tz)})` : undefined,
    todoExtra,
    outreachExtra,
    app,
    maxLen: 1400,
    layout: cleanLayout(a.textLayout),
  });
  if (!messages.length) {
    await db().set(DIGEST_NOTE(id), `${day}: nothing to send tonight`);
    return false;
  }
  // Messages that already went out tonight (an earlier hour failed part-way): the retry sends only the rest, so a
  // failure on message 2 never repeats message 1 every hour.
  const part = await db().get<string>(DIGEST_PART(id));
  const done = part?.startsWith(`${day}|`) ? Number(part.slice(day.length + 1)) || 0 : 0;
  // Telegram, ntfy, then WhatsApp; a message counts once any of them took it (lib/nightChannels.ts), so the part counter
  // advances and a channel that's down (CallMeBot out of messages) never makes the other repeat message 1 every hour.
  const channels = channelsOf(a);
  const tallies = new Map<NightChannel, ChannelTally>();
  const secrets = textSecrets(a);
  let i = done;
  for (; i < messages.length; i++) {
    if (i > done) await new Promise((r) => setTimeout(r, 4000));
    const title = `Coverage: 9 PM text${messages.length > 1 ? ` (${i + 1}/${messages.length})` : ""}`;
    const ok = await sendEverywhere(channels, (ch) => sendOn(a, ch, title, messages[i]), tallies, secrets);
    if (!ok) break;
    await db().set(DIGEST_PART(id), `${day}|${i + 1}`, { ex: 86_400 });
  }
  const note = channelNote(day, messages.length, [...tallies.values()]);
  if (i >= messages.length) {
    await db().del(DIGEST_ERR(id));
    await db().set(DIGEST_NOTE(id), note);
    return true;
  }
  // Every channel failed on message i + 1: give the next hour a try, and tell the dashboard why.
  await db().set(DIGEST_DAY(id), prev ?? "");
  await db().set(DIGEST_ERR(id), `${day}: ${i ? `${i} of ${messages.length} sent, then ` : ""}no channel took message ${i + 1} · ${channelParts(messages.length, [...tallies.values()])}`);
  return false;
}

/** The bot token, the ntfy topic and the WhatsApp number: kept out of any stored error. */
function textSecrets(a: Account) {
  const out: string[] = [];
  try {
    if (a.telegram) out.push(unseal(a.telegram.token));
    if (a.ntfy) out.push(unseal(a.ntfy.topic));
    if (a.whatsapp) out.push(unseal(a.whatsapp.phone), unseal(a.whatsapp.apiKey));
  } catch {
    /* unreadable: the senders fail on their own */
  }
  return out;
}

/** One text through one channel; resolves with the channel's answer (CallMeBot's status), throws on failure. */
async function sendOn(a: Account, ch: NightChannel, title: string, text: string): Promise<string | void> {
  if (ch === "telegram") return sendTelegram(a, text);
  if (ch === "ntfy") return sendNtfy(a, title, text);
  return sendWhatsApp(a, text);
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekdayIn = (tz: string, at: Date) => WEEKDAYS.indexOf(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(at));
const timeIn = (tz: string, at: Date) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(at);

/**
 * Info-session reminders (any day, every hourly tick): a text 1–2 h before each timed info session on your calendar,
 * and one in the hour after it ends asking who you met (capture link) and when the thank-yous go out (Mon–Thu
 * tonight; Fri–Sun tonight or next week). Each is sent once (`isr:<id>:<event>:<kind>`); a failed send frees the
 * claim so the next hour retries. Returns how many texts went out.
 */
async function infoSessionReminders(a: Account, req: Request) {
  const channels = channelsOf(a);
  if (!a.google?.calendar || !channels.length) return 0;
  const now = Date.now();
  // One calendar read an hour, for these and for interviews that just ended.
  const events = await listEvents(await accessToken(a), new Date(now - 3 * 3600_000).toISOString(), new Date(now + 3 * 3600_000).toISOString());
  const sessions = infoSessionsOf(events).filter((s) => !s.allDay);
  let capture: string | undefined;
  const app = appUrl(req);
  let sent = await interviewThanks(a, app, events).catch((e: Error) => (console.warn(`[interview-thanks] ${a.id}: ${e.message.slice(0, 200)}`), 0));
  for (const s of sessions) {
    const start = new Date(s.start);
    const end = new Date(s.end);
    const kind = reminderDue(now, start.getTime(), end.getTime());
    if (!kind) continue;
    const key = `isr:${a.id}:${s.eventId}:${kind}`;
    if ((await db().set(key, 1, { nx: true, ex: 259200 })) !== "OK") continue;
    try {
      capture ??= await captureUrl(a, req);
      const title = s.title.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim() || "Info session";
      const review = `${app}/info-sessions?id=${encodeURIComponent(s.eventId)}`;
      let text: string;
      if (kind === "before") {
        const where = s.link ?? s.location;
        text = `📅 *${title}* at ${timeIn(a.tz, start)}${where ? ` (${where})` : ""}. Afterwards, send who you met: ${capture}`;
      } else {
        const wd = weekdayIn(a.tz, end);
        const when =
          followUpTiming(wd) === "tonight"
            ? `2) Thank-you emails go out tonight. Confirm names + draft: ${review}`
            : `2) It's ${WEEKDAYS[wd]}: send thank-yous tonight or next week? Pick here: ${review}`;
        text = `✅ *${title}* just ended. 1) Send who you met: ${capture} ${when}`;
      }
      // Sent when any channel took it; none → the claim is freed and the next hour retries.
      if (!(await sendEverywhere(channels, (ch) => sendOn(a, ch, "Coverage: info session", text), new Map()))) throw new Error("no channel took it");
      sent++;
    } catch {
      await db().del(key);
    }
  }
  return sent;
}

/**
 * Hourly (QStash schedule): applications confirmed by email (lib/server/applied.ts), banks that opened (lib/server/openings.ts), application news (lib/server/stages.ts), and for every account with a text channel: info-session reminders (any day, needs Calendar
 * access) and, every night from 9 PM local, the night's messages (Telegram, ntfy push, CallMeBot).
 */
export async function POST(req: Request) {
  try {
    await verifyQstash(req);
    let sent = 0;
    let sessionTexts = 0;
    let tracked = 0;
    let openings = 0;
    let applied = 0;
    for (const id of await accountIds()) {
      const a = await loadAccount(id);
      if (!a) continue;
      // Replies / thank-yous / intros first, so tonight's text is current.
      if (a.google?.read) tracked += await trackAccount(a, 60_000).catch(() => 0);
      // Gmail push (when set up): start or renew the 7-day watch.
      if (a.google?.read) await ensureWatch(a).catch((e: Error) => console.warn(`[gmail-push] watch ${a.id}: ${e.message.slice(0, 200)}`));
      // Open tracking: the image on drafts written in Gmail that have sat 10 minutes.
      if (a.tracking?.on) await sweepDrafts(a, req, { minGapMs: 5 * 60_000, budgetMs: 20_000 }).catch((e: Error) => console.warn(`[sweep] ${a.id}: ${e.message.slice(0, 200)}`));
      if (a.applied || a.openings) {
        const channels = channelsOf(a);
        const send = channels.length ? (title: string, text: string) => sendEverywhere(channels, (ch) => sendOn(a, ch, title, text), new Map(), textSecrets(a)) : null;
        // Applications confirmed by email: who to tell. First, so the opening alert knows you applied.
        const done = await runApplied(a, appUrl(req), send).catch((e: Error) => (console.warn(`[applied] ${a.id}: ${e.message.slice(0, 200)}`), { sent: 0, apps: [] }));
        applied += done.sent;
        // Banks that opened (Adventis emails, career boards): kept for the dashboard, texted when a channel is on.
        openings += await runOpenings(a, appUrl(req), send, done.apps).catch((e: Error) => (console.warn(`[openings] ${a.id}: ${e.message.slice(0, 200)}`), 0));
      }
      if (!channelsOf(a).length) continue;
      try {
        sessionTexts += await infoSessionReminders(a, req);
      } catch {
        // Calendar unreadable this hour (revoked, API off): the 9 PM text still goes out and mentions it.
      }
      if (await nightText(a, appUrl(req))) sent++;
    }
    // Postgres keeps expired rows until they are deleted (Redis drops them by itself).
    const store = db();
    if (store instanceof PgStore) await store.sweepExpired().catch((e: Error) => console.warn(`[store] sweep: ${e.message}`));
    return Response.json({ sent, sessionTexts, tracked, openings, applied });
  } catch (e) {
    return errorResponse(e);
  }
}
