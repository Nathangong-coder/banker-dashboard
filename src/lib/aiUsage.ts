/**
 * AI usage (owner, 2026-11-29): every AI call's tokens come back from the server as `x-ai-usage` (lib/server/ai.ts)
 * and are tallied here per day × feature × model, in `state.aiUsage` (synced with your account like any setting).
 * Kept 120 days. Cost = tokens × an approximate list price per million tokens (PRICES; free tiers really cost $0, and
 * prices change, so it's labelled an estimate). Pure: the store and the Analytics page call it.
 */
export interface UsageCell {
  calls: number;
  in: number;
  out: number;
  cached: number;
}
export type AiUsageLog = Record<string, UsageCell>;
export interface UsageRow {
  provider: string;
  model: string;
  in: number;
  out: number;
  cached: number;
}

const KEEP_DAYS = 120;

/** What each API route is for, in your words. */
export const FEATURE_LABEL: Record<string, string> = {
  "/api/draft": "Writing emails",
  "/api/prep": "Coffee chat prep",
  "/api/prep/bank": "Bank brief",
  "/api/prep/grade": "Grading chats",
  "/api/prospect/filter": "Screening people",
  "/api/replies/classify": "Reading replies",
  "/api/think/triage": "Noise filter (Warm follow-ups)",
  "/api/scheduling/parse": "Reading availability",
  "/api/templates/organize": "Importing templates",
  "/api/templates/generate": "Email lab: new angles",
  "/api/infosessions/extract": "Info session captures",
  "/api/jobs/review": "Job review",
  "/api/apply/answer": "Application answers",
  "/api/apply/cover": "Cover letters",
  "/api/apply/emails": "Application emails",
  "/api/keys/test": "Testing keys",
};
export const featureLabel = (route: string) => FEATURE_LABEL[route] ?? route.replace(/^\/api\//, "");

const day = (d = new Date()) => d.toISOString().slice(0, 10);

/** Add one request's usage to the log (immutably), dropping days older than KEEP_DAYS. */
export function addUsage(log: AiUsageLog, route: string, rows: UsageRow[], now = new Date()): AiUsageLog {
  if (!rows.length) return log;
  const next: AiUsageLog = {};
  const cutoff = day(new Date(now.getTime() - KEEP_DAYS * 86_400_000));
  for (const [k, v] of Object.entries(log)) if (k.slice(0, 10) >= cutoff) next[k] = v;
  for (const r of rows) {
    const k = `${day(now)}|${route}|${r.provider}/${r.model}`;
    const c = next[k] ?? { calls: 0, in: 0, out: 0, cached: 0 };
    next[k] = { calls: c.calls + 1, in: c.in + (r.in || 0), out: c.out + (r.out || 0), cached: c.cached + (r.cached || 0) };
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
      return typeof o?.model === "string" && typeof o?.provider === "string" ? [{ provider: o.provider.slice(0, 30), model: o.model.slice(0, 80), in: n(o.in), out: n(o.out), cached: n(o.cached) }] : [];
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
  cost: number;
  /** Some calls were on a model with no known price. */
  unpriced: boolean;
}

/** Totals grouped by day, feature or model, over the last `days` days (newest / biggest first). */
export function summarize(log: AiUsageLog, by: "day" | "feature" | "model", days = 30, now = new Date()): UsageSummary[] {
  const from = day(new Date(now.getTime() - (days - 1) * 86_400_000));
  const out = new Map<string, UsageSummary>();
  for (const [k, c] of Object.entries(log)) {
    const [d, route, model] = k.split("|");
    if (d < from) continue;
    const key = by === "day" ? d : by === "feature" ? route : model;
    const label = by === "feature" ? featureLabel(route) : key;
    const s = out.get(key) ?? { key, label, calls: 0, in: 0, out: 0, cost: 0, unpriced: false };
    s.calls += c.calls;
    s.in += c.in;
    s.out += c.out;
    const cost = costOf(model.split("/").slice(1).join("/") || model, c);
    if (cost === undefined) s.unpriced = true;
    else s.cost += cost;
    out.set(key, s);
  }
  const list = [...out.values()];
  return by === "day" ? list.sort((a, b) => b.key.localeCompare(a.key)) : list.sort((a, b) => b.cost - a.cost || b.in + b.out - (a.in + a.out));
}
