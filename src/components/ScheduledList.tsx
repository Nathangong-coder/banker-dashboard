"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Send } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { scheduledRows } from "@/lib/scheduledRows";
import { handoffItems, handoffSent } from "@/lib/handoff";
import { useExtension } from "@/lib/applyBridge";
import { useExtensionOutdated } from "./ExtensionUpdateBar";
import { Button, Card, toast } from "@/components/ui";
import { EditContactButton } from "@/components/EditContact";

/**
 * Every email waiting to go out, in one list (owner, 2026-11-28: "can't see my scheduled emails"): Gmail's own
 * Scheduled folder (read by the background sync; "Refresh" reads it now), Coverage's sends, and drafts with a time
 * that are still waiting to be put on Gmail's Schedule send. With the extension's "schedule my drafts in Gmail" on,
 * "Schedule in Gmail" does that now.
 */
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

export function ScheduledList() {
  const contacts = useStore((s) => s.contacts);
  const gmail = useStore((s) => s.offSheet.scheduled);
  const checkedAt = useStore((s) => s.offSheet.scheduledCheckedAt);
  const canSchedule = useExtension((s) => !!s.features.gmailSchedule);
  const outdated = useExtensionOutdated();
  const [busy, setBusy] = useState<"refresh" | "gmail" | null>(null);
  const rows = useMemo(() => scheduledRows(gmail, contacts), [gmail, contacts]);
  const waiting = useMemo(() => handoffItems(contacts), [contacts]);
  // Ones the extension couldn't schedule (owner, 2026-12-01: "it opens Gmail but doesn't actually schedule anything"):
  // they used to drop off this list, so the reason was never seen.
  // A failure whose email went out since (Jed Daniels) isn't a failure any more.
  const failed = useMemo(() => contacts.filter((c) => c.gmailSchedule?.state === "failed" && !c.serverSend && !handoffSent(c, c.gmailSchedule)), [contacts]);
  // Read Gmail's Scheduled folder when this opens (≤ every 2 minutes, never a sign-in window): it was last read hours
  // earlier, so emails the extension scheduled after its wait ran out still said "Not scheduled".
  useEffect(() => {
    if (checkedAt && Date.now() - Date.parse(checkedAt) < 2 * 60_000) return;
    void import("@/lib/gmailScheduled").then((m) => m.applyGmailScheduled().catch(() => -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, []);
  const retry = async (id: string) => {
    const st = useStore.getState();
    const c = st.contacts.find((x) => x.id === id);
    if (!c?.gmailSchedule) return;
    st.updateContacts([{ id, patch: { gmailSchedule: { ...c.gmailSchedule, state: "waiting", error: undefined, updatedAt: new Date().toISOString() } } }]);
    if (canSchedule) await toGmail();
  };

  const refresh = async () => {
    setBusy("refresh");
    try {
      const { applyGmailScheduled } = await import("@/lib/gmailScheduled");
      const n = await applyGmailScheduled({ interactive: true });
      if (n < 0) throw new Error("Couldn't read Gmail: connect Gmail (Settings → Email) or Google (Settings → Account) first.");
      toast.ok("Read Gmail's Scheduled folder.");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const cancel = async (kind: "coverage" | "waiting", id: string) => {
    const c = useStore.getState().contacts.find((x) => x.id === id);
    if (!c) return;
    try {
      if (kind === "coverage") {
        const { cancelSend } = await import("@/lib/serverSync");
        await cancelSend(c);
      } else {
        const { removeFromHandoff } = await import("@/lib/handoffActions");
        removeFromHandoff([id]);
      }
      toast.ok(`${c.name}: cancelled. The draft stays in Gmail.`);
    } catch (e) {
      toast.err((e as Error).message);
    }
  };
  const toGmail = async () => {
    setBusy("gmail");
    try {
      const { runGmailSchedule } = await import("@/lib/gmailScheduleRun");
      toast.ok(await runGmailSchedule());
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h3 className="text-[14px] font-semibold">Scheduled</h3>
          <p className="text-[12px] text-muted">
            {rows.length} going out{waiting.length ? ` · ${waiting.length} waiting to be scheduled in Gmail` : ""}
            {failed.length ? ` · ${failed.length} couldn't be scheduled` : ""}
            {checkedAt ? ` · Gmail read ${new Date(checkedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} loading={busy === "refresh"} onClick={() => void refresh()}>
            Refresh from Gmail
          </Button>
          {waiting.length > 0 &&
            (canSchedule ? (
              <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} loading={busy === "gmail"} onClick={() => void toGmail()}>
                Schedule {waiting.length} in Gmail
              </Button>
            ) : outdated ? (
              <span className="self-center text-[12px] text-amber" title="chrome://extensions → the reload arrow on Coverage, then reload this tab">
                Your extension (v{outdated}) is too old to schedule in Gmail: reload it in chrome://extensions, then this tab
              </span>
            ) : (
              <span className="self-center text-[12px] text-muted" title="Gmail doesn't let apps schedule emails, so either you press Schedule send in Gmail, or the extension does it for you (Options → Let Coverage schedule my drafts in Gmail, test build)">
                Gmail only lets a person press Schedule send: open each draft below, or turn on the extension to do it for you
              </span>
            ))}
        </div>
      </div>
      {rows.length || waiting.length || failed.length ? (
        <div className="divide-y divide-line text-[13px]">
          {failed.map((c) => (
            <div key={`f:${c.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
              <span className="num w-36 shrink-0 text-ink-2">{when(c.gmailSchedule!.at)}</span>
              <><Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold hover:underline">
                {c.name}
              </Link><EditContactButton id={c.id} name={c.name} className="ml-0.5 align-middle" /></>
              <span className="min-w-0 flex-1 truncate text-red" title={c.gmailSchedule!.error}>
                Not scheduled: {c.gmailSchedule!.error ?? "unknown error"}
              </span>
              <button type="button" disabled={busy !== null} onClick={() => void retry(c.id)} className="text-[12px] font-medium text-brass-ink hover:underline disabled:opacity-50">
                Try again
              </button>
              <button type="button" onClick={() => void cancel("waiting", c.id)} className="text-[12px] font-medium text-red hover:underline">
                Cancel
              </button>
            </div>
          ))}
          {waiting.map((w) => (
            <div key={`w:${w.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
              <span className="num w-36 shrink-0 text-ink-2">{when(w.at)}</span>
              <><Link href={`/person?id=${encodeURIComponent(w.id)}`} className="font-semibold hover:underline">
                {w.name}
              </Link><EditContactButton id={w.id} name={w.name} className="ml-0.5 align-middle" /></>
              <span className="min-w-0 flex-1 truncate text-muted">{w.subject || (w.step ? `Follow-up #${w.step}` : "First email")}</span>
              {canSchedule ? (
                <span className="text-[12px] text-amber">Waiting for the extension to schedule it</span>
              ) : (
                <a
                  href={w.messageId ? `https://mail.google.com/mail/u/0/#drafts?compose=${encodeURIComponent(w.messageId)}` : "https://mail.google.com/mail/u/0/#drafts"}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open the draft, press the arrow next to Send → Schedule send → Pick date & time: ${when(w.at)}. Then Refresh from Gmail here.`}
                  className="text-[12px] font-medium text-brass-ink hover:underline"
                >
                  Schedule it in Gmail for {when(w.at)} →
                </a>
              )}
              <button type="button" onClick={() => void cancel("waiting", w.id)} className="text-[12px] font-medium text-red hover:underline">
                Cancel
              </button>
            </div>
          ))}
          {rows.map((r) => (
            <div key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
              <span className="num w-36 shrink-0 text-ink-2">{when(r.at)}</span>
              {r.contact ? (
                <><Link href={`/person?id=${encodeURIComponent(r.contact.id)}`} className="font-semibold hover:underline">
                  {r.contact.name}
                </Link><EditContactButton id={r.contact.id} name={r.contact.name} className="ml-0.5 align-middle" /></>
              ) : (
                <span className="font-semibold">{r.to}</span>
              )}
              <span className="min-w-0 flex-1 truncate text-muted">{r.subject ?? (r.step ? `Follow-up #${r.step}` : "First email")}</span>
              <span className={r.stop ? "text-[12px] text-red" : "text-[12px] text-ink-2"}>{r.stop ? "Labelled hold / do not send" : r.via === "gmail" ? "Gmail Schedule send" : "Coverage sends it"}</span>
              {r.via === "coverage" && r.contact ? (
                <button type="button" onClick={() => void cancel("coverage", r.contact!.id)} className="text-[12px] font-medium text-red hover:underline">
                  Cancel
                </button>
              ) : (
                <a
                  href="https://mail.google.com/mail/u/0/#scheduled"
                  target="_blank"
                  rel="noreferrer"
                  title="Gmail only lets you cancel a scheduled email yourself: open it and press Cancel send"
                  className="text-[12px] font-medium text-red hover:underline"
                >
                  Cancel in Gmail
                </a>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="px-4 py-3 text-[13px] text-muted">Nothing scheduled. If you scheduled emails in Gmail yourself, press Refresh from Gmail.</p>
      )}
    </Card>
  );
}
