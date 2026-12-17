"use client";

import { useMemo, useState } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { useStore } from "@/lib/store";
import { deskChoices, deskId, type Desk } from "@/lib/bankDesks";
import { cn } from "@/lib/util";
import { Button, Select } from "./ui";
import type { BankView } from "./useBankViews";

/**
 * Which office and groups you're recruiting for at one bank (owner, 2026-12-16: "often you can only recruit 1
 * location: ask the user to choose; if they don't, show several with a warning"; "ask about each group for each
 * bank… with a way to override / add more"). Saved as `coverage.deskPick[bank]` = office × groups, the same desks
 * the bank page, Process tracker and Outreach home count. "Not picked" clears it (your usual desks, warned when
 * that's more than one office).
 */
export const PICK_OFFICES = ["SF", "LA", "NY", "Texas", "CHI"];
export const PICK_TEAMS = ["Tech", "Generalist", "Energy", "Healthcare", "Consumer", "Industrials", "FIG", "TMT", "RX", "Sponsors", "Real Estate", "LevFin", "M&A"];

export interface OfficeTeams {
  /** "" = not picked (several offices may count). */
  office: string;
  teams: string[];
}

/** A pick as desk ids ("SF|Tech"); none when no office is picked. */
export function pickIds(p: OfficeTeams): string[] | undefined {
  if (!p.office) return undefined;
  const teams = p.teams.length ? p.teams : ["Generalist"];
  return teams.map((t) => `${p.office}|${t}`);
}

/** Desk ids back to one office + its groups (the first office when the ids span several). */
export function fromIds(ids: string[] | undefined): OfficeTeams {
  const desks = (ids ?? []).map((id) => id.split("|"));
  const office = desks[0]?.[0] ?? "";
  return { office, teams: [...new Set(desks.filter((d) => d[0] === office).map((d) => d[1]).filter(Boolean))] };
}

/** The office dropdown + group chips, no store: setup and Settings use it with their own state. */
export function OfficeTeamPicker({ value, onChange, offices = PICK_OFFICES, compact, notPickedLabel = "Not picked" }: { value: OfficeTeams; onChange: (v: OfficeTeams) => void; offices?: string[]; compact?: boolean; notPickedLabel?: string }) {
  const [more, setMore] = useState(false);
  const shown = more || !compact ? PICK_TEAMS : [...new Set([...PICK_TEAMS.slice(0, 5), ...value.teams])];
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", compact && "gap-1")}>
      <Select className="h-8 w-[7.5rem]" value={value.office} onChange={(e) => onChange({ ...value, office: e.target.value })} aria-label="Office">
        <option value="">{notPickedLabel}</option>
        {[...new Set([...offices, ...(value.office ? [value.office] : [])])].map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
      {shown.map((t) => {
        const on = value.teams.includes(t);
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => onChange({ ...value, teams: on ? value.teams.filter((x) => x !== t) : [...value.teams, t] })}
            className={cn("inline-flex h-7 items-center gap-1 rounded border px-2 text-[12.5px]", on ? "border-brass-strong bg-brass-soft font-medium text-brass-ink" : "border-line-2 bg-panel text-ink-2 hover:bg-hover")}
          >
            {on && <Check className="size-3" aria-hidden="true" />}
            {t}
          </button>
        );
      })}
      {compact && !more && (
        <button type="button" className="text-[12px] text-brass-ink hover:underline" onClick={() => setMore(true)}>
          More groups
        </button>
      )}
    </div>
  );
}

/** Save one bank's pick (undefined = back to your usual desks). */
export function saveDeskPick(bankKey: string, ids: string[] | undefined) {
  useStore.getState().setCoverage((c) => {
    const m = { ...(c.deskPick ?? {}) };
    if (ids?.length) m[bankKey] = ids;
    else delete m[bankKey];
    return { ...c, deskPick: m };
  });
}

/** The offices worth offering at a bank: its usual desks' offices, offices where you have people, then the rest. */
export function officeOptions(v: Pick<BankView, "deskBase" | "r">): string[] {
  const choices = deskChoices(v.deskBase, v.r.allContacts, PICK_OFFICES);
  return [...new Set([...choices.map((d) => d.office), ...PICK_OFFICES])];
}

/** Wired to the store for one bank: shows the current desks, edits them in place. */
export function BankDeskPicker({ v, onDone }: { v: Pick<BankView, "deskBase" | "desks" | "r">; onDone?: () => void }) {
  const pick = useStore((s) => s.coverage.deskPick?.[v.r.key]);
  const initial = useMemo<OfficeTeams>(() => {
    if (pick?.length) return fromIds(pick);
    // Not picked yet: suggest the office with the most of your people (else the first usual one) and its groups.
    const offices = [...new Set(v.desks.map((d) => d.office))];
    const busiest = offices.sort((a, b) => count(v, b) - count(v, a))[0] ?? "";
    return { office: "", teams: [...new Set(v.desks.filter((d) => d.office === busiest).map((d) => d.team))] };
  }, [pick, v]);
  const [val, setVal] = useState<OfficeTeams>(initial);
  const dirty = JSON.stringify(pickIds(val) ?? null) !== JSON.stringify(pick?.length ? pick : null);
  return (
    <div className="space-y-2">
      <OfficeTeamPicker value={val} onChange={setVal} offices={officeOptions(v)} compact notPickedLabel="Pick an office" />
      {!val.office && <p className="text-[12px] text-muted">No office picked: your usual desks here count ({desksText(v.desks)}).</p>}
      <div className="flex items-center gap-2">
        <Button size="sm" variant="primary" disabled={!dirty || (!!val.office && !val.teams.length)} onClick={() => (saveDeskPick(v.r.key, pickIds(val)), onDone?.())}>
          Save
        </Button>
        {pick?.length ? (
          <Button size="sm" variant="ghost" onClick={() => (saveDeskPick(v.r.key, undefined), onDone?.())}>
            Use my usual desks
          </Button>
        ) : null}
        {onDone && (
          <Button size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

const count = (v: Pick<BankView, "r">, office: string) => v.r.allContacts.filter((c) => (c.region === office || c.location === office)).length;
export const desksText = (desks: Desk[]) => {
  const by = new Map<string, string[]>();
  for (const d of desks) by.set(d.office, [...(by.get(d.office) ?? []), d.team]);
  return [...by].map(([o, t]) => `${o} ${t.join(", ")}`).join(" · ") || "none";
};

/** The amber line on a bank whose desks span offices you didn't pick between. */
export function SeveralOfficesWarning({ offices, onPick }: { offices: string[]; onPick: () => void }) {
  // Short enough for a table cell; the full reason is in the tooltip.
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-amber" title={`${offices.join(" + ")}: most banks let you apply to one office. Pick the one you're going for.`}>
      <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
      {offices.length} offices
      <button type="button" className="font-medium text-brass-ink hover:underline" onClick={onPick}>
        Pick one
      </button>
    </span>
  );
}

export { deskId };
