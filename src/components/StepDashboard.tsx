"use client";

import { ArrowRight, Star } from "lucide-react";
import Link from "./Link";
import { BANK_TYPE_SHORT } from "@/lib/bankTypes";
import type { StepState } from "@/lib/bankStages";
import { cn } from "@/lib/util";
import { ObjectHeader } from "./crm";
import { STAGES } from "./navData";
import { STATE_WORD, tone } from "./ProcessByBank";
import { useHomeBanks } from "./HomeDashboard";
import { useBankSteps, type BankStepsRow } from "./useBankSteps";
import { useStageData } from "./useStageData";
import { DeskSeats, TeamLegend } from "./TeamSeats";

/**
 * One step's dashboard (owner, 2026-12-22: "if you click on like step 1 vs step 2 vs step 6, it should bring you to an
 * overview of all the bank's progresses on that slide (if they've reached that step/how you can help on that step,
 * with banks that have already moved on from that step semi-hidden on the side)"). The step's own numbers (the same as
 * Pipeline's card), how many banks are at each state of this step, then the banks that need you here with what to do,
 * the ones in progress and not started, and, dimmed on the side, the banks already past it. Built from the same
 * per-bank steps as Process → Steps by bank (components/useBankSteps.ts).
 */
const ORDER: StepState[] = ["now", "active", "todo"];
const TITLE: Record<StepState, string> = { now: "Needs you", active: "In progress", todo: "Not started", done: "Past this step", na: "Not used at these firms" };

export function StepDashboard({ id }: { id: string }) {
  const n = STAGES.findIndex((x) => x.id === id) + 1;
  const stage = STAGES[n - 1];
  const banks = useHomeBanks();
  const { rows } = useBankSteps(banks);
  const { cards } = useStageData();
  const card = cards.find((c) => c.stage === n);
  if (!stage) return null;
  const at = (st: StepState) => rows.filter((r) => r.steps[n - 1]?.state === st);
  const counts = Object.fromEntries((["now", "active", "todo", "done", "na"] as StepState[]).map((st) => [st, at(st).length])) as Record<StepState, number>;
  const total = rows.length || 1;
  const tools = stage.pages.filter((p) => !p.href.startsWith("/steps/"));
  const side = [...at("done"), ...at("na")];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<stage.icon className="size-[18px]" />}
        title={`Step ${n} · ${stage.label}`}
        sub={stage.job}
        actions={
          card?.next ? (
            <Link href={card.next.href} className="inline-flex h-8 items-center gap-1.5 rounded bg-brass-strong px-3 text-[13px] font-medium text-white hover:bg-brass-hover">
              {card.next.text}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          ) : undefined
        }
      />

      {/* How this step is going: its numbers, then every bank's state at this step in one bar. */}
      <section aria-label={`How step ${n} is going`} className="rounded-lg border border-line bg-panel p-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          {card?.stats.map((st, i) => (
            <div key={st.label}>
              <div className={cn("num leading-none font-semibold", i === 0 ? "text-[28px]" : "text-[20px]", st.urgent && st.n > 0 ? "text-red" : "text-ink")}>{st.n}</div>
              <div className="mt-1 text-[12.5px] text-muted">{st.label}</div>
            </div>
          ))}
          <div className="min-w-[240px] flex-1">
            <div className="mb-1.5 text-[12.5px] text-muted">
              {rows.length} banks on your board · {counts.now} need you here
            </div>
            {n === 1 && <TeamLegend className="mb-2" teams={rows.flatMap((r) => r.v.desks.map((d) => d.team))} />}
            <div className="flex h-3 gap-[2px] overflow-hidden rounded-[3px]" role="img" aria-label={(["now", "active", "todo", "done"] as StepState[]).map((st) => `${counts[st]} ${STATE_WORD[st].toLowerCase()}`).join(", ")}>
              {(["now", "active", "todo", "done"] as StepState[])
                .filter((st) => counts[st])
                .map((st) => (
                  <span key={st} className={cn("h-full", tone(st))} style={{ flex: counts[st] / total }} title={`${counts[st]} ${STATE_WORD[st].toLowerCase()}`} />
                ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
              {(["now", "active", "todo", "done"] as StepState[]).map((st) => (
                <span key={st} className="flex items-center gap-1.5">
                  <span className={cn("size-2.5 rounded-[2px] border border-line-2", tone(st))} aria-hidden="true" />
                  {STATE_WORD[st]} <span className="num text-muted">{counts[st]}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3 md:hidden">
          {tools.map((p) => (
            <Link key={p.href} href={p.href} className="inline-flex h-8 items-center gap-1.5 rounded border border-line-2 px-2.5 text-[12.5px] text-ink hover:bg-hover">
              <p.icon className="size-3.5 text-muted" aria-hidden="true" />
              {p.label}
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {ORDER.map((st) => {
            const list = at(st);
            if (!list.length && st !== "now") return null;
            return (
              <section key={st} aria-label={TITLE[st]} className="overflow-hidden rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
                <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
                  <span className={cn("size-2.5 rounded-[2px] border border-line-2", tone(st))} aria-hidden="true" />
                  <h2 className="text-[14px] font-semibold text-ink">{TITLE[st]}</h2>
                  <span className="num text-[12.5px] text-muted">{list.length}</span>
                </header>
                {list.length ? (
                  <ul className="divide-y divide-line">
                    {list.map((r) => (
                      <BankRow key={r.v.r.key} r={r} n={n} full={st === "now"} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-5 text-[13px] text-ink-2">No bank needs you at this step right now.</p>
                )}
              </section>
            );
          })}
        </div>

        <aside aria-label="Already past this step" className="rounded-lg border border-line bg-subtle">
          <header className="border-b border-line px-3 py-2.5">
            <h2 className="text-[13px] font-semibold text-ink-2">Past this step</h2>
            <p className="text-[12px] text-muted">{side.length ? `${counts.done} done${counts.na ? ` · ${counts.na} don't use it` : ""}` : "None yet"}</p>
          </header>
          <ul className="max-h-[60vh] overflow-y-auto py-1 opacity-75">
            {side.map((r) => (
              <li key={r.v.r.key}>
                <Link href={`/bank?key=${encodeURIComponent(r.v.r.key)}`} className="flex items-baseline justify-between gap-2 px-3 py-1.5 text-[12.5px] hover:bg-hover">
                  <span className="truncate text-ink-2">{r.v.r.name}</span>
                  <span className="shrink-0 truncate text-[11.5px] text-muted">{r.steps[n - 1].headline}</span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

/** A bank at this step: name, its headline here, how far it is overall (six dots), and, when it needs you, what to do. */
function BankRow({ r, n, full }: { r: BankStepsRow; n: number; full: boolean }) {
  const step = r.steps[n - 1];
  return (
    <li className="px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={`/bank?key=${encodeURIComponent(r.v.r.key)}`} className="text-[13px] font-semibold text-ink hover:underline">
          {r.v.r.name}
        </Link>
        {r.v.starred && <Star className="size-3 fill-brass text-brass" aria-label="Top 10" />}
        <span className="text-[11.5px] text-muted">{BANK_TYPE_SHORT[r.type]}</span>
        {n === 1 && r.v.tally.desks.length ? (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <DeskSeats tally={r.v.tally} />
            <span className="text-[12px] text-muted">{r.v.tally.emailed} emailed</span>
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{step.headline}</span>
        )}
        <ol className="flex gap-1" aria-label="All steps at this bank">
          {r.steps.map((s) => (
            <li key={s.stage} title={`Step ${s.stage} · ${s.label}: ${STATE_WORD[s.state]}`} className={cn("size-2.5 rounded-full border border-line-2", tone(s.state), s.stage === n && "ring-2 ring-brass-strong ring-offset-1 ring-offset-panel")}>
              <span className="sr-only">
                Step {s.stage}: {STATE_WORD[s.state]}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {full && step.items.length > 0 && (
        <ul className="mt-1.5 grid gap-0.5 pl-0.5">
          {step.items.slice(0, 4).map((it) => (
            <li key={it.key} className="flex items-center gap-2 text-[12.5px]">
              <span className={cn("size-1.5 shrink-0 rounded-full", it.urgent ? "bg-amber" : "bg-line-2")} aria-hidden="true" />
              <Link href={it.href} className="min-w-0 truncate text-ink hover:text-brass-ink hover:underline">
                {it.text}
              </Link>
            </li>
          ))}
          {step.items.length > 4 && <li className="pl-3.5 text-[12px] text-muted">+{step.items.length - 4} more on the bank page</li>}
        </ul>
      )}
    </li>
  );
}
