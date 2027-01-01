"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, CircleDashed, ExternalLink } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { useSentPixels } from "@/lib/sentPixelsRun";
import { trackingBreakdown, trackingHealth, type TrackingBreakdown } from "@/lib/trackingView";
import { fmtDate } from "@/lib/util";
import { Button, toast } from "./ui";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

function Row({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green" aria-label="Yes" />
      ) : warn ? (
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber" aria-label="Check" />
      ) : (
        <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted" aria-label="Not yet" />
      )}
      <span>{children}</span>
    </li>
  );
}

const BUCKETS: { k: keyof TrackingBreakdown["list"]; label: string; hint: string }[] = [
  { k: "tracked", label: "Tracked", hint: "Sent with the image" },
  { k: "waiting", label: "Waiting", hint: "Drafts / scheduled with the image" },
  { k: "beforeOn", label: "Before it was on", hint: "Sent before you turned tracking on" },
  { k: "outside", label: "Sent without it", hint: "Since then, without the image: written in Gmail and scheduled straight away, from your phone, or plain text" },
  { k: "e5", label: "Test group", hint: "E5: left untracked on purpose to compare replies" },
];

/** The five numbers behind "why so few are tracked", each opening the people behind it. */
function Breakdown({ b, contacts }: { b: TrackingBreakdown; contacts: { id: string; name: string }[] }) {
  const [open, setOpen] = useState<keyof TrackingBreakdown["list"] | null>(null);
  const names = useMemo(() => new Map(contacts.map((c) => [c.id, c.name])), [contacts]);
  const shown = open ? [...new Set([...new Set(b.list[open])].map((id) => names.get(id) ?? "people not in your tracker"))] : [];
  return (
    <div>
      <div className="kpi-strip">
        {BUCKETS.filter((x) => x.k !== "e5" || b.list.e5.length).map((x) => (
          <button key={x.k} type="button" title={x.hint} aria-pressed={open === x.k} onClick={() => setOpen(open === x.k ? null : x.k)} className="min-w-0 flex-1 px-3 py-2 text-left hover:bg-hover aria-pressed:bg-brass-soft">
            <span className="block text-[12px] text-muted">{x.label}</span>
            <span className="num block text-[18px] font-semibold text-ink">{b.list[x.k].length}</span>
          </button>
        ))}
      </div>
      {open && (
        <p className="mt-1.5 text-[12px] text-muted">
          <b className="text-ink-2">{BUCKETS.find((x) => x.k === open)!.hint}:</b> {shown.length ? `${shown.slice(0, 30).join(", ")}${shown.length > 30 ? ` +${shown.length - 30} more` : ""}` : "nobody"}.
        </p>
      )}
    </div>
  );
}

/**
 * Is open tracking really on, and which emails does it cover? (owner, 2026-12-03: "how do I know it's fully turned
 * on? does it only work on future emails? it should be more clear"). A checklist with the real state, what's covered
 * and what isn't, and a test you can run on yourself. Settings → Email → Sending and the Email tracking page.
 */
export function TrackingStatus({ compact }: { compact?: boolean }) {
  const settings = useStore((s) => s.settings);
  const tracking = useStore((s) => s.tracking);
  const contacts = useStore((s) => s.contacts);
  const mails = useSentPixels((s) => s.cache?.untracked);
  const h = useMemo(() => trackingHealth(settings, tracking, contacts), [settings, tracking, contacts]);
  const b = useMemo(() => trackingBreakdown(tracking.messages, contacts, h.since, mails), [tracking.messages, contacts, h.since, mails]);
  const [busy, setBusy] = useState<string | null>(null);
  const [testUrl, setTestUrl] = useState<string | null>(null);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const makeTest = () =>
    run("test", async () => {
      const { makeTrackingTest } = await import("@/lib/trackingActions");
      setTestUrl(await makeTrackingTest());
      toast.ok("A tracked test email is in your Gmail drafts, addressed to you. Send it, open it, then press Check for opens.");
    });
  const check = () =>
    run("check", async () => {
      const { checkOpensNow } = await import("@/lib/trackingActions");
      await checkOpensNow();
      toast.ok("Checked for new opens.");
    });

  if (!h.on)
    return (
      <p className="text-[12.5px] text-muted">
        Off. Nothing is tracked. Turn on Track opens
        {compact ? (
          <>
            {" "}
            in{" "}
            <Link href="/settings?tab=email&sub=sending" className="text-brass-ink underline">
              Settings → Email → Sending
            </Link>
          </>
        ) : (
          " above"
        )}
        , and every email Coverage puts in Gmail from then on carries the tracking image.
      </p>
    );

  return (
    <div className="space-y-2 text-[12.5px] text-ink-2">
      <ul className="space-y-1.5">
        <Row ok>On{h.since ? ` since ${fmtDate(h.since)}` : ""}.</Row>
        <Row ok={h.ready} warn={!h.ready}>
          {h.ready ? "Connected: Coverage can add the tracking image and the server records opens." : "Not connected yet: press Sync at the top (it sets up your server account), then check back here."}
        </Row>
        <Row ok={h.tracked > 0}>
          {h.tracked ? `${h.sent} sent email${h.sent === 1 ? "" : "s"} carried the image, ${h.opened} opened.` : "No tracked emails yet. The next draft Coverage puts in Gmail will carry the image."}
          {h.lastHitAt && <span className="text-muted"> Last open recorded {when(h.lastHitAt)}.</span>}
        </Row>
        <Row ok={settings.tracking?.sweep !== false} warn={settings.tracking?.sweep === false}>
          {settings.tracking?.sweep !== false
            ? "Drafts you write in Gmail to bankers get the image too, once they've sat 10 minutes."
            : "Drafts you write in Gmail aren't tracked: turn on \u201cAlso add it to drafts you write in Gmail\u201d."}
        </Row>
        <Row ok={!!h.test?.hits} warn={!!h.test && !h.test.hits}>
          {h.test ? (
            h.test.hits ? (
              <>Test passed: your test email&apos;s open was recorded. Tracking works end to end.</>
            ) : (
              <>
                Test email made {when(h.test.at)}, no open recorded yet. Send it, open it, then{" "}
                <button type="button" className="font-medium text-brass-ink underline" onClick={() => void check()} disabled={!!busy}>
                  check for opens
                </button>
                .
              </>
            )
          ) : (
            "Not tested yet. A test email to yourself proves the whole path works."
          )}
        </Row>
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" loading={busy === "test"} disabled={!!busy} onClick={() => void makeTest()}>
          {h.test ? "Send another test" : "Send yourself a test"}
        </Button>
        <Button size="sm" variant="ghost" loading={busy === "check"} disabled={!!busy} onClick={() => void check()}>
          Check for opens
        </Button>
        {testUrl && (
          <a href={testUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-brass-ink hover:underline">
            <ExternalLink className="size-3.5" aria-hidden="true" /> Open the test draft
          </a>
        )}
      </div>
      <Breakdown b={b} contacts={contacts} />
      <details className="text-[12px] text-muted" open={!compact}>
        <summary className="cursor-pointer select-none text-ink-2">What it covers, and what an open means</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>
            <b className="text-ink-2">Tracked:</b> every email Coverage puts in Gmail while this is on, and drafts you write in Gmail to bankers once they&apos;ve sat 10 minutes (from any device), however they&apos;re
            sent: you, Gmail&apos;s Schedule send, or Coverage&apos;s queue.
          </li>
          <li>
            <b className="text-ink-2">Not tracked:</b> emails sent before you turned it on, emails you write and send from your phone, and plain-text emails. Emails you write and send in Gmail on your
            computer are tracked only with the Chrome extension&apos;s &ldquo;Track opens of emails I send from Gmail&rdquo; on.
          </li>
          <li>An open means their mail app loaded the image. It&apos;s &ldquo;at least&rdquo;: many bank Outlook setups block images, so no open means unknown, not unread.</li>
          <li>Apple Mail and bank security scanners can load the image on delivery: those show apart (&ldquo;Apple privacy&rdquo;, &ldquo;scanner&rdquo;) and don&apos;t count as opens. Your own views never count.</li>
        </ul>
      </details>
      {h.untrackedDrafts.length > 0 && (
        <p className="rounded border border-amber/30 bg-amber-soft px-3 py-1.5 text-[12px]">
          {h.untrackedDrafts.length} Gmail draft{h.untrackedDrafts.length === 1 ? "" : "s"} waiting to send {h.untrackedDrafts.length === 1 ? "was" : "were"} made before tracking was on, so{" "}
          {h.untrackedDrafts.length === 1 ? "it isn't" : "they aren't"} tracked:{" "}
          {h.untrackedDrafts
            .slice(0, 5)
            .map((c) => c.name)
            .join(", ")}
          {h.untrackedDrafts.length > 5 ? ` +${h.untrackedDrafts.length - 5} more` : ""}. To track them, tick them on{" "}
          <Link href="/followups" className="font-medium text-brass-ink underline">
            Cold outreach
          </Link>{" "}
          and use Redraft (it rewrites them from your template).
        </p>
      )}
    </div>
  );
}
