"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useApplyAsks } from "@/components/useApplyAsks";
import { todoItems, type TodoItem } from "@/lib/todoList";
import { useTaste } from "@/lib/tasteActions";
import { freshJobs } from "@/lib/jobFinder";
import { judge, rulesOf } from "@/lib/jobReview";
import { stageCards, type StageCard } from "@/lib/stageDashboard";
import { NO_MEETINGS } from "@/lib/meetings";
import { useBankViews } from "./useBankViews";

/**
 * The 7 stages' numbers (lib/stageDashboard.ts) and every to-do (lib/todoList.ts), worked out once for a page. Used by
 * Today and the Process tracker's "By bank" / "By step" views, so they all say the same thing.
 */
export function useStageData(): { cards: StageCard[]; items: TodoItem[]; now: number } {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const reminders = useStore((s) => s.coverage.reminders);
  const meetings = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  const opened = useStore((s) => s.coverage.opened);
  const jobs = useStore((s) => s.apply.jobs);
  const finder = useStore((s) => s.apply.finder);
  const infoSessions = useStore((s) => s.infoSessions);
  const outreach = useStore((s) => s.settings.outreach);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const sectors = useStore((s) => s.settings.recruiting?.sectors);
  const taste = useTaste();
  const { views } = useBankViews(false);
  const [now] = useState(() => Date.now());

  const asks = useApplyAsks(now);
  const items = useMemo(() => todoItems(contacts, banks, fu, reminders, now, taste, meetings, asks), [contacts, banks, fu, reminders, now, taste, meetings, asks]);
  const cards = useMemo(() => {
    const fresh = finder ? freshJobs(finder.found, jobs, finder.dismissed) : [];
    const rules = rulesOf(finder?.rules, gradDate, sectors);
    return stageCards({
      items,
      contacts,
      jobs,
      jobsToReview: fresh.filter((f) => f.review && judge(f.review, rules, f.location).verdict === "apply").length,
      steps: views.map((v) => v.column.id),
      top: (taste?.firms ?? []).map((f) => ({ key: f.key, name: f.name, open: !!opened?.[f.key] })),
      infoSessions,
      now,
      settings: { outreach },
    });
  }, [items, contacts, now, taste, finder, jobs, views, opened, infoSessions, outreach, gradDate, sectors]);
  return { cards, items, now };
}
