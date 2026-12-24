"use client";

import { useState } from "react";
import Link from "@/components/Link";
import type { BankType } from "@/lib/bankTypes";
import { BANK_TYPES } from "@/lib/bankTypes";
import { groupRate, rangeText } from "@/lib/reapproach";
import { bestSoFar, DAY_NAMES, hourLabel, MIN_ANSWERS, MIN_PER_SLOT, MIN_TO_LEARN, type Cell, type TimingGroup } from "@/lib/sendTiming";
import { useStore } from "@/lib/store";
import type { TouchIndex } from "@/lib/timingRun";
import { cn } from "@/lib/util";
import { Select, Switch } from "./ui";

/** What each weekday and hour got so far, by kind of bank, and the switches for how follow-up times are picked. */
export function ReapproachTimes({ index }: { index: TouchIndex }) {
  const timing = useStore((s) => s.settings.timing);
  const setSettings = useStore((s) => s.setSettings);
  const set = (patch: NonNullable<typeof timing>) => setSettings((x) => ({ ...x, timing: { ...x.timing, ...patch } }));
  const types = BANK_TYPES.filter((t) => index.timing.byType.has(t));
  const [type, setType] = useState<BankType | "all">("all");
  const g: TimingGroup | undefined = type === "all" ? index.timing.all : index.timing.byType.get(type);
  const best = bestSoFar(g);
  const said = [best.day !== undefined && DAY_NAMES[best.day], best.hour !== undefined && hourLabel(best.hour)].filter(Boolean).join(", ");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
          <Select value={type} onChange={(e) => setType(e.target.value as BankType | "all")} aria-label="Kind of bank" className="w-auto">
            <option value="all">All banks</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <span className="num text-[12px] text-muted">
            {g?.sent ?? 0} cold emails · {g?.replied ?? 0} answered{g?.sent ? ` (${groupRate(g)})` : ""}
          </span>
          <span className="text-[13px] text-ink-2 sm:ml-auto">
            {said ? (
              <>
                Best so far: <b className="font-semibold text-ink">{said}</b>
              </>
            ) : (
              (g?.sent ?? 0) < MIN_TO_LEARN ? `Too few to say: needs ${MIN_TO_LEARN} emails` : `No best time yet: needs ${MIN_PER_SLOT}+ emails and ${MIN_ANSWERS}+ answers at one time`
            )}
          </span>
        </header>
        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-2 md:divide-x md:divide-line">
          <Table title="Day" cells={g?.day ?? []} label={(i) => DAY_NAMES[i]} best={best.day} />
          <Table title="Time there" cells={g?.hour ?? []} label={hourLabel} best={best.hour} />
        </div>
        <p className="border-t border-line px-4 py-2 text-[12px] text-muted">
          First emails and follow-ups together, emails from the last 3 days left out. The range is where the true rate likely is: while two ranges overlap, the difference can still be chance.
        </p>
      </section>
      <section className="self-start rounded-lg border border-line bg-panel px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
        <h2 className="text-[14px] font-semibold text-ink">How follow-up times are picked</h2>
        <Switch
          checked={!timing?.off}
          onChange={(v) => set({ off: !v })}
          label="Suggest a time for each follow-up"
          hint="Most go at the best time so far for that kind of bank, about 3 in 10 test another. Never the time that person ignored. Holidays are skipped. Off: a random time in your send window."
        />
        <Switch
          checked={!!timing?.wide}
          disabled={!!timing?.off}
          onChange={(v) => set({ wide: v })}
          label="Also test Mondays, Fridays and 1–3 PM"
          hint="Off: only the days and hours of your send window."
        />
        <Link href="/settings?tab=email&sub=sending" className="mt-1 inline-block text-[12.5px] font-medium text-brass-ink hover:underline">
          Change your send window
        </Link>
      </section>
    </div>
  );
}

function Table({ title, cells, label, best }: { title: string; cells: Cell[]; label: (i: number) => string; best?: number }) {
  const rows = cells.map((c, i) => ({ c, i })).filter((x) => x.c.sent > 0);
  return (
    <table className="w-full self-start text-[13px]">
      <thead className="bg-subtle text-[12px] text-muted">
        <tr className="border-b border-line">
          <th className="px-4 py-1.5 text-left font-semibold">{title}</th>
          <th className="px-2 py-1.5 text-right max-sm:px-1.5 font-semibold">Sent</th>
          <th className="px-2 py-1.5 text-right max-sm:px-1.5 font-semibold">Opened</th>
          <th className="px-2 py-1.5 text-right max-sm:px-1.5 font-semibold">Answered</th>
          <th className="py-1.5 pr-4 pl-2 text-right font-semibold">Range</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.length === 0 && (
          <tr>
            <td colSpan={5} className="px-4 py-3 text-muted">
              Nothing sent yet.
            </td>
          </tr>
        )}
        {rows.map(({ c, i }) => (
          <tr key={i} className={cn("h-9", c.sent < MIN_PER_SLOT && "text-muted")}>
            <td className={cn("px-4 whitespace-nowrap", i === best && "font-semibold text-ink")}>
              {label(i)}
              {i === best && <span className="ml-1.5 text-[12px] font-normal text-green">best so far</span>}
            </td>
            <td className="num px-2 text-right max-sm:px-1.5">{c.sent}</td>
            <td className="num px-2 text-right max-sm:px-1.5">{c.tracked ? `${Math.round((c.opened / c.tracked) * 100)}%` : "—"}</td>
            <td className="num px-2 text-right max-sm:px-1.5">{groupRate(c)}</td>
            <td className="num py-1 pr-4 pl-2 text-right text-[12px] whitespace-nowrap text-muted">{rangeText(c.replied, c.sent)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
