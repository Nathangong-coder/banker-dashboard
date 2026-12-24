"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Star } from "lucide-react";
import { cn } from "@/lib/util";
import { healthColor } from "@/lib/bankHealth";
import type { Cycle, ProcessColumn } from "@/lib/processTracker";
import { toast } from "./ui";
import { moveToColumn, toggleStar, type BankView } from "./useBankViews";

/**
 * The Process board on a phone (owner, 2026-12-24: "process tracker + other natively horizontal things needs to be
 * re-designed to fit a mobile user"). The board is steps left to right with a lane per bank type, which a phone can
 * only show one column of. Here the steps go top to bottom instead: each step is a row you open, listing its banks
 * (color dot = how it's going, the star = your top 10) with a "Move to" picker in place of dragging. Tapping a bank
 * opens the same details as the board.
 */
export function ProcessPhone({ views, cols, cycle, sortIn, onDetail }: { views: BankView[]; cols: ProcessColumn[]; cycle: Cycle; sortIn: (list: BankView[]) => BankView[]; onDetail: (v: BankView) => void }) {
  const by = (id: string) => sortIn(views.filter((v) => v.column.id === id));
  // Open at first: every step with banks in it, except the first one (watching, usually long) and Closed.
  const [open, setOpen] = useState<Set<string>>(() => new Set(cols.filter((c, i) => i > 0 && c.id !== "closed" && views.some((v) => v.column.id === c.id)).map((c) => c.id)));
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const move = (v: BankView, to: string) => {
    const col = cols.find((c) => c.id === to);
    if (!col || col.id === v.column.id) return;
    moveToColumn(v.r.key, col.id, cycle);
    toast.ok(`${v.r.name} → ${col.label}.`);
  };

  return (
    <ol aria-label="Steps" className="grid gap-2">
      {cols.map((col, i) => {
        const list = by(col.id);
        const isOpen = open.has(col.id);
        return (
          <li key={col.id} className="overflow-hidden rounded-lg border border-line bg-panel">
            <button type="button" aria-expanded={isOpen} onClick={() => toggle(col.id)} className="flex min-h-12 w-full items-center gap-3 px-3 text-left">
              <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-navy text-[12px] font-semibold text-white" aria-hidden="true">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">{col.label}</span>
                {list.length > 0 && (
                  <span className="mt-1 flex h-1.5 max-w-40 overflow-hidden rounded-full" aria-hidden="true">
                    {list.map((v) => (
                      <span key={v.r.key} className="flex-1" style={{ background: healthColor(v.color).bg }} />
                    ))}
                  </span>
                )}
              </span>
              <span className="num text-[14px] text-muted">{list.length}</span>
              {isOpen ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
            </button>
            {isOpen && (
              <ul className="divide-y divide-line border-t border-line">
                {list.map((v) => {
                  const color = healthColor(v.color);
                  return (
                    <li key={v.r.key} className="flex items-center gap-2 py-1.5 pr-2 pl-1">
                      <button
                        type="button"
                        onClick={() => toggleStar(v.r.key, v.r.name)}
                        aria-pressed={v.starred}
                        aria-label={v.starred ? `Take ${v.r.name} off your top 10` : `Add ${v.r.name} to your top 10`}
                        className="grid size-10 shrink-0 place-items-center"
                      >
                        <Star className={cn("size-4", v.starred ? "fill-brass text-brass" : "text-line-2")} />
                      </button>
                      <button type="button" onClick={() => onDetail(v)} className="flex min-w-0 flex-1 items-center gap-2.5 py-1 text-left">
                        <span className="size-3 shrink-0 rounded-full border border-black/15" style={{ background: color.bg }} aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-[14.5px] font-medium text-ink">{v.r.name}</span>
                          <span className="block truncate text-[12.5px] text-muted">{v.health.why || v.r.tier}</span>
                        </span>
                      </button>
                      {/* A native picker (the phone's own wheel / sheet): reads "Move", lists the other steps. */}
                      <select
                        aria-label={`Move ${v.r.name} to another step`}
                        value=""
                        onChange={(e) => move(v, e.target.value)}
                        className="h-10 w-[4.75rem] shrink-0 rounded border border-line-2 bg-panel px-2 text-[13px] font-medium text-ink"
                      >
                        <option value="" disabled>
                          Move
                        </option>
                        {cols
                          .filter((c) => c.id !== v.column.id)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                      </select>
                    </li>
                  );
                })}
                {!list.length && <li className="px-4 py-4 text-[13px] text-muted">No banks at this step.</li>}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
