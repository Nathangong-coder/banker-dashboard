"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { ChartBarStacked, ChartCandlestick, ChartColumnStacked } from "lucide-react";
import { StackedBars, Swatch } from "@/components/charts";
import { IconToggleGroup } from "@/components/crm";
import { MIN_EMAILS, fates, weeklyGroups, type Group, type Lens, type Measure, type Rate } from "@/lib/emailInsights";
import type { Contact } from "@/lib/types";
import { cn, dateFormat } from "@/lib/util";

/**
 * Three ways to draw the same groups on Analytics → Replies & opens (owner, 2026-12-27: no split pies; "you can try
 * stacked bar charts like with deepseek usage"). Same groups, same numbers, same clicks; `components/EmailAnalytics.tsx`
 * keeps the one you picked.
 *  - weeks: stacked columns over time, one color per group, with the rates as rows beside it.
 *  - results: one stacked bar per group, as long as the emails you sent, split into replied / opened / nothing yet.
 *  - range: opened and replied as two dots on one line, with how sure the number is around them.
 */
export type ChartView = "weeks" | "results" | "range";

export const OPENED = "var(--chart-1)";
export const REPLIED = "var(--chart-3)";
export const SILENT = "var(--line-2)";
export const pct = (r: Rate) => (r.of ? `${Math.round(r.rate * 100)}%` : "—");
export const day = (w: string) => dateFormat("en-US", { month: "short", day: "numeric" })(new Date(`${w}T12:00:00`));

export interface ViewProps {
  lens: Lens;
  groups: Group[];
  opens: Map<string, boolean>;
  now: number;
  /** People with this tie still to email (the "Fellow …" lens only). */
  todo?: Map<string, Contact[]>;
  onPick: (g: Group) => void;
}

const few = (r: Rate) => r.of < MIN_EMAILS;
const saysMore = (r: Rate, expect?: number) =>
  !r.of ? "No tracked emails here" : `${r.n} of ${r.of}. Likely between ${Math.round(r.lo * 100)}% and ${Math.round(r.hi * 100)}%${few(r) ? ", too few emails to tell" : ""}.${expect === undefined ? "" : ` Similar people with no tie named: ${Math.round(expect * 100)}%.`}`;
const bestOf = (groups: Group[], w: "opened" | "replied") => Math.max(0, ...groups.filter((g) => !few(g[w])).map((g) => g[w].rate));

/** The number, and for a tie the fair line it is up against. */
function Rated({ r, best, expect, none }: { r: Rate; best: number; expect?: number; none: string }) {
  if (!r.of) return <span className="text-[12px] text-muted">{none}</span>;
  return (
    <span title={saysMore(r, expect)} className={cn("num", few(r) ? "text-muted" : r.rate === best && best > 0 ? "font-semibold text-ink" : "text-ink-2")}>
      {pct(r)}
      {expect !== undefined && <span className="block text-[11px] leading-3 font-normal whitespace-nowrap text-muted">vs {Math.round(expect * 100)}%</span>}
    </span>
  );
}

const Under = ({ g, prev, span }: { g: Group; prev?: Group; span: string }) =>
  g.under && g.under !== prev?.under ? <div className={cn(span, "pt-3 pb-1 text-[12px] font-semibold text-muted")}>{g.under}</div> : null;

const rowClass = "group/row grid w-full items-center gap-x-3 rounded px-2 text-left text-[13px] hover:bg-subtle focus-visible:bg-subtle";

/* ---------------- results: one stacked bar per group ---------------- */

export function ResultsView({ lens, groups, opens, todo, onPick }: ViewProps) {
  const most = Math.max(1, ...groups.map((g) => g.sent));
  const [bo, br] = [bestOf(groups, "opened"), bestOf(groups, "replied")];
  const cols = todo ? "grid-cols-[minmax(0,1fr)_56px_56px] sm:grid-cols-[minmax(110px,180px)_minmax(0,1fr)_64px_64px_84px]" : "grid-cols-[minmax(0,1fr)_56px_56px] sm:grid-cols-[minmax(100px,148px)_minmax(0,1fr)_60px_60px]";
  return (
    <div className="-mx-2">
      <div className={cn("grid items-end gap-x-3 px-2 pb-1.5 text-[12px] text-muted", cols)}>
        <span>{lens.label}</span>
        <span className="hidden sm:block">Emails sent</span>
        <span className="text-right">Opened</span>
        <span className="text-right">Replied</span>
        {todo && <span className="hidden text-right sm:block">Not emailed</span>}
      </div>
      {groups.map((g, i) => {
        const f = fates(g.rows, opens);
        const parts = [
          { k: "Replied", n: f.replied, c: REPLIED },
          { k: "Opened, no reply", n: f.opened, c: OPENED },
          { k: "Nothing seen yet", n: f.silent, c: SILENT },
        ].filter((p) => p.n);
        return (
          <Fragment key={g.key}>
            <Under g={g} prev={groups[i - 1]} span="px-2" />
            <button type="button" onClick={() => onPick(g)} title={parts.map((p) => `${p.k}: ${p.n}`).join("\n")} className={cn(rowClass, cols, "min-h-11 gap-y-1 py-1.5 sm:min-h-10")}>
              <span className="min-w-0 truncate text-ink group-hover/row:underline">{g.label}</span>
              <span className="flex min-w-0 items-center gap-2 max-sm:order-last max-sm:col-span-full">
                <span className="flex h-5 min-w-0 gap-[2px] overflow-hidden rounded-r" style={{ width: `calc((100% - 32px) * ${g.sent / most})` }} aria-hidden>
                  {parts.map((p) => (
                    <span key={p.k} className="h-full min-w-[3px]" style={{ flexGrow: p.n, flexBasis: 0, background: p.c }} />
                  ))}
                </span>
                <span className="num shrink-0 text-[12px] text-muted">{g.sent}</span>
              </span>
              <span className="text-right">
                <Rated r={g.opened} best={bo} expect={g.expected?.opened} none="—" />
              </span>
              <span className="text-right">
                <Rated r={g.replied} best={br} expect={g.expected?.replied} none="new" />
              </span>
              {todo && <span className="num hidden text-right text-ink-2 sm:block">{todo.get(g.key)?.length ?? 0}</span>}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

/* ---------------- weeks: stacked columns, one color per group ---------------- */

const PALETTE = [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--chart-${n})`);
/** What everything else is compared with ("template", "no tie", "none of them"): gray, so the colors are the things you tried. */
const PLAIN = new Set(["template", "tie-none", "none", "h3", "group:No tie", "rest"]);

export function groupColors(lens: Lens, groups: Group[]): Map<string, string> {
  if (lens.ordered) return new Map(groups.map((g, i) => [g.key, `color-mix(in oklab, var(--chart-1) ${Math.round(30 + (70 * i) / Math.max(1, groups.length - 1))}%, var(--panel))`]));
  const named = groups.filter((g) => !PLAIN.has(g.key));
  return new Map(groups.map((g) => [g.key, PLAIN.has(g.key) ? "color-mix(in oklab, var(--muted) 45%, var(--panel))" : (PALETTE[named.indexOf(g)] ?? SILENT)]));
}

const MEASURES: { id: Measure; label: string }[] = [
  { id: "sent", label: "Sent" },
  { id: "opened", label: "Opened" },
  { id: "replied", label: "Replied" },
];

export function WeeksView({ lens, groups, opens, now, todo, onPick }: ViewProps) {
  const [what, setWhat] = useState<Measure>("sent");
  const [hover, setHover] = useState<string | null>(null);
  const colors = useMemo(() => groupColors(lens, groups), [lens, groups]);
  const w = useMemo(() => weeklyGroups(groups, opens, what, 12, now), [groups, opens, what, now]);
  const [bo, br] = [bestOf(groups, "opened"), bestOf(groups, "replied")];
  const cols = todo ? "grid-cols-[minmax(0,1fr)_40px_52px_52px] sm:grid-cols-[minmax(110px,1fr)_40px_minmax(0,1fr)_minmax(0,1fr)_76px]" : "grid-cols-[minmax(0,1fr)_40px_52px_52px] sm:grid-cols-[minmax(110px,1fr)_40px_minmax(0,1fr)_minmax(0,1fr)]";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="min-w-0">
        <div className="mb-7 flex items-center gap-1 text-[12px]" role="group" aria-label="What the columns count">
          {MEASURES.map((m) => (
            <button key={m.id} type="button" aria-pressed={what === m.id} onClick={() => setWhat(m.id)} className={cn("rounded px-2 py-1 max-sm:min-h-9", what === m.id ? "bg-brass-soft font-semibold text-brass-ink" : "text-ink-2 hover:bg-hover")}>
              {m.label}
            </button>
          ))}
          <span className="ml-auto text-muted">each week</span>
        </div>
        <StackedBars
          buckets={w.weeks}
          series={groups.map((g) => ({ key: g.key, label: g.label, color: colors.get(g.key)!, opacity: hover && hover !== g.key ? 0.2 : 1, values: w.values.get(g.key)! }))}
          format={(v) => String(Math.round(v))}
          tick={day}
          title={(b) => `Week of ${day(b)}`}
          height={168}
          label={`${MEASURES.find((m) => m.id === what)!.label} each week, by ${lens.label.toLowerCase()}`}
        />
      </div>
      <div className="-mx-2 min-w-0">
        <div className={cn("grid items-end gap-x-3 px-2 pb-1.5 text-[12px] text-muted", cols)}>
          <span>{lens.label}</span>
          <span className="text-right">Sent</span>
          <span className="max-sm:text-right">Opened</span>
          <span className="max-sm:text-right">Replied</span>
          {todo && <span className="hidden text-right sm:block">Not emailed</span>}
        </div>
        {groups.map((g, i) => (
          <Fragment key={g.key}>
            <Under g={g} prev={groups[i - 1]} span="px-2" />
            <button type="button" onClick={() => onPick(g)} onMouseEnter={() => setHover(g.key)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(g.key)} onBlur={() => setHover(null)} className={cn(rowClass, cols, "min-h-11 py-1 sm:min-h-9")}>
              <span className="flex min-w-0 items-center gap-2 text-ink">
                <Swatch color={colors.get(g.key)!} />
                <span className="truncate group-hover/row:underline">{g.label}</span>
              </span>
              <span className="num text-right text-ink-2">{g.sent}</span>
              <Bar r={g.opened} color={colors.get(g.key)!} best={bo} expect={g.expected?.opened} none="—" />
              <Bar r={g.replied} color={colors.get(g.key)!} best={br} expect={g.expected?.replied} none="new" />
              {todo && <span className="num hidden text-right text-ink-2 sm:block">{todo.get(g.key)?.length ?? 0}</span>}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function Bar({ r, color, best, expect, none }: { r: Rate; color: string; best: number; expect?: number; none: string }) {
  return (
    <span className="flex min-w-0 items-center justify-end gap-2" title={saysMore(r, expect)}>
      {r.of > 0 && (
        <span className="relative hidden h-2 flex-1 rounded-r bg-track sm:block" aria-hidden>
          <span className={cn("absolute inset-y-0 left-0 rounded-r", few(r) && "opacity-45")} style={{ width: `${r.rate * 100}%`, background: color }} />
          {expect !== undefined && <span className="absolute -top-1 h-4 w-[2px] -translate-x-1/2 bg-ink ring-2 ring-panel" style={{ left: `${expect * 100}%` }} />}
        </span>
      )}
      <span className="w-10 text-right">
        <Rated r={r} best={best} none={none} />
      </span>
    </span>
  );
}

/* ---------------- range: two dots on one line ---------------- */

export function RangeView({ lens, groups, todo, onPick }: ViewProps) {
  // The line ends where the numbers do: 25, 50, 75 or 100%.
  const top = Math.min(1, Math.ceil(Math.max(0.25, ...groups.flatMap((g) => [g.opened.of ? Math.min(g.opened.hi, g.opened.rate + 0.15) : 0, g.replied.rate])) * 4) / 4);
  const x = (v: number) => `${Math.min(100, (v / top) * 100)}%`;
  const [bo, br] = [bestOf(groups, "opened"), bestOf(groups, "replied")];
  const cols = todo ? "grid-cols-[minmax(0,1fr)_40px_52px_52px] sm:grid-cols-[180px_40px_minmax(0,1fr)_60px_60px_84px]" : "grid-cols-[minmax(0,1fr)_40px_52px_52px] sm:grid-cols-[180px_40px_minmax(0,1fr)_60px_60px]";
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  return (
    <div className="-mx-2">
      <div className={cn("grid items-end gap-x-3 px-2 pb-1.5 text-[12px] text-muted", cols)}>
        <span>{lens.label}</span>
        <span className="text-right">Sent</span>
        <span className="relative mx-3 hidden h-4 text-[11px] sm:block" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="num absolute -translate-x-1/2" style={{ left: x(t) }}>
              {Math.round(t * 100)}%
            </span>
          ))}
        </span>
        <span className="text-right">Opened</span>
        <span className="text-right">Replied</span>
        {todo && <span className="hidden text-right sm:block">Not emailed</span>}
      </div>
      {groups.map((g, i) => (
        <Fragment key={g.key}>
          <Under g={g} prev={groups[i - 1]} span="px-2" />
          <button type="button" onClick={() => onPick(g)} className={cn(rowClass, cols, "min-h-11 py-1.5 sm:min-h-10")}>
            <span className="min-w-0 truncate text-ink group-hover/row:underline">{g.label}</span>
            <span className="num text-right text-ink-2">{g.sent}</span>
            <span className="relative mx-3 h-6 max-sm:order-last max-sm:col-span-full" aria-hidden>
              {ticks.map((t) => (
                <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: x(t) }} />
              ))}
              <Dot r={g.opened} color={OPENED} x={x} expect={g.expected?.opened} />
              <Dot r={g.replied} color={REPLIED} x={x} expect={g.expected?.replied} />
            </span>
            <span className="text-right">
              <Rated r={g.opened} best={bo} none="—" />
            </span>
            <span className="text-right">
              <Rated r={g.replied} best={br} none="new" />
            </span>
            {todo && <span className="num hidden text-right text-ink-2 sm:block">{todo.get(g.key)?.length ?? 0}</span>}
          </button>
        </Fragment>
      ))}
    </div>
  );
}

/** One rate: a dot, and a soft band for where the real number probably is. `expect` = the fair line for a tie. */
function Dot({ r, color, x, expect }: { r: Rate; color: string; x: (v: number) => string; expect?: number }) {
  if (!r.of) return null;
  return (
    <span className={cn("absolute inset-0", few(r) && "opacity-45")}>
      <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full opacity-30" style={{ left: x(r.lo), width: `calc(${x(r.hi)} - ${x(r.lo)})`, background: color }} />
      {expect !== undefined && <span className="absolute top-1/2 h-4 w-[2px] -translate-x-1/2 -translate-y-1/2 ring-2 ring-panel" style={{ left: x(expect), background: `color-mix(in oklab, ${color} 55%, var(--ink))` }} />}
      <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-panel" style={{ left: x(r.rate), background: color }} />
    </span>
  );
}

const VIEWS: { id: ChartView; label: string; icon: ReactNode }[] = [
  { id: "results", label: "What came of them", icon: <ChartBarStacked className="size-4" /> },
  { id: "weeks", label: "Week by week", icon: <ChartColumnStacked className="size-4" /> },
  { id: "range", label: "How sure it is", icon: <ChartCandlestick className="size-4 rotate-90" /> },
];
const KEY = "coverage:analytics:chart";
/** The one you picked last, in this browser (`?chart=` wins). */
export function useChartView(): [ChartView, (v: ChartView) => void] {
  const [view, set] = useState<ChartView>(() => {
    let saved: string | null = null;
    try {
      saved = new URLSearchParams(window.location.search).get("chart") ?? localStorage.getItem(KEY);
    } catch {}
    return VIEWS.find((v) => v.id === saved)?.id ?? "results";
  });
  return [
    view,
    (v) => {
      set(v);
      try {
        localStorage.setItem(KEY, v);
      } catch {}
    },
  ];
}
export const ChartPicker = ({ value, onChange }: { value: ChartView; onChange: (v: ChartView) => void }) => <IconToggleGroup label="Show as" value={value} onChange={onChange} options={VIEWS} />;

/** What the colors mean, once per page view that needs it. */
export function Legend({ view, className }: { view: ChartView; className?: string }): ReactNode {
  if (view === "weeks") return null;
  const items = view === "results" ? [["Replied", REPLIED], ["Opened, no reply", OPENED], ["Nothing seen yet", SILENT]] : [["Opened", OPENED], ["Replied", REPLIED]];
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2", className)}>
      {items.map(([l, c]) => (
        <li key={l} className="flex items-center gap-1.5">
          <Swatch color={c} /> {l}
        </li>
      ))}
      {view === "range" && <li className="text-muted">Soft band = where the real number probably is</li>}
    </ul>
  );
}
