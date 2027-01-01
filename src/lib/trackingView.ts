import { labelHits, openRate, openSummary, type TrackedMessage } from "./opens";
import { tzLabel } from "./availability";
import { recipientTz } from "./sendWindow";
import { lastEmailOf } from "./followups";
import type { UntrackedMail } from "./sentPixels";
import type { Contact } from "./types";

/**
 * What the Email tracking page, the opened badges and the lab show, derived from `state.tracking` (pure: no store, no
 * fetch). Only `person` opens count (lib/opens.ts#labelHits decides).
 */

type Mx = Record<string, "google" | "other">;
export type OpenInfo = ReturnType<typeof openSummary>;

export const myTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";

/** The recipient's zone: their office when they're a contact, else yours. */
export const tzFor = (c: Pick<Contact, "region" | "location"> | undefined) => (c ? recipientTz(c) : myTz());

/** "Tue 9:14 AM ET" in a zone. */
export function whenIn(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return `${new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).format(d)} ${tzLabel(tz, d)}`;
  } catch {
    // an unknown zone: your own time, labelled
    const mine = myTz();
    return `${new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }).format(d)} ${tzLabel(mine, d)}`;
  }
}

/** "Tue, Oct 27, 9:14 AM PT" in your zone (hover text). */
export const whenMine = (iso: string) => {
  const tz = myTz();
  return `${new Date(iso).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ${tzLabel(tz, new Date(iso))}`;
};

export function kindLabel(m: Pick<TrackedMessage, "kind" | "step">): string {
  if (m.kind === "first") return "First email";
  if (m.kind === "follow-up") return `Follow-up #${m.step ?? 1}`;
  if (m.kind === "thank-you") return "Thank-you";
  if (m.kind === "reply") return "Reply";
  if (m.kind === "test") return "Test to yourself";
  if (m.kind === "check-in") return "Check-in";
  if (m.kind === "applied") return "Application email";
  return "Sent from Gmail";
}

/** Did they write back after this email went out? */
export function repliedAfter(m: Pick<TrackedMessage, "sentAt">, c: Pick<Contact, "repliedAt" | "lastHeardAt"> | undefined): boolean {
  if (!m.sentAt || !c) return false;
  const sent = Date.parse(m.sentAt);
  return [c.repliedAt, c.lastHeardAt].some((x) => !!x && Date.parse(x) >= sent);
}

/** Firm for a row: the contact's bank, else the recipient's domain ("gs.com"). */
export function firmOf(m: Pick<TrackedMessage, "to">, c: Pick<Contact, "bank"> | undefined): string {
  if (c?.bank) return c.bank;
  return m.to[0]?.split("@")[1]?.toLowerCase() ?? "";
}

/* ---------------- the draft sweep's images ---------------- */

/** What the server's draft sweep reports for one image it added (lib/server/draftSweep.ts#SweptPixel). */
export interface SweptWire {
  id: string;
  to: string[];
  subject: string;
  draftId: string;
  threadId: string;
  at: string;
}

const ADDR = /[^\s<>,;"]+@[^\s<>,;"]+\.[^\s<>,;"]+/g;

/**
 * A draft you wrote in Gmail that the server added the image to, as a tracked email: the contact whose address (or
 * alias) it's to, and which email it is by where they stand (not emailed yet = first, replied = a reply, else the
 * next follow-up). Nobody tracked = "sent from Gmail".
 */
export function sweptToTracked(s: SweptWire, contacts: Contact[]): TrackedMessage {
  const to = [...new Set(s.to.flatMap((x) => x.match(ADDR) ?? []).map((e) => e.toLowerCase()))];
  const c = contacts.find((x) => [x.email, ...(x.aliases ?? [])].some((e) => !!e && to.includes(e.toLowerCase())));
  const base = { id: s.id, to, subject: s.subject, createdAt: s.at, gmailDraftId: s.draftId || undefined, threadId: s.threadId || undefined, source: "sweep" as const, hits: [], seen: [] };
  if (!c) return { ...base, kind: "gmail" };
  if (!c.sentAt) return { ...base, contactId: c.id, kind: "first", step: 0 };
  if (c.repliedAt || c.status === "replied" || c.status === "call_scheduled") return { ...base, contactId: c.id, kind: "reply" };
  return { ...base, contactId: c.id, kind: "follow-up", step: (c.followUps ?? 0) + 1 };
}

/* ---------------- per-contact index (badges) ---------------- */

const latestCache = new WeakMap<TrackedMessage[], Map<string, TrackedMessage>>();
/** Each contact's most recently sent tracked email. Cached per messages array (the store replaces it on change). */
export function latestByContact(messages: TrackedMessage[]): Map<string, TrackedMessage> {
  const hit = latestCache.get(messages);
  if (hit) return hit;
  const out = new Map<string, TrackedMessage>();
  for (const m of messages) {
    if (!m.contactId || !m.sentAt) continue;
    const prev = out.get(m.contactId);
    if (!prev || Date.parse(m.sentAt) > Date.parse(prev.sentAt!)) out.set(m.contactId, m);
  }
  latestCache.set(messages, out);
  return out;
}

/**
 * The badge for a contact's latest email, or undefined when that email isn't tracked (an untracked email went out
 * after the last tracked one, or nothing tracked was sent).
 */
export function contactOpenBadge(
  c: Contact,
  messages: TrackedMessage[],
  mx: Mx,
): { text: string; title: string; opened: boolean; message: TrackedMessage } | undefined {
  const m = latestByContact(messages).get(c.id);
  if (!m?.sentAt) return undefined;
  const last = lastEmailOf(c);
  if (last && Date.parse(last) > Date.parse(m.sentAt) + 120_000) return undefined;
  const s = openSummary(m, mx);
  const tz = tzFor(c);
  const what = kindLabel(m).toLowerCase();
  if (!s.opens || !s.firstAt) return { text: "Not opened yet", title: `${kindLabel(m)}: no open seen yet. Some mail apps block images, so this isn't proof they didn't read it.`, opened: false, message: m };
  return {
    text: `Opened ${s.opens}× · ${whenIn(s.firstAt, tz)}`,
    title: `Their ${what}: first opened ${whenIn(s.firstAt, tz)}${s.lastAt && s.lastAt !== s.firstAt ? `, last ${whenIn(s.lastAt, tz)}` : ""}${s.forwarded ? " · possibly forwarded" : ""}`,
    opened: true,
    message: m,
  };
}

/* ---------------- table + KPIs ---------------- */

export interface TrackedRow {
  m: TrackedMessage;
  c?: Contact;
  s: OpenInfo;
  firm: string;
  replied: boolean;
  /** Hits that aren't a person (scanner / Apple privacy / you). */
  other: number;
}

export function trackedRows(messages: TrackedMessage[], contacts: Contact[], mx: Mx): TrackedRow[] {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  return messages
    .map((m) => {
      const c = m.contactId ? byId.get(m.contactId) : undefined;
      const labels = labelHits(m, mx);
      return { m, c, s: openSummary(m, mx), firm: firmOf(m, c), replied: repliedAfter(m, c), other: labels.filter((l) => l.label !== "person").length };
    })
    .sort((a, b) => (b.m.sentAt ?? b.m.createdAt).localeCompare(a.m.sentAt ?? a.m.createdAt));
}

export function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** "3 min" / "4.5 h" / "2 days". */
export function durationLabel(ms?: number): string {
  if (ms === undefined) return "–";
  const min = ms / 60_000;
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  const h = min / 60;
  if (h < 48) return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}

export function trackingKpis(rows: TrackedRow[], mx: Mx) {
  const sent = rows.filter((r) => r.m.sentAt);
  const rate = openRate(
    sent.map((r) => r.m),
    mx,
  );
  const toFirst = sent.filter((r) => r.s.firstAt).map((r) => Date.parse(r.s.firstAt!) - Date.parse(r.m.sentAt!)).filter((x) => x >= 0);
  return {
    sent: rate.sent,
    opened: rate.opened,
    share: rate.sent ? rate.opened / rate.sent : undefined,
    replied: sent.filter((r) => r.replied).length,
    medianToOpen: median(toFirst),
    forwarded: sent.filter((r) => r.s.forwarded).length,
  };
}

/* ---------------- insights ---------------- */

export interface RateRow {
  key: string;
  label: string;
  sent: number;
  opened: number;
  low: number;
  high: number;
}

/** Open rate per group of sent tracked emails (groups with no key are left out). */
export function openRateBy(rows: TrackedRow[], mx: Mx, keyOf: (r: TrackedRow) => { key: string; label: string } | undefined, order?: string[]): RateRow[] {
  const groups = new Map<string, { label: string; ms: TrackedMessage[] }>();
  for (const r of rows) {
    if (!r.m.sentAt) continue;
    const k = keyOf(r);
    if (!k) continue;
    const g = groups.get(k.key) ?? { label: k.label, ms: [] };
    g.ms.push(r.m);
    groups.set(k.key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({ key, label: g.label, ...openRate(g.ms, mx) }))
    .sort((a, b) => (order ? order.indexOf(a.key) - order.indexOf(b.key) : b.sent - a.sent));
}

/** Firms where ≥ 3 tracked emails went out and none was ever seen opened: their mail probably blocks images. */
export function silentFirms(rows: TrackedRow[], min = 3): { firm: string; sent: number }[] {
  const by = new Map<string, { sent: number; opened: number }>();
  for (const r of rows) {
    if (!r.m.sentAt || !r.firm) continue;
    const g = by.get(r.firm) ?? { sent: 0, opened: 0 };
    g.sent++;
    if (r.s.opens) g.opened++;
    by.set(r.firm, g);
  }
  return [...by.entries()]
    .filter(([, g]) => g.sent >= min && g.opened === 0)
    .map(([firm, g]) => ({ firm, sent: g.sent }))
    .sort((a, b) => b.sent - a.sent);
}

/** Hour (0–23) and weekday of an instant in a zone. */
export function hourDayIn(iso: string, tz: string): { hour: number; day: string } {
  let f: Intl.DateTimeFormat;
  try {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hourCycle: "h23" });
  } catch {
    f = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", hourCycle: "h23" });
  }
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { hour: Number(p.hour) % 24, day: p.weekday as string };
}

/* ---------------- Email lab ---------------- */

const labCache = new WeakMap<TrackedMessage[], { mx: Mx; map: Map<string, boolean> }>();
/**
 * contactId → whether their tracked FIRST email was opened (only contacts whose first email was tracked and sent), for
 * the lab's open-rate line. Cached per messages array + mx.
 */
export function firstEmailOpens(messages: TrackedMessage[], mx: Mx): Map<string, boolean> {
  const hit = labCache.get(messages);
  if (hit && hit.mx === mx) return hit.map;
  const out = new Map<string, boolean>();
  for (const m of messages) {
    if (!m.contactId || !m.sentAt || m.kind !== "first") continue;
    out.set(m.contactId, (out.get(m.contactId) ?? false) || openSummary(m, mx).opens > 0);
  }
  labCache.set(messages, { mx, map: out });
  return out;
}

/** Async results for the detail panel: keep `next` only when it's for the message the panel still shows. */
export function settleFor<T extends { for: string }>(prev: T, next: T): T {
  return prev.for === next.for ? next : prev;
}

/**
 * Is open tracking really working, and on which emails? (owner, 2026-12-03: "how do I know it's fully turned on? does
 * it only work on future emails?"). Pure, covered by `check:flow`. Only emails Coverage puts into Gmail while it's on
 * carry the image; drafts made before (until redrafted), emails already in Gmail's Scheduled folder and emails you
 * write in Gmail yourself don't.
 */
export interface TrackingHealth {
  on: boolean;
  since?: string;
  /** A pixel key for this account: Coverage can add the image. */
  ready: boolean;
  tracked: number;
  sent: number;
  /** Sent tracked emails with at least one real open. */
  opened: number;
  lastHitAt?: string;
  /** Unsent Gmail drafts Coverage made before tracking was on (they don't carry the image until redrafted). */
  untrackedDrafts: { id: string; name: string }[];
  /** The test email: made, and whether the server recorded it being opened. */
  test?: { at: string; hits: number };
}

export function trackingHealth(
  s: { tracking?: { on?: boolean; since?: string; test?: { id: string; at: string } }; server?: { id: string } },
  t: { key?: string; account?: string; messages: TrackedMessage[]; mx: Mx },
  contacts: Contact[],
): TrackingHealth {
  const on = !!s.tracking?.on;
  const msgs = t.messages.filter((m) => m.kind !== "test");
  const since = s.tracking?.since ?? (msgs.length ? msgs.map((m) => m.createdAt).sort()[0] : undefined);
  const sent = msgs.filter((m) => m.sentAt);
  const lastHitAt = t.messages.flatMap((m) => m.hits.map((h) => h.at)).sort().pop();
  const hasPixel = new Set(t.messages.map((m) => m.gmailDraftId).filter(Boolean));
  const untrackedDrafts = on
    ? contacts
        .filter((c) => {
          const id = c.followUpDraft && c.followUpDraft.step > c.followUps ? c.followUpDraft.gmailDraftId : c.status === "drafted" && !c.sentAt ? c.draft?.gmailDraftId : undefined;
          return !!id && !hasPixel.has(id) && c.gmailSchedule?.state !== "scheduled";
        })
        .map((c) => ({ id: c.id, name: c.name }))
    : [];
  const testMsg = s.tracking?.test ? t.messages.find((m) => m.id === s.tracking!.test!.id) : undefined;
  return {
    on,
    since,
    ready: !!t.key && !!s.server?.id && t.account === s.server.id,
    tracked: msgs.length,
    sent: sent.length,
    opened: sent.filter((m) => openSummary(m, t.mx).opens > 0).length,
    lastHitAt,
    untrackedDrafts,
    test: s.tracking?.test ? { at: s.tracking.test.at, hits: testMsg?.hits.length ?? 0 } : undefined,
  };
}

/* ---------------- why so few emails are tracked (owner, 2026-12-13) ---------------- */

export interface TrackingBreakdown {
  /** Sent emails that carried the image. */
  tracked: number;
  /** Drafts / scheduled emails with the image, not sent yet. */
  waiting: number;
  /** Emails sent without it, by why. */
  untracked: { beforeOn: number; outside: number; e5: number };
  /** Contact ids (or tracked ids for no-contact emails) behind each number. */
  list: Record<"tracked" | "waiting" | "beforeOn" | "outside" | "e5", string[]>;
}

/**
 * Every email you've sent to a tracked person, sorted into: tracked (carried the image), sent before tracking was on,
 * E5's no-tracking group, or sent since without it ("outside": written in Gmail and scheduled straight away, from a
 * phone, or a plain-text draft). `mails` = the untracked emails found in your Sent folder (lib/sentPixels.ts): then
 * "outside" and "e5" are those, every kind of email. Without it they're worked out from each contact's first email and
 * follow-ups. Pure.
 */
export function trackingBreakdown(messages: TrackedMessage[], contacts: Contact[], since?: string, mails?: UntrackedMail[]): TrackingBreakdown {
  const msgs = messages.filter((m) => m.kind !== "test");
  const list: TrackingBreakdown["list"] = { tracked: [], waiting: [], beforeOn: [], outside: [], e5: [] };
  const push = (k: keyof TrackingBreakdown["list"], id: string) => list[k].push(id);
  const sent = msgs.filter((m) => m.sentAt);
  for (const m of sent) push("tracked", m.contactId ?? m.id);
  for (const m of msgs) if (!m.sentAt) push("waiting", m.contactId ?? m.id);
  const covered = new Set(sent.filter((m) => m.contactId && (m.kind === "first" || m.kind === "follow-up")).map((m) => `${m.contactId}|${m.kind === "follow-up" ? (m.step ?? 1) : 0}`));
  const sinceMs = since ? Date.parse(since) : Infinity;
  for (const c of contacts) {
    if (!c.sentAt) continue;
    const sends: { step: number; at?: string }[] = [{ step: 0, at: c.sentAt }];
    for (let n = 1; n <= (c.followUps ?? 0); n++) sends.push({ step: n, at: c.followUpLog?.find((x) => x.step === n)?.at ?? (n === c.followUps ? c.lastTouchAt : undefined) });
    for (const s of sends) {
      if (covered.has(`${c.id}|${s.step}`)) continue;
      const at = Date.parse(s.at ?? c.sentAt);
      if (!(at >= sinceMs)) push("beforeOn", c.id);
      else if (mails) continue;
      else if (s.step === 0 && c.trial?.arms?.exp_e5_tracked === "untracked") push("e5", c.id);
      else push("outside", c.id);
    }
  }
  for (const u of mails ?? []) push(u.why === "test-group" ? "e5" : "outside", u.contactId ?? u.id);
  return { tracked: list.tracked.length, waiting: list.waiting.length, untracked: { beforeOn: list.beforeOn.length, outside: list.outside.length, e5: list.e5.length }, list };
}
