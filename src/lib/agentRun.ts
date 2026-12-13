"use client";

import { create } from "zustand";
import { sendCommand } from "./applyBridge";
import { useStore } from "./store";
import { AI_PROVIDERS, type ApiKeyEntry, type Settings } from "./types";
import { costOf } from "./aiUsage";

/**
 * The Agent page's side of the browser agent (owner, 2026-12-02: "an actual Claude in Chrome harness/feature").
 * `startAgent` hands a task to the extension (extension/background.js#agentTask), which works in a window of its own
 * and reports back here: every step (agentStep: what it saw as a screenshot, its thought, what it did), questions
 * before risky clicks (agentAsk: answered with the buttons on the page; no answer in ~2 minutes = stop) and the end
 * (agentDone). Runs live in memory; a short history (no screenshots) is kept in this browser.
 */

/** The extension's provider ids (extension/agent/llm.js): an "Other OpenAI-compatible" key on Alibaba's DashScope = qwen. */
export type ExtProvider = "anthropic" | "openai" | "google" | "deepseek" | "qwen" | "glm" | "compatible";
export const extProviderOf = (e: Pick<ApiKeyEntry, "provider" | "baseURL">): ExtProvider | "" =>
  e.provider === "custom" ? (/dashscope|aliyuncs/i.test(e.baseURL ?? "") ? "qwen" : "compatible") : e.provider === "gateway" || !e.provider ? "" : (e.provider as ExtProvider);

export interface AgentModelRef {
  provider: ExtProvider;
  model: string;
}

/**
 * The model the browser agent uses (owner, 2026-12-03: agents on by default, at least as a backup; no separate Agent
 * tab): the one picked in Settings → Data → Browser agent, else the first model of your main AI chain whose key the
 * extension can use. undefined = no usable AI key.
 */
export function agentModelOf(s: Settings): AgentModelRef | undefined {
  if (s.agent?.model) return s.agent.model;
  const chain = [{ provider: s.ai.provider, model: s.ai.model }, ...(s.ai.fallbacks ?? [])];
  for (const m of chain) {
    if (!m.model) continue;
    const key = (s.vault.ai ?? []).find((e) => e.provider === m.provider && e.ok !== false && e.value);
    const p = key && extProviderOf(key);
    if (p) return { provider: p, model: m.model };
  }
  return undefined;
}

/** Models the agent can use: every model your working keys list, by the extension's provider names. */
export function agentModelOptions(s: Settings): (AgentModelRef & { label: string })[] {
  const out: (AgentModelRef & { label: string })[] = [];
  const seen = new Set<string>();
  for (const e of s.vault.ai ?? []) {
    if (e.ok === false || !e.value) continue;
    const p = extProviderOf(e);
    if (!p) continue;
    const suggested = e.provider ? AI_PROVIDERS[e.provider].suggested : [];
    for (const m of [...suggested, ...(e.models ?? [])]) {
      const k = `${p}/${m}`;
      if (!m || seen.has(k) || /embed|tts|audio|image|realtime|transcribe/i.test(m)) continue;
      seen.add(k);
      out.push({ provider: p, model: m, label: `${m} · ${p}` });
    }
  }
  return out;
}

export interface AgentStep {
  n: number;
  url: string;
  title?: string;
  thought: string;
  actions: { type: string; [k: string]: unknown }[];
  results: string[];
  inTokens: number;
  outTokens: number;
  ms: number;
  model?: string;
  image?: string;
}
export interface AgentRunState {
  id: string;
  task: string;
  model: AgentModelRef;
  startedAt: string;
  status: "starting" | "running" | "asking" | "done" | "gave_up" | "stopped" | "error" | "blocked" | "max_steps";
  steps: AgentStep[];
  wait?: string;
  ask?: { text: string; resolve: (v: "approve" | "skip" | "stop") => void };
  answer?: string;
  totals?: { steps: number; inTokens: number; outTokens: number; screenshots?: number };
}
export type AgentSummary = Omit<AgentRunState, "steps" | "ask"> & { stepCount: number; cost?: number };

const HISTORY_KEY = "coverage:agentRuns";
function loadHistory(): AgentSummary[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function saveHistory(list: AgentSummary[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Private window / storage off: history is a convenience.
  }
}

export const useAgent = create<{ runs: Record<string, AgentRunState>; current?: string; history: AgentSummary[]; loadHistory: () => void }>((set) => ({
  runs: {},
  history: [],
  loadHistory: () => set({ history: loadHistory() }),
}));

const patchRun = (id: string, f: (r: AgentRunState) => AgentRunState) =>
  useAgent.setState((s) => (s.runs[id] ? { runs: { ...s.runs, [id]: f(s.runs[id]) } } : s));

export const runCost = (r: Pick<AgentRunState, "model" | "totals">) => (r.totals ? costOf(r.model.model, { in: r.totals.inTokens, out: r.totals.outTokens }) : undefined);

export async function startAgent(input: { task: string; startUrl?: string; model: AgentModelRef; vision?: AgentModelRef; see: "auto" | "always"; maxSteps: number; watch: boolean; keepOpen: boolean; allowLinkedIn?: boolean }) {
  const id = `ag${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  useAgent.setState((s) => ({ current: id, runs: { ...s.runs, [id]: { id, task: input.task, model: input.model, startedAt: new Date().toISOString(), status: "starting", steps: [] } } }));
  try {
    await sendCommand("agentTask", { runId: id, ...input }, 30_000);
    patchRun(id, (r) => ({ ...r, status: r.status === "starting" ? "running" : r.status }));
  } catch (e) {
    patchRun(id, (r) => ({ ...r, status: "error", answer: (e as Error).message }));
    finish(id);
  }
  return id;
}

export async function stopAgent(id: string) {
  const r = useAgent.getState().runs[id];
  r?.ask?.resolve("stop");
  await sendCommand("agentStop", { runId: id }).catch(() => null);
}

export function answerAsk(id: string, v: "approve" | "skip" | "stop") {
  const r = useAgent.getState().runs[id];
  if (!r?.ask) return;
  r.ask.resolve(v);
  patchRun(id, (x) => ({ ...x, ask: undefined, status: v === "stop" ? x.status : "running" }));
}

function finish(id: string) {
  const r = useAgent.getState().runs[id];
  if (!r) return;
  const { steps, ask, ...rest } = r;
  void ask;
  const summary: AgentSummary = { ...rest, stepCount: steps.length, cost: runCost(r) };
  const history = [summary, ...loadHistory().filter((h) => h.id !== id)];
  saveHistory(history);
  useAgent.setState({ history: history.slice(0, 20) });
  // Counted with the rest of your AI use (Analytics → AI usage), as "agent".
  if (r.totals?.inTokens) useStore.getState().noteAiUsage("/agent", [{ provider: r.model.provider, model: r.model.model, in: r.totals.inTokens, out: r.totals.outTokens, cached: 0, task: "agent.gmail" }]);
}

// ---------------------------------------------------------------- what the extension sends back (applyBridge looks these up)

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const runOf = (p: unknown) => {
  const id = str((p as { runId?: unknown })?.runId, 40);
  if (!useAgent.getState().runs[id]) throw new Error("Unknown agent run.");
  return id;
};

function agentStep(payload: unknown) {
  const id = runOf(payload);
  const p = payload as { step?: Record<string, unknown>; wait?: unknown };
  if (p.wait) return patchRun(id, (r) => ({ ...r, wait: str(p.wait, 200) }));
  const s = p.step ?? {};
  const image = typeof s.image === "string" && /^data:image\/(jpeg|png);base64,/.test(s.image) && s.image.length < 1_500_000 ? s.image : undefined;
  const step: AgentStep = {
    n: num(s.n),
    url: str(s.url, 500),
    title: str(s.title, 200),
    thought: str(s.thought, 500),
    actions: Array.isArray(s.actions) ? (s.actions.slice(0, 8) as AgentStep["actions"]) : [],
    results: Array.isArray(s.results) ? s.results.slice(0, 8).map((x) => str(x, 300)) : [],
    inTokens: num(s.inTokens),
    outTokens: num(s.outTokens),
    ms: num(s.ms),
    model: str(s.model, 120) || undefined,
    image,
  };
  // Only the last few screenshots are kept in memory.
  patchRun(id, (r) => ({ ...r, wait: undefined, status: r.status === "starting" ? "running" : r.status, steps: [...r.steps.map((x, i) => (i < r.steps.length - 4 ? { ...x, image: undefined } : x)), step] }));
  return true;
}

function agentAsk(payload: unknown) {
  const id = runOf(payload);
  const text = str((payload as { text?: unknown }).text, 400);
  return new Promise<"approve" | "skip" | "stop">((resolve) => {
    patchRun(id, (r) => ({ ...r, status: "asking", ask: { text, resolve } }));
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) new Notification("Coverage agent needs your OK", { body: text });
  });
}

function agentDone(payload: unknown) {
  const id = runOf(payload);
  const res = ((payload as { result?: Record<string, unknown> }).result ?? {}) as Record<string, unknown>;
  const outcome = str(res.outcome, 20) as AgentRunState["status"];
  patchRun(id, (r) => ({
    ...r,
    ask: undefined,
    wait: undefined,
    status: ["done", "gave_up", "stopped", "error", "blocked", "max_steps"].includes(outcome) ? outcome : "error",
    answer: str(res.answer, 1500),
    totals: { steps: num(res.steps), inTokens: num(res.inTokens), outTokens: num(res.outTokens), screenshots: num(res.screenshots) },
  }));
  finish(id);
  return true;
}

export const AGENT_HANDLERS: Record<string, (payload: unknown) => unknown> = { agentStep, agentAsk, agentDone };
