"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Plus, Star, X } from "lucide-react";
import { Button, Card, CardHeader, Input } from "./ui";
import { cn } from "@/lib/util";
import { STARTER_TARGETS, canonBank } from "@/lib/banks";
import { OFFICES, TEAMS } from "@/lib/onboarding";
import { TASTE_MAX, type Taste } from "@/lib/taste";
import { saveTaste, useTaste } from "@/lib/tasteActions";

/**
 * Your top 10 banks with the teams at each (owner, 2026-12-13): the setup's "Top 10 banks" step and Settings →
 * Profile → Your top banks. Order = priority (first in every list and in notifications).
 */
export interface TopRow {
  name: string;
  teams: string[];
}

function TeamChips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {TEAMS.map((t) => {
        const on = value.includes(t);
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
            className={cn("h-6 rounded border px-1.5 text-[12px]", on ? "border-brass-strong bg-brass-soft font-medium text-brass-ink" : "border-line text-muted hover:bg-hover hover:text-ink-2")}
          >
            {on && <Check className="mr-0.5 inline size-3" />}
            {t}
          </button>
        );
      })}
    </div>
  );
}

export function TopBanksEditor({ value, onChange, defaultTeams, suggestions = STARTER_TARGETS.map((t) => t.name) }: { value: TopRow[]; onChange: (v: TopRow[]) => void; defaultTeams: string[]; suggestions?: string[] }) {
  const [typed, setTyped] = useState("");
  const have = new Set(value.map((r) => canonBank(r.name)));
  const full = value.length >= TASTE_MAX;
  const add = (name: string) => {
    const n = name.trim();
    if (!n || full || have.has(canonBank(n))) return;
    onChange([...value, { name: n, teams: [...defaultTeams] }]);
  };
  const move = (i: number, d: number) => {
    const next = [...value];
    const [r] = next.splice(i, 1);
    next.splice(Math.max(0, Math.min(next.length, i + d)), 0, r);
    onChange(next);
  };
  const quick = suggestions.filter((n) => !have.has(canonBank(n))).slice(0, 12);
  return (
    <div className="space-y-3">
      {value.length ? (
        <ol className="divide-y divide-line rounded-lg border border-line">
          {value.map((r, i) => (
            <li key={canonBank(r.name)} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 py-2">
              <span className="num w-5 pt-0.5 text-right text-[12px] text-muted">{i + 1}</span>
              <span className="flex min-w-[140px] items-center gap-1.5 pt-0.5 text-[13px] font-semibold text-ink">
                <Star className="size-3.5 shrink-0 fill-current text-amber" aria-hidden />
                {r.name}
              </span>
              <div className="min-w-0 flex-1">
                <TeamChips value={r.teams} onChange={(teams) => onChange(value.map((x, j) => (j === i ? { ...x, teams } : x)))} />
                {!r.teams.length && <p className="mt-0.5 text-[11.5px] text-muted">No team picked: your usual desks there.</p>}
              </div>
              <span className="flex items-center gap-0.5">
                <button type="button" className="rounded p-1 text-muted hover:bg-hover disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${r.name} up`}>
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" className="rounded p-1 text-muted hover:bg-hover disabled:opacity-30" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${r.name} down`}>
                  <ArrowDown className="size-3.5" />
                </button>
                <button type="button" className="rounded p-1 text-muted hover:bg-hover hover:text-red" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove ${r.name}`}>
                  <X className="size-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed border-line-2 px-3 py-4 text-center text-[13px] text-muted">Pick up to {TASTE_MAX} firms. They lead every list, and notifications cover them first.</p>
      )}
      <form
        className="flex flex-wrap items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          add(typed);
          setTyped("");
        }}
      >
        <div className="w-64 max-sm:w-full">
          <Input list="top-bank-suggestions" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={full ? `Your top ${TASTE_MAX} is full` : "Type a firm"} aria-label="Add a firm" disabled={full} />
          <datalist id="top-bank-suggestions">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <Button size="sm" type="submit" icon={<Plus className="size-3.5" />} disabled={!typed.trim() || full}>
          Add
        </Button>
        <span className="text-[12px] text-muted">
          {value.length} of {TASTE_MAX}
        </span>
      </form>
      {!full && quick.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((n) => (
            <button key={n} type="button" onClick={() => add(n)} className="h-7 rounded border border-line-2 bg-panel px-2 text-[12.5px] text-ink-2 hover:bg-hover">
              <Plus className="mr-0.5 inline size-3" />
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Settings → Profile → Your top banks: edits the saved taste (and confirms it). */
export function TopBanksCard() {
  const taste = useTaste();
  const rows: TopRow[] = (taste?.firms ?? []).map((f) => ({ name: f.name, teams: f.teams }));
  const save = (patch: Partial<Taste>) => {
    const at = new Date().toISOString();
    const base: Taste = taste ?? { version: 1, updatedAt: at, firms: [], offices: [] };
    saveTaste({ ...base, ...patch, updatedAt: at, confirmedAt: base.confirmedAt ?? at, seeded: false });
  };
  return (
    <Card id="top-banks">
      <CardHeader title="Your top banks" sub="Up to 10, in order, with the teams you're after at each. Stars on the Process board are this list." />
      <div className="space-y-4 p-4">
        <TopBanksEditor
          value={rows}
          defaultTeams={[]}
          onChange={(next) =>
            save({
              firms: next.map((r) => {
                const old = taste?.firms.find((f) => f.key === canonBank(r.name));
                return { ...(old ?? {}), key: canonBank(r.name), name: r.name, teams: r.teams };
              }),
            })
          }
        />
        <div>
          <div className="mb-1 text-[12.5px] font-medium text-ink-2">Your offices</div>
          <div className="flex flex-wrap gap-1.5">
            {OFFICES.map((o) => {
              const on = !!taste?.offices.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={on}
                  onClick={() => save({ offices: on ? (taste?.offices ?? []).filter((x) => x !== o) : [...(taste?.offices ?? []), o] })}
                  className={cn("h-7 rounded border px-2 text-[12.5px]", on ? "border-brass-strong bg-brass-soft font-medium text-brass-ink" : "border-line-2 bg-panel text-ink-2 hover:bg-hover")}
                >
                  {on && <Check className="mr-0.5 inline size-3" />}
                  {o}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[12px] text-muted">A top bank&apos;s desks = its teams in these offices (a bank&apos;s own pick on its page still wins).</p>
        </div>
      </div>
    </Card>
  );
}
