"use client";

import { useMemo } from "react";
import { ArrowRight, LayoutGrid } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader } from "@/components/crm";
import { STAGES, WHERE_FIRMS, stepHref } from "@/components/navData";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { type StageCard } from "@/lib/stageDashboard";
import { ToVerify } from "@/components/ToVerify";
import { chatRecords } from "@/lib/chatEvidence";
import { useStageData } from "@/components/useStageData";
import { useBankSteps } from "@/components/useBankSteps";
import { useHomeBanks } from "@/components/HomeDashboard";
import { STATE_WORD, tone } from "@/components/ProcessByBank";
import type { StepState } from "@/lib/bankStages";

/**
 * Pipeline (was Today; renamed 2026-12-22) = a dashboard of the steps (owner, 2026-12-19: "it should be a dashboard of the most relevant metrics (of
 * the 7 big stages)"; docs/product/seven-stages.md). One card per stage, in order: its headline number, two more, and
 * the one next thing to do there. The lists themselves live in each stage (What you owe, Follow-ups due…).
 */
const DAY = 86_400_000;

export default function TodayPage() {
  const contacts = useStore((s) => s.contacts);
  const setupDone = useStore((s) => !!s.settings.onboarding?.doneAt);
  const { cards, now } = useStageData();
  // Each step's card shows where your banks stand in it (the same per-bank steps as each step's dashboard).
  const { rows } = useBankSteps(useHomeBanks());

  const week = useMemo(() => {
    const within = (iso?: string) => !!iso && now - Date.parse(iso) < 7 * DAY && Date.parse(iso) <= now;
    return {
      emailed: contacts.filter((c) => within(c.lastEmailedAt ?? c.sentAt)).length,
      replied: contacts.filter((c) => within(c.lastHeardAt ?? c.repliedAt)).length,
      chats: contacts.reduce((n, c) => n + chatRecords(c, now).filter((r) => (r.state === "confirmed" || r.state === "likely") && within(r.at)).length, 0),
    };
  }, [contacts, now]);

  const date = new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader icon={<LayoutGrid />} title="Pipeline" sub="How far each step has got, and the next thing to do in each" actions={<span className="text-[12.5px] text-muted">{date}</span>} />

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

      <ToVerify />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <StageTile key={c.stage} card={c} states={c.stage ? rows.map((r) => r.steps[c.stage - 1]?.state).filter(Boolean) : undefined} />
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

function StageTile({ card, states }: { card: StageCard; states?: StepState[] }) {
  // 0 = Overview (where every firm stands), 1–6 = the steps on the bar's Process menu.
  const stage = card.stage ? STAGES[card.stage - 1] : WHERE_FIRMS;
  const [head, ...rest] = card.stats;
  return (
    <section aria-labelledby={`stage-${card.stage}`} className="flex flex-col rounded-lg border border-line bg-panel p-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <div className="flex items-start gap-2.5">
        <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-brass-soft text-[12px] font-semibold text-brass-ink" aria-hidden="true">
          {card.stage || <stage.icon className="size-3.5" />}
        </span>
        <div className="min-w-0">
          <h2 id={`stage-${card.stage}`} className="text-[14px] leading-tight font-semibold">
            <Link href={stepHref(stage)} className="text-ink hover:text-brass-ink hover:underline">
              {stage.label}
            </Link>
          </h2>
          <p className="text-[12px] text-muted">{stage.job}</p>
        </div>
      </div>
      {states && states.length > 0 && <StepBar states={states} />}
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

/** Where your banks stand in this step: needs you / in progress / not started / past it, as one thin bar. */
function StepBar({ states }: { states: StepState[] }) {
  const order: StepState[] = ["now", "active", "todo", "done"];
  const n = (st: StepState) => states.filter((x) => x === st).length;
  const label = order.map((st) => `${n(st)} ${STATE_WORD[st].toLowerCase()}`).join(", ");
  return (
    <div className="mt-3">
      <div className="flex h-2 gap-[2px] overflow-hidden rounded-[2px]" role="img" aria-label={`Banks at this step: ${label}`} title={label}>
        {order
          .filter((st) => n(st))
          .map((st) => (
            <span key={st} className={cn("h-full", tone(st))} style={{ flex: n(st) }} />
          ))}
      </div>
      <div className="mt-1 text-[11.5px] text-muted">
        {n("now")} of {states.length} banks need you here · {n("done")} past it
      </div>
    </div>
  );
}

