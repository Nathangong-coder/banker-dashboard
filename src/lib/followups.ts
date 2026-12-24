import type { BankMeta, Contact, Settings } from "./types";
import { FOLLOW_UP_SPREAD } from "./sendWindow";
import { addDays, dateFormat, latestIso } from "./util";

export type ActionKind = "reach_out" | "send" | "scheduled" | "follow_up" | "move_on" | "none";

export interface NextAction {
  kind: ActionKind;
  due?: Date;
  /** Due today or earlier. */
  isDue: boolean;
  label: string;
  unknownDate?: boolean;
  /**
   * Whole days a follow-up is past due ("12 days late"). Late follow-ups stay DUE everywhere (owner, 2026-12-04:
   * 60 people at 33 banks, Owen Walker at Piper Sandler among them, were owed follow-ups but hidden: from 2026-11-23
   * anything more than a week late went to a collapsed "Went cold" group, off Due, To-do, the nav count and the 9 PM
   * text, and nothing ever moved them on). Moving on stays your call: Stop following up / Move on.
   */
  lateDays?: number;
  /**
   * A follow-up not due yet but close (owner, 2026-12-15: "within 5 days it starts showing up to be able to draft,
   * within 6 it warns and within 7 it starts fully sending notifications"): "draft" = you can draft it now, "warn" =
   * due tomorrow-ish. Days count from your last email (`stageDays`). Never set when `isDue`.
   */
  stage?: "draft" | "warn";
}

export type FollowUpStage = "draft" | "warn" | "due";
/** Days the follow-ups are drafted / warned about by default (Settings → Email → Sending). */
export const DRAFT_FROM_DAYS = 5;
export const WARN_FROM_DAYS = 6;

/**
 * Days after your last email that follow-up #`step` is draftable, warned about and due (due = notified). The draft /
 * warn numbers are set for follow-up #1 and keep the same lead before a later follow-up's due day; kept in order and
 * at least a day after the email.
 */
export function stageDays(s: Settings["followUp"], step: number) {
  const first = s.firstAfterDays;
  const due = step <= 1 ? first : s.nextAfterDays;
  const lead = (n: number | undefined, d: number) => Math.max(0, first - (n ?? d));
  const warn = Math.max(1, Math.min(due, due - lead(s.warnFromDays, WARN_FROM_DAYS)));
  const draft = Math.max(1, Math.min(warn, due - lead(s.draftFromDays, DRAFT_FROM_DAYS)));
  return { draft, warn, due };
}

/** Whole local days from `from` to `to` (Dec 10 any time → Dec 15 any time = 5). */
export function localDaysBetween(from: Date | string, to: Date) {
  const a = new Date(from);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(to) - start(a)) / 86_400_000);
}

/** Where someone's next follow-up is: ready to draft, warned, due; null when none is near (or nothing to follow up). */
export function followUpStage(c: Contact, s: Settings["followUp"], now = new Date(), bank?: BankMeta) {
  const a = nextAction(c, s, bank, now);
  if (a.kind !== "follow_up" || !a.due || a.unknownDate) return null;
  const stage: FollowUpStage | undefined = a.isDue ? "due" : a.stage;
  if (!stage) return null;
  const last = lastEmailOf(c, now);
  return { stage, step: c.followUps + 1, days: last ? localDaysBetween(last, now) : 0, due: a.due, action: a };
}

const QUIET = new Set(["replied", "call_scheduled", "done", "ignored"]);

export function nextAction(c: Contact, s: Settings["followUp"], bank?: BankMeta, now = new Date()): NextAction {
  if (bank && (bank.status === "moved_on" || bank.status === "paused"))
    return { kind: "none", isDue: false, label: bank.status === "paused" ? "Bank paused" : "Bank moved on" };
  if (QUIET.has(c.status)) return { kind: "none", isDue: false, label: "" };
  // Queued with Gmail's Schedule send or on the server: nothing to do until it goes out (the follow-up clock starts then).
  // A hand-off still waiting for Gmail counts too (pendingSend), so it's never offered as a draft to send again.
  const queued = pendingSend(c, now.getTime());
  if (queued)
    return {
      kind: "scheduled",
      due: new Date(queued.at),
      isDue: false,
      label: `${c.sentAt ? "Follow-up" : "Email"} ${queued.how === "waiting" ? "waiting to be scheduled in Gmail" : "scheduled"} · ${sendLabel(queued.at)}`,
    };
  if (c.status === "new") return { kind: "reach_out", isDue: false, label: c.email ? "Draft email" : "Find email" };
  if (c.status === "drafted") return { kind: "send", isDue: true, label: "Send draft" };

  // They interviewed you (or it's booked): past cold follow-ups. The thank-you is on What you owe (thinkAbout.ts).
  if (c.interviews?.length) return { kind: "none", isDue: false, label: "Interviewed you" };

  // A scheduled send whose time has passed went out then (until a Gmail sync confirms the exact time).
  // Gmail's latest sent date counts too: the server's tracking updates it when a follow-up you scheduled in Gmail goes out.
  const last = lastEmailOf(c, now);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  // No date: not "due" (that flooded the list with everyone ever emailed). Sync with Gmail or add the date to the
  // Contacted column to time it.
  if (!last) return { kind: "follow_up", isDue: false, label: "Sent date unknown", unknownDate: true };

  if (c.followUps >= s.maxFollowUps) {
    // Automatic (contactUpkeep.ts moves them on), so never a to-do: the label says when it happens.
    const due = moveOnDate(c, s)!;
    return { kind: "move_on", due, isDue: false, label: `Moves on ${dayLabel(due)} unless they reply` };
  }
  // You dismissed this follow-up as wrong (it comes back only after another email either way).
  if (c.dismissed?.includes(followUpKeyAt(c, last))) return { kind: "follow_up", isDue: false, label: "Dismissed" };
  let due = addDays(last, c.followUps === 0 ? s.firstAfterDays : s.nextAfterDays);
  if (c.snoozeUntil && new Date(c.snoozeUntil) > due) due = new Date(c.snoozeUntil);
  const lateDays = Math.floor((now.getTime() - due.getTime()) / 86_400_000);
  const isDue = due <= endOfToday;
  // Not due yet: ready to draft / warn by days since your last email (a snooze holds both back).
  let stage: NextAction["stage"];
  if (!isDue && !(c.snoozeUntil && new Date(c.snoozeUntil) > now)) {
    const days = localDaysBetween(last, now);
    const st = stageDays(s, c.followUps + 1);
    stage = days >= st.warn ? "warn" : days >= st.draft ? "draft" : undefined;
  }
  return { kind: "follow_up", due, isDue, label: `Follow-up #${c.followUps + 1}`, ...(lateDays >= 1 ? { lateDays } : {}), ...(stage ? { stage } : {}) };
}

/** Your latest email to them before a reply (Gmail's latest sent date when synced, else the sheet's dates). */
export function lastEmailOf(c: Pick<Contact, "lastEmailedAt" | "lastTouchAt" | "sentAt" | "scheduledAt">, now = new Date()) {
  const sent = c.sentAt ?? (c.scheduledAt && new Date(c.scheduledAt) <= now ? c.scheduledAt : undefined);
  return latestIso(c.lastEmailedAt, c.lastTouchAt ?? sent);
}

/**
 * When someone who got your last follow-up and never replied is moved on (owner, 2026-10-27): the end of that work week
 * (a Tuesday final check-in → Friday night), or the next Friday when it went out Friday–Sunday; never later than
 * `moveOnAfterDays` after it. Undefined until the follow-ups are used up or with no date.
 */
export function moveOnDate(c: Pick<Contact, "followUps" | "lastEmailedAt" | "lastTouchAt" | "sentAt" | "scheduledAt" | "snoozeUntil">, s: Settings["followUp"], now = new Date()) {
  if (c.followUps < s.maxFollowUps) return undefined;
  const last = lastEmailOf(c, now);
  if (!last) return undefined;
  const d = new Date(last);
  const dow = d.getDay();
  const friday = new Date(d);
  friday.setDate(d.getDate() + (dow >= 1 && dow <= 4 ? 5 - dow : dow === 5 ? 7 : dow === 6 ? 6 : 5));
  friday.setHours(23, 59, 59, 999);
  const cap = addDays(last, s.moveOnAfterDays);
  let due = cap < friday ? cap : friday;
  if (c.snoozeUntil && new Date(c.snoozeUntil) > due) due = new Date(c.snoozeUntil);
  return due;
}

/** "Fri 10/30". */
export const dayLabel = dateFormat("en-US", { weekday: "short", month: "numeric", day: "numeric" });

/**
 * The earliest follow-up #`step` may go out: `firstAfterDays` (step 1) or `nextAfterDays`, minus FOLLOW_UP_SPREAD, after your last email to them
 * (Gmail's latest sent date when synced). Undefined for a first email or with no date. The schedulers never place a
 * follow-up before it: bulk "Draft & schedule" once queued Will Yi's #2 five days after #1.
 */
export function earliestSend(c: Pick<Contact, "lastEmailedAt" | "lastTouchAt" | "sentAt">, s: Settings["followUp"], step: number) {
  if (step <= 0) return undefined;
  const last = latestIso(c.lastEmailedAt, c.lastTouchAt ?? c.sentAt);
  // The planner spreads follow-ups over 6-8 days for a 7-day setting (sendWindow.ts#FOLLOW_UP_SPREAD): this is the 6.
  return last ? addDays(last, Math.max(1, (step === 1 ? s.firstAfterDays : s.nextAfterDays) - FOLLOW_UP_SPREAD)) : undefined;
}

/**
 * When the next email to this person goes out by itself: Gmail Schedule send, a send queued on the server, or a draft
 * on the "to schedule in Gmail" list (lib/handoff.ts; a failed one isn't).
 */
/** The key a follow-up nudge is dismissed by: which follow-up, after which email (local day of your last email). */
const followUpKeyAt = (c: Pick<Contact, "followUps">, lastIso: string) => {
  const last = new Date(lastIso);
  return `fu:${c.followUps + 1}:${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}-${String(last.getDate()).padStart(2, "0")}`;
};
export function followUpKey(c: Contact, now = new Date()): string | undefined {
  const last = lastEmailOf(c, now);
  return last ? followUpKeyAt(c, last) : undefined;
}

/**
 * An email to them that's already on its way: in Coverage's queue (`serverSend`), on the "To schedule in Gmail" list
 * (`gmailSchedule` waiting, even when its slot passed before the extension ran: it gets re-slotted, never re-offered),
 * or in Gmail's Scheduled folder (a confirmed hand-off, or `scheduledAt` from Gmail's own Schedule send). The ONE test
 * for "don't offer Schedule again" (owner, 2026-12-04: Thomas Goomer, scheduled on his page, was still under the JPM
 * desk's "Drafted, not scheduled"): nextAction, liveKind, the desk dashboard, the Outreach board and the bank to-dos
 * all use it. A hand-off for an email that already went out (step 0 after the first email, follow-up #n once n were
 * sent, a check-in after a later email) doesn't count. A failed hand-off doesn't either (it's offered again). Pure.
 */
export interface PendingSend {
  at: string;
  how: "coverage" | "gmail" | "waiting";
}
type SendFields = Pick<Contact, "scheduledAt" | "serverSend" | "gmailSchedule" | "sentAt" | "followUps" | "lastEmailedAt">;
const handoffCurrent = (c: SendFields, g: NonNullable<Contact["gmailSchedule"]>) =>
  g.step === 0 ? !c.sentAt : g.step > 0 ? (c.followUps ?? 0) < g.step : !(c.lastEmailedAt && c.lastEmailedAt > g.updatedAt);
export function pendingSend(c: SendFields, now = Date.now()): PendingSend | undefined {
  const out: PendingSend[] = [];
  if (c.serverSend) out.push({ at: c.serverSend.sendAt, how: "coverage" });
  const g = c.gmailSchedule;
  if (g && handoffCurrent(c, g)) {
    if (g.state === "waiting") out.push({ at: g.at, how: "waiting" });
    else if (g.state === "scheduled" && Date.parse(g.at) > now) out.push({ at: g.at, how: "gmail" });
  }
  if (c.scheduledAt && Date.parse(c.scheduledAt) > now) out.push({ at: c.scheduledAt, how: "gmail" });
  return out.sort((a, b) => a.at.localeCompare(b.at))[0];
}

/** "Tue 10/6, 9:00 AM" in the viewer's time zone. */
export function sendLabel(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

export interface BankRollup {
  meta: BankMeta;
  contacts: Contact[];
  total: number;
  reached: number;
  replied: number;
  due: number;
  nextDue?: Date;
  responseRate: number;
}

export function rollupBanks(contacts: Contact[], banks: Record<string, BankMeta>, s: Settings["followUp"]) {
  const map = new Map<string, BankRollup>();
  for (const c of contacts) {
    const key = `${c.bank}|${c.region}`;
    const meta = banks[key] ?? { key, name: c.bank, region: c.region, status: "active" as const };
    let r = map.get(key);
    if (!r) {
      r = { meta, contacts: [], total: 0, reached: 0, replied: 0, due: 0, responseRate: 0 };
      map.set(key, r);
    }
    r.contacts.push(c);
    r.total++;
    if (!["new", "drafted"].includes(c.status)) r.reached++;
    if (c.repliedAt || c.status === "replied" || c.status === "call_scheduled" || c.status === "done") r.replied++;
    const a = nextAction(c, s, meta);
    if (a.isDue && a.kind !== "none") r.due++;
    if (a.due && (a.kind === "follow_up" || a.kind === "move_on") && (!r.nextDue || a.due < r.nextDue))
      r.nextDue = a.due;
  }
  for (const r of map.values()) r.responseRate = r.reached ? r.replied / r.reached : 0;
  return [...map.values()];
}

/** Outreach in flight: emailed (or about to be) with no reply yet. Counts toward the per-desk cap (see desks.ts). */
export const LIVE_STATUSES = new Set(["drafted", "sent", "followed_up"]);

/** The follow-up draft waiting in Gmail for this person's next follow-up, if any. */
export function pendingFollowUpDraft(c: Contact) {
  return c.followUpDraft && c.followUpDraft.step > c.followUps ? c.followUpDraft : undefined;
}
