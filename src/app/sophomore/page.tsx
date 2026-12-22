"use client";

import { useMemo, useState } from "react";
import { CalendarClock, GraduationCap, Search, Wand2 } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { sendCommand } from "@/lib/applyBridge";
import { JOB_STATUSES, guessFromUrl, type JobApplication, type JobStatus } from "@/lib/apply";
import { programKind, summerOf, targetSummer } from "@/lib/programs";
import { cn } from "@/lib/util";
import { ObjectHeader } from "@/components/crm";
import { Button, Checkbox, Select, toast } from "@/components/ui";

/**
 * Sophomore summer (owner, 2026-12-22: "the application/networking process is completely different… sophomore is a
 * lot more chill and should be bulk like this"). The junior summer analyst process (Process, the 6 steps) never shows
 * these. One list: every program for the summer before your junior one, with its deadline and where you are, ticked in
 * bulk for the extension to fill (nothing is submitted). If you've already found one, the page says so and stays out
 * of the way.
 */
const webLink = (url: string) => (/^https?:\/\//i.test(url.trim()) ? url.trim() : "");
const fillable = (j: JobApplication) => {
  const u = webLink(j.applyUrl ?? "") || webLink(j.url);
  return /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(u) && !/(^|\.)linkedin\.com$/i.test(guessFromUrl(u).host) ? u : "";
};
const DONE: JobStatus[] = ["submitted", "confirmed", "interview", "offer", "rejected", "withdrawn"];
const DAY = 86_400_000;

export default function SophomorePage() {
  const jobs = useStore((s) => s.apply.jobs);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const classYear = useStore((s) => s.settings.profile.year);
  const recruiting = useStore((s) => s.settings.recruiting);
  const setSettings = useStore((s) => s.setSettings);
  const setApply = useStore((s) => s.setApply);
  const [now] = useState(() => Date.now());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [show, setShow] = useState<"open" | "all">("open");

  const junior = targetSummer([gradDate, classYear]);
  const summer = recruiting?.cycles.find((c) => c.kind === "sophomore")?.summer ?? junior - 1;
  const found = recruiting?.sophomore === "found";
  const all = useMemo(
    () =>
      jobs
        .filter((j) => (summerOf(j) ?? junior) === summer || (programKind(j) !== "sa" && (summerOf(j) ?? summer) === summer))
        .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.company.localeCompare(b.company)),
    [jobs, summer, junior],
  );
  const open = all.filter((j) => !DONE.includes(j.status));
  const rows = show === "open" ? open : all;
  const applied = all.filter((j) => DONE.includes(j.status) && j.status !== "withdrawn").length;
  const soon = open.filter((j) => j.deadline && Date.parse(j.deadline) - now < 7 * DAY && Date.parse(j.deadline) >= now - DAY);
  const picked = rows.filter((j) => sel.has(j.id));

  const setFound = (v: "looking" | "found") => recruiting && setSettings((x) => ({ ...x, recruiting: { ...recruiting, sophomore: v } }));
  const setStatus = (ids: string[], status: JobStatus) => setApply((a) => ({ ...a, jobs: a.jobs.map((j) => (ids.includes(j.id) ? { ...j, status, ...(status === "submitted" && !j.submittedAt ? { submittedAt: new Date().toISOString() } : {}) } : j)) }));
  const fill = async () => {
    const list = picked.filter(fillable);
    if (!list.length) return toast.err("None of those has the firm's own application link yet. Add it on Applications.");
    if (list.length > 50) return toast.err("Up to 50 at a time: tick fewer.");
    const at = new Date().toISOString();
    setApply((a) => ({ ...a, batch: { ids: list.map((j) => j.id), at }, jobs: a.jobs.map((j) => (list.some((x) => x.id === j.id) ? { ...j, fill: { status: "queued", note: "Sent to the extension…", at } } : j)) }));
    try {
      await sendCommand("fillJobs", { jobs: list.map((j) => ({ id: j.id, url: fillable(j), company: j.company })), watch: false });
      toast.ok(`Filling ${list.length} application${list.length === 1 ? "" : "s"} in a “Coverage” tab group. Nothing is submitted: check each one and press Submit yourself.`);
      setSel(new Set());
    } catch (e) {
      toast.err((e as Error).message);
      setApply((a) => ({ ...a, jobs: a.jobs.map((j) => (list.some((x) => x.id === j.id) ? { ...j, fill: { status: "error", note: (e as Error).message, at } } : j)) }));
    }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<GraduationCap className="size-[18px]" />}
        title={`Sophomore summer ${summer}`}
        sub="Programs for the summer before your junior one, applied to in bulk"
        actions={
          <>
            <Select className="h-8" value={found ? "found" : "looking"} onChange={(e) => setFound(e.target.value as "looking" | "found")} aria-label="Your sophomore internship" disabled={!recruiting}>
              <option value="looking">Still looking</option>
              <option value="found">I&apos;ve found one</option>
            </Select>
            <Link href="/applications?find=1" className="inline-flex h-8 items-center gap-1.5 rounded bg-brass-strong px-3 text-[13px] font-medium text-white hover:bg-brass-hover">
              <Search className="size-3.5" aria-hidden="true" />
              Find programs
            </Link>
          </>
        }
      />

      {found ? (
        <div className="rounded-lg border border-line bg-panel px-5 py-8 text-center">
          <p className="text-[14px] font-semibold text-ink">You&apos;ve got your sophomore internship.</p>
          <p className="mt-1 text-[13px] text-ink-2">
            Coverage leaves this summer out. Your focus is the Summer {junior} summer analyst process:{" "}
            <Link href="/process" className="font-medium text-brass-ink hover:underline">
              Process tracker
            </Link>
            .
          </p>
        </div>
      ) : (
        <section className="overflow-hidden rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3">
            <Stat n={open.length} label="to apply" />
            <Stat n={applied} label="applied" />
            <Stat n={soon.length} label="due within a week" urgent />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <div role="radiogroup" aria-label="Show" className="inline-flex rounded border border-line-2 bg-subtle p-0.5">
                {(
                  [
                    ["open", `To apply ${open.length}`],
                    ["all", `All ${all.length}`],
                  ] as const
                ).map(([v, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={show === v} onClick={() => setShow(v)} className={cn("h-7 rounded-[3px] px-3 text-[12.5px]", show === v ? "bg-panel font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.12)]" : "text-ink-2 hover:text-ink")}>
                    {label}
                  </button>
                ))}
              </div>
              {picked.length > 0 && (
                <>
                  <Button size="sm" onClick={() => (setStatus(picked.map((j) => j.id), "submitted"), setSel(new Set()))}>
                    Mark {picked.length} applied
                  </Button>
                  <Button size="sm" variant="primary" icon={<Wand2 className="size-3.5" />} onClick={() => void fill()}>
                    Autofill {picked.length}
                  </Button>
                </>
              )}
            </div>
          </div>

          {rows.length ? (
            <table className="w-full text-[13px]">
              <thead className="bg-subtle text-left text-[12px] text-muted">
                <tr>
                  <th className="w-10 px-4 py-2">
                    <Checkbox label="Tick all" checked={rows.length > 0 && rows.every((j) => sel.has(j.id))} onChange={(v) => setSel(v ? new Set(rows.map((j) => j.id)) : new Set())} />
                  </th>
                  <th className="py-2 pr-3 font-semibold">Program</th>
                  <th className="hidden py-2 pr-3 font-semibold sm:table-cell">Deadline</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((j) => {
                  const due = j.deadline ? Math.ceil((Date.parse(j.deadline) - now) / DAY) : undefined;
                  return (
                    <tr key={j.id} className={cn("hover:bg-subtle", sel.has(j.id) && "bg-brass-soft")}>
                      <td className="px-4 py-2 align-top">
                        <Checkbox label={`Tick ${j.company}`} checked={sel.has(j.id)} onChange={(v) => setSel((x) => { const n = new Set(x); if (v) n.add(j.id); else n.delete(j.id); return n; })} />
                      </td>
                      <td className="py-2 pr-3 align-top">
                        <span className="font-semibold text-ink">{j.company}</span>
                        <span className="block text-[12px] text-muted">
                          {j.role}
                          {!fillable(j) && " · no application link yet"}
                          {j.fill?.status === "error" && <span className="text-red"> · {j.fill.note}</span>}
                        </span>
                      </td>
                      <td className="hidden py-2 pr-3 align-top sm:table-cell">
                        {j.deadline ? (
                          <span className={cn("flex items-center gap-1.5", due !== undefined && due <= 7 && due >= 0 && !DONE.includes(j.status) ? "text-amber" : "text-ink-2")}>
                            <CalendarClock className="size-3.5" aria-hidden="true" />
                            {new Date(j.deadline).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                            {due !== undefined && due >= 0 && due <= 14 && !DONE.includes(j.status) && <span className="text-[12px]">({due === 0 ? "today" : `${due}d`})</span>}
                          </span>
                        ) : (
                          <span className="text-muted">Rolling</span>
                        )}
                      </td>
                      <td className="py-2 pr-4 align-top">
                        <Select className="h-8 w-36" value={j.status} onChange={(e) => setStatus([j.id], e.target.value as JobStatus)} aria-label={`Status for ${j.company}`}>
                          {JOB_STATUSES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </Select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="px-4 py-8 text-center text-[13px] text-ink-2">
              {all.length ? "Nothing left to apply to. " : `No Summer ${summer} programs saved yet. `}
              <Link href="/applications?find=1" className="font-medium text-brass-ink hover:underline">
                Find programs
              </Link>
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function Stat({ n, label, urgent }: { n: number; label: string; urgent?: boolean }) {
  return (
    <span className="text-[13px] text-ink-2">
      <span className={cn("num mr-1 text-[18px] font-semibold", urgent && n > 0 ? "text-amber" : "text-ink")}>{n}</span>
      {label}
    </span>
  );
}
