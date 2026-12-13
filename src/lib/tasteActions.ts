"use client";

import { useMemo } from "react";
import { useStore } from "./store";
import { STARTER_TARGETS, canonBank } from "./banks";
import { addFirm, removeFirm, replaceFirm, seedTaste, starsOf, type Taste } from "./taste";

/**
 * Your recruiting taste in the browser (lib/taste.ts is the pure part). Until you edit or confirm it, an account that
 * had Process stars before taste existed reads a taste seeded from them; it's only SAVED (and synced) once you change
 * something, so a browser holding an older copy can't push a seeded list over one you confirmed elsewhere.
 */

type S = ReturnType<typeof useStore.getState>;

function namesFrom(s: Pick<S, "contacts" | "targets" | "coverage">): Record<string, string> {
  const names: Record<string, string> = {};
  for (const t of [...STARTER_TARGETS, ...(s.targets ?? []), ...(s.coverage.added ?? [])]) names[canonBank(t.name)] ??= t.name;
  for (const c of s.contacts) if (c.bank) names[canonBank(c.bank)] ??= c.bank;
  for (const [k, f] of Object.entries(s.coverage.firms ?? {})) if (f?.name) names[k] = f.name;
  return names;
}
function tiersFrom(s: Pick<S, "targets" | "coverage">): Record<string, string | undefined> {
  const tiers: Record<string, string | undefined> = {};
  for (const t of [...STARTER_TARGETS, ...(s.targets ?? []), ...(s.coverage.added ?? [])]) tiers[canonBank(t.name)] ??= t.tier;
  return { ...tiers, ...(s.coverage.tierOf ?? {}) };
}

/** The taste in force: yours, else one seeded from your stars, else null. */
export function tasteOf(s: Pick<S, "taste" | "contacts" | "targets" | "coverage">): Taste | null {
  if (s.taste) return s.taste;
  const stars = Object.keys(s.coverage.processStars ?? {}).filter((k) => s.coverage.processStars?.[k]);
  if (!stars.length) return null;
  return seedTaste(stars, tiersFrom(s), s.coverage.deskPick ?? {}, namesFrom(s));
}

/** The taste for a component (memoized: never select a fresh object from the store; check:selectors). */
export function useTaste(): Taste | null {
  const taste = useStore((s) => s.taste);
  const stars = useStore((s) => s.coverage.processStars);
  const contacts = useStore((s) => s.contacts);
  const targets = useStore((s) => s.targets);
  const coverage = useStore((s) => s.coverage);
  return useMemo(() => (taste ? taste : stars ? tasteOf({ taste, contacts, targets, coverage }) : null), [taste, stars, contacts, targets, coverage]);
}

/** Save a new taste, keeping the old stars map in step (old code paths and older tabs read it). */
export function saveTaste(next: Taste) {
  const st = useStore.getState();
  st.setTaste(next);
  st.setCoverage((c) => ({ ...c, processStars: starsOf(next) }));
}

const base = (): Taste => tasteOf(useStore.getState()) ?? { version: 1, updatedAt: new Date().toISOString(), firms: [], offices: [] };

/** Star / unstar = add to / take off your top 10. Full → asks which one to replace (TasteFullHost in Shell). */
export function toggleTasteFirm(key: string, name?: string) {
  const t = base();
  if (t.firms.some((f) => f.key === key)) return saveTaste(removeFirm(t, key));
  const label = name ?? namesFrom(useStore.getState())[key] ?? key;
  const r = addFirm(t, { key, name: label });
  if (r.full) {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("taste-full", { detail: { key, name: label } }));
    return;
  }
  saveTaste(r.taste);
}

export function replaceTasteFirm(out: string, firm: { key: string; name: string }) {
  saveTaste(replaceFirm(base(), out, firm));
}
