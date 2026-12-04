"use client";

import { X } from "lucide-react";
import { useStore } from "@/lib/store";
import { focusOn } from "@/lib/bankDesks";
import { Select } from "./ui";

const OFFICES: [string, string][] = [
  ["SF", "SF"],
  ["LA", "LA"],
  ["NY", "NY"],
  ["Texas", "Texas"],
  ["CHI", "Chicago"],
];

/**
 * Narrow every bank to one office and / or one team (owner, 2026-12-04: "if I say only SF / only Tech, only show banks
 * with SF spots and only the Tech metrics"). Saved in `coverage.deskFocus`, so the Process board and every bank page
 * read the same focus.
 */
export function DeskFocusPicker({ teams }: { teams: string[] }) {
  const focus = useStore((s) => s.coverage.deskFocus);
  const setCoverage = useStore((s) => s.setCoverage);
  const set = (patch: { offices?: string[]; teams?: string[] }) =>
    setCoverage((c) => {
      const next = { ...(c.deskFocus ?? {}), ...patch };
      return { ...c, deskFocus: focusOn(next) ? next : undefined };
    });
  const office = focus?.offices?.[0] ?? "";
  const team = focus?.teams?.[0] ?? "";
  const teamList = [...new Set([...teams, team].filter(Boolean))].sort();
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Focus">
      <Select className="h-8" value={office} onChange={(e) => set({ offices: e.target.value ? [e.target.value] : [] })} aria-label="Office">
        <option value="">All offices</option>
        {OFFICES.map(([id, label]) => (
          <option key={id} value={id}>
            Only {label}
          </option>
        ))}
      </Select>
      <Select className="h-8" value={team} onChange={(e) => set({ teams: e.target.value ? [e.target.value] : [] })} aria-label="Team">
        <option value="">All teams</option>
        {teamList.map((t) => (
          <option key={t} value={t}>
            Only {t}
          </option>
        ))}
      </Select>
      {focusOn(focus) && (
        <button type="button" className="inline-flex items-center gap-0.5 text-[12px] text-muted hover:text-ink" onClick={() => setCoverage((c) => ({ ...c, deskFocus: undefined }))}>
          <X className="size-3.5" aria-hidden="true" /> Clear
        </button>
      )}
    </div>
  );
}
