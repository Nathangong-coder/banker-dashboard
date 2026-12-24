"use client";

import { useSyncExternalStore } from "react";

/**
 * Phone width (under Tailwind's `md`, 768 px). The phone website (owner, 2026-12-24: "the mobile website looks really
 * good and we can just use that - i'd just simplify things down") shows a smaller set of pages and phone layouts of the
 * sideways ones (the Process board). Use it where rendering both layouts would double heavy work; for plain layout
 * changes prefer `md:` classes.
 */
const QUERY = "(max-width: 767px)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
export const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
