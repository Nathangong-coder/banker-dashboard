"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Star } from "lucide-react";
import { useTaste } from "@/lib/tasteActions";
import { inTaste } from "@/lib/taste";
import Link from "@/components/Link";
import { Empty } from "@/components/ui";
import { PersonLinks } from "@/components/PersonLinks";
import { bankKey, useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { nextAction } from "@/lib/followups";
import type { ColdPerson } from "@/lib/followupsOverview";
import { coldSections, type ColdGroup, type ColdSectionId } from "@/lib/coldSections";
import { EditContactButton } from "@/components/EditContact";
import { useBankViews } from "@/components/useBankViews";
import { inProcess } from "@/lib/bankTypes";

/**
 * Cold outreach by firm and office, in sections (owner, 2026-12-15: "separate firms / individual teams by sections —
 * first have sections like chatting, gone cold, 20+ cold emails"; lib/coldSections.ts). Each row = a firm's office:
 * emailed / waiting / replied / follow-ups due; open it for each person's latest email. "N due" opens the queue below
 * filtered to that firm.
 */
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const TONE: Record<ColdPerson["tone"], string> = { waiting: "text-ink-2", replied: "text-green", scheduled: "text-blue", done: "text-muted" };
const DOT: Record<ColdSectionId, string> = { talking: "bg-green", waiting: "bg-blue", noReplies: "bg-amber", quiet: "bg-line-2", process: "bg-brass-strong" };
const COLS = "sm:grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_4.5rem_5rem_4.5rem]";

export function ColdOverview({ onDue }: { onDue?: (bankKey: string) => void }) {
  const contacts = useStore((s) => s.contacts);
  const followUp = useStore((s) => s.settings.followUp);
  const banks = useStore((s) => s.banks);
  const [now] = useState(() => Date.now());
  const taste = useTaste();
  // Banks past the application (first round → offer) or closed on the Process tracker: no cold outreach there.
  const { views } = useBankViews(false);
  const running = useMemo(() => new Set(views.filter((v) => inProcess(v.column.id)).map((v) => v.r.key)), [views]);
  const sections = useMemo(
    () =>
      coldSections(contacts, now, {
        taste,
        inProcess: (k) => running.has(k),
        isDue: (c) => {
          const a = nextAction(c, followUp, banks[bankKey(c.bank, c.region)]);
          return a.kind === "follow_up" && a.isDue && !a.unknownDate;
        },
      }),
    [contacts, now, taste, followUp, banks, running],
  );
  // Someone at the bank (any office) answered: it isn't a silent bank, so there's nothing to re-approach.
  const answered = useMemo(() => new Set(sections.flatMap((s) => s.groups.filter((g) => g.replied || g.talking).map((g) => g.bankKey))), [sections]);
  // Gone quiet starts folded: nothing to send there, only people to find.
  const [closed, setClosed] = useState<Set<string>>(() => new Set(["quiet", "process"]));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const flip = (set: Set<string>, k: string) => {
    const n = new Set(set);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  };

  if (!sections.length) return <Empty title="Nobody emailed yet">Firms show up here once you&apos;ve emailed someone there.</Empty>;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <div className={cn("hidden items-center gap-3 border-b border-line bg-subtle px-4 py-1.5 text-[12px] font-semibold text-muted sm:grid", COLS)}>
        <span>Firm · office</span>
        <span className="text-right">Emailed</span>
        <span className="text-right">Waiting</span>
        <span className="text-right">Replied</span>
        <span className="text-right">Due now</span>
        <span className="text-right">Last</span>
      </div>
      {sections.map((s) => {
        const folded = closed.has(s.id);
        const due = s.groups.reduce((n, g) => n + g.due, 0);
        return (
          <section key={s.id} className="border-b border-line last:border-b-0">
            <button type="button" onClick={() => setClosed(flip(closed, s.id))} aria-expanded={!folded} className="flex w-full flex-wrap items-baseline gap-x-2 bg-panel px-4 pt-3 pb-2 text-left hover:bg-subtle">
              {folded ? <ChevronRight className="size-4 self-center text-muted" /> : <ChevronDown className="size-4 self-center text-muted" />}
              <span className={cn("size-2 self-center rounded-full", DOT[s.id])} aria-hidden="true" />
              <h3 className="text-[14px] font-semibold text-ink">{s.title}</h3>
              <span className="num text-[12px] text-muted">
                {s.groups.length} {s.groups.length === 1 ? "office" : "offices"}
                {due > 0 && <span className="text-red"> · {due} follow-up{due === 1 ? "" : "s"} due</span>}
              </span>
              <span className="basis-full pl-10 text-[12px] text-muted sm:ml-auto sm:basis-auto sm:pl-0">{s.hint}</span>
            </button>
            {!folded && (
              <ul className="divide-y divide-line border-t border-line">
                {s.groups.map((g) => (
                  <GroupRow key={g.key} g={g} silent={!answered.has(g.bankKey) && s.id !== "process"} top={inTaste(taste, g.bankKey)} open={open.has(g.key)} onToggle={() => setOpen(flip(open, g.key))} onDue={onDue} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function GroupRow({ g, silent, top, open, onToggle, onDue }: { g: ColdGroup; silent: boolean; top: boolean; open: boolean; onToggle: () => void; onDue?: (bankKey: string) => void }) {
  const place = [g.office || "office unknown", g.teams.join(", ")].filter(Boolean).join(" · ");
  return (
    <li>
      <div className={cn("grid min-h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 text-[13px] hover:bg-subtle", COLS)}>
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 py-1.5 text-left">
          {open ? <ChevronDown className="size-4 shrink-0 text-muted" /> : <ChevronRight className="size-4 shrink-0 text-muted" />}
          <span className="truncate font-semibold text-ink">{g.bank}</span>
          {top && <Star className="size-3 shrink-0 fill-amber text-amber" aria-label="One of your top 10" />}
          <span className="truncate text-[12px] text-muted">{place}</span>
        </button>
        <span className="num hidden text-right sm:block">{g.emailed}</span>
        <span className="num hidden text-right text-ink-2 sm:block">{g.waiting || <span className="text-line-2">0</span>}</span>
        <span className="num hidden text-right sm:block">{g.replied ? <span className="text-green">{g.replied}</span> : <span className="text-line-2">0</span>}</span>
        <span className="num text-right">
          {g.due ? (
            <button type="button" onClick={() => onDue?.(g.bankKey)} className="font-medium text-red hover:underline" title={`Show ${g.bank}'s follow-ups due in the queue below`}>
              {g.due} due
            </button>
          ) : (
            <span className="hidden text-line-2 sm:inline">0</span>
          )}
        </span>
        <span className="num hidden text-right text-[12px] text-muted sm:block">{g.lastAt ? md(g.lastAt) : ""}</span>
      </div>
      {open && (
        <div className="border-t border-line bg-subtle/60 px-10 pt-1.5 pb-2.5">
          <ul>
            {g.people.map((p) => (
              <li key={p.c.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1 text-[13px]">
                <span className="inline-flex min-w-[150px] items-center gap-0.5">
                  <Link href={`/person?id=${encodeURIComponent(p.c.id)}`} className="font-medium text-ink hover:text-brass-ink hover:underline">
                    {p.c.name}
                  </Link>
                  <EditContactButton id={p.c.id} name={p.c.name} />
                </span>
                <span className="min-w-[100px] text-[12px] text-muted">{p.c.position || ""}</span>
                <span className={cn("min-w-[150px] text-[12px]", TONE[p.tone])}>{p.state}</span>
                <PersonLinks c={p.c} />
              </li>
            ))}
          </ul>
          <span className="mt-1 flex flex-wrap gap-x-4 text-[12px] font-medium text-brass-ink">
            <Link href={`/bank?key=${encodeURIComponent(g.bankKey)}#desks`} className="hover:underline">
              Open {g.bank}
            </Link>
            {silent && (
              <Link href={`/reapproach?bank=${encodeURIComponent(g.bankKey)}`} className="hover:underline">
                What to change here
              </Link>
            )}
          </span>
        </div>
      )}
    </li>
  );
}
