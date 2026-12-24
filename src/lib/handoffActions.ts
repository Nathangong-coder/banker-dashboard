"use client";

import { useStore } from "./store";
import { pendingFollowUpDraft, pendingSend } from "./followups";
import { planSends, windowOf } from "./sendWindow";
import { planWithTiming } from "./timingRun";
import { googleClientId } from "./keys";
import { draftIds } from "./gmail";
import { notBeforeOf, syncServer } from "./serverSync";
import { FOLLOW_UP_SPREAD } from "./sendWindow";
import type { Contact, GmailSchedule } from "./types";

/**
 * Put Gmail drafts on the "to schedule in Gmail" list (lib/handoff.ts) at their send slots: the same slot rules as
 * Coverage's own sending (send window, 6–8 days after the last email, random minute). Anyone already queued for
 * Coverage to send, or with no Gmail draft, is left out. Returns how many were added.
 */
export async function addToHandoff(people: Contact[], opts: { checkIn?: boolean } = {}): Promise<number> {
  return listDrafts(await handoffDrafts(people, opts), opts);
}

/** The Gmail draft each person would be scheduled from (follow-up in their thread, else the first email). */
export async function handoffDrafts(people: Contact[], opts: { checkIn?: boolean } = {}): Promise<ListDraft[]> {
  const st = useStore.getState();
  const clientId = googleClientId(st.settings);
  const ready: { c: Contact; draftId: string; messageId?: string; threadId?: string; subject: string; step: number }[] = [];
  for (const c of people) {
    // Already in Coverage's queue or Gmail's Scheduled folder (a waiting one just gets re-listed). A "scheduled"
    // hand-off for an email that already went out no longer blocks the next follow-up (followups.ts#pendingSend).
    const p = pendingSend(c);
    if (p && p.how !== "waiting") continue;
    const fu = pendingFollowUpDraft(c);
    // A reply in their thread: its subject is "Re: …", so only the recipient is checked before scheduling.
    if (fu) ready.push({ c, draftId: fu.gmailDraftId, messageId: fu.messageId, subject: "", step: opts.checkIn || c.gmailSchedule?.step === -1 ? -1 : fu.step });
    else if (c.status === "drafted" && c.draft?.gmailDraftId && !c.sentAt) ready.push({ c, draftId: c.draft.gmailDraftId, subject: c.draft.subject, step: 0 });
  }
  // First-email drafts don't keep their message id: ask Gmail (the draft link needs it), all at once, and keep the
  // thread id too (it was asked for a second time just before the extension ran).
  await Promise.all(
    ready
      .filter((r) => !r.messageId && clientId)
      .map(async (r) => {
        const ids = await draftIds(clientId!, r.draftId).catch(() => null);
        if (ids) Object.assign(r, ids);
      }),
  );
  return ready.filter((r): r is ListDraft => !!r.messageId);
}

/**
 * Put these people on the "to schedule in Gmail" list at the times YOU picked (Cold outreach's Schedule dialog: today,
 * any day, any time; owner, 2026-12-03). Someone already waiting keeps their draft and just gets the new time.
 * Returns who was listed and who wasn't (with why).
 */
export async function listDraftsAt(people: Contact[], times: Map<string, Date>): Promise<{ n: number; skipped: string[] }> {
  const skipped: string[] = [];
  const fresh = await handoffDrafts(people.filter((c) => times.has(c.id)));
  const byId = new Map(fresh.map((r) => [r.c.id, r]));
  const stamp = new Date().toISOString();
  const patches: { id: string; patch: Partial<Contact> }[] = [];
  for (const c of people) {
    const at = times.get(c.id);
    if (!at) continue;
    if (c.gmailSchedule?.state === "scheduled" && pendingSend(c)?.how === "gmail") {
      skipped.push(`${c.name} (already in Gmail's Scheduled folder: change it there)`);
      continue;
    }
    const r = byId.get(c.id);
    const g: GmailSchedule | undefined = r
      ? { draftId: r.draftId, messageId: r.messageId, subject: r.subject, step: r.step, threadId: r.threadId ?? (c.gmailSchedule?.draftId === r.draftId ? c.gmailSchedule.threadId : undefined), at: at.toISOString(), state: "waiting", updatedAt: stamp }
      : c.gmailSchedule && c.gmailSchedule.state !== "scheduled" ? { ...c.gmailSchedule, at: at.toISOString(), state: "waiting", error: undefined, updatedAt: stamp } : undefined;
    if (!g) {
      skipped.push(`${c.name} (no Gmail draft yet)`);
      continue;
    }
    patches.push({ id: c.id, patch: { gmailSchedule: g } });
  }
  if (patches.length) {
    useStore.getState().updateContacts(patches);
    // Not awaited: the extension doesn't need the server's copy, and this sat ~1 s in front of every Gmail run.
    void syncServer().catch(() => undefined);
  }
  return { n: patches.length, skipped };
}

export type ListDraft = { c: Contact; draftId: string; messageId: string; threadId?: string; subject: string; step: number };

/** Give these Gmail drafts their send slots and put them on the list. A check-in isn't timed from your last email. */
export async function listDrafts(usable: ListDraft[], opts: { checkIn?: boolean } = {}): Promise<number> {
  const st = useStore.getState();
  const ids = new Set(usable.map((r) => r.c.id));
  const taken = st.contacts
    .filter((c) => !ids.has(c.id))
    .flatMap((c) => [c.serverSend?.sendAt, c.gmailSchedule?.state !== "failed" ? c.gmailSchedule?.at : undefined])
    .filter((x): x is string => !!x && Date.parse(x) > Date.now())
    .map((x) => new Date(x));
  const minGapDays = Math.max(1, st.settings.followUp.firstAfterDays - FOLLOW_UP_SPREAD);
  // A check-in isn't timed from your last email: the next open slot.
  const people = usable.map((r) => r.c);
  const steps = new Map(usable.map((r) => [r.c.id, r.step]));
  const plan = opts.checkIn
    ? planSends(people, windowOf(st.settings), { taken, notBefore: () => undefined, minGapDays })
    : planWithTiming(people, { isFollowUp: (c) => (steps.get(c.id) ?? 0) > 0, taken, notBefore: notBeforeOf, minGapDays });
  const now = new Date().toISOString();
  const patches: { id: string; patch: Partial<Contact> }[] = [];
  for (const r of usable) {
    const at = plan.get(r.c.id);
    if (!at) continue;
    const g: GmailSchedule = { draftId: r.draftId, messageId: r.messageId, threadId: r.threadId, subject: r.subject, step: r.step, at: at.toISOString(), state: "waiting", updatedAt: now };
    patches.push({ id: r.c.id, patch: { gmailSchedule: g } });
  }
  if (patches.length) {
    useStore.getState().updateContacts(patches);
    void syncServer().catch(() => undefined);
  }
  return patches.length;
}

/** Take people off the list (the draft stays in Gmail). */
export function removeFromHandoff(ids: string[]) {
  useStore.getState().updateContacts(ids.map((id) => ({ id, patch: { gmailSchedule: undefined } })));
  void syncServer().catch(() => undefined);
}
