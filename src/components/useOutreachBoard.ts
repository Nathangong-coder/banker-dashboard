"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { useTaste } from "@/lib/tasteActions";
import { outreachBoard, processState, starsOf, type BoardRow } from "@/lib/outreachBoard";
import { seniorBlocked } from "@/lib/outreachRun";
import { isPrivateEquity } from "@/lib/bankTabs";
import { tierIndex } from "@/lib/segments";
import { useBankViews, type BankView } from "./useBankViews";

/**
 * The Outreach home / Find people board, built from the same bank views as the bank page and the Process tracker
 * (owner, 2026-12-16): the desks you picked for a bank (`coverage.deskPick`, your top-10 teams, the focus), and its
 * Process column. Banks you're interviewing with or got an offer from ("a strong process") and closed ones are kept
 * apart in `running` / `closed`, so the steps only list banks you're still networking into.
 */
export function useOutreachBoard(opts: { held?: boolean } = {}): { board: BoardRow[]; running: BoardRow[]; closed: BoardRow[]; viewOf: Map<string, BankView> } {
  const { views } = useBankViews(true);
  const settings = useStore((s) => s.settings);
  const coverage = useStore((s) => s.coverage);
  const targets = useStore((s) => s.targets);
  const taste = useTaste();
  return useMemo(() => {
    const tiers = tierIndex(targets, coverage.added ?? []);
    const inputs = views
      .filter((v) => !v.pe && !isPrivateEquity(v.r.tier) && v.desks.length)
      .map((v) => ({
        key: v.r.key,
        name: v.r.name,
        tier: v.r.tier || tiers.get(v.r.key),
        allContacts: v.r.allContacts,
        offices: v.desks.map((d) => ({ office: d.office, team: d.team })),
        picked: !!coverage.deskPick?.[v.r.key]?.length,
        column: v.column.id,
      }));
    const rows = outreachBoard(inputs, { cap: settings.followUp.livePerBank, taste, stars: starsOf(coverage), held: opts.held ? (c) => seniorBlocked(c, settings) : undefined });
    return {
      board: rows.filter((r) => processState(r.column) === "active"),
      running: rows.filter((r) => processState(r.column) === "running"),
      closed: rows.filter((r) => processState(r.column) === "closed"),
      viewOf: new Map(views.map((v) => [v.r.key, v])),
    };
  }, [views, settings, coverage, targets, taste, opts.held]);
}
