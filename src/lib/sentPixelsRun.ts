"use client";

import { create } from "zustand";
import { reconcileSent, type SentMail, type UntrackedMail } from "./sentPixels";
import { serverCall } from "./serverSync";
import { useSession } from "./session";
import { useStore } from "./store";

/**
 * Reads your Sent folder (api/server/sent-pixels) and brings open tracking in line with it. Runs with the background
 * jobs and when Email tracking opens. The first run in a browser goes back to when tracking began, later ones 3 days
 * before the last. The emails that went out without the image stay in this browser (localStorage), not in your account.
 */
interface SentCache {
  /** Everything up to here was read. */
  at: string;
  from: string;
  untracked: UntrackedMail[];
}

const DAY = 86_400_000;
const MAX_DAYS = 120;
const MAX_KEPT = 1000;
const KEY = () => `coverage:sentPixels:v1:${useSession.getState().user?.id ?? useSession.getState().mode}`;

export const useSentPixels = create<{ cache: SentCache | null; key: string; busy: boolean; noAccess: boolean; partial: boolean }>(() => ({ cache: null, key: "", busy: false, noAccess: false, partial: false }));

export function loadSentPixels(): SentCache | null {
  const key = KEY();
  if (useSentPixels.getState().key === key) return useSentPixels.getState().cache;
  let cache: SentCache | null = null;
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? "") as SentCache;
    if (c && typeof c.at === "string" && Array.isArray(c.untracked)) cache = c;
  } catch {
    // nothing read in this browser yet
  }
  useSentPixels.setState({ cache, key, noAccess: false, partial: false });
  return cache;
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "/");

let running: Promise<void> | null = null;
/** `minGapMs`: skip when the last complete read is newer than this. */
export function syncSentPixels(opts: { minGapMs?: number } = {}): Promise<void> {
  running ??= run(opts.minGapMs ?? 0).finally(() => {
    running = null;
    useSentPixels.setState({ busy: false });
  });
  return running;
}

async function run(minGapMs: number) {
  const st = useStore.getState();
  const mode = useSession.getState().mode;
  if (mode === "demo" || mode === "loading" || !st.settings.server?.email) return;
  const t = st.settings.tracking;
  if (!t?.on && !st.tracking.messages.length) return;
  const cache = loadSentPixels();
  const key = KEY();
  const now = Date.now();
  if (cache && now - Date.parse(cache.at) < minGapMs) return;
  const began = [t?.since, ...st.tracking.messages.map((m) => m.createdAt)].filter((x): x is string => !!x).sort()[0] ?? new Date(now).toISOString();
  const from = Math.max(now - MAX_DAYS * DAY, Date.parse(began));
  // A day early: Gmail's `after:` counts days in its own zone. Mail from before tracking began is dropped below.
  const start = cache ? Math.max(from, Date.parse(cache.at) - 3 * DAY) : from;
  useSentPixels.setState({ busy: true });

  const mails = new Map<string, SentMail>();
  let page: string | undefined;
  let complete = false;
  for (let i = 0; i < 40; i++) {
    const r = await serverCall<{ read: boolean; mails: SentMail[]; done: boolean; next?: string }>("/api/server/sent-pixels", { after: day(start - DAY), ...(page ? { page } : {}) });
    if (!r.read) {
      useSentPixels.setState({ noAccess: true });
      return;
    }
    for (const m of r.mails) if (m.pixel || Date.parse(m.at) >= from) mails.set(m.id, m);
    page = r.next;
    if (!r.done) break;
    if (!page) {
      complete = true;
      break;
    }
  }
  // Signed out or switched accounts while it was reading: this isn't their mail.
  if (KEY() !== key) return;
  const cur = useStore.getState();
  const mine = [cur.settings.server?.email, cur.settings.profile.email, useSession.getState().user?.email].filter((x): x is string => !!x);
  const r = reconcileSent(cur.tracking.messages, [...mails.values()], cur.contacts, mine);
  if (r.added || r.changed) cur.updateTracking((x) => ({ ...x, messages: r.messages }));
  const seen = new Set(mails.keys());
  const untracked = [...(cache?.untracked ?? []).filter((u) => !seen.has(u.id)), ...r.untracked].sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_KEPT);
  const next: SentCache = { at: complete ? new Date(now).toISOString() : (cache?.at ?? new Date(from).toISOString()), from: cache?.from ?? new Date(from).toISOString(), untracked };
  // A read that was cut short before the first complete one isn't kept: the next one starts from the beginning.
  if (complete || cache) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // storage full: this tab still has it
    }
  }
  useSentPixels.setState({ cache: next, key, noAccess: false, partial: !complete });
}
