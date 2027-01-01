"use client";

import { useMemo, useState } from "react";
import { Mail } from "lucide-react";
import Link from "@/components/Link";
import { Button, Card, CardHeader, Checkbox, Input, toast } from "@/components/ui";
import { buildDigestEmail, DIGEST_MAIL_AT, minutesOf } from "@/lib/digestEmail";
import { nightPlan } from "@/lib/reminders";
import { asksFrom, progressFor, serverCall, syncServer, useServerStatus } from "@/lib/serverSync";
import { askSignIn } from "@/lib/session";
import { useStore } from "@/lib/store";
import { reminderRows } from "@/lib/thinkAbout";

/** Reminders → Daily digest email (lib/digestEmail.ts): one switch, a time, tonight's email as it would look. */
export function DigestEmailCard() {
  const saved = useStore((s) => s.settings.digestEmail);
  const email = useStore((s) => s.settings.server?.email);
  const setSettings = useStore((s) => s.setSettings);
  const note = useServerStatus((s) => s.status?.lastDigestEmail);
  const [time, setTime] = useState(saved?.at ?? DIGEST_MAIL_AT);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const on = !!saved?.on;

  const save = async (next: { on: boolean; at: string }) => {
    setSettings((x) => ({ ...x, digestEmail: next }));
    if (email) await syncServer().catch((e: Error) => toast.err(e.message));
  };
  const turn = (v: boolean) => {
    if (v && askSignIn("get the daily digest email")) return;
    if (v && !email) return toast.err("Connect Google first: the email goes out from your own Gmail, to you.", [{ label: "Connect Google", href: "/settings?tab=account" }]);
    void save({ on: v, at: minutesOf(time) === undefined ? DIGEST_MAIL_AT : time });
  };
  const test = async () => {
    setBusy(true);
    try {
      // The server sends from the list it has, so give it today's first.
      await syncServer();
      const r = await serverCall<{ to: string; subject: string }>("/api/server/digest-email", {});
      toast.ok(`Sent to ${r.to}: “${r.subject}”.`);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card id="digest-email" className="mb-3 scroll-mt-28">
      <CardHeader
        title="Daily digest email"
        sub="Everything due, in one email from your own Gmail to you. Free, and works with or without the texts."
        right={
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[13px] whitespace-nowrap max-md:min-h-11">
              <Checkbox checked={on} onChange={turn} />
              Email me at
            </label>
            <span className="w-32 shrink-0">
              <Input
                type="time"
                value={time}
                aria-label="When to send the digest email"
                onChange={(e) => setTime(e.target.value)}
                onBlur={() => {
                  if (minutesOf(time) === undefined) setTime(saved?.at ?? DIGEST_MAIL_AT);
                  else if (on && time !== saved?.at) void save({ on: true, at: time });
                }}
              />
            </span>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[12.5px] text-muted">
        <span className="min-w-0 flex-1 basis-60">
          {!on ? "Off." : note ? `Last one, ${note}.`.replace(/\.\.$/, ".") : "The first one goes out at the next time you picked."}
          {on && " It lists what Coverage knew the last time it was open."}
        </span>
        <Button size="sm" onClick={() => setShow((v) => !v)} aria-expanded={show}>
          {show ? "Hide preview" : "Preview tonight's"}
        </Button>
        {on && email && (
          <Button size="sm" icon={<Mail className="size-3.5" />} loading={busy} onClick={() => void test()}>
            Send me one now
          </Button>
        )}
      </div>
      {show && <Preview />}
    </Card>
  );
}

function Preview() {
  const [st] = useState(() => useStore.getState());
  const mail = useMemo(() => {
    const day = new Date().toLocaleDateString("en-CA");
    const plan = nightPlan(st.contacts, st.banks, st.settings.followUp, 1, reminderRows(st.contacts, st.coverage.reminders), asksFrom(st))[day];
    return buildDigestEmail({ day, items: plan?.items ?? [], banks: Object.fromEntries(st.contacts.map((c) => [c.id, c.bank])), ahead: plan?.queued, progress: progressFor(st), app: window.location.origin });
  }, [st]);
  if (!mail)
    return (
      <p className="border-t border-line px-4 py-4 text-[13px] text-ink-2">
        Nothing is due tonight, so no email would go out. What you owe is on <Link href="/owed" className="font-medium text-brass-ink hover:underline">What you owe</Link>.
      </p>
    );
  return (
    <div className="border-t border-line p-4">
      <div className="mb-2 text-[13px] text-ink">
        <span className="text-muted">Subject: </span>
        {mail.subject}
      </div>
      {/* Our own HTML with everything escaped; the frame keeps the site's styles out, and links open in a new tab. */}
      <iframe title="Tonight's digest email" sandbox="allow-popups" srcDoc={`<base target="_blank"><body style="margin:16px;background:#fff">${mail.html}</body>`} className="h-[420px] w-full rounded border border-line bg-white" />
      <p className="mt-2 text-[12px] text-muted">The real one also has today&rsquo;s and tomorrow&rsquo;s calls from your Google Calendar.</p>
    </div>
  );
}
