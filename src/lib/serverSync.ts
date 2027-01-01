"use client";

import { starsOf, type Taste } from "./taste";
import { tasteOf } from "./tasteActions";
import { handoffItems } from "./handoff";
import { warmByBank } from "./followupsOverview";
import { create } from "zustand";
import { useStore } from "./store";
import { requireAccount, useSession } from "./session";
import { latestIso, uid } from "./util";
import { appliedWatch } from "./appliedWatch";
import { openedPatch, openingsWatch, type FoundOpening } from "./openingsWatch";
import { sectorsOf } from "./sectors";
import { nightPlan } from "./reminders";
import { reminderRows } from "./thinkAbout";
import { earliestSend, pendingFollowUpDraft, pendingSend } from "./followups";
import { FOLLOW_UP_SPREAD, pastRange, planSends, tooSoon, windowOf } from "./sendWindow";
import { planWithTiming, soonerWhenHot } from "./timingRun";
import { vpPlusWarning } from "./seniority";
import type { Contact } from "./types";
import { applyTracking, readReplies, trackList, type TrackStateWire } from "./referrals";
import { rulesOf } from "./jobReview";
import type { ApplyState } from "./apply";
import { googleClientId } from "./keys";
import { scheduledByRecipient } from "./gmail";
import { officeGapItems, officeGaps } from "./officeGaps";
import { buildCoverage } from "./coverage";
import { nightProgress } from "./nightProgress";
import { columnFor, columnsOf, isBankFirm } from "./processTracker";
import { targetSummer } from "./programs";
import type { RawHit } from "./opens";
import { OPEN_DAYS } from "./pixel";
import { matchTrackedSends, refreshMx, registerSwept } from "./trackingActions";
import type { SweptWire } from "./trackingView";
import { trackingArmOf } from "./outreach";
import { applyAsks } from "./applyAsks";
import { digestMailFor } from "./digestEmail";
import { ntfyFor } from "./nightChannels";
import { telegramFor } from "./telegram";
import { applyStages, stageTodos, type SeenStage } from "./stageWatch";

/**
 * The browser half of automatic sending (server half: app/api/server). The browser keeps the source of truth and
 * pushes the server what it needs while the dashboard is closed: which Gmail drafts to send when, and each day's 9am
 * WhatsApp text. The server reports back sends it made, which are applied to contacts here.
 */

export interface ServerStatus {
  email: string | null;
  whatsapp: boolean;
  /** The server pushes the 9 PM text to your ntfy topic too. */
  ntfy?: boolean;
  telegram?: boolean;
  /** The server may read your Google Calendar (for the 9 PM thank-you reminders). False = reconnect to add it. */
  calendar?: boolean;
  /** The server may read Gmail (hourly reply / thank-you / referral tracking). False = reconnect to add it. */
  gmailRead?: boolean;
  /** The server may read your Google Docs (chat notes docs). False = reconnect to add it. */
  docs?: boolean;
  lastDigestDay?: string | null;
  lastDigestError?: string | null;
  /** The last 9 PM text: how many messages and CallMeBot's reply, or "nothing to send tonight". */
  lastDigestNote?: string | null;
  /** The last digest email: "2027-01-01: sent, 5 to do", or why it didn't go. */
  lastDigestEmail?: string | null;
  /** Opening alerts: when the server last read Adventis' emails / the career boards, and how many banks it saw open. */
  openings?: { found: number; mailAt?: string; boardsAt?: string; error?: string };
  /** "You applied" texts: when the server last read application emails, and the newest confirmation it found. */
  applied?: { at?: string; error?: string; last?: { firm: string; at: string }; lastNews?: { firm: string; kind: string; at: string } };
  syncedAt?: string;
  error?: string;
}
export const useServerStatus = create<{ status: ServerStatus | null }>(() => ({ status: null }));

const rand = (n: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

type AppliedWire = Omit<NonNullable<ServerStatus["applied"]>, "lastNews"> & { stages?: (SeenStage & { firm: string })[] };
type OpeningsWire = { found: FoundOpening[]; mailAt?: string; boardsAt?: string; error?: string };

/** This browser's server account, made on first use. */
function account() {
  const s = useStore.getState();
  if (s.settings.server?.id) return s.settings.server;
  const server = { id: rand(18), token: rand(32) };
  s.setSettings((x) => ({ ...x, server }));
  return server;
}

async function call<T>(path: string, body: unknown): Promise<T> {
  requireAccount("connect your Google account");
  const a = account();
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${a.id}.${a.token}` }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `Server error ${res.status}`);
  return j;
}

/** An authenticated call to the automatic-sending server (same account as syncServer), for other pages (info sessions). */
export function serverCall<T>(path: string, body: unknown): Promise<T> {
  return call<T>(path, body);
}

/** Send the user to Google to give the server Gmail access; comes back to `returnTo` with ?server=connected. */
export async function connectServer(returnTo = "/reminders") {
  const { url } = await call<{ url: string }>("/api/server/google/start", { returnTo, loginHint: useSession.getState().user?.email || useStore.getState().settings.profile.email || undefined });
  window.location.href = url;
}

export async function disconnectServer() {
  if (!useStore.getState().settings.server?.id) return;
  await call("/api/server/disconnect", {});
  const st = useStore.getState();
  st.setSettings((x) => ({ ...x, server: undefined }));
  for (const c of st.contacts) if (c.serverSend) st.updateContact(c.id, { serverSend: undefined });
  useServerStatus.setState({ status: null });
}

/** Called once when Google redirects back (?server=connected&email=…). */
export function markServerConnected(email: string) {
  useStore.getState().setSettings((x) => (x.server ? { ...x, server: { ...x.server, email, connectedAt: new Date().toISOString() } } : x));
}

type Finished = { draftId: string; contactId: string; step: number; status: "queued" | "sent" | "failed" | "missing"; messageId?: string; threadId?: string; doneAt?: string; error?: string };

/** Apply what the server did (sent / couldn't send). Returns the draft ids to acknowledge. */
function applyFinished(list: Finished[]) {
  const st = useStore.getState();
  const ack: string[] = [];
  const problems: string[] = [];
  for (const f of list) {
    if (f.status === "queued") continue;
    ack.push(f.draftId);
    const c = st.contacts.find((x) => x.id === f.contactId);
    if (!c || c.serverSend?.draftId !== f.draftId) continue;
    const at = f.doneAt ?? new Date().toISOString();
    if (f.status === "sent") {
      const prev = latestIso(c.lastEmailedAt, c.lastTouchAt ?? c.sentAt);
      const log = f.step > 0 && prev ? [...(c.followUpLog ?? []), { step: f.step, at, gapDays: Math.round((Date.parse(at) - Date.parse(prev)) / 86_400_000) }] : c.followUpLog;
      const patch: Partial<Contact> =
        f.step === 0
          ? { status: "sent", sentAt: c.sentAt ?? at, lastTouchAt: at, threadId: f.threadId ?? c.threadId, draft: c.draft && { ...c.draft, gmailDraftId: undefined } }
          : { status: "followed_up", followUps: Math.max(c.followUps, f.step), lastTouchAt: at, threadId: f.threadId ?? c.threadId, followUpDraft: undefined, followUpLog: log };
      st.updateContact(c.id, { ...patch, serverSend: undefined }, { at, type: "note", note: f.step === 0 ? "First email sent automatically" : `Follow-up #${f.step} sent automatically` });
    } else {
      st.updateContact(c.id, { serverSend: undefined, ...(f.status === "missing" ? { followUpDraft: f.step ? undefined : c.followUpDraft } : {}) }, { at, type: "note", note: `Automatic send didn't happen: ${f.error ?? f.status}` });
      // Cancelled on purpose (the Claude connector's cancel_send) isn't a problem to flag.
      if (f.error !== "Cancelled from Claude") problems.push(`${c.name}: ${f.error ?? f.status}`);
    }
  }
  return { ack, problems };
}

let inflight: Promise<ServerStatus | null> | null = null;
/** Pixel hits stored from the last answer (`id|at`): the next sync acks them so the server drops them. */
let pendingOpensAck: string[] = [];
/** Pages of opens read per sync at most (500 each). */
const MAX_OPEN_PAGES = 10;
type OpensWire = { opens?: RawHit[]; moreOpens?: boolean };

/**
 * Open tracking needs the server's hits while it's on, and while a tracked email may still have opens coming: the
 * server records them for OPEN_DAYS after the pixel was made and keeps unread hits up to 30 days more.
 */
const OPENS_READ_MS = (OPEN_DAYS + 30) * 86_400_000;
const wantsOpens = (st: ReturnType<typeof useStore.getState>, now = Date.now()) =>
  !!st.settings.tracking?.on || st.tracking.messages.some((m) => now - Date.parse(m.createdAt) < OPENS_READ_MS);

/** One sync call that also acks the opens stored last time; stores the opens it returns (acked next call). */
async function callWithOpens<T extends OpensWire>(body: Record<string, unknown>): Promise<T> {
  const r = await call<T>("/api/server/sync", { ...body, opensAck: pendingOpensAck });
  pendingOpensAck = [];
  if (r.opens?.length) {
    useStore.getState().addHits(r.opens);
    pendingOpensAck = r.opens.map((h) => `${h.id}|${h.at}`);
  }
  return r;
}

/**
 * The body for reading opens only. The route then skips the account save, the send queue, digests and Gmail tracking;
 * there is no `sends` list at all, so a page of opens can never cancel a queued send.
 */
export function opensOnlyBody(tz: string) {
  return { tz, opens: true, opensOnly: true } as const;
}
const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";

/** More opens waiting on the server: keep reading opens-only pages (each call acks the previous page). */
async function drainOpens(r: OpensWire) {
  for (let i = 0; r.moreOpens && i < MAX_OPEN_PAGES; i++) r = await callWithOpens<OpensWire>(opensOnlyBody(localTz()));
}

/** After a sync: sent dates for tracked emails, and Google-or-not for new recipient domains (never fails the sync). */
async function trackingUpkeep() {
  try {
    matchTrackedSends();
    await refreshMx();
  } catch {
    /* next sync tries again */
  }
}

/** Open tracking without automatic sending (no Google email recorded here): read the pixel hits only. */
async function syncOpensOnly() {
  const r = await callWithOpens<OpensWire>(opensOnlyBody(localTz()));
  await drainOpens(r);
  await trackingUpkeep();
}

const queuedSends = (contacts: Contact[]) =>
  contacts.filter((c) => c.serverSend).map((c) => ({ draftId: c.serverSend!.draftId, contactId: c.id, name: c.name, step: c.serverSend!.step, sendAt: c.serverSend!.sendAt }));
/** Reply texts read by the AI since the last sync: the server deletes them on the next one. */
let pendingAck: { contactId: string; ids: string[] }[] = [];
/** Draft-sweep images registered here since the last sync: the server forgets them on the next one. */
let pendingSweepAck: string[] = [];

/** Push the queue + digest plan, pull results. No-op until Gmail has been connected for the server. */
/** Every text night also lists the offices that aren't maxed out (lib/officeGaps.ts), after the people. */
function withOfficeGaps(plan: ReturnType<typeof nightPlan>, st: ReturnType<typeof useStore.getState>) {
  let items: ReturnType<typeof officeGapItems> = [];
  try {
    const cap = Math.max(1, st.settings.followUp.livePerBank);
    items = officeGapItems(officeGaps({ contacts: st.contacts, tables: st.tables, targets: st.targets, coverage: st.coverage, banks: st.banks, followUp: st.settings.followUp }), cap);
  } catch {
    /* coverage couldn't be built: the people still go out */
  }
  if (!items.length) return plan;
  return Object.fromEntries(Object.entries(plan).map(([day, d]) => [day, { ...d, items: [...d.items, ...items] }]));
}

/** Application emails owed as of a moment (lib/applyAsks.ts), for tonight's list and the previews. */
export const asksFrom = (st: ReturnType<typeof useStore.getState>) => (now: number) =>
  applyAsks({ contacts: st.contacts, jobs: st.apply.jobs, targets: st.targets, board: st.coverage.processAt, asks: st.coverage.asks, targetSummer: targetSummer([st.apply.profile.gradDate, st.settings.profile.year]) }, now);

/** Your top 10 as the server keeps it (no dates / flags). */
const tasteBody = (t: Taste | null) => (t ? { firms: t.firms.slice(0, 10).map((f) => ({ key: f.key, name: f.name, teams: f.teams, ...(f.offices ? { offices: f.offices } : {}) })), offices: t.offices } : null);

/** The text's "Big banks" message (lib/nightProgress.ts). Never fails the sync: no message 1 tonight instead. */
/** `all`: include every bank + the warm list even before a layout is saved (the text builder's preview). */
export function progressFor(st: ReturnType<typeof useStore.getState>, opts: { all?: boolean } = {}) {
  try {
    // Banks only (RCLCO isn't one), on your target summer's board.
    const rows = buildCoverage({ contacts: st.contacts, tables: st.tables, targets: st.targets, coverage: { ...st.coverage, plan: undefined }, banks: st.banks, followUp: st.settings.followUp }).filter((r) => isBankFirm(r, st.coverage));
    const target = targetSummer([st.apply.profile.gradDate, st.settings.profile.year]);
    const cols = columnsOf(st.coverage);
    const custom = opts.all || !!st.settings.textLayout;
    const p = nightProgress({
      all: custom,
      rows,
      contacts: st.contacts,
      banks: st.banks,
      followUp: st.settings.followUp,
      jobs: st.apply.jobs,
      target,
      starred: starsOf(tasteOf(st)),
      taste: tasteOf(st),
      columnOf: (key) => {
        const row = rows.find((r) => r.key === key);
        const id = row ? columnFor(row, st.coverage, st.apply.jobs, { cycle: target, target }).id : undefined;
        return cols.find((c) => c.id === id)?.label;
      },
    });
    // Your own text's Warm block: everyone you're in touch with (name, bank, last email, what you owe them).
    if (custom) p.warm = warmByBank(st.contacts).flatMap((g) => g.people.map((w) => ({ name: w.c.name, bank: g.bank, lastAt: w.lastAt, owed: w.owed }))).slice(0, 300);
    return p;
  } catch {
    return undefined;
  }
}

/**
 * What the server watches for opening alerts (lib/openingsWatch.ts) and "you applied" texts (lib/appliedWatch.ts);
 * null = off. The applied list goes along with either, so an opening alert knows what you just applied to. Never
 * fails the sync.
 */
function watchesFor(st: ReturnType<typeof useStore.getState>) {
  const openings = st.settings.alerts?.openings !== false;
  const text = st.settings.alerts?.applied !== false;
  const news = st.settings.alerts?.news !== false;
  if (!openings && !text && !news) return { openings: null, applied: null };
  try {
    const rows = buildCoverage({ contacts: st.contacts, tables: st.tables, targets: st.targets, coverage: { ...st.coverage, plan: undefined }, banks: st.banks, followUp: st.settings.followUp });
    const summer = targetSummer([st.apply.profile.gradDate, st.settings.profile.year]);
    const mine = { rows, coverage: st.coverage, contacts: st.contacts, jobs: st.apply.jobs, summer };
    return {
      openings: openings ? openingsWatch({ ...mine, boards: st.apply.finder?.boards ?? [], taste: tasteOf(st), sectors: sectorsOf(st.settings.recruiting) }) : null,
      applied: appliedWatch({ ...mine, text, news }),
    };
  } catch {
    return { openings: undefined, applied: undefined };
  }
}

/** Application news the server read (interview, test, offer, no) → your tracked jobs, the Process board and To-do (lib/stageWatch.ts). */
function applyNews(news: (SeenStage & { firm: string })[]) {
  const st = useStore.getState();
  const jobs = applyStages(st.apply.jobs, news, () => uid("job"));
  if (jobs !== st.apply.jobs) {
    st.setApply((a) => ({ ...a, jobs: applyStages(a.jobs, news, () => uid("job")) }));
    void import("./jobReviewRun").then((m) => m.assignSheetRows()).catch(() => undefined);
  }
  const todos = stageTodos(news, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const have = st.coverage.reminders ?? {};
  const add = todos.filter((t) => (have[t.id] ? t.done && !have[t.id].done : !t.done));
  if (add.length)
    st.setCoverage((c) => ({ ...c, reminders: { ...(c.reminders ?? {}), ...Object.fromEntries(add.map((t) => [t.id, c.reminders?.[t.id] ? { ...c.reminders[t.id], done: t.done } : { ...t, source: "manual" as const }])) } }));
}

/** Banks the server saw open → their "SA opened" dates (a date you set stays). */
function applyOpenings(found: FoundOpening[]) {
  const patch = openedPatch(useStore.getState().coverage.opened, found);
  if (Object.keys(patch).length) useStore.getState().setCoverage((c) => ({ ...c, opened: { ...(c.opened ?? {}), ...patch } }));
}

export function syncServer(): Promise<ServerStatus | null> {
  if (inflight) return inflight;
  inflight = (async () => {
    const st = useStore.getState();
    const srv = st.settings.server;
    if (!srv?.id) return null;
    if (!srv.email) {
      if (wantsOpens(st)) await syncOpensOnly().catch(() => undefined);
      return null;
    }
    const opens = wantsOpens(st);
    const k = st.settings.keys;
    const whatsappOn = !!(k.whatsappPhone && k.whatsappApiKey) && st.settings.alerts?.whatsappDaily !== false;
    const ntfy = ntfyFor(st.settings);
    // The 9 PM text goes out when any channel is on (owner, 2026-12-18: ntfy, since CallMeBot ran out).
    const telegram = telegramFor(st.settings);
    const textOn = whatsappOn || !!ntfy || !!telegram;
    const digestEmail = digestMailFor(st.settings);
    // Tonight's list goes up for the texts or the digest email.
    const nightOn = textOn || !!digestEmail;
    const body = {
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles",
      whatsapp: whatsappOn ? { phone: k.whatsappPhone, apiKey: k.whatsappApiKey } : null,
      ntfy,
      telegram,
      digestEmail,
      digests: nightOn ? withOfficeGaps(nightPlan(st.contacts, st.banks, st.settings.followUp, 14, reminderRows(st.contacts, st.coverage.reminders), asksFrom(st)), st) : {},
      progress: nightOn ? progressFor(st) : undefined,
      // Your top 10 (kept on the server for notifications).
      taste: tasteBody(tasteOf(st)),
      // Your own text's layout (null = Standard); the server renders tonight's text with it.
      textLayout: st.settings.textLayout ?? null,
      // People you're talking to, so the server can match today's Google Calendar events to them for thank-you reminders.
      people: nightOn ? calendarPeople(st.contacts) : [],
      // What each meeting around now was, as sorted here (with your answers): the texts never call an interview a chat.
      meetings: meetingsNear(st.coverage.meetings),
      // Everyone the server should watch in Gmail for replies, thank-yous and intros (used only with read access).
      track: trackList(st.contacts),
      jobRun: jobRunOf(st.apply),
      // Banks to text you about the day they open (and their career boards); who to tell when a firm confirms you applied.
      ...watchesFor(st),
      trackAck: pendingAck,
      sends: queuedSends(st.contacts),
      handoff: handoffItems(st.contacts),
      ack: [] as string[],
      opens,
      tracking: st.settings.tracking?.on
        ? {
            on: true,
            sweep: st.settings.tracking.sweep !== false,
            // E5's no-tracking group: their first email must stay without the image.
            // E5's no-tracking group, and anyone you've moved on from (their old drafts are left as they are).
            skip: st.contacts
              .filter((c) => c.email && ((!c.sentAt && trackingArmOf(c) === "untracked") || c.status === "ignored"))
              .map((c) => c.email!.toLowerCase())
              .slice(0, 500),
          }
        : { on: false, sweep: false },
      sweepAck: pendingSweepAck,
    };
    try {
      let r = await callWithOpens<ServerStatus & OpensWire & { sends: Finished[]; tracking?: Record<string, TrackStateWire>; swept?: SweptWire[]; openings?: OpeningsWire; applied?: AppliedWire }>(body);
      pendingAck = [];
      pendingSweepAck = registerSwept(r.swept ?? []);
      if (r.tracking) {
        applyTracking(r.tracking);
        // Not awaited by the status: the AI read can take a few seconds.
        void readReplies(r.tracking).then((ack) => (pendingAck = [...pendingAck, ...ack]));
      }
      const seenOpen = r.openings;
      const newsWire = r.applied?.stages ?? [];
      const latest = [...newsWire].filter((x) => x.kind !== "done").sort((x, y) => y.at.localeCompare(x.at))[0];
      const seenApplied = r.applied && { at: r.applied.at, error: r.applied.error, last: r.applied.last, ...(latest ? { lastNews: { firm: latest.firm, kind: latest.kind, at: latest.at } } : {}) };
      if (newsWire.length) applyNews(newsWire);
      if (seenOpen?.found.length) applyOpenings(seenOpen.found);
      const { ack, problems } = applyFinished(r.sends);
      if (ack.length) {
        const after = useStore.getState().contacts.filter((c) => c.serverSend);
        r = await callWithOpens({ ...body, trackAck: [], openings: undefined, applied: undefined, sweepAck: pendingSweepAck, sends: queuedSends(after), ack });
        pendingSweepAck = [];
      }
      if (opens) {
        await drainOpens(r);
        await trackingUpkeep();
      }
      const status: ServerStatus = { email: r.email, whatsapp: r.whatsapp, ntfy: r.ntfy, telegram: r.telegram, calendar: r.calendar, gmailRead: r.gmailRead, docs: r.docs, lastDigestDay: r.lastDigestDay, lastDigestError: r.lastDigestError, lastDigestNote: r.lastDigestNote, lastDigestEmail: r.lastDigestEmail, openings: seenOpen && { ...seenOpen, found: seenOpen.found.length }, applied: seenApplied, syncedAt: new Date().toISOString(), error: problems.length ? problems.join("; ") : undefined };
      useServerStatus.setState({ status });
      return status;
    } catch (e) {
      const status: ServerStatus = { email: srv.email ?? null, whatsapp: false, error: (e as Error).message };
      useServerStatus.setState({ status });
      throw e;
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** The "press Search" reminder for the 9 PM text, from Applications → Find jobs → What jobs I want. */
function jobRunOf(apply: ApplyState) {
  const r = rulesOf(apply.finder.rules, apply.profile.gradDate).reminder;
  return r.on ? { lastAt: apply.finder.lastRunAt, everyDays: r.everyDays } : null;
}

/**
 * Who a calendar event could be with (name + email, nothing else): everyone you've emailed or are talking to.
 * Engaged people first (replied / met / call), and only they can match by first name alone. It used to be only
 * the engaged ones (30 on the owner's data), so a chat booked with anyone else never showed up in the text.
 */
const engagedWith = (c: Contact) => !!(c.call || c.interviews?.length || c.repliedAt || c.metAt?.length || c.chats?.length || c.referral || ["replied", "call_scheduled", "done"].includes(c.status));
function calendarPeople(contacts: Contact[]) {
  return contacts
    .filter((c) => c.status !== "ignored" || engagedWith(c))
    .filter((c) => engagedWith(c) || (!!c.email && (!!c.sentAt || ["sent", "followed_up", "drafted"].includes(c.status))))
    .sort((a, b) => Number(engagedWith(b)) - Number(engagedWith(a)))
    .slice(0, 600)
    .map((c) => ({
      engaged: engagedWith(c),
      contactId: c.id,
      name: c.name,
      email: c.email || undefined,
      thankedAt: latestIso(c.lastEmailedAt, c.handledAt),
      bank: c.bank || undefined,
      linkedin: /linkedin\.com\/in\//i.test(c.linkedin) ? c.linkedin.slice(0, 300) : undefined,
      loggedAt: c.chats?.reduce<string | undefined>((m, x) => (!m || x.at > m ? x.at : m), undefined),
    }));
}

/** The last 9 days and the next 45 (the calendar reads go no further), newest first. Unsure ones go as the best guess. */
function meetingsNear(recs: import("./meetings").Meetings | undefined, now = Date.now()) {
  return Object.values(recs ?? {})
    .filter((r) => !r.id.startsWith("c:") && Date.parse(r.at) > now - 9 * 86_400_000 && Date.parse(r.at) < now + 45 * 86_400_000 && (r.kind !== "no" || r.by === "you"))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 200)
    .map((r) => ({ id: r.id, kind: r.kind }));
}

/** The Gmail draft the server would send next for this person, and which email it is (0 = first, n = follow-up #n). */
export function sendableDraft(c: Contact): { draftId: string; step: number } | null {
  const fu = pendingFollowUpDraft(c);
  if (fu && (c.status === "sent" || c.status === "followed_up")) return { draftId: fu.gmailDraftId, step: fu.step };
  if (c.status === "drafted" && c.draft?.gmailDraftId && !c.sentAt) return { draftId: c.draft.gmailDraftId, step: 0 };
  return null;
}

/**
 * Queue these people's Gmail drafts in your send window (Settings → Email → Sending; default 9–11 AM their time,
 * weekdays), spread a few minutes apart around sends already queued. Returns how many.
 */
/** The gap (days) a follow-up's earliest day stands for: your follow-up setting minus the spread (7 → 6). */
const minGap = () => Math.max(1, useStore.getState().settings.followUp.firstAfterDays - FOLLOW_UP_SPREAD);

const stepOf = (c: Contact) => c.serverSend?.step ?? sendableDraft(c)?.step ?? 0;
const usualNotBefore = (c: Contact) => earliestSend(c, useStore.getState().settings.followUp, stepOf(c));

/** The earliest a queued / to-be-queued email to this person may go out (follow-ups only; day 4 when they keep opening it). */
export function notBeforeOf(c: Contact) {
  return soonerWhenHot(c, usualNotBefore(c));
}

/**
 * People who already have an email waiting in Gmail's Schedule send: Coverage must not queue a second one to them.
 * Their `scheduledAt` is recorded (so they show as scheduled, not due). Gmail isn't asked when it isn't reachable.
 */
export async function gmailScheduledOverlap(contacts: Contact[]) {
  const st = useStore.getState();
  const clientId = googleClientId(st.settings);
  // A check, not an action: the demo has no Gmail to read, so it never asks the demo to sign in.
  if (!clientId || !contacts.length || useSession.getState().mode === "demo") return new Map<string, string>();
  const sched = await scheduledByRecipient(clientId).catch(() => null);
  const out = new Map<string, string>();
  if (!sched) return out;
  for (const c of contacts) {
    const at = [c.email, ...(c.aliases ?? [])].map((e) => e && sched.get(e.toLowerCase())).find(Boolean);
    if (!at) continue;
    out.set(c.id, at);
    if (c.scheduledAt !== at) st.updateContact(c.id, { scheduledAt: at }, { at: new Date().toISOString(), type: "note", note: "Already scheduled in Gmail (Schedule send): Coverage didn't queue another" });
  }
  return out;
}

export async function queueSends(contacts: Contact[], why = new Map<string, string>(), overlap: string[] = []) {
  const st = useStore.getState();
  // Never two emails at once: anyone with a Gmail Schedule-send email waiting is left out (owner, 2026-10-27).
  const inGmail = await gmailScheduledOverlap(contacts);
  for (const c of contacts) if (inGmail.has(c.id)) overlap.push(c.name);
  // On the "to schedule in Gmail" list: Gmail sends it, not Coverage (lib/handoff.ts).
  // (followups.ts#pendingSend: a hand-off for an email that already went out doesn't block the next one.)
  contacts = contacts.filter((c) => {
    const p = pendingSend(c);
    return !inGmail.has(c.id) && (!p || p.how === "coverage");
  });
  const ids = new Set(contacts.map((c) => c.id));
  // Your rule: no VP and above (unless one of your exception ties applies). Never sent automatically.
  const ready = contacts
    .filter((c) => {
      const w = vpPlusWarning(c, st.settings.outreach);
      return !w || !!w.tie;
    })
    .map((c) => ({ c, d: sendableDraft(c) }))
    .filter((x): x is { c: Contact; d: { draftId: string; step: number } } => !!x.d);
  const taken = st.contacts.filter((c) => c.serverSend && !ids.has(c.id)).map((c) => new Date(c.serverSend!.sendAt));
  const steps = new Map(ready.map((x) => [x.c.id, x.d.step]));
  const plan = planWithTiming(ready.map((x) => x.c), { isFollowUp: (c) => (steps.get(c.id) ?? 0) > 0, taken, notBefore: notBeforeOf, why, minGapDays: minGap() });
  for (const { c, d } of ready) {
    const at = plan.get(c.id);
    if (at) st.updateContact(c.id, { serverSend: { draftId: d.draftId, step: d.step, sendAt: at.toISOString(), queuedAt: new Date().toISOString(), why: why.get(c.id) } });
  }
  if (plan.size) await syncServer();
  return plan.size;
}

/** Move every queued send into the current send window (after changing it in Settings). Returns how many moved. */
export async function rescheduleQueued() {
  const st = useStore.getState();
  const queued = st.contacts.filter((c) => c.serverSend && new Date(c.serverSend.sendAt) > new Date());
  const plan = planSends(queued, windowOf(st.settings), { notBefore: notBeforeOf, minGapDays: minGap() });
  for (const c of queued) {
    const at = plan.get(c.id);
    if (at) st.updateContact(c.id, { serverSend: { ...c.serverSend!, sendAt: at.toISOString() } });
  }
  if (plan.size) await syncServer();
  return plan.size;
}

/** Queued follow-ups set to go out sooner than the spacing allows (`earliestSend`), e.g. 5 days after the last one. */
export function earlySends(contacts: Contact[]) {
  return contacts.filter((c) => {
    if (!c.serverSend || new Date(c.serverSend.sendAt) <= new Date()) return false;
    return tooSoon(new Date(c.serverSend.sendAt), notBeforeOf(c), c, windowOf(useStore.getState().settings));
  });
}

/**
 * Queued follow-ups set past the 6-8 day range after your last email when a day inside it was open: planned before
 * spacing counted whole days (Joseph Nichols, first email Thu 10/15, was queued for Tue 10/27 instead of Thu 10/22).
 * Days inside the range are chosen at random on purpose (gap / weekday data), so only sends beyond it are listed.
 */
export function lateSends(contacts: Contact[], now = new Date()) {
  const w = windowOf(useStore.getState().settings);
  const out: { c: Contact; from: Date; to: Date }[] = [];
  for (const c of contacts) {
    if (!c.serverSend || new Date(c.serverSend.sendAt) <= now) continue;
    const nb = usualNotBefore(c);
    if (!nb) continue;
    const from = new Date(c.serverSend.sendAt);
    if (!pastRange(from, nb, c, w)) continue;
    // The first allowed day in the range (deterministic, so the banner doesn't flicker).
    const to = planSends([c], w, { now, notBefore: usualNotBefore, jitter: () => 0 }).get(c.id);
    if (to && !pastRange(to, nb, c, w) && to < from) out.push({ c, from, to });
  }
  return out;
}

/** Move the sends `lateSends` found to a random day inside the 6-8 day range (around everyone else's sends). */
export async function moveLateSends() {
  const st = useStore.getState();
  const moved: { name: string; from: Date; to: Date }[] = [];
  for (const { c } of lateSends(st.contacts)) {
    const fresh = useStore.getState().contacts;
    const cur = fresh.find((x) => x.id === c.id);
    if (!cur?.serverSend) continue;
    const taken = fresh.filter((x) => x.serverSend && x.id !== c.id).map((x) => new Date(x.serverSend!.sendAt));
    const why = new Map<string, string>();
    const to = planSends([cur], windowOf(st.settings), { taken, notBefore: usualNotBefore, why, minGapDays: minGap() }).get(c.id);
    const from = new Date(cur.serverSend.sendAt);
    if (!to || to >= from) continue;
    moved.push({ name: c.name, from, to });
    st.updateContact(c.id, { serverSend: { ...cur.serverSend, sendAt: to.toISOString(), why: why.get(c.id) } }, { at: new Date().toISOString(), type: "note", note: "Queued follow-up moved earlier: it was past the 6-8 day range" });
  }
  if (moved.length) await syncServer();
  return moved;
}

/** Move only the too-early sends to their first allowed slot; everyone else keeps theirs. Returns what moved. */
export async function fixEarlySends() {
  const st = useStore.getState();
  const early = earlySends(st.contacts);
  const ids = new Set(early.map((c) => c.id));
  const taken = st.contacts.filter((c) => c.serverSend && !ids.has(c.id)).map((c) => new Date(c.serverSend!.sendAt));
  const plan = planSends(early, windowOf(st.settings), { taken, notBefore: notBeforeOf, minGapDays: minGap() });
  const moved: { name: string; from: string; to: Date }[] = [];
  for (const c of early) {
    const at = plan.get(c.id);
    if (!at) continue;
    moved.push({ name: c.name, from: c.serverSend!.sendAt, to: at });
    st.updateContact(c.id, { serverSend: { ...c.serverSend!, sendAt: at.toISOString() } }, { at: new Date().toISOString(), type: "note", note: "Queued follow-up moved: it was sooner than your follow-up spacing" });
  }
  if (moved.length) await syncServer();
  return moved;
}

export async function cancelSend(c: Contact) {
  useStore.getState().updateContact(c.id, { serverSend: undefined });
  await syncServer();
}

/** Move one queued send to a new time (Follow-ups → Scheduled → Change). */
export async function rescheduleOne(c: Contact, at: Date) {
  if (!c.serverSend) throw new Error(`${c.name} has nothing queued.`);
  if (at.getTime() < Date.now() + 2 * 60_000) throw new Error("Pick a time at least a couple of minutes from now.");
  useStore.getState().updateContact(c.id, { serverSend: { ...c.serverSend, sendAt: at.toISOString() } });
  await syncServer();
}

/**
 * Apply a batch plan (Follow-ups → "Schedule / change day…"): move queued sends, queue drafts that weren't yet.
 * VP+ without an exception tie and people with no Gmail draft are left out (returned in `skipped`).
 */
export async function applySchedule(plan: Map<string, Date>) {
  const st = useStore.getState();
  const skipped: string[] = [];
  let n = 0;
  const inGmail = await gmailScheduledOverlap(st.contacts.filter((c) => plan.has(c.id)));
  for (const [id, at] of plan) {
    const c = st.contacts.find((x) => x.id === id);
    if (!c) continue;
    if (inGmail.has(c.id)) {
      skipped.push(`${c.name} (already scheduled in Gmail)`);
      continue;
    }
    const w = vpPlusWarning(c, st.settings.outreach);
    if (w && !w.tie) {
      skipped.push(`${c.name} (VP+)`);
      continue;
    }
    if (c.serverSend) st.updateContact(c.id, { serverSend: { ...c.serverSend, sendAt: at.toISOString() } });
    else {
      const d = sendableDraft(c);
      if (!d) {
        skipped.push(`${c.name} (no Gmail draft yet)`);
        continue;
      }
      st.updateContact(c.id, { serverSend: { draftId: d.draftId, step: d.step, sendAt: at.toISOString(), queuedAt: new Date().toISOString() } });
    }
    n++;
  }
  if (n) await syncServer();
  return { n, skipped };
}
