"use client";

import { useEffect, useMemo, useState } from "react";
import { ListChecks, Plus, Trash2, X } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { buildCoverage, tierRank } from "@/lib/coverage";
import { isBankFirm } from "@/lib/processTracker";
import { uid } from "@/lib/util";
import type { Checklist } from "@/lib/types";
import { Button, Card, Input, Switch } from "./ui";

/**
 * Checklists on Reminders (owner, 2026-11-30: "a checkbox so I can check each firm's apps as a reminder… but also a
 * customizable toggle in general"). Your own lists of things to tick off, in `settings.checklists` (synced with your
 * account). The first one, "Firm applications", starts with every bank you track, best tier first. Each list's
 * "Remind me" switch puts what's left on your To-do page.
 */
const now = () => new Date().toISOString();

/** Every bank you track (not hidden, not PE / non-banks), best tier first. */
function useFirmNames() {
  const contacts = useStore((s) => s.contacts);
  const tables = useStore((s) => s.tables);
  const targets = useStore((s) => s.targets);
  const coverage = useStore((s) => s.coverage);
  const banks = useStore((s) => s.banks);
  const followUp = useStore((s) => s.settings.followUp);
  return useMemo(
    () =>
      buildCoverage({ contacts, tables, targets, coverage: { ...coverage, plan: undefined }, banks, followUp })
        .filter((r) => r.bucket !== "hidden" && isBankFirm(r, coverage) && !/private equity/i.test(r.tier ?? ""))
        .sort((a, b) => tierRank(a.tier) - tierRank(b.tier) || a.name.localeCompare(b.name))
        .map((r) => r.name),
    [contacts, tables, targets, coverage, banks, followUp],
  );
}

export function Checklists() {
  const lists = useStore((s) => s.settings.checklists);
  const setSettings = useStore((s) => s.setSettings);
  const firms = useFirmNames();
  const save = (f: (l: Checklist[]) => Checklist[]) => setSettings((s) => ({ ...s, checklists: f(s.checklists ?? []) }));

  // First visit: start the firm applications list (once; deleting it leaves an empty array, so it isn't re-made).
  useEffect(() => {
    if (lists === undefined && firms.length)
      setSettings((s) => (s.checklists ? s : { ...s, checklists: [{ id: uid(), title: "Firm applications", on: true, items: firms.map((f) => ({ id: uid(), label: f })) }] }));
  }, [lists, firms, setSettings]);

  return (
    <div id="checklists" className="mb-3 grid gap-3">
      {(lists ?? []).map((l) => (
        <ChecklistCard key={l.id} list={l} firms={firms} onChange={(next) => save((all) => all.map((x) => (x.id === l.id ? next : x)))} onDelete={() => save((all) => all.filter((x) => x.id !== l.id))} />
      ))}
      <div>
        <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => save((all) => [...all, { id: uid(), title: "New checklist", on: true, items: [] }])}>
          New checklist
        </Button>
      </div>
    </div>
  );
}

function ChecklistCard({ list, firms, onChange, onDelete }: { list: Checklist; firms: string[]; onChange: (l: Checklist) => void; onDelete: () => void }) {
  const [adding, setAdding] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const done = list.items.filter((i) => i.done).length;
  const missingFirms = firms.filter((f) => !list.items.some((i) => i.label.toLowerCase() === f.toLowerCase()));
  const shown = hideDone ? list.items.filter((i) => !i.done) : list.items;
  const add = () => {
    const label = adding.trim();
    if (!label) return;
    onChange({ ...list, items: [...list.items, { id: uid(), label }] });
    setAdding("");
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <ListChecks className="size-4 text-brass-ink" aria-hidden="true" />
        <input
          defaultValue={list.title}
          aria-label="Checklist name"
          onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== list.title && onChange({ ...list, title: e.target.value.trim() })}
          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-[14px] font-semibold text-ink hover:border-line-2 focus:border-brass-strong focus:outline-none"
        />
        <span className="num text-[12px] text-muted">
          {done} of {list.items.length} done
        </span>
        <Switch label="Remind me on To-do" checked={list.on} onChange={(on) => onChange({ ...list, on })} />
        <button type="button" aria-label={`Delete ${list.title}`} title="Delete this checklist" onClick={() => window.confirm(`Delete "${list.title}"?`) && onDelete()} className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-red">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="h-1 bg-track" aria-hidden="true">
        <div className="h-1 bg-brass-strong transition-[width]" style={{ width: `${list.items.length ? (done / list.items.length) * 100 : 0}%` }} />
      </div>
      {list.items.length ? (
        <ul className="grid gap-x-4 px-4 py-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((i) => (
            <li key={i.id} className="group flex items-center gap-2 py-1 text-[13px]">
              <input
                type="checkbox"
                className="size-4 accent-brass-strong"
                checked={!!i.done}
                aria-label={i.label}
                onChange={(e) => onChange({ ...list, items: list.items.map((x) => (x.id === i.id ? { ...x, done: e.target.checked ? now() : undefined } : x)) })}
              />
              <span className={i.done ? "min-w-0 flex-1 truncate text-muted line-through" : "min-w-0 flex-1 truncate text-ink"} title={i.done ? `Done ${new Date(i.done).toLocaleDateString()}` : i.label}>
                {i.label}
              </span>
              <button
                type="button"
                aria-label={`Remove ${i.label}`}
                onClick={() => onChange({ ...list, items: list.items.filter((x) => x.id !== i.id) })}
                className="grid size-6 place-items-center rounded text-muted opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-ink focus:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-[12.5px] text-muted">Nothing on it yet.</p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <div className="w-56">
            <Input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add an item" aria-label={`Add to ${list.title}`} />
          </div>
          <Button size="sm" type="submit" disabled={!adding.trim()}>
            Add
          </Button>
        </form>
        {missingFirms.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onChange({ ...list, items: [...list.items, ...missingFirms.map((f) => ({ id: uid(), label: f }))] })}>
            Add {missingFirms.length} firm{missingFirms.length === 1 ? "" : "s"} you track
          </Button>
        )}
        {done > 0 && (
          <>
            <Button size="sm" variant="ghost" onClick={() => setHideDone((v) => !v)}>
              {hideDone ? "Show done" : "Hide done"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => window.confirm(`Untick all ${done}?`) && onChange({ ...list, items: list.items.map((x) => ({ ...x, done: undefined })) })}>
              Untick all
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

/** To-do page: each list with "Remind me" on and something left. */
export function ChecklistTodo() {
  const lists = useStore((s) => s.settings.checklists);
  const open = (lists ?? []).filter((l) => l.on && l.items.some((i) => !i.done));
  if (!open.length) return null;
  return (
    <Card>
      <ul className="divide-y divide-line">
        {open.map((l) => {
          const left = l.items.filter((i) => !i.done);
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px]">
              <ListChecks className="size-4 text-brass-ink" aria-hidden="true" />
              <span className="font-semibold text-ink">{l.title}</span>
              <span className="min-w-0 flex-1 truncate text-muted">
                {left.length} left: {left.slice(0, 5).map((i) => i.label).join(", ")}
                {left.length > 5 ? "…" : ""}
              </span>
              <Link href="/reminders#checklists" className="text-[12.5px] font-medium text-brass-ink hover:underline">
                Open →
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
