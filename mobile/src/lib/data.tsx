import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";
import { useAuth } from "./auth";
import { DEMO_DOCS } from "./demo";
import type { Contact, InfoSession, Profile, Template } from "./types";

/**
 * Your account's saved records, read through the website's account sync (`/api/sync/pull`, the same docs every
 * browser keeps) and kept on the phone so it opens instantly and works on a train. Writes go back as docs
 * (`/api/sync/push`), so the website picks them up on its next pull. Last write wins per doc, like between two tabs.
 */
type Docs = Record<string, unknown>;

interface Data {
  ready: boolean;
  syncing: boolean;
  error: string | null;
  contacts: Contact[];
  sessions: InfoSession[];
  profile: Profile;
  templates: Template[];
  generalQuestions: string[];
  /** The Process tracker's steps you set on the website (`coverage.processAt`, bank key → step id). */
  processAt: Record<string, string>;
  refresh: () => Promise<void>;
  saveSession: (s: InfoSession) => Promise<void>;
  saveContact: (c: Contact) => Promise<void>;
  /** A dated reminder (`coverage.reminders` on the website, one doc each). */
  saveReminder: (r: { id: string }) => Promise<void>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Stable JSON (sorted keys), like the website's syncDocs.ts#serialize, so an unchanged doc compares equal. */
const stable = (v: unknown) => JSON.stringify(v, (_k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

const DataContext = createContext<Data | null>(null);
const cacheKey = (uid: string) => `coverage.docs.${uid}`;

/** A fresh copy per account (or the sample data), so nothing from one sign-in leaks into the next. */
export function DataProvider({ children }: { children: ReactNode }) {
  const { mode, user } = useAuth();
  return (
    <DataFor key={`${mode}:${user?.id ?? ""}`} mode={mode} user={user}>
      {children}
    </DataFor>
  );
}

function DataFor({ children, mode, user }: { children: ReactNode; mode: ReturnType<typeof useAuth>["mode"]; user: ReturnType<typeof useAuth>["user"] }) {
  const [docs, setDocs] = useState<Docs>(() => (mode === "demo" ? DEMO_DOCS : {}));
  const [ready, setReady] = useState(mode === "demo");
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rev = useRef(0);

  const refresh = useCallback(async () => {
    if (mode !== "account" || !user) return;
    setSyncing(true);
    setError(null);
    try {
      let since = rev.current;
      const next: Docs = {};
      const removed: string[] = [];
      for (let i = 0; i < 40; i++) {
        const r = await api<{ rev: number; docs: Record<string, string>; removed: string[]; more: boolean }>(`/api/sync/pull?since=${since}`);
        for (const [k, v] of Object.entries(r.docs)) next[k] = JSON.parse(v);
        removed.push(...r.removed);
        since = r.rev;
        if (!r.more) break;
      }
      rev.current = since;
      setDocs((d) => {
        const out = { ...d, ...next };
        for (const k of removed) delete out[k];
        AsyncStorage.setItem(cacheKey(user.id), JSON.stringify({ rev: since, docs: out })).catch(() => null);
        return out;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
      setReady(true);
    }
  }, [mode, user]);

  useEffect(() => {
    if (mode !== "account" || !user) return;
    let live = true;
    AsyncStorage.getItem(cacheKey(user.id))
      .then((raw) => {
        if (!live || !raw) return;
        const c = JSON.parse(raw) as { rev: number; docs: Docs };
        rev.current = c.rev;
        setDocs(c.docs);
        setReady(true);
      })
      .catch(() => null)
      .finally(() => live && refresh());
    return () => {
      live = false;
    };
  }, [mode, user, refresh]);

  const write = useCallback(
    async (key: string, value: unknown) => {
      setDocs((d) => ({ ...d, [key]: value }));
      if (mode !== "account") return;
      await api("/api/sync/push", { body: { changed: { [key]: stable(value) }, removed: [] } });
    },
    [mode],
  );

  const value = useMemo<Data>(() => {
    const settings = isObj(docs["s:settings"]) ? (docs["s:settings"] as Record<string, unknown>) : {};
    const prep = isObj(settings.prep) ? (settings.prep as { generalQuestions?: string[] }) : {};
    const order = Array.isArray(docs["o:contacts"]) ? (docs["o:contacts"] as string[]) : [];
    const contacts = Object.entries(docs)
      .filter(([k]) => k.startsWith("c:"))
      .map(([, v]) => v as Contact)
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const sessions = Object.entries(docs)
      .filter(([k]) => k.startsWith("is:"))
      .map(([, v]) => v as InfoSession)
      .sort((a, b) => b.start.localeCompare(a.start));
    return {
      ready,
      syncing,
      error,
      contacts,
      sessions,
      profile: (isObj(settings.profile) ? settings.profile : {}) as Profile,
      templates: Array.isArray(docs["s:templates"]) ? (docs["s:templates"] as Template[]) : [],
      processAt: Object.fromEntries(Object.entries(docs).filter(([k, v]) => k.startsWith("cm:processAt\u0000") && typeof v === "string").map(([k, v]) => [k.slice("cm:processAt\u0000".length), v as string])),
      generalQuestions: prep.generalQuestions?.length ? prep.generalQuestions : DEFAULT_QUESTIONS,
      refresh,
      saveSession: (s) => write(`is:${s.id}`, s),
      saveContact: (c) => write(`c:${c.id}`, c),
      saveReminder: (r) => write(`cm:reminders\u0000${r.id}`, r),
    };
  }, [docs, ready, syncing, error, refresh, write]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

/** The website's defaults (src/lib/defaults.ts#DEFAULT_GENERAL_QUESTIONS), used until you edit your own. */
const DEFAULT_QUESTIONS = [
  "How did you end up in banking, and what made you pick this firm?",
  "What does a typical week look like for you right now?",
  "What's been the most interesting deal or project you've worked on?",
  "What do you think makes an analyst stand out in their first year?",
  "Looking back, what do you wish you'd known when you were recruiting?",
];

export function useData() {
  const d = useContext(DataContext);
  if (!d) throw new Error("useData outside DataProvider");
  return d;
}
