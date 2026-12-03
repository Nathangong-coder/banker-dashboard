"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, CheckCircle2, Hand, Square, XCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { useExtension } from "@/lib/applyBridge";
import { agentModelOptions, answerAsk, runCost, startAgent, stopAgent, useAgent, type AgentModelRef, type AgentRunState } from "@/lib/agentRun";
import { askSignIn } from "@/lib/session";
import { Badge, Button, Card, Checkbox, Empty, Input, PageHeader, Select, Textarea, toast } from "@/components/ui";
import Link from "@/components/Link";
import { cn } from "@/lib/util";

/**
 * Agent (owner, 2026-12-02: "an actual Claude in Chrome harness/feature… something I can have more broad, direct
 * applications for"). Type what you want done; the Coverage extension does it in a window of its own, reading the
 * screen each step (lib/agentRun.ts → extension/agent/task.js). You see every step here, and nothing that sends,
 * submits, buys or deletes happens without your OK on this page. Template L-5 (composer left, the run right).
 */
const EXAMPLES = [
  { label: "Find a posting", task: "Find the 2028 Investment Banking Summer Analyst posting on Evercore's careers site. Tell me its link and whether applications are open.", url: "https://www.google.com/" },
  { label: "Read a page", task: "Open the page and summarize, in five bullet points, what this firm says about its analyst program.", url: "" },
  { label: "Check an application", task: "Sign-in may be needed: if it asks you to sign in, stop and tell me. Otherwise find my applications list and tell me each application's status.", url: "" },
];
const STATUS: Record<AgentRunState["status"], { label: string; tone: "neutral" | "green" | "amber" | "red" | "blue" }> = {
  starting: { label: "Starting", tone: "blue" },
  running: { label: "Working", tone: "blue" },
  asking: { label: "Needs your OK", tone: "amber" },
  done: { label: "Done", tone: "green" },
  gave_up: { label: "Couldn't finish", tone: "amber" },
  stopped: { label: "Stopped", tone: "neutral" },
  error: { label: "Error", tone: "red" },
  blocked: { label: "Blocked", tone: "red" },
  max_steps: { label: "Out of steps", tone: "amber" },
};
const refKey = (m?: AgentModelRef) => (m ? `${m.provider}/${m.model}` : "");

export default function AgentPage() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const ext = useExtension((s) => s.version);
  const stale = useExtension((s) => s.stale);
  const runs = useAgent((s) => s.runs);
  const current = useAgent((s) => s.current);
  const history = useAgent((s) => s.history);
  const loadHistory = useAgent((s) => s.loadHistory);
  useEffect(() => loadHistory(), [loadHistory]);

  const options = useMemo(() => agentModelOptions(settings), [settings]);
  const saved = settings.agent ?? {};
  const model = options.find((o) => refKey(o) === refKey(saved.model)) ?? options.find((o) => /flash|haiku|mini/i.test(o.model)) ?? options[0];
  const [task, setTask] = useState("");
  const [url, setUrl] = useState("");
  const [maxSteps, setMaxSteps] = useState(25);
  const [watch, setWatch] = useState(true);
  const [keepOpen, setKeepOpen] = useState(false);
  const run = current ? runs[current] : undefined;
  const live = run && ["starting", "running", "asking"].includes(run.status);
  const setAgent = (patch: Partial<NonNullable<typeof settings.agent>>) => setSettings((s) => ({ ...s, agent: { ...(s.agent ?? {}), ...patch } }));

  const go = async () => {
    if (askSignIn("run the browser agent with your keys")) return;
    if (!model) return toast.err("Add an AI key in Settings → Data first.");
    if (!task.trim()) return;
    await startAgent({ task: task.trim(), startUrl: url.trim() || undefined, model: { provider: model.provider, model: model.model }, vision: saved.vision, see: saved.see ?? "auto", maxSteps, watch, keepOpen });
  };

  return (
    <div className="space-y-3">
      <PageHeader title="Agent" sub="An AI that uses your browser: it reads the screen and clicks, step by step." />
      {!ext && (
        <p className="rounded border border-line bg-panel px-3 py-2 text-[12.5px] text-ink-2">
          The agent runs in the Coverage extension&apos;s test build (with the agent).{" "}
          <Link href="/extension" className="text-brass-ink underline">
            Get the extension
          </Link>
          , turn on &quot;Fill applications on any site&quot; in its Options, then reload this tab.
        </p>
      )}
      {stale && <p className="rounded border border-amber/40 bg-amber-soft px-3 py-2 text-[12.5px]">The extension was updated: reload this tab (Ctrl+R) before running the agent.</p>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="space-y-3">
          <Card>
            <div className="space-y-2.5 p-4">
              <label className="block text-[12px] text-muted">
                What should it do?
                <Textarea
                  className="mt-0.5 min-h-[110px] text-[13px]"
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                  placeholder="Find the summer analyst posting on Lazard's careers site and tell me the deadline."
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((x) => (
                  <button key={x.label} type="button" className="rounded border border-line px-2 py-0.5 text-[11.5px] text-ink-2 hover:bg-hover" onClick={() => (setTask(x.task), x.url && setUrl(x.url))}>
                    {x.label}
                  </button>
                ))}
              </div>
              <label className="block text-[12px] text-muted">
                Start at (optional)
                <Input className="mt-0.5 text-[12.5px]" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… (default: Google)" inputMode="url" />
              </label>
              <label className="block text-[12px] text-muted">
                Model
                <Select className="mt-0.5 w-full text-[12.5px]" value={refKey(model)} onChange={(e) => setAgent({ model: options.find((o) => refKey(o) === e.target.value) })} disabled={!options.length}>
                  {!options.length && <option>Add an AI key in Settings → Data</option>}
                  {options.map((o) => (
                    <option key={refKey(o)} value={refKey(o)}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="block text-[12px] text-muted">
                Screenshots
                <Select className="mt-0.5 w-full text-[12.5px]" value={saved.see ?? "auto"} onChange={(e) => setAgent({ see: e.target.value as "auto" | "always" })}>
                  <option value="auto">When it&apos;s stuck (cheaper)</option>
                  <option value="always">Every step (like Claude in Chrome; models that can see only)</option>
                </Select>
              </label>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
                  <Checkbox checked={watch} onChange={setWatch} label="Show its window" /> Show its window
                </label>
                <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
                  <Checkbox checked={keepOpen} onChange={setKeepOpen} label="Leave the window open after" /> Leave the window open after
                </label>
                <label className="flex items-center gap-1 text-[12px] text-muted">
                  Max steps
                  <Input type="number" min={1} max={60} className="h-7 w-16 text-[12px]" value={maxSteps} onChange={(e) => setMaxSteps(Math.min(Math.max(Number(e.target.value) || 1, 1), 60))} />
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="primary" onClick={go} disabled={!task.trim() || !!live || !options.length} icon={<Bot className="size-3.5" />}>
                  Run
                </Button>
                {live && (
                  <Button variant="danger" onClick={() => stopAgent(run.id)} icon={<Square className="size-3.5" />}>
                    Stop
                  </Button>
                )}
              </div>
              <p className="text-[11.5px] text-muted">It asks you here before anything that sends, submits, buys or deletes. It never types passwords; sign in yourself if a site asks.</p>
            </div>
          </Card>

          <Card>
            <div className="space-y-1.5 p-4">
              <h3 className="text-[13px] font-semibold text-ink">Gmail scheduling</h3>
              <Select className="w-full text-[12.5px]" value={saved.gmail ?? "fallback"} onChange={(e) => setAgent({ gmail: e.target.value as "script" | "fallback" | "agent" })} aria-label="How Gmail scheduling works">
                <option value="fallback">Fixed steps; the agent takes over when they fail</option>
                <option value="agent">The agent reads the screen for every email</option>
                <option value="script">Fixed steps only (no AI)</option>
              </Select>
              <p className="text-[11.5px] text-muted">
                The fixed steps are free and fast; the agent copes when Gmail changes. Either way it can press Schedule send but never plain Send, and Coverage only counts an email once Gmail&apos;s Scheduled folder
                shows it.{!saved.model && " Pick a model above first."}
              </p>
            </div>
          </Card>

          {history.length > 0 && (
            <Card>
              <div className="p-4">
                <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Recent runs</h3>
                <ul className="space-y-1.5">
                  {history.slice(0, 8).map((h) => (
                    <li key={h.id} className="text-[12px]">
                      <div className="truncate text-ink" title={h.task}>
                        {h.task}
                      </div>
                      <div className="text-muted">
                        {STATUS[h.status]?.label ?? h.status} · {h.model.model} · {h.stepCount} steps{h.cost !== undefined ? ` · ~$${h.cost.toFixed(4)}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          )}
        </div>

        {run ? (
          <RunView run={run} />
        ) : (
          <Card>
            <Empty title="Nothing running">Type a task and press Run. Its steps, with what it saw, show up here as it works.</Empty>
          </Card>
        )}
      </div>
    </div>
  );
}

function RunView({ run }: { run: AgentRunState }) {
  const [big, setBig] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), [run.steps.length, run.status]);
  const st = STATUS[run.status];
  const tokens = run.totals ?? run.steps.reduce((a, s) => ({ steps: a.steps + 1, inTokens: a.inTokens + s.inTokens, outTokens: a.outTokens + s.outTokens }), { steps: 0, inTokens: 0, outTokens: 0 });
  const cost = runCost({ model: run.model, totals: tokens });
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <Badge tone={st.tone}>{st.label}</Badge>
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink" title={run.task}>
          {run.task}
        </span>
        <span className="num text-[11.5px] text-muted">
          {run.model.model} · {tokens.inTokens.toLocaleString()}/{tokens.outTokens.toLocaleString()} tokens{cost !== undefined ? ` · ~$${cost.toFixed(4)}` : ""}
        </span>
      </div>
      {run.ask && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber/40 bg-amber-soft px-4 py-2.5" role="alert">
          <Hand className="size-4 text-amber" />
          <span className="flex-1 text-[13px] font-medium text-ink">{run.ask.text}</span>
          <Button variant="primary" size="sm" onClick={() => answerAsk(run.id, "approve")}>
            Yes, do it
          </Button>
          <Button size="sm" onClick={() => answerAsk(run.id, "skip")}>
            No, something else
          </Button>
          <Button variant="ghost" size="sm" onClick={() => answerAsk(run.id, "stop")}>
            Stop
          </Button>
        </div>
      )}
      <ol className="divide-y divide-line">
        {run.steps.map((s) => (
          <li key={s.n} className="grid gap-3 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_160px]">
            <div className="min-w-0">
              <div className="text-[11.5px] text-muted">
                Step {s.n} · <span className="truncate">{s.title || s.url}</span>
                {s.model && s.model !== run.model.model ? ` · ${s.model}` : ""}
              </div>
              <p className="text-[13px] text-ink">{s.thought || "(no thought)"}</p>
              <ul className="mt-0.5 space-y-0.5">
                {s.results.map((r, i) => (
                  <li key={i} className={cn("text-[12px]", /refused|said no|error|failed|no element/i.test(r) ? "text-amber" : "text-ink-2")}>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
            {s.image && (
              <button type="button" onClick={() => setBig(s.image!)} className="self-start overflow-hidden rounded border border-line" aria-label={`What it saw at step ${s.n} (enlarge)`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.image} alt="" className="w-full" />
              </button>
            )}
          </li>
        ))}
        {run.wait && <li className="px-4 py-2 text-[12px] text-muted">{run.wait}</li>}
        {(run.status === "starting" || run.status === "running") && !run.wait && <li className="px-4 py-2 text-[12px] text-muted">Working…</li>}
      </ol>
      {run.answer && (
        <div className="flex items-start gap-2 border-t border-line px-4 py-3 text-[13px]">
          {run.status === "done" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-amber" />}
          <p className="whitespace-pre-wrap text-ink">{run.answer}</p>
        </div>
      )}
      <div ref={end} />
      {big && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setBig(null)} role="dialog" aria-label="Screenshot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={big} alt="What the agent saw" className="max-h-full max-w-full rounded shadow-lg" />
        </div>
      )}
    </Card>
  );
}
