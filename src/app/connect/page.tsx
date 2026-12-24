"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import Link from "@/components/Link";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui";
import { fetchUser, signInHref, type SessionUser } from "@/lib/session";

/**
 * Where an AI app (ChatGPT, Claude) sends the browser to connect to Coverage (api/mcp; lib/server/oauth.ts): sign in
 * with Google if needed, see what it could do, allow or cancel. Stands on its own (no dashboard around it, no local
 * data), so it works in a popup, on a phone, and in a browser that never opened Coverage. Owner, 2026-12-24: the first
 * version needed automatic sending on and lost the request when you had to sign in, so Claude could never connect.
 */
const PARAMS = ["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "response_type", "state", "scope", "resource"] as const;

type Asked = { client: string; host: string; local: boolean; asksWrite: boolean };

async function post<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/oauth/authorize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(d.error ?? `Coverage couldn't answer (${res.status}). Try again.`);
  return d;
}

const READS = ["Your contacts: who they are, where outreach stands, your notes and chats", "Your to-dos, reminders, scheduled emails and applications", "When people wrote to you (dates and names, never the text of an email)"];
const WRITES = ["Add people, notes, reminders and conversations", "Change a contact's or an application's status and details", "Send a calendar invite, or cancel an email Coverage has queued, when you ask"];

export default function ConnectPage() {
  // Read once from the address (nothing below renders until the effect has run, so server and browser agree).
  const [q, setQ] = useState<Record<string, string> | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [review, setReview] = useState(false);
  const [write, setWrite] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);

  useEffect(() => {
    let on = true;
    (async () => {
      const u = new URLSearchParams(window.location.search);
      const params = Object.fromEntries(PARAMS.map((k) => [k, u.get(k) ?? ""]).filter(([, v]) => v));
      if (!params.client_id || !params.redirect_uri || !params.code_challenge) throw new Error("This page opens from the app you're connecting. Start there: add Coverage as a connector, then press Connect.");
      const [a, me] = await Promise.all([post<Asked>({ ...params, action: "check" }), fetchUser()]);
      if (!on) return;
      setQ(params);
      setAsked(a);
      setUser(me);
      if (!me) setReview(((await fetch("/api/auth/review").then((r) => r.json())) as { on: boolean }).on);
    })().catch((e: Error) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, []);

  const answer = async (action: "allow" | "deny") => {
    setBusy(action);
    setError("");
    try {
      window.location.assign((await post<{ redirect: string }>({ ...q, action, write })).redirect);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const here = () => window.location.pathname + window.location.search;
  return (
    <main className="flex min-h-screen flex-col items-center bg-paper px-4 py-10 text-ink sm:py-16">
      <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
        <Logo size={28} /> Coverage
      </Link>
      <div className="mt-6 w-full max-w-md rounded-lg border border-line bg-panel p-6 shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
        {!asked ? (
          error ? (
            <>
              <h1 className="text-[18px] font-bold">Can&apos;t connect this app</h1>
              <p className="mt-2 text-[13px] text-ink-2">{error}</p>
              <p className="mt-4 text-[13px]">
                <Link href="/connectors" className="text-brass-ink underline">
                  How to connect ChatGPT or Claude
                </Link>
              </p>
            </>
          ) : (
            <p className="flex items-center gap-2 text-[13px] text-muted">
              <Loader2 className="size-4 animate-spin" /> Checking which app this is…
            </p>
          )
        ) : (
          <>
            <h1 className="text-[18px] leading-snug font-bold">Connect {asked.client} to Coverage?</h1>
            <p className="mt-1 text-[12px] text-muted">
              You&apos;ll go back to <b className="font-semibold text-ink-2">{asked.host}</b>
              {asked.local ? ", an app on this computer. Only continue if you started this yourself." : "."}
            </p>
            {!user ? (
              <>
                <p className="mt-4 text-[13px] text-ink-2">Sign in to your Coverage account first. You&apos;ll come right back here.</p>
                <a href={signInHref(here())} rel="nofollow" className="mt-4 flex h-11 items-center justify-center rounded bg-brass-strong px-4 text-[14px] font-semibold text-white hover:bg-brass-hover">
                  Sign in with Google
                </a>
                {review && (
                  <p className="mt-3 text-[12px] text-muted">
                    Reviewing this app?{" "}
                    <a href={`/review-login?returnTo=${encodeURIComponent(here())}`} className="text-brass-ink underline">
                      Use the test login
                    </a>
                  </p>
                )}
              </>
            ) : (
              <>
                <h2 className="mt-5 text-[13px] font-semibold">It can see</h2>
                <ul className="mt-1.5 space-y-1.5 text-[13px] text-ink-2">
                  {READS.map((t) => (
                    <li key={t} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-green" /> {t}
                    </li>
                  ))}
                </ul>
                {asked.asksWrite && (
                  <>
                    <label className="mt-5 flex min-h-6 cursor-pointer items-center gap-2 text-[13px] font-semibold">
                      <input type="checkbox" checked={write} onChange={(e) => setWrite(e.target.checked)} className="size-4 accent-brass-strong" />
                      Let it make changes
                    </label>
                    <ul className={`mt-1.5 space-y-1.5 text-[13px] ${write ? "text-ink-2" : "text-muted line-through"}`}>
                      {WRITES.map((t) => (
                        <li key={t} className="flex gap-2">
                          {write ? <Check className="mt-0.5 size-4 shrink-0 text-green" /> : <X className="mt-0.5 size-4 shrink-0" />} {t}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <p className="mt-4 text-[12px] text-muted">
                  It can&apos;t send an email, read your mailbox or see your saved keys. What it reads goes to {asked.client} under its own privacy policy. Disconnect it any time in Settings → Account. {" "}
                  <Link href="/privacy#ai-apps" className="underline">
                    Privacy
                  </Link>
                </p>
                <div className="mt-5 flex gap-2">
                  <Button variant="primary" className="h-11 flex-1 justify-center" loading={busy === "allow"} disabled={!!busy} onClick={() => answer("allow")}>
                    Allow
                  </Button>
                  <Button variant="secondary" className="h-11 flex-1 justify-center" loading={busy === "deny"} disabled={!!busy} onClick={() => answer("deny")}>
                    Cancel
                  </Button>
                </div>
                <p className="mt-3 text-[12px] text-muted">
                  Signed in as {user.email}.{" "}
                  <a href={signInHref(here())} rel="nofollow" className="underline">
                    Use another account
                  </a>
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="mt-3 text-[13px] text-red">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
