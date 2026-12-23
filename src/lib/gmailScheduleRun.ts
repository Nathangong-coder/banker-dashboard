"use client";

import { addRace, readRace } from "./apply";
import { useStore } from "./store";
import { afterScheduleRun, handoffItems, type RunResult } from "./handoff";
import { sendCommand, useExtension } from "./applyBridge";
import type { Contact } from "./types";
import { pool } from "./util";
import { toast } from "@/components/ui";

/**
 * A (owner, 2026-11-23): the extension opens each waiting draft in your Gmail tab and uses Gmail's own Schedule send
 * at its time (extension/background.js#scheduleInGmail). What it reports is only used for failures; success is read
 * back from Gmail's Scheduled folder (lib/gmailScheduled.ts → lib/handoff.ts#confirmHandoff). Returns a summary line.
 */
type Result = RunResult & { model?: string; step?: string };

/** The last runs, per email, so a failure can be explained at a glance (Outgoing → To schedule in Gmail → Last runs). */
export interface ScheduleRunLog {
  at: string;
  items: { name: string; ok: boolean; error?: string; by?: string }[];
}
const LOG_KEY = "coverage:gmailScheduleRuns";
export function scheduleRunLog(): ScheduleRunLog[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]") as ScheduleRunLog[];
  } catch {
    return [];
  }
}
function keepLog(run: ScheduleRunLog) {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify([run, ...scheduleRunLog()].slice(0, 10)));
    window.dispatchEvent(new Event("coverage:schedule-log"));
  } catch {
    // Storage full or blocked: the statuses on each email still say what happened.
  }
}

/**
 * Run the extension in the background and say when Gmail confirms (owner, 2026-12-15: "see how long it takes to send
 * an email"; measured ~28 s of waiting, ~20 s of it the dialog sitting on the extension's Gmail run). The emails are
 * already on "To schedule in Gmail" (they show as "waiting for Gmail" under Scheduled), so nothing has to wait. One
 * run at a time: asking again while one runs re-runs once it ends (it picks up whatever is waiting then).
 */
/**
 * Opens the extension's Gmail window in the background the moment you press Schedule, so Gmail is loading while the
 * drafts are checked and labelled. An older extension doesn't know the command: nothing happens. `off` = not needed.
 */
export function warmGmail(off = false) {
  if (running || !useExtension.getState().features.gmailSchedule) return;
  void sendCommand("warmGmail", { off }).catch(() => undefined);
}

let running: Promise<void> | null = null;
let again = false;
export function startGmailSchedule(n: number): string {
  if (running) again = true;
  else
    running = (async () => {
      try {
        do {
          again = false;
          try {
            toast.ok(await runGmailSchedule());
          } catch (e) {
            toast.err(`Couldn't schedule in Gmail: ${(e as Error).message}`);
          }
        } while (again);
      } finally {
        running = null;
      }
    })();
  return `Scheduling ${n === 1 ? "it" : `all ${n}`} in Gmail now (the extension works in its own window). You'll get a note when Gmail confirms.`;
}

export async function runGmailSchedule(): Promise<string> {
  const moved = await prepare();
  const items = handoffItems(useStore.getState().contacts);
  if (!items.length) return "Nothing waiting to be scheduled.";
  // The browser agent backs the fixed steps up by default (owner, 2026-12-03: "use agents as a default, at least as a
  // backup"): your agent model, else your main AI model (lib/agentRun.ts#agentModelOf).
  const ag = useStore.getState().settings.agent;
  const how = ag?.gmail ?? "fallback";
  const { agentModelOf } = await import("./agentRun");
  const model = agentModelOf(useStore.getState().settings);
  const agent = how !== "script" && model ? { agent: model, vision: ag?.vision, onlyAgent: how === "agent" } : {};
  const sent = items.map((i) => i.id);
  const began = Date.now();
  const names = new Map(items.map((i) => [i.id, i.name]));
  let r: { results: Result[] };
  try {
    // ~20 s per email for the script (open the draft, the picker, Gmail's confirmation); up to ~2 min when the agent works on it.
    r = await sendCommand<{ results: Result[] }>(
      "scheduleInGmail",
      { items: items.map((i) => ({ id: i.id, to: i.to, subject: i.subject, messageId: i.messageId, threadId: i.threadId, at: i.at })), ...agent },
      60_000 + items.length * ("agent" in agent ? 150_000 : 30_000),
    );
  } catch (e) {
    // No answer at all: every email says why instead of sitting on "waiting".
    const msg = (e as Error).message;
    const st = useStore.getState();
    st.updateContacts(afterScheduleRun(st.contacts, sent, sent.map((id) => ({ id, ok: false, error: `the extension didn't finish: ${msg}` }))));
    keepLog({ at: new Date().toISOString(), items: sent.map((id) => ({ name: names.get(id) ?? id, ok: false, error: msg })) });
    // The extension often keeps going after the wait runs out (owner, 2026-12-16: 5 emails marked "didn't finish"
    // were all in Gmail's Scheduled folder): look again in a minute and in four.
    recheckLater();
    throw e;
  }
  const results = Array.isArray(r?.results) ? r.results : [];
  // Kept with the other timings (Applications → Speed & benchmark), next to what other tools took.
  const did = results.filter((x) => x.ok).length;
  const race = readRace({ tool: "Coverage", kind: "email", site: "mail.google.com", ms: Date.now() - began, firstMs: 0, done: did, total: items.length });
  if (race) useStore.getState().setApply((a) => ({ ...a, races: addRace(a.races, race) }));
  {
    const st = useStore.getState();
    st.updateContacts(afterScheduleRun(st.contacts, sent, results));
  }
  // Confirm from Gmail itself; a "done" Gmail doesn't show is a failure too (needs the server's read access, else
  // they stay "waiting" until the next read).
  const { applyGmailScheduled } = await import("./gmailScheduled");
  const read = await applyGmailScheduled().catch(() => -1);
  if (read >= 0) {
    const st = useStore.getState();
    st.updateContacts(afterScheduleRun(st.contacts, sent, results, true));
  }
  const after = useStore.getState().contacts;
  const state = (id: string) => after.find((c) => c.id === id)?.gmailSchedule;
  // Gmail's Scheduled folder can lag a few seconds behind the "Send scheduled" banner (Lena Chen showed "said done,
  // but it isn't in Gmail's Scheduled folder" while it was): look again for anything that failed.
  if (sent.some((id) => state(id)?.state === "failed")) recheckLater();
  keepLog({
    at: new Date().toISOString(),
    items: sent.map((id) => {
      const res = results.find((x) => x.id === id);
      const g = state(id);
      return { name: names.get(id) ?? id, ok: g?.state === "scheduled" || (!!res?.ok && g?.state !== "failed"), error: g?.state === "failed" ? g.error : undefined, by: res?.by };
    }),
  });
  const failed = sent.filter((id) => state(id)?.state === "failed");
  const ok = sent.length - failed.length;
  const note = moved ? ` ${moved} whose time had passed got the next open slot.` : "";
  const byAgent = results.filter((x) => x.ok && x.by === "agent");
  const agentNote = byAgent.length ? ` The AI agent (${byAgent[0].model}) did ${byAgent.length} of them by reading the screen.` : "";
  const firstErr = failed.length ? state(failed[0])?.error : "";
  return `${ok} scheduled in Gmail${failed.length ? `, ${failed.length} not (${names.get(failed[0])}: ${firstErr})` : ""}.${note}${agentNote}${read >= 0 ? "" : " Each turns \"In Gmail\" once Gmail's Scheduled folder shows it."}`;
}

/**
 * Before handing the list to the extension (owner, 2026-12-01: "the scheduled send thing doesn't work still"):
 * 1. a time that has passed (or is under 5 minutes away) gets the next open slot, as when it was listed; the
 *    extension refuses past times, so such an item used to sit on "waiting" for good;
 * 2. each draft's thread id, which the extension opens it by (#drafts/<thread id>); a draft gone from Gmail fails
 *    here with that reason. Returns how many got a new time.
 */
async function prepare(): Promise<number> {
  const waiting = (cs: Contact[]) => cs.filter((c) => c.gmailSchedule?.state === "waiting" && !c.serverSend && c.email);
  const soon = Date.now() + 5 * 60_000;
  const late = waiting(useStore.getState().contacts).filter((c) => Date.parse(c.gmailSchedule!.at) < soon);
  let moved = 0;
  if (late.length) {
    const { listDrafts } = await import("./handoffActions");
    const asDraft = (c: Contact) => ({ c, draftId: c.gmailSchedule!.draftId, messageId: c.gmailSchedule!.messageId, subject: c.gmailSchedule!.subject, step: c.gmailSchedule!.step });
    // listDrafts writes a fresh entry: keep a thread id already known.
    const threads = new Map(late.map((c) => [c.id, c.gmailSchedule!.threadId]));
    moved += await listDrafts(late.filter((c) => c.gmailSchedule!.step !== -1).map(asDraft));
    moved += await listDrafts(late.filter((c) => c.gmailSchedule!.step === -1).map(asDraft), { checkIn: true });
    const st = useStore.getState();
    st.updateContacts(
      st.contacts.filter((c) => threads.get(c.id) && c.gmailSchedule && !c.gmailSchedule.threadId).map((c) => ({ id: c.id, patch: { gmailSchedule: { ...c.gmailSchedule!, threadId: threads.get(c.id) } } })),
    );
  }
  const st = useStore.getState();
  const { googleClientId } = await import("./keys");
  const { draftIds } = await import("./gmail");
  const clientId = googleClientId(st.settings);
  const now = new Date().toISOString();
  const patches: { id: string; patch: Partial<Contact> }[] = [];
  // All at once, a few at a time (one after the other, 10 emails took ~3 s of looking up).
  await pool(waiting(st.contacts).filter((c) => !c.gmailSchedule!.threadId), 6, async (c) => {
    const g = c.gmailSchedule!;
    const ids = clientId ? await draftIds(clientId, g.draftId).catch(() => undefined) : undefined;
    if (ids === null) patches.push({ id: c.id, patch: { gmailSchedule: { ...g, state: "failed", error: "the Gmail draft is gone (sent or deleted)", updatedAt: now } } });
    else if (ids) patches.push({ id: c.id, patch: { gmailSchedule: { ...g, messageId: ids.messageId, threadId: ids.threadId } } });
    // Gmail not readable here: a follow-up sits in their thread; a first email's thread id is its message id.
    else if (g.step !== 0 && c.threadId) patches.push({ id: c.id, patch: { gmailSchedule: { ...g, threadId: c.threadId } } });
  });
  if (patches.length) useStore.getState().updateContacts(patches);
  return moved;
}

/** Re-read Gmail's Scheduled folder after 1 and 4 minutes (confirms or clears failed hand-offs). */
function recheckLater() {
  if (typeof window === "undefined") return;
  for (const ms of [60_000, 240_000])
    window.setTimeout(() => {
      void import("./gmailScheduled").then((m) => m.applyGmailScheduled().catch(() => -1));
    }, ms);
}
