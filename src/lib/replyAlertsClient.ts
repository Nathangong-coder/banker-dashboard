"use client";

import type { AlertConfig, ReplyItem } from "./replyAlert";
import type { NightChannel } from "./nightChannels";

/** The browser's side of reply alerts (api/reply-alerts): signed-in session, no keys. */
export interface AlertStatus {
  config: AlertConfig;
  google: { email: string; read: boolean; calendar: boolean } | null;
  instant: { ready: boolean; watching: boolean };
  twilio: { number: string; myPhone: string } | null;
  pushover: boolean;
  texts: NightChannel[];
  jev: boolean;
  ai: string | null;
  items?: ReplyItem[];
}

export async function alertsApi<T>(path: "" | "/item" | "/test", body?: unknown): Promise<T> {
  const res = await fetch(`/api/reply-alerts${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `Coverage didn't answer (${res.status}). Try again.`);
  return j;
}
