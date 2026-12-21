"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, Star } from "lucide-react";
import Link from "./Link";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { healthColor } from "@/lib/bankHealth";
import { BANK_TYPE_SHORT, bankTypeOf } from "@/lib/bankTypes";
import { bankActivity, bankStages, focusStep, nextAction, type BankStep, type StepState } from "@/lib/bankStages";
import type { TodoItem } from "@/lib/todoList";
import { columnsOf } from "@/lib/processTracker";
import { cn } from "@/lib/util";
import { Button, Card } from "./ui";
import { PATH_FIRST, PATH_LAST, PATH_MID } from "./crm";
import type { BankView } from "./useBankViews";
import { useStageData } from "./useStageData";

/**
 * Process → By bank (owner, 2026-12-21; 6 steps in the bar's order since the same day: "all the 7-step process is integrated together, per bank. that's what
 * salesforce/hubspot do in their classic view"; reference: a deal record with a 7-step stepper, the current step's
 * checklist in the middle and next action + activity on the right). One row per bank with its steps as a compact
 * stepper; opening a bank shows the record layout. The steps adjust to the kind of firm (lib/bankStages.ts).
 */

const STATE_WORD: Record<StepState, string> = { done: "Done", now: "Needs you", active: "In progress", todo: "Not started", na: "Not used here" };

/** Colors per state: done = accent-soft with a check, needs you = amber, in progress = blue, not started = neutral. */
const tone = (s: StepState, picked?: boolean) =>
  cn(
    s === "done" && "bg-brass-soft text-brass-ink",
    s === "now" && "bg-amber-soft text-amber font-semibold",
    s === "active" && "bg-blue-soft text-blue",
    s === "todo" && "bg-hover text-ink-2",
    s === "na" && "bg-subtle text-muted",
    picked && "bg-brass-strong text-white font-semibold",
  );

export function ProcessByBank({ views }: { views: BankView[] }) {
  const coverage = useStore((s) => s.coverage);
  const { items, now } = useStageData();
  const [open, setOpen] = useState<string | null>(null);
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

  if (!rows.length) return <Card className="px-4 py-8 text-center text-[13px] text-muted">No banks match these filters.</Card>;
  const needing = rows.filter((r) => r.needs).length;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 text-[12px] text-muted">
        <span>
          {rows.length} banks · {needing} need you
        </span>
        <span className="flex flex-wrap items-center gap-3">
          {(["now", "active", "done", "todo"] as StepState[]).map((s) => (
            <span key={s} className="flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-[2px] border border-line-2", tone(s))} aria-hidden="true" />
              {STATE_WORD[s]}
            </span>
          ))}
        </span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map(({ v, type, steps }) => {
          const isOpen = open === v.r.key;
          const next = nextAction(steps);
          const hc = healthColor(v.color);
          return (
            <li key={v.r.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : v.r.key)}
                className={cn("grid w-full grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-4 py-2.5 text-left hover:bg-subtle lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,240px)_16px]", isOpen && "bg-subtle")}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-3 shrink-0 rounded-[3px] border border-line-2" style={{ background: hc.bg }} title={v.health.why} aria-hidden="true" />
                  <span className="truncate text-[13px] font-semibold text-ink">{v.r.name}</span>
                  {v.starred && <Star className="size-3 shrink-0 fill-brass text-brass" aria-label="Top 10" />}
                  <span className="shrink-0 text-[11px] text-muted">{BANK_TYPE_SHORT[type]}</span>
                </span>
                <MiniSteps steps={steps} />
                <span className="hidden min-w-0 truncate text-[12px] text-ink-2 lg:block">{next ? next.text : <span className="text-muted">Nothing needs you</span>}</span>
                <ChevronDown className={cn("hidden size-4 text-muted transition-transform lg:block", isOpen && "rotate-180")} aria-hidden="true" />
              </button>
              {isOpen && <BankRecord v={v} steps={steps} typeLabel={type} now={now} />}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The steps in a row, one small segment each: number (label on wide screens) and how many things need you. */
function MiniSteps({ steps }: { steps: BankStep[] }) {
  return (
    <ol className="flex min-w-0 gap-[2px]" aria-label="Steps">
      {steps.map((s) => (
        <li
          key={s.stage}
          title={`Step ${s.stage} · ${s.label}: ${STATE_WORD[s.state]} · ${s.headline}`}
          className={cn("flex h-6 min-w-0 flex-1 items-center justify-center gap-1 rounded-[3px] px-1 text-[11px]", tone(s.state), s.state === "na" && "border border-dashed border-line-2")}
        >
          {s.state === "done" ? <Check className="size-3 shrink-0" aria-hidden="true" /> : <span className="num">{s.stage}</span>}
          <span className="hidden truncate xl:inline">{s.short}</span>
          {s.state === "now" && s.items.length > 0 && <span className="num rounded bg-amber px-1 text-[10px] leading-4 text-white">{s.items.length}</span>}
          <span className="sr-only">{STATE_WORD[s.state]}</span>
        </li>
      ))}
    </ol>
  );
}

/** One bank opened: the stepper, the picked step's checklist, and next action + activity on the right. */
function BankRecord({ v, steps, typeLabel, now }: { v: BankView; steps: BankStep[]; typeLabel: string; now: number }) {
  const coverage = useStore((s) => s.coverage);
  const [picked, setPicked] = useState(() => focusStep(steps));
  const step = steps[picked - 1];
  const next = nextAction(steps);
  const activity = useMemo(() => bankActivity(v.r.allContacts, now), [v.r.allContacts, now]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line bg-subtle px-4 pt-3 pb-4">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <Link href={`/bank?key=${encodeURIComponent(v.r.key)}`} className="text-[15px] font-semibold text-ink hover:underline">
          {v.r.name}
        </Link>
        <span className="text-[12px] text-muted">
          · {typeLabel}
          {v.r.tier && v.r.tier !== typeLabel ? ` · ${v.r.tier}` : ""} · Process step: {columnsOf(coverage).find((c) => c.id === v.column.id)?.label ?? v.column.id}
        </span>
      </div>
      <div className="relative overflow-x-auto">
        <ol className="flex min-w-[600px]" aria-label="Steps at this bank">
          {steps.map((s, i) => (
            <li key={s.stage} className={cn("flex min-w-0 flex-1", i > 0 && "-ml-1")}>
              <button
                type="button"
                onClick={() => setPicked(s.stage)}
                aria-current={s.stage === picked ? "step" : undefined}
                title={`${s.note} · ${STATE_WORD[s.state]}`}
                className={cn(
                  "flex h-9 w-full items-center justify-center gap-1 px-5 text-[12px] whitespace-nowrap hover:brightness-95",
                  i === 0 ? PATH_FIRST : i === steps.length - 1 ? PATH_LAST : PATH_MID,
                  tone(s.state, s.stage === picked),
                )}
              >
                {s.state === "done" && s.stage !== picked ? <Check className="size-3.5 shrink-0" aria-hidden="true" /> : <span className="num">{s.stage}</span>}
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section className="flex min-w-0 flex-col rounded-lg border border-line bg-panel" aria-label={`Step ${step.stage}: ${step.label}`}>
          <header className="border-b border-line px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[14px] font-semibold text-ink">
                Step {step.stage} · {step.label}
              </h3>
              <span className={cn("rounded px-1.5 text-[11px] leading-5", tone(step.state))}>{STATE_WORD[step.state]}</span>
            </div>
            <p className="text-[12px] text-muted">{step.note}</p>
          </header>
          <div className="flex-1 px-4 py-3">
            <p className="text-[13px] text-ink-2">{step.headline}</p>
            {step.items.length > 0 && (
              <ul className="mt-2 divide-y divide-line">
                {step.items.map((it) => (
                  <li key={it.key} className="flex items-center gap-2 py-1.5 text-[13px]">
                    <span className={cn("size-1.5 shrink-0 rounded-full", it.urgent ? "bg-amber" : "bg-line-2")} aria-hidden="true" />
                    <Link href={it.href} className="min-w-0 flex-1 truncate text-ink hover:text-brass-ink hover:underline">
                      {it.text}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
            <Button size="sm" variant="ghost" icon={<ArrowLeft />} disabled={picked === 1} onClick={() => setPicked(picked - 1)}>
              Back
            </Button>
            <Button size="sm" variant="ghost" disabled={picked === steps.length} onClick={() => setPicked(picked + 1)}>
              Next step <ArrowRight className="size-3.5" />
            </Button>
            <Link href={step.href} className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-medium text-brass-ink hover:underline">
              Open {step.label} <ChevronRight className="size-3.5" aria-hidden="true" />
            </Link>
          </footer>
        </section>
        <aside className="grid content-start gap-3">
          <section className="rounded-lg border border-line bg-panel px-3 py-2.5">
            <h3 className="text-[12px] text-muted">Next action</h3>
            {next ? (
              <Link href={next.href} className="mt-0.5 block text-[13px] font-semibold text-ink hover:underline">
                {next.text}
                <span className="block text-[11.5px] font-normal text-muted">
                  Step {next.stage} · {steps[next.stage - 1].label}
                </span>
              </Link>
            ) : (
              <p className="mt-0.5 text-[13px] text-ink-2">Nothing needs you here.</p>
            )}
          </section>
          <section className="rounded-lg border border-line bg-panel px-3 py-2.5">
            <h3 className="text-[12px] text-muted">Activity</h3>
            {activity.length ? (
              <ul className="mt-1 grid gap-1">
                {activity.map((a) => (
                  <li key={`${a.text}${a.at}`} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="min-w-0 truncate text-ink-2">{a.text}</span>
                    <span className="num shrink-0 text-[11.5px] text-muted">{ago(Date.parse(a.at), now)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-[12.5px] text-muted">Nothing yet.</p>
            )}
          </section>
          <Link href={`/bank?key=${encodeURIComponent(v.r.key)}`} className="text-[12.5px] font-medium text-brass-ink hover:underline">
            Open the bank page
          </Link>
        </aside>
      </div>
    </div>
  );
}

const ago = (t: number, now: number) => {
  const d = Math.round((now - t) / 86_400_000);
  if (d < 0) return d === -1 ? "tomorrow" : `in ${-d}d`;
  return d === 0 ? "today" : `${d}d`;
};
