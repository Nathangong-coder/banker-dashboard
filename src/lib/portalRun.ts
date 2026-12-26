"use client";

import { create } from "zustand";
import { useStore } from "./store";
import { sendCommand, useExtension } from "./applyBridge";
import { buildRecords, STAGE_TO_JOB, type RecordInput } from "./appRecords";
import type { JobApplication, PortalState } from "./apply";
import { canonBank } from "./banks";
import { targetSummer } from "./programs";
import { applyPortalMiss, applyPortalRead, dailyTargets, dayOf, portalRows, portalTargets, readOf, type PortalTarget } from "./portalRead";
import { uid } from "./util";
import { toast } from "@/components/ui";

/**
 * "Check portals" (owner, 2026-12-26): asks the extension to read the Workday portals of the firms you applied to and
 * files what each one says on its application (lib/portalRead.ts). The extension reports to this tab only, with this
 * run's id. A portal that needs you to sign in keeps its tab open and is read whenever you do, so its answer can come
 * long after the run ended (or after this tab was reloaded): the last runs' ids stay valid for this tab.
 */
interface PortalRunState {
  running: boolean;
  /** The once-a-day check: no toasts. */
  quiet: boolean;
  pos: number;
  total: number;
  /** The portal being read now (its key). */
  current?: string;
  /** Portals whose sign-in tab is open and waiting for you. */
  waiting: string[];
}
export const usePortalRun = create<PortalRunState>(() => ({ running: false, quiet: false, pos: 0, total: 0, waiting: [] }));

const RUNS_KEY = "coverage:portalRuns";
type KeptRun = { id: string; targets: PortalTarget[] };
function keptRuns(): KeptRun[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(RUNS_KEY) ?? "[]") as KeptRun[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function keepRun(run: KeptRun) {
  try {
    sessionStorage.setItem(RUNS_KEY, JSON.stringify([run, ...keptRuns()].slice(0, 3)));
  } catch {
    // Blocked storage: only a reload while a sign-in waits would miss its answer.
  }
}
let last: KeptRun | null = null;

/** What the Status tab's records are built from (the same input everywhere). */
export function recordInput(s: Pick<ReturnType<typeof useStore.getState>, "apply" | "targets" | "coverage" | "settings">): RecordInput {
  return {
    jobs: s.apply.jobs,
    sheetApps: s.targets.filter((t) => t.applied?.length).map((t) => ({ firm: t.name, apps: t.applied! })),
    board: s.coverage.processAt ?? {},
    bankNames: Object.fromEntries(s.targets.map((t) => [canonBank(t.name), t.name])),
    targetSummer: targetSummer([s.apply.profile.gradDate, s.settings.profile.year]),
  };
}

export function currentTargets(): PortalTarget[] {
  const s = useStore.getState();
  return portalTargets(buildRecords(recordInput(s)), s.apply.jobs, s.apply.finder?.boards ?? []);
}

export async function checkPortals({ quiet = false } = {}): Promise<void> {
  if (usePortalRun.getState().running) return;
  const { features, build } = useExtension.getState();
  if (!features.portalCheck) {
    if (!quiet) toast.err(build === "test" ? "Turn on “Check my application portals” in the extension's Options, then reload this tab." : "Checking portals needs the extension's test build.");
    return;
  }
  const all = currentTargets();
  const targets = quiet ? dailyTargets(all, useStore.getState().apply.portals) : all;
  if (!targets.length) {
    if (!quiet) toast.info("None of the firms you applied to has a Workday portal Coverage knows. Add the job's own link and it's found from there.");
    return;
  }
  const run: KeptRun = { id: crypto.randomUUID(), targets };
  last = run;
  keepRun(run);
  usePortalRun.setState({ running: true, quiet, pos: 0, total: targets.length, current: undefined, ...(quiet ? {} : { waiting: [] }) });
  try {
    const r = await sendCommand<{ started: boolean }>("checkPortals", { runId: run.id, quiet, portals: targets.map(({ key, url, firm }) => ({ key, url, firm })) });
    if (!r?.started) usePortalRun.setState({ running: false });
  } catch (e) {
    usePortalRun.setState({ running: false });
    if (!quiet) toast.err(e instanceof Error ? e.message : String(e));
  }
}

export const stopPortals = () => sendCommand("stopPortals", {}).catch(() => undefined);

/** Brings a waiting portal's sign-in tab to the front (or says it's gone). */
export async function showPortal(key: string) {
  const r = await sendCommand<{ found: boolean }>("showPortal", { key }).catch(() => null);
  if (r?.found) return;
  usePortalRun.setState((s) => ({ waiting: s.waiting.filter((k) => k !== key) }));
  toast.info("That sign-in tab was closed. Press Check portals again.");
}

/** At most once a day, only portals read before (Shell). The day is marked first, so a failure doesn't retry all day. */
export async function dailyPortalCheck(): Promise<void> {
  if (!useExtension.getState().features.portalCheck || usePortalRun.getState().running) return;
  const today = dayOf(new Date());
  const { portalsDay, portals } = useStore.getState().apply;
  if (portalsDay === today || !dailyTargets(currentTargets(), portals).length) return;
  useStore.getState().setApply((a) => ({ ...a, portalsDay: today }));
  await checkPortals({ quiet: true });
}

/** An application that's in their portal but not on your list: onto My list, with what the portal says. */
export function trackPortalRow(key: string, index: number) {
  useStore.getState().setApply((a) => {
    const st = a.portals?.[key];
    const row = st?.others?.[index];
    if (!st || !row) return a;
    const at = new Date().toISOString();
    const job: JobApplication = {
      id: uid("job"),
      company: st.firm,
      role: row.title,
      url: row.url ?? "",
      status: STAGE_TO_JOB[row.stage],
      createdAt: at,
      portalRead: readOf({ ...row }, undefined, st.at ?? at),
    };
    return { ...a, jobs: [job, ...a.jobs], portals: { ...a.portals, [key]: { ...st, others: st.others!.filter((_, i) => i !== index) } } };
  });
}

// ---------------------------------------------------------------- what the extension reports

/** This tab's run a message belongs to, and the portal it's about. Anything else is refused. */
function ownTarget(p: Record<string, unknown>): PortalTarget | null {
  const run = [last, ...keptRuns()].find((r) => r && r.id === p.runId);
  if (!run) throw new Error("Not this tab's portal check.");
  return run.targets.find((t) => t.key === p.key) ?? null;
}

const MISSES = new Set<PortalState["state"]>(["signin", "access", "unknown", "error", "stopped"]);

function rowsIn(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const t = ownTarget(p);
  if (!t) return { matched: 0 };
  const rows = portalRows(p.rows, typeof p.lang === "string" ? p.lang : "");
  const expected = typeof p.expected === "number" ? p.expected : null;
  const short = expected === null || expected > rows.length;
  const at = new Date().toISOString();
  let matched = 0;
  useStore.getState().setApply((a) => {
    const r = applyPortalRead(a, t, rows, at, short ? `Read ${rows.length}${expected === null ? "" : ` of ${expected}`}: open it to see the rest.` : undefined);
    matched = r.matched;
    return r.apply;
  });
  const { running, waiting } = usePortalRun.getState();
  usePortalRun.setState({ waiting: waiting.filter((k) => k !== t.key) });
  if (!running) toast.ok(`${t.firm}: read ${rows.length} application${rows.length === 1 ? "" : "s"} from their portal.`);
  return { matched };
}

function status(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const t = ownTarget(p);
  const note = typeof p.note === "string" ? p.note.slice(0, 300) : undefined;
  if (p.done === true) {
    const { quiet, waiting } = usePortalRun.getState();
    if (p.runId === last?.id) {
      usePortalRun.setState({ running: false, current: undefined });
      const read = Number(p.read) || 0;
      if (!quiet) toast.ok([`Read ${read} portal${read === 1 ? "" : "s"}.`, waiting.length ? `${waiting.length} need${waiting.length === 1 ? "s" : ""} you to sign in.` : "", note ?? ""].filter(Boolean).join(" "));
    }
    return {};
  }
  if (!t) return {};
  if (p.state === "reading") {
    usePortalRun.setState({ current: t.key, pos: Number(p.pos) || 0, total: Number(p.total) || 0 });
    return {};
  }
  const state = p.state as Exclude<PortalState["state"], "read">;
  if (!MISSES.has(state)) return {};
  useStore.getState().setApply((a) => applyPortalMiss(a, t, state, note, new Date().toISOString()));
  usePortalRun.setState((s) => ({ waiting: p.open === true ? [...new Set([...s.waiting, t.key])] : s.waiting.filter((k) => k !== t.key) }));
  return {};
}

export const PORTAL_HANDLERS: Record<string, (payload: unknown) => unknown> = { portalRows: rowsIn, portalStatus: status };
