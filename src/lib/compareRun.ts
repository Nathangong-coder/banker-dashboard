"use client";

import { withBanker } from "./compare";
import { emailOpens, outcomes } from "./emailInsights";
import { emailRows } from "./emailTags";
import { tierIndex } from "./segments";
import { useSession } from "./session";
import { useStore } from "./store";
import type { PoolEmail, PoolState } from "./server/pool";

/** Comparison's sharing, this browser's side (lib/server/pool.ts keeps it). Only for a signed-in account. */
export type { PoolState };

/** Your first emails as they are shared, each with the address the server scrambles. */
export function yourShared() {
  const { contacts, settings, targets, coverage, tracking } = useStore.getState();
  return withBanker(emailRows(contacts, settings), outcomes(emailOpens(tracking.messages, tracking.mx)), settings, tierIndex(targets, coverage.added ?? []));
}

async function ask(method: "GET" | "POST" | "DELETE", body?: unknown): Promise<PoolState> {
  const res = await fetch("/api/compare", { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const j = (await res.json().catch(() => ({}))) as PoolState & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `Comparison didn't answer (${res.status}). Try again in a minute.`);
  // Turned on or off in another browser: this one follows the server.
  const st = useStore.getState();
  if (!!st.settings.shareCompare !== j.on) st.setSettings((s) => ({ ...s, shareCompare: j.on || undefined }));
  return j;
}

const emails = (): PoolEmail[] =>
  yourShared().flatMap(({ to, email }) => {
    const { school, bank, level, office, tie, wording, hour, day, replied, opened } = email;
    return /^\S+@\S+\.\S+$/.test(to) ? [{ to, school, bank, level, office, tie, wording, hour, day, replied, opened }] : [];
  });

export const readShared = () => ask("GET");
export const startSharing = () => ask("POST", { join: true, emails: emails() });
export const stopSharing = () => ask("DELETE");
/** New emails and answers since last time. Never starts sharing by itself: the server ignores it unless you turned it on. */
export async function refreshShared(): Promise<PoolState | undefined> {
  if (useSession.getState().mode !== "account") return undefined;
  const now = emails();
  // Nothing loaded yet in this browser: don't wipe what is there.
  return now.length ? ask("POST", { emails: now }) : readShared();
}
