"use client";

import { gmailModify } from "./gmail";
import { googleClientId } from "./keys";
import { useStore } from "./store";
import type { InboxThread } from "./inboxSort";

/**
 * Inbox cleanup in Gmail (lib/inboxSort.ts decides). Reading and archiving use the Gmail "modify" permission, asked for
 * on the click (the same one Gmail labels use). Archive = Gmail's own Archive (the INBOX label comes off; nothing is
 * deleted); every run is logged in this browser with Undo.
 */

type Call = NonNullable<Awaited<ReturnType<typeof gmailModify>>>;
type Header = { name: string; value: string };
type Msg = { id: string; labelIds?: string[]; internalDate: string; snippet?: string; payload?: { headers?: Header[] } };

const LOG_KEY = "coverage:inboxCleanups";
export interface CleanupRun {
  at: string;
  ids: string[];
  subjects: string[];
  undone?: boolean;
}

async function call(interactive = true): Promise<Call> {
  const id = googleClientId(useStore.getState().settings);
  if (!id) throw new Error("Connect Gmail first (Settings → Email).");
  const c = await gmailModify(id, interactive);
  if (!c) throw new Error("Gmail needs your OK: press the button again.");
  return c;
}

const parseFrom = (v = "") => {
  const m = v.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim(), email: m[2].trim().toLowerCase() } : { name: "", email: v.trim().toLowerCase() };
};

/** The inbox's threads, newest first (≤ `max`). */
export async function readInbox(max = 300, onProgress?: (done: number, total: number) => void): Promise<InboxThread[]> {
  const c = await call();
  const ids: string[] = [];
  let page: string | undefined;
  do {
    const r = await c<{ threads?: { id: string }[]; nextPageToken?: string }>(`/threads?labelIds=INBOX&maxResults=100${page ? `&pageToken=${page}` : ""}`);
    ids.push(...(r.threads ?? []).map((t) => t.id));
    page = r.nextPageToken;
  } while (page && ids.length < max);
  const out: InboxThread[] = [];
  const todo = ids.slice(0, max);
  for (let i = 0; i < todo.length; i += 10) {
    const part = await Promise.all(
      todo.slice(i, i + 10).map((id) =>
        c<{ id: string; messages?: Msg[] }>(`/threads/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`).catch(() => null),
      ),
    );
    for (const t of part) {
      const msgs = t?.messages ?? [];
      // The newest message someone else sent (your own reply on top doesn't make it yours).
      const last = msgs[msgs.length - 1];
      if (!t || !last) continue;
      const theirs = [...msgs].reverse().find((m) => !(m.labelIds ?? []).includes("SENT")) ?? last;
      const h = (m: Msg, n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
      const from = parseFrom(h(theirs, "from"));
      out.push({
        id: t.id,
        from: from.email,
        fromName: from.name,
        subject: h(msgs[0], "subject") || "(no subject)",
        snippet: last.snippet ?? "",
        at: new Date(Number(last.internalDate)).toISOString(),
        labels: [...new Set(msgs.flatMap((m) => m.labelIds ?? []))],
        count: msgs.length,
      });
    }
    onProgress?.(Math.min(i + 10, todo.length), todo.length);
  }
  return out;
}

export function cleanupLog(): CleanupRun[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]") as CleanupRun[];
  } catch {
    return [];
  }
}
const saveLog = (runs: CleanupRun[]) => localStorage.setItem(LOG_KEY, JSON.stringify(runs.slice(0, 10)));

async function setInbox(ids: string[], inbox: boolean) {
  const c = await call();
  const done: string[] = [];
  for (let i = 0; i < ids.length; i += 10)
    await Promise.all(
      ids.slice(i, i + 10).map((id) =>
        c(`/threads/${id}/modify`, { method: "POST", body: JSON.stringify(inbox ? { addLabelIds: ["INBOX"] } : { removeLabelIds: ["INBOX"] }) })
          .then(() => done.push(id))
          .catch(() => undefined),
      ),
    );
  return done;
}

/** Archive these threads (only the ones you left ticked). Returns the run for Undo. */
export async function archiveThreads(threads: InboxThread[]): Promise<CleanupRun> {
  const done = await setInbox(threads.map((t) => t.id), false);
  const run: CleanupRun = { at: new Date().toISOString(), ids: done, subjects: threads.filter((t) => done.includes(t.id)).map((t) => t.subject).slice(0, 50) };
  saveLog([run, ...cleanupLog()]);
  return run;
}

/** Put a run's threads back in the inbox. */
export async function undoCleanup(at: string) {
  const runs = cleanupLog();
  const run = runs.find((r) => r.at === at);
  if (!run || run.undone) return 0;
  const back = await setInbox(run.ids, true);
  saveLog(runs.map((r) => (r.at === at ? { ...r, undone: true } : r)));
  return back.length;
}
