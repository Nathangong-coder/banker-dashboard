"use client";

import { useMemo, useState } from "react";
import { Check, ExternalLink, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { JOB_STATUSES, type JobApplication } from "@/lib/apply";
import { canonBank } from "@/lib/banks";
import { portalFor } from "@/lib/portals";
import { Badge, Card, Empty } from "@/components/ui";
import { cn } from "@/lib/util";

/**
 * Applications → Check status (owner, 2026-12-01: "a way to check your job processes… goes directly to their
 * Workday… check whether I submitted the application and on which date"). One row per firm: what Coverage knows
 * (status, date, the confirmation email), the firm's candidate portal (lib/portals.ts), and what you found there.
 */
const LABEL = Object.fromEntries(JOB_STATUSES.map((s) => [s.id, s.label]));
const UNSURE = new Set(["saved", "applying", "submitted"]);

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const ymd = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function evidence(j: JobApplication): string {
  const conf = j.emails?.find((e) => e.kind === "confirmation");
  if (conf) return `confirmation email ${day(conf.at)}`;
  if (j.checkedAt && j.submittedAt) return `checked by you ${day(j.checkedAt)}`;
  if (j.submittedAt) return `marked submitted ${day(j.submittedAt)}`;
  return "no confirmation yet";
}

export function ApplyStatus() {
  const jobs = useStore((s) => s.apply.jobs);
  const boards = useStore((s) => s.apply.finder.boards);
  const firms = useStore((s) => s.coverage.firms);
  const [all, setAll] = useState(false);

  const groups = useMemo(() => {
    const mine = jobs.filter((j) => j.addedBy !== "ai" && j.status !== "withdrawn");
    const by = new Map<string, { firm: string; jobs: JobApplication[] }>();
    for (const j of mine) {
      const k = canonBank(j.company) || j.company;
      const g = by.get(k) ?? { firm: j.company, jobs: [] };
      g.jobs.push(j);
      by.set(k, g);
    }
    return [...by.entries()]
      .map(([key, g]) => ({ key, ...g, unsure: g.jobs.some((j) => UNSURE.has(j.status) && !j.emails?.some((e) => e.kind === "confirmation")), portal: portalFor(g.firm, jobs, boards, firms?.[key]?.careersUrl) }))
      .sort((a, b) => Number(b.unsure) - Number(a.unsure) || a.firm.localeCompare(b.firm));
  }, [jobs, boards, firms]);
  const shown = all ? groups : groups.filter((g) => g.unsure);

  const mark = (id: string, submitted: string | null) =>
    useStore.getState().setApply((a) => ({
      ...a,
      jobs: a.jobs.map((j) => {
        if (j.id !== id) return j;
        const now = new Date().toISOString();
        if (!submitted) return { ...j, status: "applying" as const, submittedAt: undefined, checkedAt: now };
        const [y, m, d] = submitted.split("-").map(Number);
        const at = new Date(y, m - 1, d, 12).toISOString();
        return { ...j, status: UNSURE.has(j.status) ? ("submitted" as const) : j.status, submittedAt: at, checkedAt: now };
      }),
    }));

  if (!groups.length)
    return (
      <Card>
        <Empty title="No applications yet">Applications you track (My list) and the ones Coverage finds in your Gmail show here, each with a link to that firm&apos;s portal.</Empty>
      </Card>
    );

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <p className="text-[12.5px] text-muted">
          Open the portal, sign in (your browser fills the password), and check the status and date. Then record what you saw.
        </p>
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show confirmed ones too ({groups.length})
        </label>
      </div>
      {!shown.length ? (
        <p className="px-4 py-6 text-[13px] text-muted">Every application has a confirmation email. Tick &quot;Show confirmed ones too&quot; to see them.</p>
      ) : (
        <table className="w-full text-[13px]">
          <thead className="bg-subtle text-left text-[12px] text-muted">
            <tr>
              <th className="px-4 py-2 font-semibold">Firm</th>
              <th className="px-2 py-2 font-semibold">Application · what Coverage knows</th>
              <th className="px-2 py-2 font-semibold">You checked</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((g) => (
              <tr key={g.key} className="border-t border-line align-top">
                <td className="w-[240px] px-4 py-2.5">
                  <div className="font-semibold text-ink">{g.firm}</div>
                  <a href={g.portal.url} target="_blank" rel="noreferrer" title={`${g.portal.hint}. From ${g.portal.from}.`} className="mt-1 inline-flex items-center gap-1 font-medium text-brass-ink hover:underline">
                    {g.portal.kind === "search" ? "Find their portal" : g.portal.kind === "workday" ? "Open Candidate Home" : "Open their portal"} <ExternalLink className="size-3.5" />
                  </a>
                  <div className="text-[11.5px] text-muted">{g.portal.kind === "search" ? "not known yet" : `from ${g.portal.from}`}</div>
                </td>
                <td className="px-2 py-2.5">
                  {g.jobs.map((j) => (
                    <div key={j.id} className="py-0.5">
                      <span className="text-ink">{j.role}</span>{" "}
                      <Badge tone={j.emails?.some((e) => e.kind === "confirmation") ? "green" : UNSURE.has(j.status) ? "amber" : "neutral"}>{LABEL[j.status] ?? j.status}</Badge>
                      <span className="ml-1.5 text-[12px] text-muted">{evidence(j)}</span>
                    </div>
                  ))}
                </td>
                <td className="w-[300px] px-2 py-2.5">
                  {g.jobs.map((j) =>
                    // Past "submitted" (interviewing, offer, rejected): nothing to check, and "Not yet" would undo it.
                    UNSURE.has(j.status) ? (
                      <CheckRow key={j.id} job={j} onMark={mark} />
                    ) : (
                      <div key={j.id} className="py-1 text-[12px] text-muted">
                        Past submitted ({LABEL[j.status] ?? j.status})
                      </div>
                    ),
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function CheckRow({ job, onMark }: { job: JobApplication; onMark: (id: string, submitted: string | null) => void }) {
  const [date, setDate] = useState(() => ymd(job.submittedAt));
  return (
    <div className="flex flex-wrap items-center gap-1.5 py-0.5">
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={`Date you submitted ${job.role}`} className="h-7 rounded border border-line-2 bg-panel px-1.5 text-[12px]" />
      <button type="button" onClick={() => date && onMark(job.id, date)} className={cn("inline-flex h-7 items-center gap-1 rounded border border-line-2 px-2 text-[12px] font-medium text-brass-ink hover:bg-hover")}>
        <Check className="size-3.5" /> Submitted
      </button>
      <button type="button" onClick={() => onMark(job.id, null)} className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[12px] text-muted hover:bg-hover hover:text-ink" title="It isn't submitted in their portal">
        <X className="size-3.5" /> Not yet
      </button>
      {job.checkedAt && <span className="text-[11.5px] text-muted">checked {day(job.checkedAt)}</span>}
    </div>
  );
}
