"use client";

import { useState } from "react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui";

/** The app reviewers' test login (lib/server/review.ts): opens the sample account, made-up data only. */
export default function ReviewLoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Read from the form, not from state: a password manager can fill it before the page is ready.
  const submit = async (form: FormData) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error ?? "Couldn't sign in. Try again.");
      const to = new URLSearchParams(window.location.search).get("returnTo") ?? "/";
      // Same site only.
      const u = new URL(to, window.location.origin);
      window.location.assign(u.origin === window.location.origin ? u.pathname + u.search : "/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const input = "mt-1 h-11 w-full rounded border border-line-2 bg-panel px-3 text-[14px]";
  return (
    <main className="flex min-h-screen flex-col items-center bg-paper px-4 py-16 text-ink">
      <Logo size={32} />
      <form
        className="mt-6 w-full max-w-sm space-y-4 rounded-lg border border-line bg-panel p-6 shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <div>
          <h1 className="text-[18px] font-bold">Test login for app reviewers</h1>
          <p className="mt-1 text-[13px] text-muted">Opens a sample account with made-up people. Everyone else signs in with Google.</p>
        </div>
        <label className="block text-[12px] text-muted">
          Email
          <input type="email" name="email" autoComplete="username" required className={input} />
        </label>
        <label className="block text-[12px] text-muted">
          Password
          <input type="password" name="password" autoComplete="current-password" required className={input} />
        </label>
        {error && (
          <p role="alert" className="text-[13px] text-red">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" loading={busy} className="h-11 w-full justify-center">
          Sign in
        </Button>
      </form>
    </main>
  );
}
