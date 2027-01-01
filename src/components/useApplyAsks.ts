"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { applyAsks, type AskRow } from "@/lib/applyAsks";
import { targetSummer } from "@/lib/programs";

/** Application emails (lib/applyAsks.ts) from your data: every list and count reads them here. */
export function useApplyAsks(now: number): AskRow[] {
  const contacts = useStore((s) => s.contacts);
  const jobs = useStore((s) => s.apply.jobs);
  const targets = useStore((s) => s.targets);
  const board = useStore((s) => s.coverage.processAt);
  const asks = useStore((s) => s.coverage.asks);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const year = useStore((s) => s.settings.profile.year);
  return useMemo(() => applyAsks({ contacts, jobs, targets, board, asks, targetSummer: targetSummer([gradDate, year]) }, now), [contacts, jobs, targets, board, asks, gradDate, year, now]);
}
