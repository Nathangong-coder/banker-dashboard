/**
 * Bank types (owner, 2026-12-13: "goldman under BB/Bulge Bracket, Solomon Partners under EB… each category collapsible
 * & summarized with a color"): the Process board's lanes and Bank coverage's row groups. Your tier (Corrections) wins,
 * then the row's tier from your lists, then the built-in starter list; a firm you marked "not a bank", or one nothing
 * knows, is "Other firms". Pure.
 */
import { STARTER_TARGETS, canonBank, normalizeTier } from "./banks";
import { SECTOR_TARGETS } from "./sectors";

// Sectors beyond banking (owner, 2026-12-17) get their own lanes / groups: VC, hedge funds, asset management, quant.
export const BANK_TYPES = ["Bulge Bracket", "Elite Boutique", "Middle Market", "Investment Bank", "Private Equity", "Venture Capital", "Hedge Fund", "Asset Management", "Quant Trading", "Other firms"] as const;
export type BankType = (typeof BANK_TYPES)[number];

/** Short names for tight places (lane chips). */
export const BANK_TYPE_SHORT: Record<BankType, string> = {
  "Bulge Bracket": "BB",
  "Elite Boutique": "EB",
  "Middle Market": "MM",
  "Investment Bank": "IB",
  "Private Equity": "PE",
  "Venture Capital": "VC",
  "Hedge Fund": "HF",
  "Asset Management": "AM",
  "Quant Trading": "Quant",
  "Other firms": "Other",
};

const STARTER = new Map([...STARTER_TARGETS, ...SECTOR_TARGETS].map((t) => [canonBank(t.name), t.tier]));

export function bankTypeOf(row: { key: string; tier?: string }, coverage: { tierOf?: Record<string, string>; firmKind?: Record<string, "bank" | "other"> }): BankType {
  const kind = coverage.firmKind?.[row.key];
  if (kind === "other") return "Other firms";
  const tier = normalizeTier(coverage.tierOf?.[row.key] || row.tier || STARTER.get(row.key));
  if (tier && (BANK_TYPES as readonly string[]).includes(tier) && tier !== "Other firms") return tier as BankType;
  return kind === "bank" || tier ? "Investment Bank" : "Other firms";
}

/**
 * Banks in a running process or done with one need no cold outreach (owner, 2026-12-16: "remove all of the currently
 * running banks from the bulge, MM, EB categories and put them into ongoing processes", e.g. BofA, Solomon, Mizuho at
 * First round): they get their own groups, "Ongoing processes" first and "Closed" last.
 */
export type LaneType = BankType | "Ongoing processes" | "Closed";
export const LANE_ORDER: LaneType[] = ["Ongoing processes", ...BANK_TYPES, "Closed"];
const RUNNING = new Set(["first", "superday", "offer"]);

/** The Process column means "interviewing / offer" or "closed". */
export const inProcess = (column: string | undefined) => !!column && (RUNNING.has(column) || column === "closed");

/** A bank's group: its process when it's past the application, else its type. */
export function laneOf(row: { key: string; tier?: string }, coverage: Parameters<typeof bankTypeOf>[1], column?: string): LaneType {
  if (column && RUNNING.has(column)) return "Ongoing processes";
  if (column === "closed") return "Closed";
  return bankTypeOf(row, coverage);
}

/** Items grouped by lane, in LANE_ORDER (empty groups dropped); order inside a group is kept. */
export function groupByType<T>(items: T[], typeOf: (t: T) => LaneType): { type: LaneType; items: T[] }[] {
  const by = new Map<LaneType, T[]>();
  for (const it of items) {
    const t = typeOf(it);
    by.set(t, [...(by.get(t) ?? []), it]);
  }
  return LANE_ORDER.filter((t) => by.has(t)).map((type) => ({ type, items: by.get(type)! }));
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
