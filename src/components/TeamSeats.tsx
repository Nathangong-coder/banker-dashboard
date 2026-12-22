"use client";

import { cn } from "@/lib/util";
import type { BankTally } from "@/lib/bankDesks";

/**
 * Teams at a glance (owner, 2026-12-22: "the specific teams people are recruiting for needs to be more seamless /
 * apparent … perhaps color-coding for groups … i hate like 'missing one in texas'"). Every team has one color
 * (--chart-*), used wherever a team shows: a dot next to the name, and seats on the step dashboards, where each desk is
 * its office code and a dot per seat (filled = someone emailed or talking there, hollow = open). No sentences.
 */
const ORDER = ["Tech", "Generalist", "Healthcare", "Energy", "FIG", "Consumer", "Industrials", "TMT", "RX", "Sponsors", "Real Estate", "LevFin", "M&A"];
const SLOT: Record<string, number> = { Tech: 1, TMT: 1, Generalist: 6, "M&A": 6, Healthcare: 3, Energy: 4, FIG: 7, Consumer: 5, Industrials: 2, RX: 8, Sponsors: 2, "Real Estate": 5, LevFin: 8 };

export const teamColor = (team?: string) => `var(--chart-${(team && SLOT[team]) || 8})`;
export const officeCode = (office: string) => (office === "Texas" ? "TX" : office === "Other" ? "Other" : office);

/** A team as a colored dot + its name ("Tech"), or just the dot with the name as its label. */
export function TeamTag({ team, office, dotOnly, className }: { team?: string; office?: string; dotOnly?: boolean; className?: string }) {
  const label = [office && officeCode(office), team].filter(Boolean).join(" ") || "Team not set";
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} title={dotOnly ? label : undefined}>
      <span className={cn("size-2 shrink-0 rounded-full", !team && "border border-dashed border-line-2")} style={team ? { background: teamColor(team) } : undefined} aria-hidden="true" />
      {dotOnly ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </span>
  );
}

/** Each desk: office code, then a dot per seat in the team's color (filled = taken, hollow = open). */
export function DeskSeats({ tally, className }: { tally: BankTally; className?: string }) {
  const n = tally.desks.length || 1;
  const cap = Math.max(1, Math.round(tally.capacity / n));
  if (!tally.desks.length) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
      {tally.desks.map((d) => {
        const taken = Math.min(cap, d.live.length + d.outstanding.length);
        const label = `${officeCode(d.desk.office)} ${d.desk.team}: ${taken} of ${cap} seats taken`;
        return (
          <span key={`${d.desk.office}|${d.desk.team}`} className="inline-flex items-center gap-1" title={label} aria-label={label} role="img">
            <span className="text-[11px] font-medium text-muted" aria-hidden="true">
              {officeCode(d.desk.office)}
            </span>
            {Array.from({ length: cap }, (_, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="size-2.5 rounded-full border-[1.5px]"
                style={{ borderColor: teamColor(d.desk.team), background: i < taken ? teamColor(d.desk.team) : "transparent" }}
              />
            ))}
          </span>
        );
      })}
    </span>
  );
}

/** The teams on screen, once: color + name. */
export function TeamLegend({ teams, className }: { teams: string[]; className?: string }) {
  const list = [...new Set(teams)].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - ((ORDER.indexOf(b) + 99) % 99) || a.localeCompare(b));
  if (!list.length) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2", className)}>
      {list.map((t) => (
        <TeamTag key={t} team={t} />
      ))}
      <span className="inline-flex items-center gap-1 text-muted">
        <span className="size-2.5 rounded-full border-[1.5px] border-muted bg-muted" aria-hidden="true" />
        taken
        <span className="ml-1.5 size-2.5 rounded-full border-[1.5px] border-muted" aria-hidden="true" />
        open
      </span>
    </span>
  );
}
