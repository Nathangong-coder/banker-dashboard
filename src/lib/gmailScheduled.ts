"use client";

import { useStore } from "./store";
import type { Contact } from "./types";

/**
 * Gmail's Schedule send → contacts (owner, 2026-11-23 audit: 16 emails were scheduled for Nov 24 and the dashboard
 * knew 5; Rohan Desai showed as "went quiet" with a check-in already scheduled). Each contact gets the earliest
 * future send to them as `scheduledAt` (Cold outreach shows them as Scheduled, Warm follow-ups and the 9 PM text skip
 * them); a scheduled time that's no longer in Gmail is cleared (you sent it early or cancelled it). The list itself is
 * kept for Ongoing outreach, with its labels (a "DO NOT SEND" / "HOLD" label on a scheduled email is flagged there).
 */
type Item = { at: string; to: string[]; subject: string; labels: string[]; threadId: string };

let running: Promise<number> | null = null;

/**
 * Gmail's Scheduled folder: through your connected Google account (server), else this tab's own Gmail access
 * (owner, 2026-11-30: emails stayed "Waiting: not in Gmail's Scheduled yet" because only the server path existed).
 * `interactive` may open Google's window; background runs never do. null = Gmail couldn't be read.
 */
async function readScheduled(interactive: boolean): Promise<Item[] | null> {
  const st = useStore.getState();
  if (st.settings.server?.id) {
    const { serverCall } = await import("./serverSync");
    const r = await serverCall<{ read: boolean; items: Item[] }>("/api/server/scheduled", {}).catch(() => null);
    if (r?.read) return r.items;
  }
  const { googleClientId } = await import("./keys");
  const gmail = await import("./gmail");
  const clientId = googleClientId(st.settings);
  if (!clientId) return null;
  if (!interactive && !(await gmail.gmailReadableQuietly(clientId))) return null;
  await gmail.connectGmail(clientId);
  const queue = await gmail.outgoingQueue(clientId, 100);
  return queue.filter((q) => q.kind === "scheduled" && q.at).map((q) => ({ at: q.at!, to: q.to.map((e) => e.toLowerCase()), subject: q.subject, labels: [], threadId: "" }));
}

/** Reads Gmail's Scheduled folder and updates everyone. Returns the number of people changed, or -1 if Gmail couldn't be read. */
export function applyGmailScheduled(opts: { interactive?: boolean } = {}): Promise<number> {
  if (running) return running;
  running = (async () => {
    const items = await readScheduled(!!opts.interactive);
    if (!items) return -1;
    const r = { items };
    const now = Date.now();
    const soonest = new Map<string, string>();
    for (const it of r.items) {
      if (Date.parse(it.at) <= now) continue;
      for (const e of it.to) if (!soonest.has(e) || it.at < soonest.get(e)!) soonest.set(e, it.at);
    }
    const patches: { id: string; patch: Partial<Contact> }[] = [];
    for (const c of useStore.getState().contacts) {
      const at = [c.email, ...(c.aliases ?? [])].filter(Boolean).map((e) => soonest.get(e.trim().toLowerCase())).filter((x): x is string => !!x).sort()[0];
      const future = c.scheduledAt && Date.parse(c.scheduledAt) > now;
      if (at && at !== c.scheduledAt) patches.push({ id: c.id, patch: { scheduledAt: at } });
      else if (!at && future) patches.push({ id: c.id, patch: { scheduledAt: undefined } });
    }
    // The "to schedule in Gmail" list: confirmed only by what's really in Gmail's Scheduled folder (lib/handoff.ts).
    const { confirmHandoff } = await import("./handoff");
    const confirmed = confirmHandoff(useStore.getState().contacts, r.items, now);
    for (const p of confirmed) {
      const i = patches.findIndex((x) => x.id === p.id);
      if (i >= 0) patches[i] = { id: p.id, patch: { ...patches[i].patch, ...p.patch } };
      else patches.push(p);
    }
    if (patches.length) useStore.getState().updateContacts(patches);
    useStore.getState().setOffSheet({ scheduled: r.items, scheduledCheckedAt: new Date().toISOString() });
    // Emails that left Gmail's Scheduled folder because they went out (owner, 2026-12-16: Dhilan, Amanda, Sean
    // Macsween stayed on Scheduled after 9 AM): read those conversations, then settle the hand-offs again.
    const { handoffsToCheck } = await import("./handoff");
    const check = handoffsToCheck(useStore.getState().contacts, now);
    if (check.length) {
      const { syncLedgers } = await import("./ledgerSync");
      await syncLedgers({ ids: check, force: true }).catch(() => 0);
      const again = confirmHandoff(useStore.getState().contacts, r.items, Date.now());
      if (again.length) useStore.getState().updateContacts(again);
      return patches.length + again.length;
    }
    return patches.length;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Labels that mean "don't send this" on a scheduled email. */
export const STOP_LABEL = /do not send|moved on|hold/i;
