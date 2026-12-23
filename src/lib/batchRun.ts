"use client";

import { useStore } from "./store";
import { isDemo } from "./session";
import { gmailModify } from "./gmail";
import { googleClientId } from "./keys";
import { sendableDraft } from "./serverSync";
import { pendingFollowUpDraft } from "./followups";
import { DEFAULT_LABELS, placeLabels } from "./gmailLabels";
import { draftMessage, ensureIds, labelsOf, rememberBankLabels, type Call } from "./gmailLabelsRun";
import { batchLabel, batchTitle, batchUrl, makeBatch, withBatch } from "./outreachBatches";
import type { BatchItem, Contact, OutreachBatch } from "./types";
import { pool } from "./util";
import { toast } from "@/components/ui";

/**
 * Outreach batches, the store + Gmail side (lib/outreachBatches.ts has the rules). Every bulk schedule of first emails
 * or follow-ups records batch N and labels its emails "Outreach/Batch N" (plus their IB/Bank and office labels) right
 * away when Gmail's label permission is already granted in this tab; otherwise the toast offers "Label it in Gmail" and
 * the next Sync labels it. Labels go on each draft's current message, so they stay on the email once it's scheduled
 * or sent.
 */

/** The email a contact has scheduled or ready (Gmail draft id, step), as a batch item. */
export function batchItem(c: Contact): BatchItem | null {
  const d =
    sendableDraft(c) ??
    (c.serverSend ? { draftId: c.serverSend.draftId, step: c.serverSend.step } : null) ??
    (c.gmailSchedule ? { draftId: c.gmailSchedule.draftId, step: c.gmailSchedule.step } : null);
  if (!d?.draftId) return null;
  const fu = pendingFollowUpDraft(c);
  const messageId = c.gmailSchedule?.draftId === d.draftId ? c.gmailSchedule.messageId : fu?.gmailDraftId === d.draftId ? fu.messageId : undefined;
  return { contactId: c.id, name: c.name, bank: c.bank, draftId: d.draftId, step: d.step, messageId, threadId: c.gmailSchedule?.threadId ?? (d.step !== 0 ? c.threadId : undefined) };
}

const batches = () => useStore.getState().settings.labels?.batches ?? [];
const setBatch = (n: number, patch: (b: OutreachBatch) => OutreachBatch) =>
  useStore.getState().setSettings((s) => ({ ...s, labels: { ...(s.labels ?? DEFAULT_LABELS), batches: (s.labels?.batches ?? []).map((b) => (b.n === n ? patch(b) : b)) } }));

/** Records these people's just-scheduled emails as the next batch (null when none is new). */
export function recordBatch(ids: string[]): OutreachBatch | null {
  const st = useStore.getState();
  const want = new Set(ids);
  const items = st.contacts.filter((c) => want.has(c.id)).flatMap((c) => batchItem(c) ?? []);
  let made: OutreachBatch | null = null;
  st.setSettings((s) => {
    const rules = s.labels ?? DEFAULT_LABELS;
    made = makeBatch(items, rules.batches, rules.batchSeq);
    if (!made) return s;
    return { ...s, labels: { ...rules, batches: withBatch(rules.batches, made), batchSeq: made.n } };
  });
  return made;
}

/** The message(s) carrying a batch item: the draft's current message, else (scheduled / sent since) its thread's. */
async function messagesFor(call: Call, it: BatchItem, c: Contact | undefined, since: string): Promise<{ ids: string[]; threadId?: string }> {
  const m = await draftMessage(call, it.draftId);
  if (m) return { ids: [m.id], threadId: m.threadId };
  const threads = [...new Set([it.threadId, c?.gmailSchedule?.draftId === it.draftId ? c.gmailSchedule.threadId : undefined, it.step === 0 ? it.messageId : undefined, c?.threadId].filter(Boolean) as string[])];
  const from = Date.parse(since) - 10 * 60_000;
  for (const t of threads) {
    const r = await call<{ messages?: { id: string; labelIds?: string[]; internalDate?: string }[] }>(`/threads/${t}?format=minimal`).catch(() => null);
    const ids = (r?.messages ?? [])
      .filter((x) => !x.labelIds?.includes("DRAFT") && (x.labelIds?.includes("SCHEDULED") || (x.labelIds?.includes("SENT") && Number(x.internalDate ?? 0) >= from)))
      .map((x) => x.id);
    if (ids.length) return { ids, threadId: t };
  }
  return { ids: [] };
}

/**
 * Puts "Outreach/Batch N" (and each email's IB/Bank / office / group labels) on the batch's emails. `interactive` =
 * may ask Google for the label permission; otherwise only with one already granted in this tab. True = labelled.
 */
export async function labelBatch(n: number, interactive = false): Promise<boolean> {
  const st = useStore.getState();
  const b = batches().find((x) => x.n === n);
  if (!b || b.removedAt) return false;
  // A quiet try never asks the demo to sign in (it popped "Sign in to connect Google" after every schedule).
  if (!interactive && isDemo()) return false;
  const call = await gmailModify(googleClientId(st.settings), interactive);
  if (!call) return false;
  const rules = st.settings.labels ?? DEFAULT_LABELS;
  const existing = (await labelsOf(call)).filter((l) => l.type !== "system").map((l) => l.name);
  const byId = new Map(st.contacts.map((c) => [c.id, c]));
  const place = (id: string) => (byId.get(id) ? placeLabels(byId.get(id)!, rules, existing) : []);
  const ids = await ensureIds(call, [batchLabel(n), ...b.items.flatMap((i) => place(i.contactId))]);
  rememberBankLabels([...ids.keys()]);
  let missed = 0;
  const items: BatchItem[] = [];
  // A few at a time, kept in the batch's order (this runs before the extension may touch the drafts, so you wait on it).
  await pool([...b.items.entries()], 5, async ([i, it]) => {
    const found = await messagesFor(call, it, byId.get(it.contactId), b.at);
    if (!found.ids.length) {
      missed++;
      items[i] = it;
      return;
    }
    const add = [batchLabel(n), ...place(it.contactId)].map((x) => ids.get(x)).filter((x): x is string => !!x);
    await call("/messages/batchModify", { method: "POST", body: JSON.stringify({ ids: found.ids, addLabelIds: add }) });
    items[i] = { ...it, messageId: found.ids[0], threadId: found.threadId ?? it.threadId };
  });
  setBatch(n, (x) => ({ ...x, items, labeledAt: new Date().toISOString(), unlabeled: missed || undefined }));
  return true;
}

/** Batches from the last 2 weeks still waiting for their label (background Sync; only with the permission granted). */
export async function labelPendingBatches(): Promise<number> {
  const cutoff = Date.now() - 14 * 86_400_000;
  const todo = batches().filter((b) => !b.labeledAt && !b.removedAt && Date.parse(b.at) > cutoff);
  let n = 0;
  for (const b of todo) if (await labelBatch(b.n, false).catch(() => false)) n += b.items.length;
  return n;
}

/** Redrafted emails get a new Gmail message (the label stays on the old one): their batches are labelled again. */
export async function relabelBatchesFor(contactIds: string[]) {
  const ids = new Set(contactIds);
  const hit = batches().filter((b) => !b.removedAt && b.labeledAt && b.items.some((i) => ids.has(i.contactId)));
  for (const b of hit) setBatch(b.n, (x) => ({ ...x, labeledAt: undefined }));
  for (const b of hit) await labelBatch(b.n, false).catch(() => false);
}

/** You've looked through the batch (or want it back on the to-review list). */
export const markBatchReviewed = (n: number, reviewed = true) => setBatch(n, (b) => ({ ...b, reviewedAt: reviewed ? new Date().toISOString() : undefined }));

/**
 * Removes "Outreach/Batch N" from Gmail once it's reviewed (the label is temporary). It's Coverage's own label, so the
 * label itself is deleted, which takes it off every email at once; your other labels stay.
 */
export async function removeBatchLabel(n: number): Promise<void> {
  const st = useStore.getState();
  const call = await gmailModify(googleClientId(st.settings), true);
  if (!call) return;
  const label = (await labelsOf(call)).find((l) => l.name === batchLabel(n));
  if (label) await call(`/labels/${label.id}`, { method: "DELETE" });
  setBatch(n, (b) => ({ ...b, removedAt: new Date().toISOString(), reviewedAt: b.reviewedAt ?? new Date().toISOString() }));
}

const openBatch = (n: number) => window.open(batchUrl(n), "_blank", "noopener");

/** The toast after scheduling: "Open batch N in Gmail" (and "Label it in Gmail" when it couldn't be labelled yet). */
export function announceBatch(b: OutreachBatch, labeled: boolean) {
  const name = batchLabel(b.n);
  if (labeled) {
    toast.ok(`${batchTitle(b)}, labelled “${name}” in Gmail.`, [{ label: `Open batch ${b.n} in Gmail`, onClick: () => openBatch(b.n) }]);
    return;
  }
  // Not labelled yet: no "Open batch N in Gmail" (that label is empty until it's put on).
  toast.info(`${batchTitle(b)}. Label it to find these emails together in Gmail.`, [
    {
      label: "Label it in Gmail",
      onClick: () =>
        void labelBatch(b.n, true)
          .then((ok) => ok && toast.ok(`Labelled “${name}” in Gmail.`, [{ label: `Open batch ${b.n} in Gmail`, onClick: () => openBatch(b.n) }]))
          .catch((e: Error) => toast.err(e.message)),
    },
  ]);
}

/**
 * After a bulk schedule: record the batch, label it (only with the permission already granted, so it never stops for
 * a Google popup), and say so with a link to it in Gmail. Call it BEFORE the extension schedules the drafts in Gmail,
 * so the label is on the draft when it moves to Gmail's Scheduled folder.
 */
export async function batchAfterScheduling(ids: string[]): Promise<OutreachBatch | null> {
  if (!ids.length) return null;
  const b = recordBatch(ids);
  if (!b) return null;
  const labeled = await labelBatch(b.n, false).catch(() => false);
  announceBatch(b, labeled);
  return b;
}
