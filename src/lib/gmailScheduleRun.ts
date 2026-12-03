"use client";

import { useStore } from "./store";
import { handoffItems } from "./handoff";
import { sendCommand } from "./applyBridge";
import type { Contact } from "./types";

/**
 * A (owner, 2026-11-23): the extension opens each waiting draft in your Gmail tab and uses Gmail's own Schedule send
 * at its time (extension/background.js#scheduleInGmail). What it reports is only used for failures; success is read
 * back from Gmail's Scheduled folder (lib/gmailScheduled.ts → lib/handoff.ts#confirmHandoff). Returns a summary line.
 */
type Result = { id: string; ok: boolean; error?: string; by?: "script" | "agent"; model?: string };

export async function runGmailSchedule(): Promise<string> {
  const moved = await prepare();
  const items = handoffItems(useStore.getState().contacts);
  if (!items.length) return "Nothing waiting to be scheduled.";
  // The browser agent (Agent page): when the fixed steps can't do one, or every time (settings.agent.gmail).
  const ag = useStore.getState().settings.agent;
  const how = ag?.gmail ?? "fallback";
  const agent = how !== "script" && ag?.model ? { agent: ag.model, vision: ag.vision, onlyAgent: how === "agent" } : {};
  // ~20 s per email for the script (open the draft, the picker, Gmail's confirmation); up to ~2 min when the agent works on it.
  const r = await sendCommand<{ results: Result[] }>(
    "scheduleInGmail",
    { items: items.map((i) => ({ id: i.id, to: i.to, subject: i.subject, messageId: i.messageId, threadId: i.threadId, at: i.at })), ...agent },
    60_000 + items.length * ("agent" in agent ? 150_000 : 30_000),
  );
  const now = new Date().toISOString();
  const failed = r.results.filter((x) => !x.ok);
  const st = useStore.getState();
  st.updateContacts(
    failed.map((f) => {
      const c = st.contacts.find((x) => x.id === f.id);
      return { id: f.id, patch: { gmailSchedule: c?.gmailSchedule ? { ...c.gmailSchedule, state: "failed" as const, error: f.error ?? "unknown error", updatedAt: now } : undefined } };
    }),
  );
  // Confirm from Gmail itself (needs the server's read access; otherwise they stay "waiting" until the next sync).
  const { applyGmailScheduled } = await import("./gmailScheduled");
  await applyGmailScheduled().catch(() => 0);
  const ok = r.results.length - failed.length;
  const note = moved ? ` ${moved} whose time had passed got the next open slot.` : "";
  const byAgent = r.results.filter((x) => x.ok && x.by === "agent");
  const agentNote = byAgent.length ? ` The AI agent (${byAgent[0].model}) did ${byAgent.length} of them by reading the screen.` : "";
  return `${ok} scheduled in Gmail${failed.length ? `, ${failed.length} not (${failed[0].error})` : ""}.${note}${agentNote} Each turns "In Gmail" once Gmail's Scheduled folder shows it.`;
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
  for (const c of waiting(st.contacts)) {
    const g = c.gmailSchedule!;
    if (g.threadId) continue;
    const ids = clientId ? await draftIds(clientId, g.draftId).catch(() => undefined) : undefined;
    if (ids === null) patches.push({ id: c.id, patch: { gmailSchedule: { ...g, state: "failed", error: "the Gmail draft is gone (sent or deleted)", updatedAt: now } } });
    else if (ids) patches.push({ id: c.id, patch: { gmailSchedule: { ...g, messageId: ids.messageId, threadId: ids.threadId } } });
    // Gmail not readable here: a follow-up sits in their thread; a first email's thread id is its message id.
    else if (g.step !== 0 && c.threadId) patches.push({ id: c.id, patch: { gmailSchedule: { ...g, threadId: c.threadId } } });
  }
  if (patches.length) useStore.getState().updateContacts(patches);
  return moved;
}
