"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { rulesOf, type OutreachRules } from "@/lib/outreach";
import { defaultSearchHooks, bankSearchPlan, searchHooksOf, type SearchHook } from "@/lib/peopleSearch";
import { Button, Card, CardHeader, Checkbox, Input, Textarea, toast } from "@/components/ui";
import { fmtDate } from "@/lib/util";

/**
 * Settings → Email → Search hooks (owner, 2026-11-27): which keywords "Find people on LinkedIn" types after the bank
 * and office, in your order (best first), and your own tailored emails, which the AI copies the style of when it
 * writes "your path from X to Y" from someone's LinkedIn profile. Confirming sets `searchHooksAt`; until then the
 * Outreach page reminds you to pick them (it's an onboarding step).
 */
export function SearchHooksEditor() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const rules = rulesOf(settings);
  const hooks = searchHooksOf(settings, rules);
  const set = (fn: (r: OutreachRules) => OutreachRules) => setSettings((s) => ({ ...s, outreach: fn(rulesOf(s)) }));
  const save = (next: SearchHook[]) => set((r) => ({ ...r, searchHooks: next }));
  const move = (i: number, d: -1 | 1) => {
    const next = [...hooks];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };
  const patch = (i: number, p: Partial<SearchHook>) => save(hooks.map((h, k) => (k === i ? { ...h, ...p } : h)));
  const example = bankSearchPlan("Evercore", [{ office: "SF", team: "Tech" }], hooks).slice(0, 4);
  const examples = rules.tailoredExamples ?? [];
  const [draft, setDraft] = useState("");

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Search hooks"
          sub="Extra words “Find people on LinkedIn” tries after its team and level searches (like “Evercore investment banking UCLA”), best first, until the bank has enough people. The office is checked at the end, from where each person works."
          right={
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => save(defaultSearchHooks(rules))}>
                From my outreach rules
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  set((r) => ({ ...r, searchHooks: hooks, searchHooksAt: new Date().toISOString() }));
                  toast.ok("Search hooks saved.");
                }}
              >
                {rules.searchHooksAt ? "Save" : "These are right"}
              </Button>
            </div>
          }
        />
        <div className="divide-y divide-line">
          {hooks.map((h, i) => (
            <div key={h.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
              <span className="num w-5 text-right text-[12px] text-muted">{i + 1}</span>
              <Checkbox checked={h.on} onChange={(on) => patch(i, { on })} label={`Use ${h.label}`} />
              <Input value={h.label} onChange={(e) => patch(i, { label: e.target.value })} className="w-44" aria-label="Name" />
              <Input
                value={h.keywords}
                onChange={(e) => patch(i, { keywords: e.target.value })}
                placeholder="(nothing: anyone at the bank)"
                className="min-w-[160px] flex-1"
                aria-label="Keywords typed into LinkedIn"
              />
              <div className="flex">
                <button type="button" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded text-muted hover:bg-hover disabled:opacity-30">
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" aria-label="Move down" disabled={i === hooks.length - 1} onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded text-muted hover:bg-hover disabled:opacity-30">
                  <ArrowDown className="size-4" />
                </button>
                <button type="button" aria-label="Remove" onClick={() => save(hooks.filter((_, k) => k !== i))} className="grid size-8 place-items-center rounded text-muted hover:bg-hover hover:text-red">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
          <div className="px-4 py-2">
            <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => save([...hooks, { id: `h${Date.now().toString(36)}`, label: "New hook", keywords: "", on: true }])}>
              Add a hook
            </Button>
          </div>
        </div>
        <div className="border-t border-line bg-subtle px-4 py-2 text-[12px] text-muted">
          {example.length ? (
            <>
              For Evercore SF Tech it searches: {example.map((q) => <code key={q.hookId} className="mx-1 rounded bg-panel px-1">{q.keywords}</code>)}
              {hooks.filter((h) => h.on).length > 2 ? "…" : ""}
            </>
          ) : (
            "Turn on at least one hook."
          )}
          {rules.searchHooksAt && <span className="ml-2">· Confirmed {fmtDate(rules.searchHooksAt)}</span>}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Your tailored emails"
          sub="Paste up to 4 emails you personalized by hand. When Coverage has someone's LinkedIn profile, the AI writes their “your path from X to Y” the way you do. It copies your style only, never a name, firm or fact."
        />
        <div className="space-y-3 p-4">
          {examples.map((x, i) => (
            <div key={i} className="flex gap-2">
              <Textarea value={x} rows={5} onChange={(e) => set((r) => ({ ...r, tailoredExamples: (r.tailoredExamples ?? []).map((y, k) => (k === i ? e.target.value : y)) }))} className="flex-1" aria-label={`Example ${i + 1}`} />
              <button type="button" aria-label="Remove example" onClick={() => set((r) => ({ ...r, tailoredExamples: (r.tailoredExamples ?? []).filter((_, k) => k !== i) }))} className="grid size-8 place-items-center rounded text-muted hover:bg-hover hover:text-red">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {examples.length < 4 && (
            <div className="space-y-2">
              <Textarea value={draft} rows={4} onChange={(e) => setDraft(e.target.value)} placeholder="Paste one of your tailored emails…" aria-label="New example" />
              <Button
                size="sm"
                disabled={draft.trim().length < 40}
                onClick={() => {
                  set((r) => ({ ...r, tailoredExamples: [...(r.tailoredExamples ?? []), draft.trim().slice(0, 4000)] }));
                  setDraft("");
                }}
              >
                Add example
              </Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
