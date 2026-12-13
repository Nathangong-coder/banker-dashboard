/**
 * Bank types (owner, 2026-12-13: "goldman under BB/Bulge Bracket, Solomon Partners under EB… each category collapsible
 * & summarized with a color"): the Process board's lanes and Bank coverage's row groups. Your tier (Corrections) wins,
 * then the row's tier from your lists, then the built-in starter list; a firm you marked "not a bank", or one nothing
 * knows, is "Other firms". Pure.
 */
import { STARTER_TARGETS, canonBank, normalizeTier } from "./banks";

export const BANK_TYPES = ["Bulge Bracket", "Elite Boutique", "Middle Market", "Investment Bank", "Private Equity", "Other firms"] as const;
export type BankType = (typeof BANK_TYPES)[number];

/** Short names for tight places (lane chips). */
export const BANK_TYPE_SHORT: Record<BankType, string> = {
  "Bulge Bracket": "BB",
  "Elite Boutique": "EB",
  "Middle Market": "MM",
  "Investment Bank": "IB",
  "Private Equity": "PE",
  "Other firms": "Other",
};

const STARTER = new Map(STARTER_TARGETS.map((t) => [canonBank(t.name), t.tier]));

export function bankTypeOf(row: { key: string; tier?: string }, coverage: { tierOf?: Record<string, string>; firmKind?: Record<string, "bank" | "other"> }): BankType {
  const kind = coverage.firmKind?.[row.key];
  if (kind === "other") return "Other firms";
  const tier = normalizeTier(coverage.tierOf?.[row.key] || row.tier || STARTER.get(row.key));
  if (tier && (BANK_TYPES as readonly string[]).includes(tier) && tier !== "Other firms") return tier as BankType;
  if (tier === "Venture Capital") return "Private Equity";
  return kind === "bank" || tier ? "Investment Bank" : "Other firms";
}

/** Items grouped by type, in BANK_TYPES order (empty groups dropped); order inside a group is kept. */
export function groupByType<T>(items: T[], typeOf: (t: T) => BankType): { type: BankType; items: T[] }[] {
  const by = new Map<BankType, T[]>();
  for (const it of items) {
    const t = typeOf(it);
    by.set(t, [...(by.get(t) ?? []), it]);
  }
  return BANK_TYPES.filter((t) => by.has(t)).map((type) => ({ type, items: by.get(type)! }));
}

/** A lane's summary: how many banks per health color and per process step (first-seen order). */
export function laneSummary(items: { color: string; step: string }[]): { byColor: { color: string; n: number }[]; byStep: { step: string; n: number }[] } {
  const count = <K extends string>(key: "color" | "step", name: K) => {
    const m = new Map<string, number>();
    for (const it of items) m.set(it[key], (m.get(it[key]) ?? 0) + 1);
    return [...m].map(([k, n]) => ({ [name]: k, n }) as Record<K, string> & { n: number });
  };
  return { byColor: count("color", "color"), byStep: count("step", "step") };
}
