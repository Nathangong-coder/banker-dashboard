"use client";

import type { AlertConfig, ReplyItem } from "./replyAlert";
import type { NightChannel } from "./nightChannels";

/** The browser's side of reply alerts (api/reply-alerts): signed-in session, no keys. */
export interface AlertStatus {
  config: AlertConfig;
  google: { email: string; read: boolean; calendar: boolean } | null;
  instant: { ready: boolean; watching: boolean };
  /** What rings you. `shared` = Coverage's own number, the same for everyone; `texts` = it can also text. */
  phone: { number: string; myPhone: string; shared: boolean; texts: boolean } | null;
  /** This site has a shared number: you only add your phone. */
  shared: boolean;
  pushover: boolean;
  texts: NightChannel[];
  jev: boolean;
  ai: string | null;
  items?: ReplyItem[];
}

export async function alertsApi<T>(path: "" | "/item" | "/test" | "/phone", body?: unknown): Promise<T> {
  const res = await fetch(`/api/reply-alerts${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `Coverage didn't answer (${res.status}). Try again.`);
  return j;
}
