"use client";

import { useState } from "react";
import { ExternalLink, Layers } from "lucide-react";
import { useStore } from "@/lib/store";
import { batchLabel, batchTitle, batchUrl } from "@/lib/outreachBatches";
import type { OutreachBatch } from "@/lib/types";
import { Button, Card, CardHeader, toast } from "./ui";

const NONE: OutreachBatch[] = [];
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Recent outreach batches (owner, 2026-12-04: "review stuff batch at a time and not look at old emails I've already
 * reviewed"): each bulk schedule is "Outreach/Batch N" in Gmail. Open one in Gmail, mark it reviewed, then remove its
 * label (the label is temporary; it's Coverage's own, so nothing else is touched).
 */
export function OutreachBatches({ limit = 8 }: { limit?: number }) {
  const batches = useStore((s) => s.settings.labels?.batches) ?? NONE;
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const open = batches.filter((b) => !b.reviewedAt && !b.removedAt);
  const shown = (all ? batches : open).slice(0, all ? 40 : limit);
  const act = async (n: number, fn: (run: typeof import("@/lib/batchRun")) => Promise<unknown>, done?: string) => {
    setBusy(n);
    try {
      await fn(await import("@/lib/batchRun"));
      if (done) toast.ok(done);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader
        title={`Batches${open.length ? ` · ${open.length} to review` : ""}`}
        right={
          batches.length > 0 ? (
            <button type="button" className="text-[12px] text-brass-ink hover:underline" onClick={() => setAll(!all)}>
              {all ? "To review" : "All"}
            </button>
          ) : undefined
        }
      />
      {!shown.length ? (
        <p className="px-4 pb-4 text-[12px] text-muted">
          {batches.length ? "Every batch is reviewed." : "Each time you schedule emails in bulk they become Batch 1, 2, 3… with a label in Gmail, so you can check one batch at a time."}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((b) => (
            <li key={b.n} className="px-4 py-2 text-[12px]">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <Layers className="size-3.5 self-center text-muted" aria-hidden="true" />
                <span className="font-semibold text-ink">{batchTitle(b)}</span>
                <span className="text-muted">{when(b.at)}</span>
                <span className={b.removedAt ? "text-muted" : b.labeledAt ? "text-green" : "text-amber"}>
                  {b.removedAt ? "label removed" : b.labeledAt ? (b.unlabeled ? `labelled, ${b.unlabeled} not found` : "labelled") : "not labelled yet"}
                </span>
                {b.reviewedAt && !b.removedAt && <span className="text-muted">reviewed</span>}
              </div>
              <div className="mt-0.5 truncate text-muted" title={b.items.map((i) => `${i.name} (${i.bank})`).join(", ")}>
                {b.items.slice(0, 5).map((i) => `${i.name} (${i.bank})`).join(", ")}
                {b.items.length > 5 ? ` +${b.items.length - 5} more` : ""}
              </div>
              {!b.removedAt && (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a href={batchUrl(b.n)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brass-ink hover:underline" title={`Gmail, label ${batchLabel(b.n)}`}>
                    Open batch {b.n} in Gmail <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === b.n}
                    disabled={busy !== null}
                    title={b.labeledAt ? "Put the label on again (finds each email by its draft, else in its thread)" : undefined}
                    onClick={() => void act(b.n, (r) => r.labelBatch(b.n, true), `Labelled ${batchLabel(b.n)} in Gmail.`)}
                  >
                    {b.labeledAt ? "Label again" : "Label in Gmail"}
                  </Button>
                  <button type="button" className="text-ink-2 hover:text-ink" onClick={() => void act(b.n, async (r) => r.markBatchReviewed(b.n, !b.reviewedAt))}>
                    {b.reviewedAt ? "Not reviewed" : "Mark reviewed"}
                  </button>
                  {b.reviewedAt && b.labeledAt && (
                    <Button size="sm" variant="ghost" loading={busy === b.n} disabled={busy !== null} onClick={() => void act(b.n, (r) => r.removeBatchLabel(b.n), `Removed ${batchLabel(b.n)} from Gmail.`)}>
                      Remove label
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
