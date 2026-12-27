"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/util";

/**
 * Small chart pieces (owner, 2026-12-13, AI usage). Colors are the `--chart-1..8` category tokens (globals.css,
 * validated for both modes with the dataviz palette checks), never hex. Every mark has a hover / focus tooltip, and
 * each chart sits next to a legend and a table, so identity is never color alone.
 */

export interface Series {
  key: string;
  label: string;
  /** A CSS color (a token var). */
  color: string;
  /** Lighter shade of the same hue (tasks within one category). */
  opacity?: number;
  values: number[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** A round number at or above `max`, for the axis (1, 2, 2.5, 5 × 10^n). */
function niceMax(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= max) ?? 10) * p;
}

/**
 * Stacked columns: one per bucket, one segment per series (2 px gaps, 4 px rounded top), tooltip per column. `tick` =
 * the short axis label, `title` = the tooltip's; axis labels are spaced by the chart's own width (one per ~72 px).
 */
export function StackedBars({ buckets, series, format, tick, title, height = 200, label = "Usage by period" }: { buckets: string[]; series: Series[]; format: (v: number) => string; tick: (bucket: string) => string; title: (bucket: string) => string; height?: number; label?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const every = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(width / 72))));
  const totals = buckets.map((_, i) => sum(series.map((s) => s.values[i] ?? 0)));
  const top = niceMax(Math.max(0, ...totals));
  const lines = [1, 0.5, 0];
  return (
    <div className="flex gap-2">
      <div className="relative w-12 shrink-0 text-right text-[11px] text-muted" style={{ height }} aria-hidden>
        {lines.map((f) => (
          <span key={f} className="num absolute right-0 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>
            {format(top * f)}
          </span>
        ))}
      </div>
      <div ref={plot} className="min-w-0 flex-1">
        <div className="relative" style={{ height }}>
          {lines.map((f) => (
            <div key={f} className={cn("absolute inset-x-0 border-t", f === 0 ? "border-line-2" : "border-dashed border-line")} style={{ top: `${(1 - f) * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex items-end gap-px" role="list" aria-label={label}>
            {buckets.map((b, i) => {
              const parts = series.filter((s) => (s.values[i] ?? 0) > 0);
              const label = `${title(b)}: ${format(totals[i])}${parts.length > 1 ? ` (${parts.map((s) => `${s.label} ${format(s.values[i])}`).join(", ")})` : ""}`;
              return (
                <div
                  key={b}
                  role="listitem"
                  tabIndex={totals[i] ? 0 : -1}
                  aria-label={label}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="group relative flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px] outline-none focus-visible:bg-hover"
                >
                  {parts.map((s, j) => (
                    <div
                      key={s.key}
                      className={cn("mx-auto w-full max-w-6", j === parts.length - 1 && "rounded-t-[4px]")}
                      style={{ height: `${((s.values[i] ?? 0) / top) * 100}%`, minHeight: 2, background: s.color, opacity: s.opacity ?? 1 }}
                    />
                  ))}
                  {hover === i && totals[i] > 0 && (
                    <div className={cn("pointer-events-none absolute bottom-full z-20 mb-1 w-max max-w-[260px] rounded-lg border border-line bg-panel px-3 py-2 text-[12px] shadow-[0_2px_8px_rgba(0,0,0,0.16)]", i > buckets.length / 2 ? "right-0" : "left-0")}>
                      <div className="font-semibold text-ink">{title(b)}</div>
                      <div className="num text-ink-2">Total {format(totals[i])}</div>
                      {parts.length > 1 &&
                        [...parts].reverse().map((s) => (
                          <div key={s.key} className="flex items-center gap-1.5 text-ink-2">
                            <Swatch color={s.color} opacity={s.opacity} />
                            <span className="truncate">{s.label}</span>
                            <span className="num ml-auto pl-3">{format(s.values[i])}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-muted" aria-hidden>
          {buckets.map((b, i) =>
            i % every === 0 ? (
              <span key={b} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / buckets.length) * 100}%` }}>
                {tick(b)}
              </span>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}

export function Swatch({ color, opacity }: { color: string; opacity?: number }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-[2px]" style={{ background: color, opacity: opacity ?? 1 }} aria-hidden />;
}

/** A pie as a ring (2 px gaps between slices), the total in the middle, tooltip per slice. */
export function Pie({ slices, format, center, size = 168 }: { slices: { key: string; label: string; color: string; value: number }[]; format: (v: number) => string; center?: ReactNode; size?: number }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = sum(slices.map((s) => s.value));
  const r = 15.9155; // circumference 100
  const gap = slices.filter((s) => s.value > 0).length > 1 ? 0.6 : 0;
  let at = 0;
  const shown = hover ? slices.find((s) => s.key === hover) : undefined;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="-1 -1 38 38" className="size-full -rotate-90" role="img" aria-label={slices.map((s) => `${s.label} ${format(s.value)}`).join(", ")}>
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--track)" strokeWidth="5" />
        {total > 0 &&
          slices.map((s) => {
            const len = (s.value / total) * 100;
            const el = (
              <circle
                key={s.key}
                cx="18"
                cy="18"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={hover === s.key ? 6 : 5}
                strokeDasharray={`${Math.max(0, len - gap)} ${100 - Math.max(0, len - gap)}`}
                strokeDashoffset={-at}
                tabIndex={len ? 0 : -1}
                aria-label={`${s.label}: ${format(s.value)}`}
                onMouseEnter={() => setHover(s.key)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(s.key)}
                onBlur={() => setHover(null)}
                className="cursor-default outline-none"
              />
            );
            at += len;
            return len ? el : null;
          })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {shown ? (
          <>
            <span className="max-w-[70%] truncate text-[11px] text-muted">{shown.label}</span>
            <span className="num text-[15px] font-semibold text-ink">{format(shown.value)}</span>
            <span className="num text-[11px] text-muted">{total ? Math.round((shown.value / total) * 100) : 0}%</span>
          </>
        ) : (
          center
        )}
      </div>
    </div>
  );
}

/** A tiny area line (no axes) for a card. */
export function Sparkline({ values, color = "var(--chart-1)", height = 36 }: { values: number[]; color?: string; height?: number }) {
  const max = Math.max(1, ...values);
  const n = Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${(i / n) * 100},${30 - (v / max) * 28}`);
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
      <polygon points={`0,30 ${pts.join(" ")} 100,30`} fill={color} opacity={0.18} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------------- the pie that fills ---------------- */

export interface FillSlice {
  key: string;
  label: string;
  /** How wide: how many there are. */
  value: number;
  /** How full (0 to 1), one per layer, drawn in order. */
  fills: (number | undefined)[];
  /** Too few to trust: drawn pale, like its row. */
  pale?: boolean;
}
const spot = (turn: number, r: number) => `${(Math.sin(turn * 2 * Math.PI) * r).toFixed(3)},${(-Math.cos(turn * 2 * Math.PI) * r).toFixed(3)}`;
const wedge = (from: number, to: number, r: number) => (to - from >= 0.9999 ? `M0,${-r}A${r},${r} 0 1 1 0,${r}A${r},${r} 0 1 1 0,${-r}Z` : `M0,0L${spot(from, r)}A${r},${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${spot(to, r)}Z`);

/**
 * A pie whose slices fill from the middle: width = how many, colored AREA = the rate (radius is the square root, so a
 * slice that looks half full is 50%). Two layers at most, always next to a table with the same rows, which is also
 * what a keyboard or a screen reader uses; pointing at a slice tells the parent (`onHover`), which lights up the row.
 */
export function FillPie({ slices, colors, hover, onHover, onPick, size = 220, label }: { slices: FillSlice[]; colors: string[]; hover: string | null; onHover: (key: string | null) => void; onPick?: (key: string) => void; size?: number; label: string }) {
  const total = sum(slices.map((s) => s.value)) || 1;
  const arcs = slices.map((s, i) => {
    const from = sum(slices.slice(0, i).map((x) => x.value)) / total;
    return { s, from, to: from + s.value / total };
  });
  return (
    <svg viewBox="-104 -104 208 208" className="max-w-full" style={{ width: size, height: size }} role="img" aria-label={label}>
      {arcs.map(({ s, from, to }) => (
        <g key={s.key} onMouseEnter={() => onHover(s.key)} onMouseLeave={() => onHover(null)} onClick={() => onPick?.(s.key)} className={cn("transition-opacity duration-150", onPick && "cursor-pointer", hover && hover !== s.key && "opacity-35")}>
          <path d={wedge(from, to, 100)} fill="var(--track)" />
          <g className="pie-fill" fillOpacity={s.pale ? 0.45 : 1}>{s.fills.map((f, i) => (f ? <path key={i} d={wedge(from, to, 100 * Math.sqrt(Math.min(1, f)))} fill={colors[i]} /> : null))}</g>
          {arcs.length > 1 && <path d={wedge(from, to, 104)} fill="none" stroke="var(--panel)" strokeWidth="2.5" strokeLinejoin="round" />}
        </g>
      ))}
    </svg>
  );
}

/** The same pie as a small key: which slice a row is. */
export function SliceMark({ from, to, on }: { from: number; to: number; on?: boolean }) {
  return (
    <svg viewBox="-10 -10 20 20" className="size-[18px] shrink-0" aria-hidden>
      <circle r="9.5" fill="var(--track)" />
      <path d={wedge(from, to, 9.5)} fill={on ? "var(--ink)" : "var(--muted)"} />
    </svg>
  );
}
