"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { bankTypeOf, type BankType } from "@/lib/bankTypes";
import { bankStages, type BankStep } from "@/lib/bankStages";
import type { TodoItem } from "@/lib/todoList";
import type { BankView } from "./useBankViews";
import { useStageData } from "./useStageData";

export interface BankStepsRow {
  v: BankView;
  type: BankType;
  steps: BankStep[];
  /** How many steps need you now. */
  needs: number;
}

/**
 * Every bank's 6 steps (lib/bankStages.ts), worked out once: Process → Steps by bank, each step's dashboard
 * (/steps/<id>) and Pipeline all read this, so a bank's step never disagrees between them. Top 10 first, then the
 * banks with the most steps that need you, then urgency.
 */
export function useBankSteps(views: BankView[]): { rows: BankStepsRow[]; now: number } {
  const coverage = useStore((s) => s.coverage);
  const { items, now } = useStageData();
  const rows = useMemo(() => {
    const byBank = new Map<string, TodoItem[]>();
    for (const i of items) {
      if (!i.c?.bank) continue;
      const k = canonBank(i.c.bank);
      byBank.set(k, [...(byBank.get(k) ?? []), i]);
    }
    return views
      .map((v) => {
        const type = bankTypeOf(v.r, coverage);
        const o = coverage.opened?.[v.r.key];
        const steps = bankStages({
          key: v.r.key,
          name: v.r.name,
          type,
          column: v.column.id,
          openedAt: o && !o.by ? `${o.at}T12:00:00` : undefined,
          app: v.app,
          contacts: v.r.allContacts,
          items: byBank.get(v.r.key) ?? [],
          tally: v.tally,
          health: v.health,
          now,
        });
        return { v, type, steps, needs: steps.filter((s) => s.state === "now").length };
      })
      .sort((a, b) => a.v.topRank - b.v.topRank || b.needs - a.needs || b.v.u.score - a.v.u.score || a.v.r.name.localeCompare(b.v.r.name));
  }, [views, items, coverage, now]);
  return { rows, now };
}
