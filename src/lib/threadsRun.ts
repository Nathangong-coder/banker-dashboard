"use client";

import { create } from "zustand";
import { useStore } from "./store";
import { useSession } from "./session";
import { serverCall } from "./serverSync";
import { bankDomains, personalDomain } from "./offSheet";
import type { BankerThread } from "./bankerThreads";
import type { Contact } from "./types";

/**
 * Conversations, browser side (owner, 2026-12-16): asks the server for every banker thread (api/server/threads) and
 * keeps the answer in this browser (localStorage, per account: it's a cache of Gmail, so it isn't synced and never
 * grows the account). "No reply needed" marks are kept the same way, by thread id.
 */
interface ThreadsCache {
  at: string;
  threads: BankerThread[];
  found: number;
  partial?: boolean;
}

const ns = () => useSession.getState().user?.id ?? useSession.getState().mode;
const KEY = () => `coverage:threads:${ns()}`;
const DONE_KEY = () => `coverage:threadsDone:${ns()}`;
const read = <T,>(k: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "") as T;
  } catch {
    return fallback;
  }
};

export const useThreads = create<{ cache: ThreadsCache | null; done: Record<string, string>; busy: boolean; noAccess: boolean; error?: string }>(() => ({ cache: null, done: {}, busy: false, noAccess: false }));

export function loadThreadsCache() {
  if (useSession.getState().mode === "demo") {
    useThreads.setState({ cache: { at: new Date().toISOString(), threads: demoThreads(useStore.getState().contacts), found: 0 }, done: read(DONE_KEY(), {}) });
    return;
  }
  useThreads.setState({ cache: read<ThreadsCache | null>(KEY(), null), done: read(DONE_KEY(), {}) });
}

/** The bank domains to search: every domain a tracked banker uses, plus the built-in bank domains. */
export function threadDomains(contacts: Contact[]) {
  return Object.keys(bankDomains(contacts))
    .filter((d) => !personalDomain(d) && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))
    .slice(0, 300);
}

let running: Promise<void> | null = null;
export function refreshThreads(): Promise<void> {
  if (useSession.getState().mode === "demo") return Promise.resolve(loadThreadsCache());
  if (running) return running;
  running = (async () => {
    useThreads.setState({ busy: true, error: undefined });
    try {
      const domains = threadDomains(useStore.getState().contacts);
      const r = await serverCall<{ read: boolean; threads: BankerThread[]; found?: number; partial?: boolean }>("/api/server/threads", { domains });
      if (!r.read) {
        useThreads.setState({ noAccess: true });
        return;
      }
      const cache: ThreadsCache = { at: new Date().toISOString(), threads: r.threads, found: r.found ?? r.threads.length, partial: r.partial };
      localStorage.setItem(KEY(), JSON.stringify(cache));
      useThreads.setState({ cache, noAccess: false });
    } catch (e) {
      useThreads.setState({ error: (e as Error).message });
    } finally {
      useThreads.setState({ busy: false });
      running = null;
    }
  })();
  return running;
}

/** "No reply needed" on a thread (or undo it). */
export function setThreadDone(id: string, on: boolean) {
  const done = { ...useThreads.getState().done };
  if (on) done[id] = new Date().toISOString();
  else delete done[id];
  localStorage.setItem(DONE_KEY(), JSON.stringify(done));
  useThreads.setState({ done });
}

/** The demo has no Gmail: one thread per emailed demo person, from what the demo already says about them. */
function demoThreads(contacts: Contact[]): BankerThread[] {
  const out: BankerThread[] = [];
  for (const c of contacts) {
    if (!c.email || !c.sentAt) continue;
    const msgs = c.mail?.messages ?? [];
    const inn = msgs.filter((m) => m.dir === "in").length || (c.repliedAt ? 1 : 0);
    const outN = msgs.filter((m) => m.dir === "out").length || 1 + (c.followUps ?? 0);
    const last = msgs[msgs.length - 1];
    const lastAt = last?.at ?? c.lastHeardAt ?? c.lastEmailedAt ?? c.lastTouchAt ?? c.sentAt;
    out.push({
      id: c.threadId ?? `demo-${c.id}`,
      subject: (msgs[0]?.subject ?? "UCLA Student Seeking to Connect").replace(/^re:\s*/i, ""),
      snippet: last?.snippet ?? (c.lastReply?.text ?? "Hi, I hope this email finds you well! My name is…").slice(0, 140),
      firstAt: msgs[0]?.at ?? c.sentAt,
      lastAt,
      count: inn + outN,
      inCount: inn,
      outCount: outN,
      lastDir: last ? last.dir : c.lastHeardAt && c.lastHeardAt > (c.lastEmailedAt ?? c.sentAt) ? "in" : "out",
      people: [{ name: c.name, email: c.email.toLowerCase() }],
    });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
