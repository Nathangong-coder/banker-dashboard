/**
 * AI usage (owner, 2026-11-29): every AI call's tokens come back from the server as `x-ai-usage` (lib/server/ai.ts)
 * and are tallied here per hour × task × model (owner, 2026-12-13; per day × route before), in `state.aiUsage` (synced
 * with your account like any setting). Hours roll into days after 14 days; kept 120 days. Cost = tokens × an approximate list price per million tokens (PRICES; free tiers really cost $0, and
 * prices change, so it's labelled an estimate). Pure: the store and the Analytics page call it.
 */
import { CATEGORY_LABEL, categoryOf, isTask, taskForRoute, taskLabel } from "./aiTasks";

export interface UsageCell {
  calls: number;
  in: number;
  out: number;
  cached: number;
}
/**
 * Keys: `YYYY-MM-DDTHH|task|provider/model` (UTC hour, since 2026-12-13), `YYYY-MM-DD|task|…` (hours rolled up after
 * 14 days), and older `YYYY-MM-DD|/api/route|…` (per day and route, read as that route's task).
 */
export type AiUsageLog = Record<string, UsageCell>;
export interface UsageRow {
  provider: string;
  model: string;
  in: number;
  out: number;
  cached: number;
  /** lib/aiTasks.ts id; missing = the route's default. */
  task?: string;
}

const KEEP_DAYS = 120;
const HOURLY_DAYS = 14;

/** What each API route is for (older per-route days). */
export const featureLabel = (routeOrTask: string) => (routeOrTask.startsWith("/") ? taskLabel(taskForRoute(routeOrTask)) : taskLabel(routeOrTask));

const day = (d = new Date()) => d.toISOString().slice(0, 10);
const hourKey = (d: Date) => d.toISOString().slice(0, 13);

interface Parsed {
  date: string;
  hour?: number;
  task: string;
  model: string;
}
function parseKey(k: string): Parsed {
  const [when, what, model] = k.split("|");
  const [date, hh] = when.split("T");
  const task = what.startsWith("/") ? taskForRoute(what) : isTask(what) ? what : "other";
  return { date, hour: hh === undefined ? undefined : Number(hh), task, model: model ?? "" };
}

const add = (a: UsageCell | undefined, b: UsageCell): UsageCell => ({ calls: (a?.calls ?? 0) + b.calls, in: (a?.in ?? 0) + b.in, out: (a?.out ?? 0) + b.out, cached: (a?.cached ?? 0) + (b.cached ?? 0) });

/** Add one request's usage (immutably): hourly keys; hours older than 14 days rolled into days; days older than 120 dropped. */
export function addUsage(log: AiUsageLog, route: string, rows: UsageRow[], now = new Date()): AiUsageLog {
  if (!rows.length) return log;
  const next: AiUsageLog = {};
  const cutoff = day(new Date(now.getTime() - KEEP_DAYS * 86_400_000));
  const hourly = hourKey(new Date(now.getTime() - HOURLY_DAYS * 86_400_000));
  for (const [k, v] of Object.entries(log)) {
    if (k.slice(0, 10) < cutoff) continue;
    const [when, ...rest] = k.split("|");
    if (when.includes("T") && when < hourly) {
      const dk = [when.slice(0, 10), ...rest].join("|");
      next[dk] = add(next[dk], v);
    } else next[k] = add(next[k], v);
  }
  for (const r of rows) {
    const task = r.task && isTask(r.task) ? r.task : taskForRoute(route);
    const k = `${hourKey(now)}|${task}|${r.provider}/${r.model}`;
    next[k] = add(next[k], { calls: 1, in: r.in || 0, out: r.out || 0, cached: r.cached || 0 });
  }
  return next;
}

/** Untrusted header text → rows (bad shapes dropped). */
export function parseUsageHeader(raw: string | null): UsageRow[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.slice(0, 40).flatMap((x) => {
      const o = x as Record<string, unknown>;
      const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
      return typeof o?.model === "string" && typeof o?.provider === "string"
        ? [{ provider: o.provider.slice(0, 30), model: o.model.slice(0, 80), in: n(o.in), out: n(o.out), cached: n(o.cached), ...(isTask(o.task) ? { task: o.task } : {}) }]
        : [];
    });
  } catch {
    return [];
  }
}

/** Approximate list prices, USD per million tokens [input, output], matched by the model name (first match wins). */
export const PRICES: [RegExp, number, number][] = [
  [/opus/i, 15, 75],
  [/sonnet/i, 3, 15],
  [/haiku/i, 1, 5],
  [/gpt-4o-mini|gpt-4\.1-mini|gpt-5-mini|o4-mini/i, 0.3, 1.5],
  [/gpt-5-nano|gpt-4\.1-nano/i, 0.05, 0.4],
  [/gpt-4o|gpt-4\.1|gpt-5/i, 2, 10],
  [/gemini.*flash-lite/i, 0.1, 0.4],
  [/gemini.*flash/i, 0.3, 2.5],
  [/gemini.*pro/i, 1.25, 10],
  [/gemma/i, 0, 0],
  [/deepseek/i, 0.28, 1.1],
  [/glm.*flash/i, 0, 0],
  [/glm/i, 0.6, 2.2],
  [/qwen/i, 0.4, 1.2],
];
export function priceOf(model: string): [number, number] | undefined {
  const m = PRICES.find(([re]) => re.test(model));
  return m ? [m[1], m[2]] : undefined;
}
export const costOf = (model: string, c: Pick<UsageCell, "in" | "out">) => {
  const p = priceOf(model);
  return p ? (c.in * p[0] + c.out * p[1]) / 1_000_000 : undefined;
};

export interface UsageSummary {
  key: string;
  label: string;
  calls: number;
  in: number;
  out: number;
  cached: number;
  cost: number;
  /** Some calls were on a model with no known price. */
  unpriced: boolean;
}

export interface UsageFilter {
  from: Date;
  to: Date;
  /** Only these task ids (none / empty = all). */
  tasks?: string[];
  /** Only this "provider/model". */
  model?: string;
}

const modelName = (m: string) => m.split("/").slice(1).join("/") || m;
/** The instant a key stands for: its hour, or noon UTC of a day-only key. */
const instantOf = (p: Parsed) => Date.parse(`${p.date}T${p.hour === undefined ? "12" : String(p.hour).padStart(2, "0")}:00:00Z`);

function* rowsIn(log: AiUsageLog, f: UsageFilter) {
  const from = f.from.getTime();
  const to = f.to.getTime();
  const tasks = f.tasks?.length ? new Set(f.tasks) : null;
  for (const [k, c] of Object.entries(log)) {
    const p = parseKey(k);
    const at = instantOf(p);
    if (!(at >= from && at <= to)) continue;
    if (tasks && !tasks.has(p.task)) continue;
    if (f.model && p.model !== f.model) continue;
    yield { p, c };
  }
}

/** Totals by task, task category or model within the filter (biggest cost first). */
export function usageBy(log: AiUsageLog, f: UsageFilter, by: "task" | "category" | "model"): UsageSummary[] {
  const out = new Map<string, UsageSummary>();
  for (const { p, c } of rowsIn(log, f)) {
    const key = by === "task" ? p.task : by === "category" ? categoryOf(p.task) : p.model;
    const label = by === "task" ? taskLabel(key) : by === "category" ? CATEGORY_LABEL[key as keyof typeof CATEGORY_LABEL] : key;
    const s = out.get(key) ?? { key, label, calls: 0, in: 0, out: 0, cached: 0, cost: 0, unpriced: false };
    s.calls += c.calls;
    s.in += c.in;
    s.out += c.out;
    s.cached += c.cached ?? 0;
    const cost = costOf(modelName(p.model), c);
    if (cost === undefined) s.unpriced = true;
    else s.cost += cost;
    out.set(key, s);
  }
  return [...out.values()].sort((a, b) => b.cost - a.cost || b.in + b.out - (a.in + a.out));
}

const labelIn = (tz: string, hours: boolean) => {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  return (t: number) => {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return hours ? `${parts.year}-${parts.month}-${parts.day} ${parts.hour}` : `${parts.year}-${parts.month}-${parts.day}`;
  };
};

export type UsageMetric = "cost" | "calls" | "tokens";

/**
 * Stacked series for the chart: one bucket per hour ("YYYY-MM-DD HH") or day ("YYYY-MM-DD") in your zone, from `from`
 * to `to` (no gaps), one number per bucket per task. Day-only data (older than the hourly log) can't go in an hour:
 * `hourlySince` then says from when hours exist.
 */
export function usageSeries(log: AiUsageLog, f: UsageFilter, bucket: "hour" | "day", metric: UsageMetric, tz: string): { buckets: string[]; byTask: Record<string, number[]>; hourlySince?: string } {
  const label = labelIn(tz, bucket === "hour");
  const buckets: string[] = [];
  const step = bucket === "hour" ? 3_600_000 : 12 * 3_600_000;
  const start = bucket === "hour" ? Math.floor(f.from.getTime() / 3_600_000) * 3_600_000 : f.from.getTime();
  for (let t = start; t <= f.to.getTime(); t += step) {
    const l = label(t);
    if (buckets[buckets.length - 1] !== l) buckets.push(l);
  }
  const last = label(f.to.getTime());
  if (buckets[buckets.length - 1] !== last) buckets.push(last);
  const index = new Map(buckets.map((b, i) => [b, i]));
  const byTask: Record<string, number[]> = {};
  let dayOnly = false;
  let firstHour: string | undefined;
  for (const { p, c } of rowsIn(log, f)) {
    if (p.hour === undefined && bucket === "hour") {
      dayOnly = true;
      continue;
    }
    if (p.hour !== undefined && (!firstHour || p.date < firstHour)) firstHour = p.date;
    const b = p.hour === undefined ? p.date : label(instantOf(p));
    const i = index.get(b);
    if (i === undefined) continue;
    const v = metric === "calls" ? c.calls : metric === "tokens" ? c.in + c.out : (costOf(modelName(p.model), c) ?? 0);
    (byTask[p.task] ??= new Array(buckets.length).fill(0))[i] += v;
  }
  return { buckets, byTask, ...(dayOnly ? { hourlySince: firstHour } : {}) };
}

/** Old callers: totals by day, feature (task) or model over the last `days` days. */
export function summarize(log: AiUsageLog, by: "day" | "feature" | "model", days = 30, now = new Date()): UsageSummary[] {
  const f = { from: new Date(now.getTime() - days * 86_400_000), to: now };
  if (by === "feature") return usageBy(log, f, "task");
  if (by === "model") return usageBy(log, f, "model");
  const out = new Map<string, UsageSummary>();
  for (const { p, c } of rowsIn(log, f)) {
    const s = out.get(p.date) ?? { key: p.date, label: p.date, calls: 0, in: 0, out: 0, cached: 0, cost: 0, unpriced: false };
    s.calls += c.calls;
    s.in += c.in;
    s.out += c.out;
    s.cached += c.cached ?? 0;
    const cost = costOf(modelName(p.model), c);
    if (cost === undefined) s.unpriced = true;
    else s.cost += cost;
    out.set(p.date, s);
  }
  return [...out.values()].sort((a, b) => b.key.localeCompare(a.key));
}

