"use client";

import { AI_CATEGORIES, AI_TASKS, CATEGORY_LABEL, categoryOf, type AiCategory } from "./aiTasks";
import { usageBy, usageSeries, type AiUsageLog, type UsageFilter, type UsageSummary } from "./aiUsage";

/**
 * Analytics → AI usage → Export PDF (owner, 2026-12-13): a one-file summary of what's on screen, with the same filters.
 * The charts are drawn here from the same numbers (sharper than a screenshot): cost per hour / day stacked by task
 * category, a pie by category, then the task and model tables. Colors = the page's --chart-1..8 tokens. Nothing
 * leaves the browser.
 */

const money = (x: number) => (x < 0.001 && x > 0 ? "<$0.001" : `$${x.toFixed(x > 0 && x < 0.1 ? 3 : 2)}`);
/** A round number at or above `max`, for the axis. */
const niceMax = (max: number) => {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= max) ?? 10) * p;
};
const fmt = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(Math.round(n)));

/** A token's color as [r, g, b] (read from the page, so the PDF matches the theme's chart colors). */
function rgbOf(name: string): [number, number, number] {
  const v = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(v);
  if (!m) return [92, 92, 92];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export async function downloadUsagePdf(input: { log: AiUsageLog; filter: UsageFilter; bucket: "hour" | "day"; tz: string; rangeLabel: string }) {
  const { jsPDF } = await import("jspdf");
  const { log, filter, bucket, tz } = input;
  const byTask = usageBy(log, filter, "task");
  const byCat = usageBy(log, filter, "category");
  const byModel = usageBy(log, filter, "model");
  const series = usageSeries(log, filter, bucket, "cost", tz);
  const total = byTask.reduce((t, s) => ({ calls: t.calls + s.calls, tokens: t.tokens + s.in + s.out, cost: t.cost + s.cost }), { calls: 0, tokens: 0, cost: 0 });
  const color = (c: AiCategory) => rgbOf(`--chart-${AI_CATEGORIES.indexOf(c) + 1}`);

  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  let y = M;
  const ink = () => doc.setTextColor(24, 24, 24);
  const muted = () => doc.setTextColor(92, 92, 92);
  const ensure = (h: number) => {
    if (y + h > H - M) {
      doc.addPage();
      y = M;
    }
  };

  // Title + filters
  doc.setFont("helvetica", "bold").setFontSize(18);
  ink();
  doc.text("AI usage", M, y);
  y += 18;
  doc.setFont("helvetica", "normal").setFontSize(10);
  muted();
  const tasksText = filter.tasks?.length ? filter.tasks.map((t) => AI_TASKS[t]?.label ?? t).join(", ") : "All tasks";
  const lines = doc.splitTextToSize(`${input.rangeLabel} (${filter.from.toLocaleDateString()} – ${filter.to.toLocaleDateString()}) · ${tasksText} · ${filter.model ?? "All models"}`, W - 2 * M) as string[];
  doc.text(lines, M, y);
  y += lines.length * 12;
  doc.setFontSize(8);
  const note = doc.splitTextToSize("Sending an email uses no AI; only drafting does. Counted per hour and task since Dec 13, 2026 (before that per day). Costs are estimates at list prices; free tiers cost $0.", W - 2 * M) as string[];
  doc.text(note, M, y);
  y += note.length * 10 + 12;

  // Three numbers
  const cells: [string, string][] = [
    ["Cost (estimate)", money(total.cost)],
    ["Requests", fmt(total.calls)],
    ["Tokens", fmt(total.tokens)],
  ];
  const cw = (W - 2 * M) / 3;
  doc.setDrawColor(229, 229, 229);
  doc.roundedRect(M, y, W - 2 * M, 46, 4, 4);
  cells.forEach(([label, value], i) => {
    const x = M + i * cw + 12;
    doc.setFontSize(9);
    muted();
    doc.text(label, x, y + 16);
    doc.setFont("helvetica", "bold").setFontSize(15);
    ink();
    doc.text(value, x, y + 36);
    doc.setFont("helvetica", "normal");
  });
  y += 66;

  // Stacked bars: cost per bucket, one segment per category
  doc.setFont("helvetica", "bold").setFontSize(12);
  ink();
  doc.text(`Cost by ${bucket}, by task category`, M, y);
  y += 10;
  const chartH = 120;
  const n = Math.max(1, series.buckets.length);
  const byCatSeries = AI_CATEGORIES.map((c) => ({
    c,
    values: series.buckets.map((_, i) => Object.entries(series.byTask).reduce((t, [k, v]) => t + (categoryOf(k) === c ? v[i] : 0), 0)),
  })).filter((s) => s.values.some((v) => v > 0));
  const totals = series.buckets.map((_, i) => byCatSeries.reduce((t, s) => t + s.values[i], 0));
  const top = niceMax(Math.max(...totals, 0));
  const left = M + 40;
  const plotW = W - M - left;
  doc.setFont("helvetica", "normal").setFontSize(8);
  muted();
  [0, 0.5, 1].forEach((f) => {
    const ly = y + chartH * (1 - f);
    doc.setDrawColor(f ? 229 : 201, f ? 229 : 201, f ? 229 : 201);
    doc.line(left, ly, W - M, ly);
    doc.text(money(top * f), left - 4, ly + 3, { align: "right" });
  });
  const bw = plotW / n;
  series.buckets.forEach((b, i) => {
    let base = y + chartH;
    for (const s of byCatSeries) {
      const h = (s.values[i] / top) * chartH;
      if (h <= 0) continue;
      doc.setFillColor(...color(s.c));
      doc.rect(left + i * bw + bw * 0.12, base - h, bw * 0.76, Math.max(0.6, h - 0.8), "F");
      base -= h;
    }
    const every = Math.max(1, Math.ceil(n / 8));
    if (i % every === 0) {
      const label = bucket === "hour" ? b.slice(11, 13) + ":00" : new Date(`${b}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      doc.text(label, left + i * bw + bw / 2, y + chartH + 11, { align: "center" });
    }
  });
  y += chartH + 32;

  // Pie by category + its legend
  ensure(140);
  doc.setFont("helvetica", "bold").setFontSize(12);
  ink();
  doc.text("Cost by task category", M, y);
  y += 12;
  const cx = M + 70;
  const cy = y + 56;
  const R = 52;
  const all = byCat.reduce((t, c) => t + c.cost, 0);
  let a0 = -Math.PI / 2;
  if (all > 0)
    for (const c of byCat) {
      const a1 = a0 + (c.cost / all) * 2 * Math.PI;
      doc.setFillColor(...color(c.key as AiCategory));
      for (let a = a0; a < a1; a += 0.04) {
        const b2 = Math.min(a1, a + 0.045);
        doc.triangle(cx, cy, cx + R * Math.cos(a), cy + R * Math.sin(a), cx + R * Math.cos(b2), cy + R * Math.sin(b2), "F");
      }
      a0 = a1;
    }
  doc.setFillColor(255, 255, 255);
  doc.circle(cx, cy, R * 0.55, "F");
  doc.setFont("helvetica", "bold").setFontSize(11);
  ink();
  doc.text(money(all), cx, cy + 4, { align: "center" });
  doc.setFont("helvetica", "normal").setFontSize(9);
  let ly = y + 8;
  for (const c of byCat) {
    doc.setFillColor(...color(c.key as AiCategory));
    doc.rect(cx + R + 30, ly - 7, 8, 8, "F");
    ink();
    doc.text(c.label, cx + R + 44, ly);
    muted();
    doc.text(`${all ? Math.round((c.cost / all) * 100) : 0}% · ${money(c.cost)} · ${fmt(c.calls)} requests`, W - M, ly, { align: "right" });
    ly += 15;
  }
  y = Math.max(cy + R, ly) + 22;

  // Tables
  const table = (title: string, rows: UsageSummary[], first: (r: UsageSummary) => string) => {
    ensure(40);
    doc.setFont("helvetica", "bold").setFontSize(12);
    ink();
    doc.text(title, M, y);
    y += 16;
    const cols = [M, W - M - 230, W - M - 140, W - M];
    doc.setFontSize(9);
    muted();
    doc.text(title.replace("By ", "").replace(/^./, (x) => x.toUpperCase()), cols[0], y);
    doc.text("Requests", cols[1], y, { align: "right" });
    doc.text("Tokens in / out", cols[2] + 40, y, { align: "right" });
    doc.text("Est. cost", cols[3], y, { align: "right" });
    y += 5;
    doc.setDrawColor(229, 229, 229);
    doc.line(M, y, W - M, y);
    y += 12;
    doc.setFont("helvetica", "normal");
    for (const r of rows) {
      ensure(14);
      ink();
      doc.text(first(r).slice(0, 60), cols[0], y);
      doc.text(fmt(r.calls), cols[1], y, { align: "right" });
      doc.text(`${fmt(r.in)} / ${fmt(r.out)}`, cols[2] + 40, y, { align: "right" });
      doc.text(r.unpriced && !r.cost ? "—" : money(r.cost), cols[3], y, { align: "right" });
      y += 14;
    }
    y += 12;
  };
  table("By task", byTask, (r) => `${r.label} (${CATEGORY_LABEL[categoryOf(r.key)]})`);
  table("By model", byModel, (r) => r.key);

  const d = new Date();
  doc.save(`coverage-ai-usage-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.pdf`);
}
