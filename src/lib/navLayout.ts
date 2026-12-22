"use client";

import { useSyncExternalStore } from "react";

/**
 * How the app's navigation is laid out (owner, 2026-12-22), per browser like the theme:
 * - "1a": View 1 · A — the top bar (Home, Pipeline, Process, More) + a light left list (the 6 steps, then this
 *   section's pages, with labels). The default (owner, 2026-12-22; to revisit with user feedback).
 * - "1c": View 1 · C — the top bar + a compact dark rail (icons and step numbers only) and, next to it, this section's
 *   pages. The default: "the expanded left rail depending on the process bar … exactly what we need".
 * - "2": View 2 — no top bar: the main navigation runs down the left, and a section's steps / pages are a small
 *   horizontal bar above the page.
 */
export type NavLayout = "1a" | "1c" | "2";
export const NAV_LAYOUTS: { id: NavLayout; label: string; hint: string }[] = [
  { id: "1a", label: "View 1 · A", hint: "Top bar, step list with names" },
  { id: "1c", label: "View 1 · C", hint: "Top bar, compact step rail + section list" },
  { id: "2", label: "View 2", hint: "Main menu down the left, section tabs on top" },
];
const KEY = "coverage:nav";
const DEFAULT: NavLayout = "1a";
const listeners = new Set<() => void>();

export function getNavLayout(): NavLayout {
  try {
    const v = localStorage.getItem(KEY);
    return v === "1a" || v === "1c" || v === "2" ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function setNavLayout(v: NavLayout) {
  try {
    localStorage.setItem(KEY, v);
  } catch {}
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => e.key === KEY && f();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", onStorage);
  };
};

export const useNavLayout = () => useSyncExternalStore(subscribe, getNavLayout, () => DEFAULT);
