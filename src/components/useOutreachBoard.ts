"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { useTaste } from "@/lib/tasteActions";
import { activeReferral, filterReason, outreachBoard, starsOf, type BoardRow, type FilterReason } from "@/lib/outreachBoard";
import type { Contact } from "@/lib/types";
import { seniorBlocked } from "@/lib/outreachRun";
import { isPrivateEquity } from "@/lib/bankTabs";
import { tierIndex } from "@/lib/segments";
import { useBankViews, type BankView } from "./useBankViews";

/**
 * The Outreach home / Find people board, built from the same bank views as the bank page and the Process tracker
 * (owner, 2026-12-16): the desks you picked for a bank (`coverage.deskPick`, your top-10 teams, the focus), and its
 * Process column. Banks you dismissed, where someone referred you this week, at first round or later, or closed go to
 * `filtered` with the reason (lib/outreachBoard.ts#filterReason), so the steps only list banks still to network into.
 */
export interface FilteredBank {
  row: BoardRow;
  reason: FilterReason;
  /** The referral that filtered it (reason "referred"). */
  referrer?: Contact;
  /** When you dismissed it (reason "dismissed"). */
  at?: string;
}
export function useOutreachBoard(opts: { held?: boolean } = {}): { board: BoardRow[]; filtered: FilteredBank[]; viewOf: Map<string, BankView> } {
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
        screenAt: coverage.screenOk?.[v.r.key] ? undefined : v.screenAt,
      }));
    const rows = outreachBoard(inputs, { cap: settings.followUp.livePerBank, taste, stars: starsOf(coverage), held: opts.held ? (c) => seniorBlocked(c, settings) : undefined });
    const viewOf = new Map(views.map((v) => [v.r.key, v]));
    const board: BoardRow[] = [];
    const filtered: FilteredBank[] = [];
    for (const r of rows) {
      const contacts = viewOf.get(r.key)?.r.allContacts ?? [];
      const reason = filterReason(r, contacts, coverage.outreachDismissed);
      if (!reason) board.push(r);
      else filtered.push({ row: r, reason, referrer: reason === "referred" ? activeReferral(contacts) : undefined, at: coverage.outreachDismissed?.[r.key] });
    }
    return { board, filtered, viewOf };
  }, [views, settings, coverage, targets, taste, opts.held]);
}
