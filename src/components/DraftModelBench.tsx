"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, FlaskConical } from "lucide-react";
import { useStore } from "@/lib/store";
import { modelChain, modelOptions, type ModelRef } from "@/lib/keys";
import { aiFill } from "@/lib/draftFill";
import { BENCH_CASES, rankSummaries, scoreCase, summarize, type CaseResult, type ModelSummary } from "@/lib/draftBench";
import { AI_PROVIDERS, type Settings } from "@/lib/types";
import { askSignIn } from "@/lib/session";
import { Badge, Button, Checkbox, toast } from "./ui";

/** Small / cheap-sounding models first: the point is finding the cheapest one that still passes. */
const CHEAP = /flash|mini|haiku|lite|nano|small|air|turbo|chat/i;
const key = (m: ModelRef) => `${m.provider}/${m.model}`;

/**
 * Settings → Data → "Test models on email drafting" (owner, 2026-12-02: "benchmark / see which models can do this
 * task"). Runs the eight made-up cases in lib/draftBench.ts on each model you tick, with your own keys, one model at
 * a time per case (no backups, so a model that fails shows as failed), and lets you pick the one that writes your
 * email blanks. Your main model still does everything else, and stays behind the drafting model as its backup.
 */
export function DraftModelBench() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const candidates = useMemo(() => {
    const out: ModelRef[] = [...modelChain(settings)];
    const providers = [...new Set(settings.vault.ai.filter((k) => k.ok !== false).map((k) => k.provider!))];
    for (const p of providers)
      for (const m of modelOptions(settings, p)
        .filter((x) => CHEAP.test(x))
        .slice(0, 4))
        out.push({ provider: p, model: m });
    const seen = new Set<string>();
    return out.filter((m) => !seen.has(key(m)) && seen.add(key(m))).slice(0, 12);
  }, [settings]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const chosen =
    picked ??
    new Set(
      candidates
        .filter((m, i) => i === 0 || CHEAP.test(m.model))
        .slice(0, 5)
        .map(key),
    );
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<{ summary: ModelSummary; ref: ModelRef; cases: CaseResult[] }[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const drafting = settings.ai.drafting;

  const run = async () => {
    if (askSignIn("test models with your keys")) return;
    const models = candidates.filter((m) => chosen.has(key(m)));
    if (!models.length) return;
    const total = models.length * BENCH_CASES.length;
    let done = 0;
    setRunning({ done, total });
    setResults([]);
    const out = await Promise.all(
      models.map(async (ref) => {
        // Only this model: no backups, no drafting override, so its own failures show.
        const s = useStore.getState().settings;
        const exact: Settings = { ...s, ai: { ...s.ai, provider: ref.provider, model: ref.model, fallbacks: [], drafting: undefined } };
        const cases: CaseResult[] = [];
        for (const c of BENCH_CASES) {
          const t0 = performance.now();
          try {
            const r = await aiFill({ contact: c.contact, sender: c.sender, subject: c.subject, body: c.body }, exact, { exact: true, task: "other" });
            const tokens = r.usage.reduce((a, u) => ({ in: a.in + u.in, out: a.out + u.out }), { in: 0, out: 0 });
            cases.push(scoreCase(c, r.fills, performance.now() - t0, tokens));
          } catch (e) {
            const msg = (e as Error).message.slice(0, 160);
            cases.push({ ...scoreCase(c, {}, performance.now() - t0, { in: 0, out: 0 }), ok: false, error: msg, issues: [msg] });
          }
          setRunning({ done: ++done, total });
        }
        return { ref, cases, summary: summarize(ref.model, cases) };
      }),
    );
    const order = rankSummaries(out.map((o) => o.summary));
    setResults(order.map((s) => out.find((o) => o.summary === s)!));
    setRunning(null);
  };

  const use = (ref: ModelRef | undefined) => {
    setSettings((s) => ({ ...s, ai: { ...s.ai, drafting: ref } }));
    toast.ok(ref ? `Email blanks now use ${ref.model}; ${settings.ai.model} stays as its backup.` : `Email blanks use your main model again (${settings.ai.model}).`);
  };

  return (
    <div className="mt-3 border-t border-line pt-2.5">
      <button className="flex w-full items-center gap-1.5 text-left text-[12px] font-medium text-ink-2" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        <FlaskConical className="size-3.5 text-muted" />
        Model for email drafting
        <span className="font-normal text-muted">· {drafting ? <span className="num">{drafting.model}</span> : "same as main model"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-[11.5px] text-muted">
            Drafting only sends the blanks in your template (a career path, a detail from your notes) to the AI; your own wording and signature are put back by Coverage, so a cheap model is usually enough. Test which of
            yours get {BENCH_CASES.length} made-up examples right, then pick one. Each test costs one short AI call per example.
          </p>
          {drafting && (
            <p className="text-[12px] text-ink-2">
              Drafting with <span className="num">{drafting.model}</span> ({AI_PROVIDERS[drafting.provider].label}).{" "}
              <button className="text-navy hover:underline" onClick={() => use(undefined)}>
                Use the main model instead
              </button>
            </p>
          )}
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
            <legend className="sr-only">Models to test</legend>
            {candidates.map((m) => (
              <label key={key(m)} className="num flex items-center gap-1.5 text-[12px] text-ink-2">
                <Checkbox
                  checked={chosen.has(key(m))}
                  onChange={(v) => {
                    const next = new Set(chosen);
                    if (v) next.add(key(m));
                    else next.delete(key(m));
                    setPicked(next);
                  }}
                  label={m.model}
                />
                {m.model}
              </label>
            ))}
          </fieldset>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={run} loading={!!running} disabled={!chosen.size || !!running}>
              Test {chosen.size} model{chosen.size === 1 ? "" : "s"}
            </Button>
            {running && (
              <span className="num text-[11.5px] text-muted" role="status">
                {running.done}/{running.total} examples
              </span>
            )}
          </div>
          {results.length > 0 && (
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-[11.5px] text-muted">
                  <th className="py-1 font-semibold">Model</th>
                  <th className="py-1 text-right font-semibold">Right</th>
                  <th className="py-1 text-right font-semibold">Time</th>
                  <th className="hidden py-1 text-right font-semibold sm:table-cell">Tokens</th>
                  <th className="py-1 text-right font-semibold">Per 100 emails</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody>
                {results.map(({ summary: s, ref, cases }) => {
                  const k = key(ref);
                  const isOn = drafting && key(drafting) === k;
                  const allOk = s.passed === s.total;
                  return [
                    <tr key={k} className="border-t border-line">
                      <td className="py-1">
                        <button className="flex items-center gap-1 text-left hover:underline" onClick={() => setExpanded(expanded === k ? null : k)} aria-expanded={expanded === k}>
                          {expanded === k ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                          <span className="num">{ref.model}</span>
                        </button>
                      </td>
                      <td className="num py-1 text-right">
                        <span className={allOk ? "text-green" : s.passed >= s.total - 1 ? "text-amber" : "text-red"}>
                          {s.passed}/{s.total}
                        </span>
                      </td>
                      <td className="num py-1 text-right">{s.avgSeconds}s</td>
                      <td className="num hidden py-1 text-right sm:table-cell">
                        {s.tokensPerEmail.in}/{s.tokensPerEmail.out}
                      </td>
                      <td className="num py-1 text-right">{s.costPer100 === undefined ? "?" : s.costPer100 === 0 ? "free" : `$${s.costPer100.toFixed(3)}`}</td>
                      <td className="py-1 pl-2 text-right">
                        {isOn ? (
                          <Badge tone="green">In use</Badge>
                        ) : (
                          <Button size="sm" variant={allOk ? "brass" : "ghost"} onClick={() => use(ref)}>
                            Use
                          </Button>
                        )}
                      </td>
                    </tr>,
                    expanded === k && (
                      <tr key={`${k}:d`}>
                        <td colSpan={6} className="pb-2">
                          <ul className="space-y-1 rounded bg-subtle p-2 text-[11.5px]">
                            {cases.map((c) => (
                              <li key={c.id}>
                                <span className={c.ok ? "text-green" : "text-red"}>{c.ok ? "✓" : "✗"}</span> {BENCH_CASES.find((x) => x.id === c.id)?.label}
                                {!c.ok && <span className="text-muted"> · {c.issues.join("; ")}</span>}
                                <div className="num truncate text-muted" title={Object.values(c.fills).join(" | ")}>
                                  →{" "}
                                  {Object.values(c.fills)
                                    .map((f) => (f ? `“${f}”` : "(empty)"))
                                    .join(" | ")}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          )}
          {results.length > 0 && <p className="text-[11px] text-muted">Costs are estimates from list prices; free tiers really cost $0. Tests count toward Analytics → AI usage.</p>}
        </div>
      )}
    </div>
  );
}
