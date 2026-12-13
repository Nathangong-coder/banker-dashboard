/**
 * Recruiting taste (owner, 2026-12-13: "the top 10 will just be highlighted. they'll be on the top of notifications
 * and top of every list"): your top 10 banks, in order, the teams you're after at each, and your offices. Saved on
 * the account as its own sync doc (`s:taste`) and sent to the server for the 9 PM text. The shape is kept plain and
 * open (`extra`) so other businesses could read the same thing later. Stars on the Process board ARE this list.
 * Firms are keyed by `canonBank`. Pure.
 */
import { canonBank, normalizeTier } from "./banks";
import { BANK_TYPES } from "./bankTypes";

export interface TasteFirm {
  /** canonBank(name). */
  key: string;
  /** As you typed / picked it. */
  name: string;
  teams: string[];
  /** Only when this firm differs from your usual offices. */
  offices?: string[];
}

export interface Taste {
  version: 1;
  updatedAt: string;
  /** Ordered, ≤ TASTE_MAX. */
  firms: TasteFirm[];
  /** The offices you're recruiting in (every firm unless it sets its own). */
  offices: string[];
  /** Open for later dimensions (roles, sectors, products…). */
  extra?: Record<string, string[]>;
  /** When you confirmed the list (Home's "Confirm your top 10" until then). */
  confirmedAt?: string;
  /** Seeded from your stars, not picked in setup. */
  seeded?: boolean;
}

export const TASTE_MAX = 10;

export const emptyTaste = (offices: string[] = []): Taste => ({ version: 1, updatedAt: new Date().toISOString(), firms: [], offices });
const touch = (t: Taste, patch: Partial<Taste>): Taste => ({ ...t, ...patch, updatedAt: new Date().toISOString() });

export const inTaste = (t: Taste | null | undefined, key: string) => !!t?.firms.some((f) => f.key === key);
/** 0–9 for your top banks, 99 for everything else. */
export const tasteRank = (t: Taste | null | undefined, key: string) => {
  const i = t?.firms.findIndex((f) => f.key === key) ?? -1;
  return i < 0 ? 99 : i;
};
export const tasteTeams = (t: Taste | null | undefined, key: string): string[] => t?.firms.find((f) => f.key === key)?.teams ?? [];
export const tasteOffices = (t: Taste | null | undefined, key: string): string[] => t?.firms.find((f) => f.key === key)?.offices ?? t?.offices ?? [];

/** Your top banks first (in your order); everything else keeps the order it had. */
export function sortByTaste<T>(t: Taste | null | undefined, list: T[], keyOf: (x: T) => string): T[] {
  if (!t?.firms.length) return list;
  return list
    .map((x, i) => ({ x, i, r: tasteRank(t, keyOf(x)) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((y) => y.x);
}

/** Add a firm at the end. Already there = unchanged; an 11th = unchanged with `full`. */
export function addFirm(t: Taste, firm: { name: string; key?: string; teams?: string[]; offices?: string[] }): { taste: Taste; full?: true } {
  const key = firm.key ?? canonBank(firm.name);
  if (!key || inTaste(t, key)) return { taste: t };
  if (t.firms.length >= TASTE_MAX) return { taste: t, full: true };
  return { taste: touch(t, { firms: [...t.firms, { key, name: firm.name.trim(), teams: firm.teams ?? [], ...(firm.offices?.length ? { offices: firm.offices } : {}) }] }) };
}
export const removeFirm = (t: Taste, key: string): Taste => (inTaste(t, key) ? touch(t, { firms: t.firms.filter((f) => f.key !== key) }) : t);
/** Swap `out` for a new firm in the same place (the "your top 10 is full: replace which?" answer). */
export function replaceFirm(t: Taste, out: string, firm: { name: string; key?: string; teams?: string[] }): Taste {
  const key = firm.key ?? canonBank(firm.name);
  return touch(t, { firms: t.firms.map((f) => (f.key === out ? { key, name: firm.name.trim(), teams: firm.teams ?? [] } : f)) });
}
export const setFirmTeams = (t: Taste, key: string, teams: string[]): Taste => touch(t, { firms: t.firms.map((f) => (f.key === key ? { ...f, teams: [...new Set(teams)] } : f)) });
export function moveFirm(t: Taste, key: string, to: number): Taste {
  const from = t.firms.findIndex((f) => f.key === key);
  if (from < 0) return t;
  const firms = [...t.firms];
  const [f] = firms.splice(from, 1);
  firms.splice(Math.max(0, Math.min(firms.length, to)), 0, f);
  return touch(t, { firms });
}

/** The old stars map (Process board, 9 PM text) as the taste says it. */
export const starsOf = (t: Taste | null | undefined): Record<string, boolean> => Object.fromEntries((t?.firms ?? []).map((f) => [f.key, true]));

const typeRank = (tier?: string) => {
  const i = (BANK_TYPES as readonly string[]).indexOf(normalizeTier(tier) ?? "");
  return i < 0 ? BANK_TYPES.length : i;
};

/**
 * A first taste for an account that had stars before taste existed: the starred banks ordered by tier (bulge bracket
 * first, star order inside a tier), ≤ 10; teams = the teams of the desks you picked there ("SF|Tech" → Tech);
 * offices = those desks' offices.
 */
export function seedTaste(stars: string[], tiers: Record<string, string | undefined>, deskPick: Record<string, string[]>, names: Record<string, string>): Taste {
  const keys = [...new Set(stars)]
    .map((key, i) => ({ key, i, r: typeRank(tiers[key]) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, TASTE_MAX)
    .map((x) => x.key);
  const offices = [...new Set(keys.flatMap((key) => (deskPick[key] ?? []).map((d) => d.split("|")[0]).filter(Boolean)))];
  return {
    ...emptyTaste(offices),
    seeded: true,
    firms: keys.map((key) => ({ key, name: names[key] ?? key, teams: [...new Set((deskPick[key] ?? []).map((d) => d.split("|")[1]).filter(Boolean))] })),
  };
}
