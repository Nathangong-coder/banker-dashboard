"use client";

import { useMemo, useState } from "react";
import { ArrowRight, LayoutGrid } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader } from "@/components/crm";
import { STAGES } from "@/components/navData";
import { useBankViews } from "@/components/useBankViews";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { todoItems } from "@/lib/todoList";
import { useTaste } from "@/lib/tasteActions";
import { freshJobs } from "@/lib/jobFinder";
import { judge, rulesOf } from "@/lib/jobReview";
import { stageCards, type StageCard } from "@/lib/stageDashboard";

/**
 * Today = a dashboard of the 7 stages (owner, 2026-12-19: "it should be a dashboard of the most relevant metrics (of
 * the 7 big stages)"; docs/product/seven-stages.md). One card per stage, in order: its headline number, two more, and
 * the one next thing to do there. The lists themselves live in each stage (What you owe, Follow-ups due…).
 */
const DAY = 86_400_000;

export default function TodayPage() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const reminders = useStore((s) => s.coverage.reminders);
  const opened = useStore((s) => s.coverage.opened);
  const jobs = useStore((s) => s.apply.jobs);
  const finder = useStore((s) => s.apply.finder);
  const infoSessions = useStore((s) => s.infoSessions);
  const outreach = useStore((s) => s.settings.outreach);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const sectors = useStore((s) => s.settings.recruiting?.sectors);
  const setupDone = useStore((s) => !!s.settings.onboarding?.doneAt);
  const taste = useTaste();
  const { views } = useBankViews(false);
  const [now] = useState(() => Date.now());

  const cards = useMemo(() => {
    const items = todoItems(contacts, banks, fu, reminders, now, taste);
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
  }, [contacts, banks, fu, reminders, now, taste, finder, jobs, views, opened, infoSessions, outreach, gradDate, sectors]);

  const week = useMemo(() => {
    const within = (iso?: string) => !!iso && now - Date.parse(iso) < 7 * DAY && Date.parse(iso) <= now;
    return {
      emailed: contacts.filter((c) => within(c.lastEmailedAt ?? c.sentAt)).length,
      replied: contacts.filter((c) => within(c.lastHeardAt ?? c.repliedAt)).length,
      chats: contacts.reduce((n, c) => n + (c.chats ?? []).filter((h) => within(h.at)).length, 0),
    };
  }, [contacts, now]);

  const date = new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader icon={<LayoutGrid />} title="Today" sub="Every stage at a glance: what needs you and how it's going" actions={<span className="text-[12.5px] text-muted">{date}</span>} />

      {!contacts.length && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-panel px-4 py-3 text-[13px]">
          <span className="font-semibold text-ink">Get set up</span>
          {!setupDone && (
            <Link href="/start" className="font-medium text-brass-ink hover:underline">
              1. Recruiting setup
            </Link>
          )}
          <Link href="/find" className="font-medium text-brass-ink hover:underline">
            {setupDone ? "1" : "2"}. Find people at your firms
          </Link>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <StageTile key={c.stage} card={c} />
        ))}
        <section aria-label="Last 7 days" className="flex flex-col rounded-lg border border-line bg-subtle p-4">
          <h2 className="text-[13px] font-semibold text-ink">Last 7 days</h2>
          <dl className="mt-3 grid gap-2 text-[13px]">
            {(
              [
                ["Emailed", week.emailed],
                ["Wrote back", week.replied],
                ["Chats", week.chats],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{k}</dt>
                <dd className="num font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <Link href="/analytics" className="mt-auto inline-flex items-center gap-1 pt-3 text-[12.5px] font-medium text-brass-ink hover:underline">
            Analytics <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}

function StageTile({ card }: { card: StageCard }) {
  const stage = STAGES[card.stage - 1];
  const [head, ...rest] = card.stats;
  return (
    <section aria-labelledby={`stage-${card.stage}`} className="flex flex-col rounded-lg border border-line bg-panel p-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <div className="flex items-start gap-2.5">
        <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-brass-soft text-[12px] font-semibold text-brass-ink" aria-hidden="true">
          {card.stage}
        </span>
        <div className="min-w-0">
          <h2 id={`stage-${card.stage}`} className="text-[14px] leading-tight font-semibold">
            <Link href={stage.pages[0].href} className="text-ink hover:text-brass-ink hover:underline">
              {stage.label}
            </Link>
          </h2>
          <p className="text-[12px] text-muted">{stage.job}</p>
        </div>
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className={cn("num text-[24px] leading-none font-semibold", head.urgent && head.n > 0 ? "text-red" : "text-ink")}>{head.n}</span>
        <span className="text-[13px] text-ink-2">{head.label}</span>
      </div>
      <dl className="mt-2 grid gap-1 text-[12.5px]">
        {rest.map((s) => (
          <div key={s.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted">{s.label}</dt>
            <dd className={cn("num font-semibold", s.urgent && s.n > 0 ? "text-red" : "text-ink")}>{s.n}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto pt-3">
        {card.next ? (
          <Link href={card.next.href} className="group flex items-start gap-1.5 border-t border-line pt-2.5 text-[12.5px] text-ink-2 hover:text-ink">
            <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-brass-ink" aria-hidden="true" />
            <span className="group-hover:underline">{card.next.text}</span>
          </Link>
        ) : (
          <p className="border-t border-line pt-2.5 text-[12.5px] text-muted">Nothing needs you here.</p>
        )}
      </div>
    </section>
  );
}
