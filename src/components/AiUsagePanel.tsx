"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Cpu, FileDown, X } from "lucide-react";
import { Button, Card, Checkbox, Empty, Kpi, Segmented, Select } from "@/components/ui";
import { Pie, Sparkline, StackedBars, Swatch, type Series } from "@/components/charts";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { AI_CATEGORIES, AI_TASKS, CATEGORY_LABEL, categoryOf, type AiCategory } from "@/lib/aiTasks";
import { usageBy, usageSeries, type UsageFilter, type UsageMetric, type UsageSummary } from "@/lib/aiUsage";

/**
 * Analytics → AI usage (owner, 2026-12-13, modelled on DeepSeek's usage page): filters (time, tasks as checkboxes,
 * model), Cost · Requests · Tokens, a stacked bar per hour / day (Detailed = a color per task, Summary = one color),
 * a pie by task category, a card per model, and a table by task. Export PDF = lib/aiUsagePdf.ts.
 */

export const money = (x: number) => (x < 0.001 && x > 0 ? "<$0.001" : `$${x.toFixed(x >= 100 ? 0 : x > 0 && x < 0.1 ? 3 : 2)}`);
export const fmt = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(Math.round(n)));

/** Each category has a hue (--chart-1..8); its tasks are shades of it, in AI_TASKS order, so a task keeps its color. */
export function taskColor(task: string): { color: string; opacity: number } {
  const cat = categoryOf(task);
  const slot = AI_CATEGORIES.indexOf(cat) + 1;
  const siblings = Object.keys(AI_TASKS).filter((t) => AI_TASKS[t].category === cat);
  const shades = [1, 0.7, 0.48, 0.32, 0.22, 0.16];
  return { color: `var(--chart-${slot})`, opacity: shades[Math.max(0, siblings.indexOf(task)) % shades.length] };
}
export const categoryColor = (c: AiCategory) => `var(--chart-${AI_CATEGORIES.indexOf(c) + 1})`;

type Range = "today" | "7" | "30" | "90" | "custom";
const RANGES: [Range, string][] = [
  ["today", "Today"],
  ["7", "7 days"],
  ["30", "30 days"],
  ["90", "90 days"],
  ["custom", "Custom"],
];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function rangeOf(r: Range, from: string, to: string, now: Date): { from: Date; to: Date } {
  if (r === "custom" && from && to) return { from: new Date(`${from}T00:00:00`), to: new Date(`${to}T23:59:59`) };
  if (r === "today") return { from: new Date(`${iso(now)}T00:00:00`), to: now };
  const days = r === "custom" ? 30 : Number(r);
  return { from: new Date(now.getTime() - days * 86_400_000), to: now };
}

const METRIC_FMT: Record<UsageMetric, (v: number) => string> = { cost: money, calls: fmt, tokens: fmt };
const HOUR_FMT = (b: string) => {
  const h = Number(b.slice(11, 13));
  return h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`;
};
const DAY_FMT = (b: string) => new Date(`${b}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function AiUsagePanel() {
  const log = useStore((s) => s.aiUsage);
  const data = useMemo(() => log ?? {}, [log]);
  const [range, setRange] = useState<Range>("30");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tasks, setTasks] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [metric, setMetric] = useState<UsageMetric>("cost");
  const [view, setView] = useState<"detailed" | "summary">("detailed");
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- "now" moves with the filters, not every render
  const now = useMemo(() => new Date(), [range, from, to, log]);
  const span = useMemo(() => rangeOf(range, from, to, now), [range, from, to, now]);
  const filter: UsageFilter = useMemo(() => ({ ...span, tasks, model: model || undefined }), [span, tasks, model]);
  const bucket = span.to.getTime() - span.from.getTime() <= 2 * 86_400_000 ? "hour" : "day";

  const byTask = useMemo(() => usageBy(data, filter, "task"), [data, filter]);
  const byCategory = useMemo(() => usageBy(data, filter, "category"), [data, filter]);
  const byModel = useMemo(() => usageBy(data, filter, "model"), [data, filter]);
  const allModels = useMemo(() => usageBy(data, { from: new Date(0), to: new Date(8.64e15) }, "model").map((m) => m.key), [data]);
  const series = useMemo(() => usageSeries(data, filter, bucket, metric, tz), [data, filter, bucket, metric, tz]);
  const total = byTask.reduce((t, s) => ({ calls: t.calls + s.calls, tokens: t.tokens + s.in + s.out, cost: t.cost + s.cost, unpriced: t.unpriced || s.unpriced }), { calls: 0, tokens: 0, cost: 0, unpriced: false });

  const bars: Series[] = useMemo(() => {
    const tasksIn = Object.keys(series.byTask).sort((a, b) => Object.keys(AI_TASKS).indexOf(a) - Object.keys(AI_TASKS).indexOf(b));
    if (view === "summary") {
      const values = series.buckets.map((_, i) => tasksIn.reduce((t, k) => t + series.byTask[k][i], 0));
      return [{ key: "all", label: "All tasks", color: "var(--chart-1)", values }];
    }
    return tasksIn.map((k) => ({ key: k, label: AI_TASKS[k]?.label ?? k, ...taskColor(k), values: series.byTask[k] }));
  }, [series, view]);
  const tick = (b: string) => (bucket === "hour" ? HOUR_FMT(b) : DAY_FMT(b));
  const title = (b: string) => (bucket === "hour" ? `${DAY_FMT(b.slice(0, 10))}, ${HOUR_FMT(b)}` : DAY_FMT(b));
  const filtered = tasks.length > 0 || !!model || range !== "30";

  async function exportPdf() {
    const { downloadUsagePdf } = await import("@/lib/aiUsagePdf");
    await downloadUsagePdf({ log: data, filter, bucket, tz, rangeLabel: range === "custom" && from && to ? `${from} to ${to}` : (RANGES.find((r) => r[0] === range)?.[1] ?? "") });
  }

  if (!Object.keys(data).length)
    return (
      <Card>
        <Empty icon={<Cpu className="size-5" />} title="No AI calls recorded yet">
          Every AI call (writing emails, prep, grading, reading replies…) is counted from now on, by task and model.
        </Empty>
      </Card>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={range} onChange={setRange} options={RANGES} />
        {range === "custom" && (
          <span className="flex items-center gap-1 text-[12px] text-muted">
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="h-8 rounded border border-line-2 bg-panel px-2 text-[13px] text-ink" />
            to
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To" className="h-8 rounded border border-line-2 bg-panel px-2 text-[13px] text-ink" />
          </span>
        )}
        <TaskPicker value={tasks} onChange={setTasks} />
        <Select value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model" className="h-8 w-auto max-w-[220px]">
          <option value="">All models</option>
          {allModels.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
        {filtered && (
          <Button variant="ghost" size="sm" icon={<X className="size-3.5" />} onClick={() => (setTasks([]), setModel(""), setRange("30"))}>
            Clear filters
          </Button>
        )}
        <Button className="ml-auto" icon={<FileDown className="size-3.5" />} onClick={() => void exportPdf()}>
          Export PDF
        </Button>
      </div>

      <div className="kpi-strip">
        <Kpi label="Cost (estimate)" value={money(total.cost)} sub={total.unpriced ? "some models unpriced" : undefined} />
        <Kpi label="Requests" value={fmt(total.calls)} />
        <Kpi label="Tokens" value={fmt(total.tokens)} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2">
          <h3 className="text-[14px] font-semibold">Usage by {bucket}</h3>
          <Segmented
            value={metric}
            onChange={setMetric}
            options={[
              ["cost", "Cost"],
              ["calls", "Requests"],
              ["tokens", "Tokens"],
            ]}
          />
          <Segmented
            className="ml-auto"
            value={view}
            onChange={setView}
            options={[
              ["detailed", "Detailed"],
              ["summary", "Summary"],
            ]}
          />
        </div>
        <div className="px-4 py-3">
          <StackedBars buckets={series.buckets} series={bars} format={METRIC_FMT[metric]} tick={tick} title={title} />
          {view === "detailed" && bars.length > 1 && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
              {bars.map((s) => (
                <li key={s.key} className="flex items-center gap-1.5">
                  <Swatch color={s.color} opacity={s.opacity} />
                  {s.label}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[12px] text-muted">
            Sending an email uses no AI; only drafting does. Counted per hour and task since Dec 13, 2026 (before that per day, and every email draft counts as a first email). Costs are estimates at list prices.
            {series.hourlySince !== undefined && " Older days have no hours, so they aren't in this hourly view."}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        <Card>
          <div className="border-b border-line px-4 py-2.5">
            <h3 className="text-[14px] font-semibold">By task category</h3>
          </div>
          <div className="flex flex-col items-center gap-4 p-4 sm:flex-row sm:items-start">
            <Pie
              slices={byCategory.map((c) => ({ key: c.key, label: c.label, color: categoryColor(c.key as AiCategory), value: metric === "calls" ? c.calls : metric === "tokens" ? c.in + c.out : c.cost }))}
              format={METRIC_FMT[metric]}
              center={
                <>
                  <span className="text-[11px] text-muted">{metric === "cost" ? "Cost" : metric === "calls" ? "Requests" : "Tokens"}</span>
                  <span className="num text-[15px] font-semibold text-ink">{METRIC_FMT[metric](metric === "cost" ? total.cost : metric === "calls" ? total.calls : total.tokens)}</span>
                </>
              }
            />
            <table className="w-full text-[12px]">
              <thead className="text-muted">
                <tr className="text-left">
                  <th className="py-1 font-semibold">Category</th>
                  <th className="py-1 text-right font-semibold">Share</th>
                  <th className="py-1 text-right font-semibold">Cost</th>
                  <th className="py-1 text-right font-semibold">Requests</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {byCategory.map((c) => {
                  const v = metric === "calls" ? c.calls : metric === "tokens" ? c.in + c.out : c.cost;
                  const all = metric === "calls" ? total.calls : metric === "tokens" ? total.tokens : total.cost;
                  return (
                    <tr key={c.key}>
                      <td className="py-1">
                        <span className="flex items-center gap-1.5">
                          <Swatch color={categoryColor(c.key as AiCategory)} />
                          {c.label}
                        </span>
                      </td>
                      <td className="num py-1 text-right">{all ? Math.round((v / all) * 100) : 0}%</td>
                      <td className="num py-1 text-right">{money(c.cost)}</td>
                      <td className="num py-1 text-right">{fmt(c.calls)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="grid content-start gap-3 sm:grid-cols-2">
          {byModel.slice(0, 6).map((m) => (
            <ModelCard key={m.key} m={m} values={usageSeries(data, { ...filter, model: m.key }, bucket, "calls", tz)} />
          ))}
        </div>
      </div>

      <TaskTable rows={byTask} />
    </div>
  );
}

function ModelCard({ m, values }: { m: UsageSummary; values: { byTask: Record<string, number[]>; buckets: string[] } }) {
  const calls = values.buckets.map((_, i) => Object.values(values.byTask).reduce((t, v) => t + v[i], 0));
  const parts = [
    { label: "Input", v: Math.max(0, m.in - m.cached), color: "var(--chart-1)" },
    { label: "Cached input", v: m.cached, color: "var(--chart-3)" },
    { label: "Output", v: m.out, color: "var(--chart-2)" },
  ];
  const tokens = m.in + m.out;
  return (
    <Card className="p-3">
      <div className="truncate text-[13px] font-semibold text-ink" title={m.key}>
        {m.key.split("/").slice(1).join("/") || m.key}
      </div>
      <div className="text-[11px] text-muted">{m.key.split("/")[0]}</div>
      <div className="mt-1 flex items-baseline justify-between text-[12px]">
        <span className="text-muted">Requests</span>
        <span className="num font-semibold text-ink">{fmt(m.calls)}</span>
      </div>
      <Sparkline values={calls} />
      <div className="mt-1 flex items-baseline justify-between text-[12px]">
        <span className="text-muted">Tokens</span>
        <span className="num font-semibold text-ink">{fmt(tokens)}</span>
      </div>
      <div className="mt-1 flex h-2 gap-[2px] overflow-hidden rounded-[2px]" role="img" aria-label={parts.map((p) => `${p.label} ${fmt(p.v)}`).join(", ")}>
        {parts.map((p) => (p.v ? <div key={p.label} style={{ flex: p.v, background: p.color }} title={`${p.label}: ${fmt(p.v)}`} /> : null))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-muted">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-1">
            <Swatch color={p.color} />
            {p.label} {fmt(p.v)}
          </span>
        ))}
      </div>
      <div className="mt-1 flex items-baseline justify-between text-[12px]">
        <span className="text-muted">Cost</span>
        <span className="num text-ink">{m.unpriced && !m.cost ? "unpriced" : money(m.cost)}</span>
      </div>
    </Card>
  );
}

function TaskTable({ rows }: { rows: UsageSummary[] }) {
  return (
    <Card>
      <div className="border-b border-line px-4 py-2.5">
        <h3 className="text-[14px] font-semibold">By task</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-subtle text-[12px] text-muted">
            <tr className="text-left">
              <th className="px-4 py-2 font-semibold">Task</th>
              <th className="px-2 py-2 font-semibold">Category</th>
              <th className="px-2 py-2 text-right font-semibold">Requests</th>
              <th className="px-2 py-2 text-right font-semibold">Tokens in / out</th>
              <th className="px-4 py-2 text-right font-semibold">Est. cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => {
              const c = taskColor(r.key);
              return (
                <tr key={r.key}>
                  <td className="px-4 py-2">
                    <span className="flex items-center gap-1.5">
                      <Swatch color={c.color} opacity={c.opacity} />
                      {r.label}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-ink-2">{CATEGORY_LABEL[categoryOf(r.key)]}</td>
                  <td className="num px-2 py-2 text-right">{fmt(r.calls)}</td>
                  <td className="num px-2 py-2 text-right">
                    {fmt(r.in)} / {fmt(r.out)}
                  </td>
                  <td className="num px-4 py-2 text-right">{r.unpriced && !r.cost ? "—" : money(r.cost)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Tasks as checkboxes grouped by category; none ticked = all tasks. */
function TaskPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const set = new Set(value);
  const toggle = (ids: string[], on: boolean) => onChange(Object.keys(AI_TASKS).filter((t) => (ids.includes(t) ? on : set.has(t))));
  const label = !value.length ? "All tasks" : value.length === 1 ? AI_TASKS[value[0]]?.label : `${value.length} tasks`;
  return (
    <div ref={box} className="relative">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        Tasks: {label}
        <ChevronDown className="size-3.5" />
      </Button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 max-h-[60vh] w-72 overflow-y-auto rounded-lg border border-line bg-panel p-2 shadow-[0_4px_16px_rgba(0,0,0,0.16)]">
          <label className="flex items-center gap-2 rounded px-2 py-1 text-[13px] font-semibold hover:bg-hover">
            <Checkbox checked={!value.length} onChange={() => onChange([])} />
            All tasks
          </label>
          {AI_CATEGORIES.map((c) => {
            const ids = Object.keys(AI_TASKS).filter((t) => AI_TASKS[t].category === c);
            const all = ids.every((t) => set.has(t));
            return (
              <div key={c} className="mt-1">
                <label className="flex items-center gap-2 rounded px-2 py-1 text-[12px] font-semibold text-muted hover:bg-hover">
                  <Checkbox checked={all} onChange={(v) => toggle(ids, v)} />
                  <Swatch color={categoryColor(c)} />
                  {CATEGORY_LABEL[c]}
                </label>
                {ids.map((t) => {
                  const col = taskColor(t);
                  return (
                    <label key={t} className={cn("flex items-center gap-2 rounded py-1 pl-7 pr-2 text-[13px] hover:bg-hover")}>
                      <Checkbox checked={set.has(t)} onChange={(v) => toggle([t], v)} />
                      <Swatch color={col.color} opacity={col.opacity} />
                      {AI_TASKS[t].label}
                    </label>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
