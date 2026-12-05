import type { BatchItem, Contact, OutreachBatch } from "./types";
import { canonBank } from "./banks";
import { deskKey } from "./desks";
import { gmailLabelUrl } from "./gmailLinks";

/**
 * Outreach batches (owner, 2026-12-04): "for every bulk select & email batch that I send, tag/label them with a batch
 * number… if I want to review stuff batch at a time and not look at old emails I've already reviewed, I can just look at
 * the batch". Each bulk schedule of first emails or follow-ups becomes batch N, labelled "Outreach/Batch N" in Gmail.
 * And "cold email should just be in batches of 5 that Gmail can auto-do… I don't want it so sometimes you only get 1 in
 * a batch" (one JPM email had gone out on its own): a batch with 1–4 first emails asks before it goes. Follow-ups are
 * exempt (they're due when they're due). Pure: lib/batchRun.ts does the store and Gmail side.
 */
export const BATCH_SIZE = 5;
/** How many batches the list keeps (numbers keep counting up past it). */
export const KEEP_BATCHES = 40;

export const batchLabel = (n: number) => `Outreach/Batch ${n}`;
export const batchUrl = (n: number) => gmailLabelUrl(batchLabel(n));

/** The next batch number: never reused, even when old batches fell off the list. */
export const nextBatchNumber = (batches: OutreachBatch[] = [], seq = 0) => Math.max(seq, ...batches.map((b) => b.n), 0) + 1;

export const batchKind = (items: Pick<BatchItem, "step">[]): OutreachBatch["kind"] =>
  items.every((i) => i.step === 0) ? "first" : items.every((i) => i.step !== 0) ? "follow_up" : "mixed";

/**
 * A new batch from the emails just scheduled, or null when there's nothing new: an email (Gmail draft) already in a
 * batch isn't counted again, so re-timing or retrying a batch doesn't make another one.
 */
export function makeBatch(items: BatchItem[], batches: OutreachBatch[] = [], seq = 0, at = new Date().toISOString()): OutreachBatch | null {
  const seen = new Set(batches.flatMap((b) => b.items.map((i) => i.draftId)));
  const fresh = items.filter((i, k) => i.draftId && !seen.has(i.draftId) && items.findIndex((x) => x.draftId === i.draftId) === k);
  if (!fresh.length) return null;
  return { n: nextBatchNumber(batches, seq), at, kind: batchKind(fresh), items: fresh };
}

/** The batch list after adding one (newest first, the oldest dropped past KEEP_BATCHES). */
export const withBatch = (batches: OutreachBatch[] = [], b: OutreachBatch) => [b, ...batches.filter((x) => x.n !== b.n)].slice(0, KEEP_BATCHES);

/** First emails in a batch when that's 1–4 (short of the batches of 5 you send), else 0. Follow-ups don't count. */
export function shortBatch(steps: number[]): number {
  const firsts = steps.filter((s) => s === 0).length;
  return firsts > 0 && firsts < BATCH_SIZE ? firsts : 0;
}

export const shortBatchText = (n: number) =>
  `Only ${n} first email${n === 1 ? "" : "s"} in this batch: cold emails go out ${BATCH_SIZE} at a time, so a batch of ${n} stands out.`;

/**
 * Who to add to a short batch: first emails ready to schedule that aren't in it, same desk (bank × office × team) first,
 * then the same bank, then anyone; oldest draft first within each. `need` = how many to suggest.
 */
export function fillBatch(picked: Contact[], ready: Contact[], need: number): Contact[] {
  if (need <= 0) return [];
  const ids = new Set(picked.map((c) => c.id));
  const desks = new Set(picked.map(deskKey));
  const banks = new Set(picked.map((c) => canonBank(c.bank)));
  const rank = (c: Contact) => (desks.has(deskKey(c)) ? 0 : banks.has(canonBank(c.bank)) ? 1 : 2);
  return ready
    .filter((c) => !ids.has(c.id))
    .sort((a, b) => rank(a) - rank(b) || (a.draft?.createdAt ?? "").localeCompare(b.draft?.createdAt ?? ""))
    .slice(0, need);
}

/** "Batch 3 · 5 first emails" */
export function batchTitle(b: OutreachBatch) {
  const what = b.kind === "first" ? "first email" : b.kind === "follow_up" ? "follow-up" : "email";
  return `Batch ${b.n} · ${b.items.length} ${what}${b.items.length === 1 ? "" : "s"}`;
}
