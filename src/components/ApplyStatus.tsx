"use client";

import { Fragment, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, ExternalLink, Search, X } from "lucide-react";
import { useStore } from "@/lib/store";
import type { JobApplication } from "@/lib/apply";
import { canonBank } from "@/lib/banks";
import { portalFor } from "@/lib/portals";
import { targetSummer } from "@/lib/programs";
import { STAGES, STAGE_LABEL, STAGE_TO_JOB, SOURCE_LABEL, buildRecords, hasApplied, isEnding, stageCounts, type AppRecord, type AppStage } from "@/lib/appRecords";
import { Badge, Card, Empty, Input, Select, toast } from "@/components/ui";
import { cn, uid } from "@/lib/util";

/**
 * Applications → Status (owner, 2026-12-01/02: "track all applications & allow users to directly see them"; step 1
 * of the build order). One row per application (firm + program + summer) from lib/appRecords.ts: the status, where
 * it came from, the firm's candidate portal (lib/portals.ts), and a flag when sources disagree. Opening a row shows
 * every piece of evidence in date order, lets you set the status yourself (that wins until you clear it) and record
 * the date you saw in their portal (what "Check status" used to be).
 */
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const ymd = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const UNSURE = new Set<AppStage>(["to_apply", "in_progress", "submitted"]);
const DOT: Record<AppStage, string> = {
  to_apply: "bg-line-2",
  in_progress: "bg-line-2",
  submitted: "bg-blue",
  confirmed: "bg-blue",
  assessment: "bg-amber",
  interview: "bg-amber",
  superday: "bg-amber",
  offer: "bg-green",
  rejected: "bg-red",
  withdrawn: "bg-line-2",
};
type View = "open" | "applied" | "check" | "all";
/** "today", "yesterday", "Dec 14" by your own calendar day. */
const ago = (iso: string) => {
  const at = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = Math.round((at(new Date()) - at(new Date(iso))) / 86_400_000);
  return n === 0 ? "Today" : n === 1 ? "Yesterday" : day(iso);
};

export function ApplyStatus() {
  const jobs = useStore((s) => s.apply.jobs);
  const boards = useStore((s) => s.apply.finder.boards);
  const firms = useStore((s) => s.coverage.firms);
  const board = useStore((s) => s.coverage.processAt);
  const targets = useStore((s) => s.targets);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const classYear = useStore((s) => s.settings.profile.year);
  const [view, setView] = useState<View>(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "applied" ? "applied" : "open"));
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const records = useMemo(() => {
    const bankNames = Object.fromEntries(targets.map((t) => [canonBank(t.name), t.name]));
    return buildRecords({
      jobs,
      sheetApps: targets.filter((t) => t.applied?.length).map((t) => ({ firm: t.name, apps: t.applied! })),
      board: board ?? {},
      bankNames,
      targetSummer: targetSummer([gradDate, classYear]),
    });
  }, [jobs, targets, board, gradDate, classYear]);
  const counts = stageCounts(records);
  const list = view === "applied" ? records.filter(hasApplied).sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "")) : records;
  const shown = list.filter((r) => (view === "all" || view === "applied" ? true : view === "check" ? !!r.conflict : !isEnding(r.stage) || !!r.conflict) && (!q || `${r.firm} ${r.program}`.toLowerCase().includes(q.toLowerCase())));

  if (!records.length)
    return (
      <Card>
        <Empty title="No applications yet">
          Applications you track on Jobs, the ones Coverage finds in your Gmail, the rows of your spreadsheet&apos;s applications tab and banks you move to Applied on the
          Process board all show here, one row each.
        </Empty>
      </Card>
    );

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <p className="text-[12.5px] text-muted" role="status">
          {records.length} applications · {counts.open} open · {counts.interviewing} interviewing · {counts.offers} offer{counts.offers === 1 ? "" : "s"}
          {counts.check ? (
            <>
              {" "}
              · <span className="font-medium text-amber">{counts.check} to check</span>
            </>
          ) : null}
        </p>
        <div className="flex-1" />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted" />
          <Input className="h-8 w-44 pl-7 text-[12.5px]" placeholder="Search firms" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search applications" />
        </div>
        <Select className="h-8 text-[12.5px]" value={view} onChange={(e) => setView(e.target.value as View)} aria-label="Which applications">
          <option value="open">Open + to check</option>
          <option value="applied">Applied, newest first</option>
          <option value="check">To check only</option>
          <option value="all">All, incl. closed</option>
        </Select>
      </div>
      {!shown.length ? (
        <p className="px-4 py-6 text-[13px] text-muted">{view === "check" ? "Nothing to check: every source agrees." : "Nothing here. Try “All, incl. closed”."}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead className="bg-subtle text-left text-[12px] text-muted">
              <tr>
                <th className="px-4 py-2 font-semibold">Application</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                <th className="px-2 py-2 font-semibold">Applied</th>
                <th className="px-2 py-2 font-semibold">From</th>
                <th className="hidden px-2 py-2 font-semibold md:table-cell">Next</th>
                <th className="px-2 py-2 font-semibold">Portal</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const isOpenRow = open === r.key;
                const portal = portalFor(r.firm, jobs, boards, firms?.[r.bankKey]?.careersUrl);
                return (
                  <Fragment key={r.key}>
                    <tr className={cn("border-t border-line align-top", isOpenRow && "bg-subtle")}>
                      <td className="px-4 py-2">
                        <button className="flex items-start gap-1 text-left" onClick={() => setOpen(isOpenRow ? null : r.key)} aria-expanded={isOpenRow}>
                          {isOpenRow ? <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted" /> : <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-muted" />}
                          <span>
                            <span className="font-semibold text-ink">{r.firm}</span>
                            <span className="block text-[12px] text-muted">
                              {r.program}
                              {r.summer ? ` · Summer ${r.summer}` : ""}
                            </span>
                            {/* The Applied column is off to the side on a phone. */}
                            {r.submittedAt && <span className="block text-[12px] text-ink-2 md:hidden">Applied: {ago(r.submittedAt)}</span>}
                          </span>
                        </button>
                      </td>
                      <td className="px-2 py-2">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink">
                          <span className={cn("size-2 rounded-full", DOT[r.stage])} aria-hidden />
                          {STAGE_LABEL[r.stage]}
                        </span>
                        {r.conflict && (
                          <div className="mt-0.5">
                            <Badge tone="amber">
                              <AlertTriangle className="mr-0.5 inline size-3" /> Check
                            </Badge>
                          </div>
                        )}
                      </td>
                      <td className="num px-2 py-2 whitespace-nowrap text-ink-2">{r.submittedAt ? ago(r.submittedAt) : hasApplied(r) ? "No date" : ""}</td>
                      <td className="px-2 py-2 text-[12px] text-muted">
                        {r.from ? SOURCE_LABEL[r.from.source] : "—"}
                        {r.from?.at ? ` · ${day(r.from.at)}` : ""}
                      </td>
                      <td className="hidden px-2 py-2 text-[12px] text-ink-2 md:table-cell">{r.next ?? ""}</td>
                      <td className="px-2 py-2">
                        <a href={portal.url} target="_blank" rel="noreferrer" title={`${portal.hint}. From ${portal.from}.`} className="inline-flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap text-brass-ink hover:underline">
                          {portal.kind === "search" ? "Find portal" : portal.kind === "workday" ? "Candidate Home" : "Open portal"} <ExternalLink className="size-3" />
                          <span className="sr-only"> for {r.firm} (opens in a new tab)</span>
                        </a>
                      </td>
                    </tr>
                    {isOpenRow && (
                      <tr className="bg-subtle">
                        <td colSpan={6} className="px-4 pt-1 pb-3">
                          <RecordDetail r={r} jobs={jobs} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function RecordDetail({ r, jobs }: { r: AppRecord; jobs: JobApplication[] }) {
  const job = jobs.find((j) => j.id === r.jobIds[0]);
  const setStage = (stage: AppStage | null) => {
    const now = new Date().toISOString();
    useStore.getState().setApply((a) => {
      if (stage === null) return { ...a, jobs: a.jobs.map((j) => (r.jobIds.includes(j.id) ? { ...j, manual: undefined } : j)) };
      const patch = { manual: { stage, at: now }, status: STAGE_TO_JOB[stage] };
      if (r.jobIds.length) return { ...a, jobs: a.jobs.map((j) => (j.id === r.jobIds[0] ? { ...j, ...patch } : j)) };
      // Only on the sheet or the Process board so far: it becomes a My list application (no link yet, like "Track here").
      const fresh: JobApplication = { id: uid("job"), company: r.firm, role: r.program, url: "", status: patch.status, manual: patch.manual, createdAt: now, ...(r.summer ? { summer: r.summer } : {}), ...(r.sheet ? { sheetRef: r.sheet } : {}) };
      return { ...a, jobs: [fresh, ...a.jobs] };
    });
    toast.ok(stage ? `${r.firm}: ${STAGE_LABEL[stage]} (set by you).` : `${r.firm}: back to automatic.`);
  };
  const mine = r.from?.source === "you";

  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_280px]">
      <div>
        {r.conflict && (
          <p className="mb-2 flex items-start gap-1.5 rounded border border-amber/40 bg-amber-soft px-2.5 py-1.5 text-[12.5px] text-ink-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber" /> {r.conflict} Set the status below once you know.
          </p>
        )}
        <h4 className="mb-1 text-[12px] font-semibold text-muted">What Coverage knows, oldest first</h4>
        <ol className="space-y-1 border-l border-line pl-3">
          {r.evidence.map((e, i) => (
            <li key={i} className={cn("text-[12.5px]", e === r.from && "font-medium text-ink")}>
              <span className="num inline-block w-14 text-muted">{e.at ? day(e.at) : "no date"}</span>
              <span className="text-muted">{SOURCE_LABEL[e.source]}</span> · {STAGE_LABEL[e.stage]}
              <span className="block truncate pl-14 text-[11.5px] text-muted" title={e.label}>
                {e.label}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-2.5">
        <label className="block text-[12px] text-muted">
          Status (yours beats every other source)
          <Select className="mt-0.5 h-8 w-full text-[12.5px]" value={mine ? r.stage : ""} onChange={(e) => setStage(e.target.value ? (e.target.value as AppStage) : null)}>
            <option value="">{mine ? "Automatic (clear mine)" : `Automatic: ${STAGE_LABEL[r.stage]}`}</option>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
        {job && UNSURE.has(r.stage) && <CheckRow job={job} />}
        {r.sheet && (
          <p className="text-[11.5px] text-muted">
            Spreadsheet: {r.sheet.sheet} row {r.sheet.row}
          </p>
        )}
      </div>
    </div>
  );
}

/** What you saw in their portal: submitted on a date, or not yet (Check status, 2026-12-01). */
function CheckRow({ job }: { job: JobApplication }) {
  const [date, setDate] = useState(() => ymd(job.submittedAt));
  const mark = (submitted: string | null) =>
    useStore.getState().setApply((a) => ({
      ...a,
      jobs: a.jobs.map((j) => {
        if (j.id !== job.id) return j;
        const now = new Date().toISOString();
        if (!submitted) return { ...j, status: "applying" as const, submittedAt: undefined, checkedAt: now };
        const [y, m, d] = submitted.split("-").map(Number);
        const at = new Date(y, m - 1, d, 12).toISOString();
        return { ...j, status: ["saved", "applying", "submitted"].includes(j.status) ? ("submitted" as const) : j.status, submittedAt: at, checkedAt: now };
      }),
    }));
  return (
    <div>
      <div className="text-[12px] text-muted">In their portal</div>
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={`Date you submitted ${job.role}`} className="h-7 rounded border border-line-2 bg-panel px-1.5 text-[12px]" />
        <button type="button" onClick={() => date && mark(date)} className="inline-flex h-7 items-center gap-1 rounded border border-line-2 px-2 text-[12px] font-medium text-brass-ink hover:bg-hover">
          <Check className="size-3.5" /> Submitted
        </button>
        <button type="button" onClick={() => mark(null)} className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[12px] text-muted hover:bg-hover hover:text-ink" title="It isn't submitted in their portal">
          <X className="size-3.5" /> Not yet
        </button>
      </div>
      {job.checkedAt && <div className="text-[11.5px] text-muted">checked {day(job.checkedAt)}</div>}
    </div>
  );
}
