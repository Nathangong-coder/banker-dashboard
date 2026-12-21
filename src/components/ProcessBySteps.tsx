"use client";

import { Fragment, useMemo } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "./Link";
import { useStore } from "@/lib/store";
import { useTaste } from "@/lib/tasteActions";
import { pendingSend } from "@/lib/followups";
import type { TodoItem } from "@/lib/todoList";
import { cn } from "@/lib/util";
import { STAGES, type NavPage } from "./navData";
import { useStageData } from "./useStageData";

/**
 * Process → By step (owner, 2026-12-21: "make it as a tab under 'process' where you can see like 7 columns each as a
 * step (sort of what you've done with more - it looks really good and i want to just replicate that)"). The 7 stages
 * left to right, each a column in the More menu's style: the stage's job, its numbers (the same as Today's cards,
 * lib/stageDashboard.ts), the next thing to do, its tools as icon rows with a line each, then the first few people or
 * firms waiting in it.
 */

interface Row {
  key: string;
  text: string;
  sub?: string;
  href: string;
  urgent?: boolean;
}

const KINDS: Partial<Record<number, TodoItem["kind"][]>> = { 3: ["reply", "thank", "check_in", "quiet"], 4: ["follow_up"], 5: ["chat", "reminder", "referral"] };
const md = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "numeric", day: "numeric" });
const SHOW = 4;

export function ProcessBySteps() {
  const { cards, items, now } = useStageData();
  const contacts = useStore((s) => s.contacts);
  const jobs = useStore((s) => s.apply.jobs);
  const opened = useStore((s) => s.coverage.opened);
  const taste = useTaste();

  const lists = useMemo(() => {
    const out: Record<number, Row[]> = {};
    out[1] = (taste?.firms ?? []).map((f) => ({
      key: f.key,
      text: f.name,
      sub: opened?.[f.key] ? `Opened ${md(Date.parse(`${opened[f.key].at}T12:00:00`))}` : "Not open yet",
      href: `/bank?key=${encodeURIComponent(f.key)}`,
      urgent: !!opened?.[f.key],
    }));
    out[2] = contacts
      .filter((c) => c.status === "new" && c.email && !pendingSend(c, now))
      .map((c) => ({ key: c.id, text: c.name, sub: `${c.bank}${c.draft ? " · drafted" : ""}`, href: `/person?id=${encodeURIComponent(c.id)}` }));
    for (const [stage, kinds] of Object.entries(KINDS))
      out[Number(stage)] = items
        .filter((i) => kinds!.includes(i.kind) && (i.kind !== "follow_up" || Date.parse(i.due) <= now || i.soon))
        .map((i) => ({ key: i.key, text: i.title, sub: i.why, href: i.c ? `/person?id=${encodeURIComponent(i.c.id)}` : "/owed", urgent: !i.soon && Date.parse(i.due) <= now }));
    out[6] = jobs
      .filter((j) => (j.status === "saved" || j.status === "applying") && !j.addedBy)
      .sort((a, b) => (a.deadline ?? "9").localeCompare(b.deadline ?? "9"))
      .map((j) => ({
        key: j.id,
        text: j.company,
        sub: [j.role, j.deadline && `due ${md(Date.parse(j.deadline))}`].filter(Boolean).join(" · "),
        href: "/applications",
        urgent: !!j.deadline && Date.parse(j.deadline) - now < 7 * 86_400_000,
      }));
    out[7] = contacts
      .filter((c) => c.call && Date.parse(c.call.at) >= now)
      .sort((a, b) => Date.parse(a.call!.at) - Date.parse(b.call!.at))
      .map((c) => ({
        key: c.id,
        text: c.name,
        sub: `${c.bank} · ${new Date(c.call!.at).toLocaleDateString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}`,
        href: `/prep?id=${encodeURIComponent(c.id)}`,
      }));
    return out;
  }, [taste, opened, contacts, items, jobs, now]);

  return (
    <div className="relative -mx-1 overflow-x-auto px-1 pb-2" style={{ scrollSnapType: "x proximity" }}>
      <ol className="flex min-w-max items-stretch">
        {STAGES.map((stage, i) => {
          const card = cards[i];
          const [head, ...rest] = card.stats;
          const list = lists[stage.stage!] ?? [];
          return (
            <Fragment key={stage.label}>
              <li className="flex w-[212px] flex-col rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]" style={{ scrollSnapAlign: "start" }} aria-labelledby={`step-${stage.stage}`}>
                <header className="border-b border-line px-3 pt-3 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="num grid size-5 shrink-0 place-items-center rounded-full bg-navy text-[11px] font-medium text-white" aria-hidden="true">
                      {stage.stage}
                    </span>
                    <h2 id={`step-${stage.stage}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">
                      {stage.label}
                    </h2>
                  </div>
                  <p className="mt-0.5 pl-7 text-[12px] leading-snug text-muted">{stage.job}</p>
                  <div className="mt-2.5 flex items-baseline gap-2 pl-7">
                    <span className={cn("num text-[22px] leading-none font-semibold", head.urgent && head.n > 0 ? "text-red" : "text-ink")}>{head.n}</span>
                    <span className="text-[12.5px] text-ink-2">{head.label}</span>
                  </div>
                  <dl className="mt-1.5 grid gap-0.5 pl-7 text-[12px]">
                    {rest.map((s) => (
                      <div key={s.label} className="flex items-baseline justify-between gap-2">
                        <dt className="text-muted">{s.label}</dt>
                        <dd className={cn("num font-semibold", s.urgent && s.n > 0 ? "text-red" : "text-ink")}>{s.n}</dd>
                      </div>
                    ))}
                  </dl>
                </header>
                {card.next && (
                  <Link href={card.next.href} className="group flex items-start gap-1.5 border-b border-line bg-brass-soft/50 px-3 py-2 text-[12.5px] text-ink">
                    <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-brass-ink" aria-hidden="true" />
                    <span className="group-hover:underline">{card.next.text}</span>
                  </Link>
                )}
                <div className="p-1.5">
                  {stage.pages.map((p) => (
                    <Tool key={p.href} p={p} />
                  ))}
                </div>
                <div className="mt-auto border-t border-line px-3 pt-2 pb-2.5">
                  <div className="mb-1 text-[11.5px] text-muted">{list.length ? `Waiting here (${list.length})` : "Nothing waiting here"}</div>
                  <ul className="grid gap-1">
                    {list.slice(0, SHOW).map((r) => (
                      <li key={r.key}>
                        <Link href={r.href} className="block rounded px-1.5 py-1 hover:bg-hover">
                          <span className="flex items-center gap-1.5 text-[12.5px] text-ink">
                            <span className={cn("size-1.5 shrink-0 rounded-full", r.urgent ? "bg-amber" : "bg-line-2")} aria-hidden="true" />
                            <span className="truncate">{r.text}</span>
                          </span>
                          {r.sub && <span className="block truncate pl-3 text-[11.5px] text-muted">{r.sub}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {list.length > SHOW && (
                    <Link href={stage.pages[0].href} className="mt-1 block px-1.5 text-[12px] font-medium text-brass-ink hover:underline">
                      +{list.length - SHOW} more
                    </Link>
                  )}
                </div>
              </li>
              {i < STAGES.length - 1 && (
                <li className="flex w-3.5 shrink-0 items-start justify-center pt-4 text-line-2" aria-hidden="true">
                  <ChevronRight className="size-3.5" />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}

/** A stage's tool, drawn like a row of the More menu: icon tile, name, one line. */
function Tool({ p }: { p: NavPage }) {
  return (
    <Link href={p.href} className="flex items-start gap-2.5 rounded-md px-1.5 py-1.5 hover:bg-hover">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-hover text-muted" aria-hidden="true">
        <p.icon className="size-3.5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold text-ink">{p.label}</span>
        {p.hint && <span className="block text-[11.5px] leading-snug text-muted">{p.hint}</span>}
      </span>
    </Link>
  );
}
