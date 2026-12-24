"use client";

import { useSyncExternalStore } from "react";

/**
 * How the on-the-go emails are laid out (owner, 2026-12-24: "i still like the UI u had before … a native thank-you email
 * screen on 'who is it for' and then choosing between coffee / info session. maybe we can A/B test that as well with a
 * view selection"), per browser like the nav layout:
 * - "together" (default): one "Thank-you email" tile / page: who → coffee chat or info session → note → email.
 * - "separate": two tiles, "Thank-you email" (chats only, /thank-you) and "Info session email" (/session-email).
 * Either way an info-session email is the info-session template, never the chat thank-you.
 */
export type EmailFlow = "together" | "separate";
export const EMAIL_FLOWS: { id: EmailFlow; label: string; hint: string }[] = [
  { id: "together", label: "Together", hint: "One Thank-you email: pick who, then coffee chat or info session" },
  { id: "separate", label: "Separate", hint: "Two tiles: Thank-you email and Info session email" },
];
const KEY = "coverage:emailFlow";
const DEFAULT: EmailFlow = "together";
const listeners = new Set<() => void>();

export function getEmailFlow(): EmailFlow {
  try {
    const v = localStorage.getItem(KEY);
    return v === "together" || v === "separate" ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function setEmailFlow(v: EmailFlow) {
  try {
    localStorage.setItem(KEY, v);
  } catch {}
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => e.key === KEY && f();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", onStorage);
  };
};

export const useEmailFlow = () => useSyncExternalStore(subscribe, getEmailFlow, () => DEFAULT);
