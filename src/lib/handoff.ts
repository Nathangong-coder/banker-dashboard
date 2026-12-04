import type { GmailScheduledItem } from "./scheduledRows";
import type { Contact } from "./types";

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

/** After reading Gmail's Scheduled folder: confirm what's there; a confirmed one that vanished before its time goes back to waiting. */
export function confirmHandoff(contacts: Contact[], items: GmailScheduledItem[], now = Date.now()): { id: string; patch: Partial<Contact> }[] {
  const out: { id: string; patch: Partial<Contact> }[] = [];
  const stamp = new Date(now).toISOString();
  for (const c of contacts) {
    const g = c.gmailSchedule;
    if (!g) continue;
    const there = inGmail(c, g.at, items);
    // A failed one you then scheduled in Gmail yourself counts too.
    if ((g.state === "waiting" || g.state === "failed") && there) out.push({ id: c.id, patch: { gmailSchedule: { ...g, state: "scheduled", error: undefined, updatedAt: stamp }, scheduledAt: g.at } });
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
