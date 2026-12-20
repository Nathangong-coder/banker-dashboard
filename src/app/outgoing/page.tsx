"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Inbox, Send } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader } from "@/components/crm";
import { Button, Card, Checkbox, Empty, toast } from "@/components/ui";
import { ScheduledList } from "@/components/ScheduledList";
import { OutreachBatches } from "@/components/OutreachBatches";
import { SendModeSwitch } from "@/components/AutoSend";
import { useStore } from "@/lib/store";
import { useExtension } from "@/lib/applyBridge";
import { pendingFollowUpDraft } from "@/lib/followups";
import { emailUsable } from "@/lib/outreach";
import { sendModeOf } from "@/lib/outreachRun";
import type { Contact } from "@/lib/types";
import { cn } from "@/lib/util";
import { NameWarning } from "@/components/NameWarning";
import { EmailGuessNote } from "@/components/EmailGuessNote";
import { handoffSent } from "@/lib/handoff";
import { EditContactButton } from "@/components/EditContact";

/**
 * Outgoing (owner, 2026-11-29: "I can't see scheduled emails / don't have a dashboard for outgoing emails"): every
 * email on its way out, in order. Drafts (in Coverage or Gmail, not scheduled yet) → Scheduled (Gmail's own
 * Scheduled folder, waiting for Gmail, or Coverage's queue) → Sent in the last 14 days. Click a name to edit the email
 * on their page. docs/DESIGN.md L-3.
 */
/** Sent emails by day, newest first: "Today", "Yesterday", "Mon 12/14". */
function byDay<T extends { at: string }>(list: T[]): [string, T[]][] {
  const key = (iso: string) => new Date(iso).toDateString();
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const label = (iso: string) => {
    const k = key(iso);
    if (k === today.toDateString()) return "Today";
    if (k === yesterday.toDateString()) return "Yesterday";
    return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" });
  };
  const out = new Map<string, T[]>();
  for (const x of list) out.set(label(x.at), [...(out.get(label(x.at)) ?? []), x]);
  return [...out.entries()];
}
const DAY = 86_400_000;

const queued = (c: Contact) =>
  !!c.serverSend || c.gmailSchedule?.state === "waiting" || c.gmailSchedule?.state === "scheduled" || (!!c.scheduledAt && Date.parse(c.scheduledAt) > Date.now());

export default function OutgoingPage() {
  const router = useRouter();
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const canGmailSchedule = useExtension((s) => !!s.features.gmailSchedule);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const drafts = useMemo(
    () =>
      contacts
        .filter((c) => !queued(c) && ((c.draft && !c.sentAt) || pendingFollowUpDraft(c)))
        .sort((a, b) => (b.draft?.createdAt ?? "").localeCompare(a.draft?.createdAt ?? "")),
    [contacts],
  );
  const coverageQueued = useMemo(() => contacts.filter((c) => c.serverSend), [contacts]);
  const sent = useMemo(
    () =>
      contacts
        .map((c) => ({ c, at: c.lastEmailedAt ?? c.lastTouchAt ?? c.sentAt }))
        .filter((x): x is { c: Contact; at: string } => !!x.at && now - Date.parse(x.at) < 14 * DAY && Date.parse(x.at) <= now)
        .sort((a, b) => b.at.localeCompare(a.at)),
    [contacts, now],
  );
  const pickable = drafts.filter((c) => emailUsable(c));
  const allOn = pickable.length > 0 && pickable.every((c) => sel.has(c.id));

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const schedule = (allowSmall = false) =>
    run("schedule", async () => {
      const { draftAndSchedule } = await import("@/lib/outreachRun");
      const r = await draftAndSchedule([...sel], { allowSmall });
      // 1–4 first emails (they go out 5 at a time): ask, with a way through.
      if (r.small) return void toast.info(r.err[r.err.length - 1], [{ label: "Schedule anyway", onClick: () => void schedule(true) }]);
      if (r.needs.length) {
        toast.info("A template needs a fact first (like their school). Opening Drafts.");
        router.push(`/drafts?ids=${[...sel].join(",")}`);
        return;
      }
      r.err.forEach((m) => toast.err(m));
      r.info.forEach((m) => toast.info(m));
      r.ok.forEach((m) => toast.ok(m));
      setSel(new Set());
    });
  const moveToGmail = () =>
    run("move", async () => {
      const { moveCoverageSendsToGmail } = await import("@/lib/outreachRun");
      toast.ok(await moveCoverageSendsToGmail());
    });

  return (
    <div className="space-y-3">
      <ObjectHeader
        icon={<Send className="size-[18px]" />}
        title="Scheduled emails"
        sub="What's going out and when: change a time or cancel it."
        actions={
          <>
            <span data-tour="outgoing-mode" className="inline-flex">
              <SendModeSwitch compact onAuto={() => router.push("/reminders")} />
            </span>
            {coverageQueued.length > 0 && (
              <Button icon={<ArrowRightLeft className="size-4" />} loading={busy === "move"} onClick={() => void moveToGmail()} title="Cancel Coverage's queue and use Gmail's own Schedule send, same times">
                Move {coverageQueued.length} to Gmail
              </Button>
            )}
          </>
        }
      />

      {/* 1. Drafts, not scheduled */}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
          <h3 className="text-[14px] font-semibold">Drafts</h3>
          {pickable.length > 0 && (
            <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
              <Checkbox checked={allOn} onChange={(on) => setSel(on ? new Set(pickable.map((c) => c.id)) : new Set())} label="Select all drafts" /> Select all
            </label>
          )}
          <Button size="sm" variant="primary" className="ml-auto" icon={<Send className="size-3.5" />} loading={busy === "schedule"} disabled={!sel.size || !!busy} onClick={() => void schedule()}>
            {canGmailSchedule && sendModeOf(settings) === "gmail" ? "Schedule in Gmail" : "Schedule"} {sel.size || ""}
          </Button>
        </div>
        {drafts.length ? (
          [
            { title: "First emails", list: drafts.filter((c) => !pendingFollowUpDraft(c)) },
            { title: "Follow-ups", list: drafts.filter((c) => !!pendingFollowUpDraft(c)) },
          ]
            .filter((g) => g.list.length)
            .map((g) => (
              <div key={g.title}>
                <div className="flex items-baseline gap-2 border-b border-line bg-subtle px-4 py-1.5 text-[12px]">
                  <span className="font-semibold text-ink-2">{g.title}</span>
                  <span className="num text-muted">{g.list.length}</span>
                </div>
                <ul className="divide-y divide-line text-[13px]">
                  {g.list.map((c) => {
                    const fu = pendingFollowUpDraft(c);
                    const subject = fu ? (fu.subject && !/^re:\s*$/i.test(fu.subject.trim()) ? fu.subject : "Reply in your thread with them") : c.draft?.subject;
                    return (
                      <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                        {pickable.includes(c) ? (
                          <Checkbox
                            checked={sel.has(c.id)}
                            onChange={() =>
                              setSel((x) => {
                                const n = new Set(x);
                                if (n.has(c.id)) n.delete(c.id);
                                else n.add(c.id);
                                return n;
                              })
                            }
                            label={`Schedule ${c.name}`}
                          />
                        ) : (
                          <span className="w-3.5" />
                        )}
                        <span className="inline-flex items-center gap-0.5">
                          <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold hover:underline" title="Open their page to edit the email">
                            {c.name}
                          </Link>
                          <EditContactButton id={c.id} name={c.name} />
                        </span>
                        <span className="text-[12px] text-muted">{c.bank}</span>
                        <NameWarning c={c} compact />
                        <EmailGuessNote c={c} compact />
                        <span className={cn("min-w-0 flex-1 truncate", fu && subject === "Reply in your thread with them" ? "text-muted" : "text-ink-2")}>{subject}</span>
                        <span className="text-[12px] text-muted">{fu ? `#${fu.step} · in Gmail` : c.draft?.gmailDraftId ? "In Gmail" : emailUsable(c) ? "Only in Coverage" : "Needs a verified email"}</span>
                        {c.gmailSchedule?.state === "failed" && !handoffSent(c, c.gmailSchedule) && <span className="text-[12px] text-amber" title={c.gmailSchedule.error}>Scheduling failed: see Scheduled</span>}
                        <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="text-[12px] font-medium text-brass-ink hover:underline">
                          Edit
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
        ) : (
          <Empty icon={<Inbox className="size-5" />} title="No drafts waiting">
            Write them from <Link href="/outreach" className="text-brass-ink hover:underline">Outreach home</Link> or a person&apos;s page.
          </Empty>
        )}
      </Card>

      {/* 2. Scheduled */}
      <ScheduledList />

      {/* Batches to review in Gmail (Outreach/Batch N) */}
      <OutreachBatches limit={5} />

      {/* 3. Sent recently */}
      <Card>
        <div className="border-b border-line px-4 py-2.5">
          <h3 className="text-[14px] font-semibold">Sent in the last 14 days</h3>
        </div>
        {sent.length ? (
          byDay(sent).map(([day, list]) => (
            <div key={day}>
              <div className="flex items-baseline gap-2 border-b border-line bg-subtle px-4 py-1.5 text-[12px]">
                <span className="font-semibold text-ink-2">{day}</span>
                <span className="num text-muted">{list.length}</span>
              </div>
              <ul className="divide-y divide-line text-[13px]">
                {list.map(({ c, at }) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                    <span className="num w-16 shrink-0 text-[12px] text-muted">{new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold hover:underline">
                        {c.name}
                      </Link>
                      <EditContactButton id={c.id} name={c.name} />
                    </span>
                    <span className="text-[12px] text-muted">{c.bank}</span>
                    <span className="ml-auto text-[12px] text-ink-2">{c.followUps ? `Follow-up #${c.followUps}` : "First email"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        ) : (
          <Empty icon={<Send className="size-5" />} title="Nothing sent in the last 14 days" />
        )}
      </Card>
    </div>
  );
}
