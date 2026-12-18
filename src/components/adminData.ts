"use client";

import { useCallback, useEffect, useState } from "react";

/** The admin pages' data and actions (/api/admin; lib/server/admin.ts). */
export interface AdminUser {
  email: string;
  name: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  sending: boolean;
  syncs: number;
  ai: { calls: number; tokens: number; cost: number };
}
export interface UsageRow {
  key: string;
  label: string;
  calls: number;
  tokens: number;
  cost: number;
  unpriced: boolean;
}
export interface AdminData {
  role: "owner" | "admin";
  me: string;
  cap: number;
  capFromEnv: boolean;
  users: AdminUser[];
  waitlist: { email: string; name?: string; at: string; approvedAt?: string }[];
  announcement: { id: string; text: string; link?: string; at: string; by: string } | null;
  ai: { byModel: UsageRow[]; byTask: UsageRow[] };
  admins?: string[];
  owners?: string[];
}

export async function adminCall(body: Record<string, unknown>) {
  const res = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}.`);
}

async function fetchAdmin(): Promise<{ data: AdminData | null; error: string | null }> {
  const res = await fetch("/api/admin", { cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as AdminData & { error?: string };
  return res.ok ? { data: j, error: null } : { data: null, error: j.error ?? `The server answered ${res.status}.` };
}

export function useAdminData() {
  const [state, setState] = useState<{ data: AdminData | null; error: string | null }>({ data: null, error: null });
  const reload = useCallback(async () => setState(await fetchAdmin()), []);
  useEffect(() => {
    let live = true;
    fetchAdmin().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);
  return { data: state.data, error: state.error, reload };
}
