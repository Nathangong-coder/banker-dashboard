import type { GmailScheduledItem } from "./scheduledRows";
import type { Contact, OutreachBatch } from "./types";

/**
 * The "to schedule in Gmail" list (owner, 2026-11-23): Google's API can't create Schedule-send emails, so Coverage
 * writes the drafts and the extension (A) or Claude in Chrome (B) clicks Schedule send in Gmail. Both read this one
 * list, and nothing counts as scheduled until Gmail's Scheduled folder shows it.
 */
export interface HandoffItem {
  /** The contact id. */
  id: string;
  name: string;
  to: string;
  subject: string;
  draftId: string;
  messageId: string;
  threadId?: string;
  step: number;
  /** When it should go out. */
  at: string;
}

/** Gmail's time and the planned slot this close = the same email. */
export const SAME_SEND_MS = 2 * 60_000;

/** Waiting items. Anyone queued for Coverage's own sending is left off, so an email can't go out twice. */
export function handoffItems(contacts: Contact[]): HandoffItem[] {
  return contacts
    .filter((c) => c.gmailSchedule?.state === "waiting" && !c.serverSend && c.email)
    .map((c) => {
      const g = c.gmailSchedule!;
      return { id: c.id, name: c.name, to: c.email.trim().toLowerCase(), subject: g.subject, draftId: g.draftId, messageId: g.messageId, threadId: g.threadId, step: g.step, at: g.at };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** Is there a scheduled email in Gmail to this person within ±2 minutes of `at`? */
export function inGmail(c: Pick<Contact, "email" | "aliases">, at: string, items: Pick<GmailScheduledItem, "at" | "to">[]): boolean {
  const mine = new Set([c.email, ...(c.aliases ?? [])].filter(Boolean).map((e) => e.trim().toLowerCase()));
  const t = Date.parse(at);
  return items.some((it) => Math.abs(Date.parse(it.at) - t) <= SAME_SEND_MS && it.to.some((e) => mine.has(e.trim().toLowerCase())));
}

/** The email this hand-off was for has gone out since (first email sent, or that follow-up counted). */
export function handoffSent(c: Pick<Contact, "sentAt" | "followUps" | "lastEmailedAt">, g: NonNullable<Contact["gmailSchedule"]>): boolean {
  if (g.step === 0) return !!c.sentAt;
  if (g.step > 0) return (c.followUps ?? 0) >= g.step;
  return !!(c.lastEmailedAt && c.lastEmailedAt > g.updatedAt);
}

/**
 * Hand-offs whose time has passed in the last 14 days with no sent email seen yet (owner, 2026-12-16: Dhilan, Amanda
 * and Sean Macsween went out from Gmail's Scheduled folder but stayed "failed" on Scheduled): their conversations are
 * read from Gmail so the sent follow-up is counted and the item clears.
 */
export function handoffsToCheck(contacts: Contact[], now = Date.now()): string[] {
  return contacts
    .filter((c) => {
      const g = c.gmailSchedule;
      if (!g || !c.email) return false;
      const at = Date.parse(g.at);
      // Read after its time already (and still not sent): no re-read on every refresh.
      if (c.mail?.checkedAt && Date.parse(c.mail.checkedAt) > at) return false;
      return at <= now && now - at <= 14 * 86_400_000 && !handoffSent(c, g);
    })
    .map((c) => c.id);
}

/** A failed hand-off that Gmail shows scheduled to them at ANOTHER time (you picked a different time in Gmail). */
function elsewhereInGmail(c: Pick<Contact, "email" | "aliases">, items: Pick<GmailScheduledItem, "at" | "to">[], now: number): string | undefined {
  const mine = new Set([c.email, ...(c.aliases ?? [])].filter(Boolean).map((e) => e.trim().toLowerCase()));
  return items
    .filter((it) => Date.parse(it.at) > now && it.to.some((e) => mine.has(e.trim().toLowerCase())))
    .map((it) => it.at)
    .sort()[0];
}

/**
 * After reading Gmail's Scheduled folder: confirm what's there (at the slot, or at a time you picked in Gmail); a
 * failed / waiting one whose email has gone out since is cleared (owner, 2026-12-16: Outgoing said "Not scheduled"
 * for emails already sent); a confirmed one that vanished before its time goes back to waiting.
 */
export function confirmHandoff(contacts: Contact[], items: GmailScheduledItem[], now = Date.now()): { id: string; patch: Partial<Contact> }[] {
  const out: { id: string; patch: Partial<Contact> }[] = [];
  const stamp = new Date(now).toISOString();
  for (const c of contacts) {
    const g = c.gmailSchedule;
    if (!g) continue;
    const there = inGmail(c, g.at, items);
    const open = g.state === "waiting" || g.state === "failed";
    // A failed one you then scheduled in Gmail yourself counts too.
    if (open && there) out.push({ id: c.id, patch: { gmailSchedule: { ...g, state: "scheduled", error: undefined, updatedAt: stamp }, scheduledAt: g.at } });
    else if (g.state === "failed" && handoffSent(c, g)) out.push({ id: c.id, patch: { gmailSchedule: undefined } });
    else if (g.state === "failed" && elsewhereInGmail(c, items, now)) {
      const at = elsewhereInGmail(c, items, now)!;
      out.push({ id: c.id, patch: { gmailSchedule: { ...g, at, state: "scheduled", error: undefined, updatedAt: stamp }, scheduledAt: at } });
    }
    else if (g.state === "scheduled" && !there && Date.parse(g.at) > now) out.push({ id: c.id, patch: { gmailSchedule: { ...g, state: "waiting", updatedAt: stamp } } });
  }
  return out;
}

/** What the extension said about one email of a run. */
export interface RunResult {
  id: string;
  ok: boolean;
  error?: string;
  by?: "script" | "agent";
}

/**
 * After a scheduling run, nothing may stay quietly "waiting" (owner, 2026-12-03: Ian / Abhishek / Leo did, because
 * the extension dropped spreadsheet ids without a word). `sent` = the ids handed to the extension. An id with no
 * answer, a failure, or (once Gmail's Scheduled folder was read: `confirmed`) a "done" that Gmail doesn't show, becomes
 * "failed" with the reason, so it shows "Not scheduled" with Try again. Pure, covered by `check:flow`.
 */
export function afterScheduleRun(
  contacts: Contact[],
  sent: string[],
  results: RunResult[],
  confirmed?: boolean,
  now = Date.now(),
): { id: string; patch: Partial<Contact> }[] {
  const stamp = new Date(now).toISOString();
  const by = new Map(results.map((r) => [r.id, r]));
  const out: { id: string; patch: Partial<Contact> }[] = [];
  for (const id of sent) {
    const c = contacts.find((x) => x.id === id);
    const g = c?.gmailSchedule;
    if (!c || !g || g.state !== "waiting") continue;
    const r = by.get(id);
    const error = !r
      ? "the extension didn't report on this one (try again; update the extension if it keeps happening)"
      : !r.ok
        ? r.error || "unknown error"
        : confirmed
          ? "the extension said done, but it isn't in Gmail's Scheduled folder (check the draft in Gmail, then try again)"
          : undefined;
    if (error) out.push({ id, patch: { gmailSchedule: { ...g, state: "failed", error, updatedAt: stamp } } });
  }
  return out;
}

/**
 * The Scheduled tab's list (owner, 2026-12-16: three batches in a row became one flat list of 11 with no status): every
 * hand-off grouped by the batch it went out in, newest batch first, then emails in no batch; each row's status is
 * "attention" (failed), "waiting" (not in Gmail yet) or "in_gmail" (Gmail's Scheduled folder shows it, time ahead).
 */
export type HandoffStatus = "attention" | "waiting" | "in_gmail";
export interface HandoffRow {
  c: Contact;
  status: HandoffStatus;
  at: string;
  step: number;
}
export function handoffGroups(contacts: Contact[], batches: OutreachBatch[] = [], now = Date.now()): { batch?: number; at?: string; rows: HandoffRow[] }[] {
  const rows: HandoffRow[] = [];
  for (const c of contacts) {
    const g = c.gmailSchedule;
    if (!g || c.serverSend) continue;
    if (g.state === "scheduled" && Date.parse(g.at) <= now) continue;
    if (g.state === "failed" && now - Date.parse(g.at) > 14 * 86_400_000) continue;
    rows.push({ c, status: g.state === "failed" ? "attention" : g.state === "waiting" ? "waiting" : "in_gmail", at: g.at, step: g.step });
  }
  const batchOf = (r: HandoffRow) => batches.find((b) => b.items.some((i) => i.contactId === r.c.id && i.step === r.step));
  const by = new Map<number, HandoffRow[]>();
  for (const r of rows) {
    const n = batchOf(r)?.n ?? 0;
    by.set(n, [...(by.get(n) ?? []), r]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => (a === 0 ? 1 : b === 0 ? -1 : b - a))
    .map(([n, list]) => ({ batch: n || undefined, at: batches.find((b) => b.n === n)?.at, rows: list.sort((x, y) => x.at.localeCompare(y.at)) }));
}

