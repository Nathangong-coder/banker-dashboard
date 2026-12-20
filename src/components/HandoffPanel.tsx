"use client";

import { useEffect, useMemo, useState } from "react";
import { Bot, CalendarClock, Clock, ExternalLink, History, MoreHorizontal, RotateCcw, X } from "lucide-react";
import Link from "@/components/Link";
import { Button, Menu, toast } from "@/components/ui";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { gmailDraftUrl, gmailSearchUrl } from "@/lib/gmailLinks";
import { handoffGroups, handoffItems, type HandoffRow, type HandoffStatus } from "@/lib/handoff";
import { removeFromHandoff } from "@/lib/handoffActions";
import { scheduleRunLog, type ScheduleRunLog } from "@/lib/gmailScheduleRun";
import { recipientTz } from "@/lib/sendWindow";
import { tzLabel } from "@/lib/availability";

/**
 * Scheduling in Gmail (owner, 2026-11-23; regrouped 2026-12-16 after "play around with scheduling 3 different batches"):
 * every email on its way through Gmail's own Schedule send, grouped by the batch it went out in (newest first), each
 * with one status: needs attention / waiting for Gmail / in Gmail. A row turns "In Gmail" only when Gmail's Scheduled
 * folder shows it. The extension does the waiting ones (`onExtension`), or Claude in Chrome (the Recruitify plugin's
 * schedule-in-gmail skill reads the same list).
 */
const STATUS: Record<HandoffStatus, { label: string; count: string; dot: string; text: string }> = {
  attention: { label: "Needs attention", count: "need attention", dot: "bg-red", text: "text-red" },
  waiting: { label: "Scheduling in Gmail…", count: "scheduling in Gmail", dot: "bg-amber", text: "text-amber" },
  in_gmail: { label: "In Gmail", count: "in Gmail", dot: "bg-green", text: "text-green" },
};
const MY_TZ = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" });
const time = (d: Date, tz?: string) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
const kindOf = (step: number) => (step === 0 ? "First email" : step === -1 ? "Check-in" : `Follow-up #${step}`);

/** `onRetime` (Cold outreach): opens the Schedule dialog for these people, so a waiting email's time can be changed. */
export function HandoffPanel({ onExtension, busy, onRetime }: { onExtension?: () => void; busy?: boolean; onRetime?: (ids: string[]) => void }) {
  const contacts = useStore((s) => s.contacts);
  const batches = useStore((s) => s.settings.labels?.batches);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const groups = useMemo(() => handoffGroups(contacts, batches, now), [contacts, batches, now]);
  const waiting = useMemo(() => handoffItems(contacts), [contacts]);
  const rows = groups.flatMap((g) => g.rows);
  const count = (s: HandoffStatus) => rows.filter((r) => r.status === s).length;
  const [panel, setPanel] = useState<"claude" | "runs" | null>(null);
  const [runs, setRuns] = useState<ScheduleRunLog[]>([]);
  useEffect(() => {
    const read = () => setRuns(scheduleRunLog());
    read();
    window.addEventListener("coverage:schedule-log", read);
    return () => window.removeEventListener("coverage:schedule-log", read);
  }, []);
  if (!rows.length) return null;
  const allInGmail = gmailSearchUrl(`in:scheduled (${rows.map((r) => `to:${r.c.email}`).join(" OR ")})`);
  const retry = (id: string) => {
    const g = useStore.getState().contacts.find((x) => x.id === id)?.gmailSchedule;
    if (g) useStore.getState().updateContact(id, { gmailSchedule: { ...g, state: "waiting", error: undefined, updatedAt: new Date().toISOString() } });
    onExtension?.();
  };
  const takeOff = (r: HandoffRow) => {
    removeFromHandoff([r.c.id]);
    toast.info(`${r.c.name} is off the list. The draft stays in Gmail.`);
  };

  return (
    <section className="border-b border-line">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
        <CalendarClock className="size-4 text-muted" aria-hidden="true" />
        <h3 className="text-[14px] font-semibold text-ink">Scheduling in Gmail</h3>
        <span className="flex flex-wrap items-center gap-x-3 text-[12px] text-muted">
          {(["attention", "waiting", "in_gmail"] as const).map(
            (s) =>
              count(s) > 0 && (
                <span key={s} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2 rounded-full", STATUS[s].dot)} aria-hidden="true" />
                  <span className="num">{count(s)}</span> {STATUS[s].count}
                </span>
              ),
          )}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {onRetime && waiting.length > 0 && (
            <Button size="sm" variant="secondary" icon={<Clock className="size-3.5" />} onClick={() => onRetime(waiting.map((w) => w.id))} title="Today, another day, a new time, or each one by hand">
              Change times…
            </Button>
          )}
          {onExtension && waiting.length > 0 && (
            <Button size="sm" variant="primary" loading={busy} icon={<CalendarClock className="size-3.5" />} onClick={onExtension} title="The Coverage extension opens each draft in Gmail and uses Schedule send at its time. It never presses Send.">
              Schedule {waiting.length} in Gmail
            </Button>
          )}
          <Menu
            label="More scheduling actions"
            items={[
              { label: "See them in Gmail", hint: "Gmail's Scheduled folder, these people only", icon: <ExternalLink />, onClick: () => window.open(allInGmail, "_blank", "noreferrer") },
              { label: "Do it with Claude", hint: "Claude in Chrome schedules the same list", icon: <Bot />, onClick: () => setPanel((p) => (p === "claude" ? null : "claude")) },
              runs.length > 0 && { label: "What the extension did", hint: `The last ${runs.length} runs, email by email`, icon: <History />, onClick: () => setPanel((p) => (p === "runs" ? null : "runs")) },
            ]}
          />
        </div>
      </div>
      {panel === "claude" && (
        <p className="border-t border-line bg-subtle px-4 py-2 text-[12.5px] text-ink-2">
          In Claude (with Claude in Chrome and the Coverage connector or the Recruitify plugin), say <b>&ldquo;schedule my Coverage emails in Gmail&rdquo;</b>. Claude reads this list, opens each draft in
          Gmail and uses Schedule send at the time here. It never presses Send, and a row only turns &ldquo;In Gmail&rdquo; once Gmail&apos;s Scheduled folder shows it.
        </p>
      )}
      {panel === "runs" && (
        <ul className="space-y-1 border-t border-line bg-subtle px-4 py-2 text-[12px] text-muted">
          {runs.map((r) => (
            <li key={r.at}>
              <span className="num text-ink-2">{new Date(r.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>:{" "}
              {r.items.map((i, k) => (
                <span key={k} className={i.ok ? "text-green" : "text-red"}>
                  {k ? ", " : ""}
                  {i.name} {i.ok ? `✓${i.by === "agent" ? " (AI agent)" : ""}` : `✗ ${i.error ?? ""}`}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {groups.map((g) => {
        const kinds = [...new Set(g.rows.map((r) => (r.step === 0 ? "first email" : r.step === -1 ? "check-in" : "follow-up")))];
        const groupWaiting = g.rows.filter((r) => r.status === "waiting").map((r) => r.c.id);
        return (
          <div key={g.batch ?? "none"} className="border-t border-line">
            <div className="flex items-center gap-2 bg-subtle px-4 py-1.5 text-[12px]">
              <span className="font-semibold text-ink-2">{g.batch ? `Batch ${g.batch}` : "Not in a batch"}</span>
              <span className="text-muted">
                · {g.rows.length} {kinds.length === 1 ? kinds[0] : "email"}
                {g.rows.length === 1 ? "" : "s"}
                {g.at ? ` · added ${day(new Date(g.at))}, ${time(new Date(g.at))}` : ""}
              </span>
              {onRetime && groupWaiting.length > 0 && (
                <button type="button" className="ml-auto font-medium text-brass-ink hover:underline" onClick={() => onRetime(groupWaiting)}>
                  Change this batch&apos;s times
                </button>
              )}
            </div>
            <ul className="divide-y divide-line">
              {g.rows.map((r) => (
                <HandoffLine key={r.c.id} r={r} now={now} onRetime={onRetime} onRetry={onExtension ? () => retry(r.c.id) : undefined} onTakeOff={() => takeOff(r)} />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

/** One email: status · who and which email · when (your time, theirs under it) · open the draft · ⋯. */
function HandoffLine({ r, now, onRetime, onRetry, onTakeOff }: { r: HandoffRow; now: number; onRetime?: (ids: string[]) => void; onRetry?: () => void; onTakeOff: () => void }) {
  const at = new Date(r.at);
  const theirTz = recipientTz(r.c);
  const same = theirTz === MY_TZ();
  const passed = r.status !== "in_gmail" && at.getTime() <= now;
  const s = STATUS[r.status];
  const g = r.c.gmailSchedule!;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[9.5rem_minmax(0,1fr)_9.5rem_auto]">
      <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-medium max-sm:order-2 max-sm:col-span-2", s.text)}>
        <span className={cn("size-2 shrink-0 rounded-full", s.dot)} aria-hidden="true" />
        {s.label}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px]">
          <Link href={`/person?id=${encodeURIComponent(r.c.id)}`} className="font-semibold text-ink hover:text-brass-ink hover:underline">
            {r.c.name}
          </Link>
          <span className="text-muted"> · {r.c.bank}</span>
        </span>
        <span className={cn("block truncate text-[12px]", r.status === "attention" ? "text-red" : "text-muted")} title={g.error}>
          {kindOf(r.step)}
          {r.status === "attention" ? ` · ${g.error ?? "not scheduled"}` : passed ? " · time passed: gets the next free slot when scheduled" : ""}
        </span>
      </span>
      {onRetime && r.status === "waiting" ? (
        <button type="button" onClick={() => onRetime([r.c.id])} title="Change this one's time" className="rounded px-1 py-0.5 text-left hover:bg-hover max-sm:order-3">
          <Time at={at} theirTz={theirTz} same={same} />
        </button>
      ) : (
        <span className="px-1 max-sm:order-3">
          <Time at={at} theirTz={theirTz} same={same} />
        </span>
      )}
      <span className="flex items-center justify-end gap-1 max-sm:order-1">
        {r.status === "attention" && onRetry && (
          <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={onRetry}>
            Try again
          </Button>
        )}
        <Menu
          label={`More for ${r.c.name}`}
          trigger={(toggle) => (
            <button type="button" onClick={toggle} aria-label={`More for ${r.c.name}`} className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
              <MoreHorizontal className="size-4" />
            </button>
          )}
          items={[
            !!g.messageId && { label: "Open the draft in Gmail", icon: <ExternalLink />, onClick: () => window.open(gmailDraftUrl(g.messageId), "_blank", "noreferrer") },
            r.status === "in_gmail" && { label: "Open in Gmail's Scheduled", hint: "Change or cancel it there", icon: <ExternalLink />, onClick: () => window.open(gmailSearchUrl(`in:scheduled to:${r.c.email}`), "_blank", "noreferrer") },
            onRetime && r.status !== "in_gmail" && { label: "Change time…", icon: <Clock />, onClick: () => onRetime([r.c.id]) },
            r.status !== "in_gmail" && { label: "Take off the list", hint: "The draft stays in Gmail", icon: <X />, onClick: onTakeOff },
          ]}
        />
      </span>
    </li>
  );
}

function Time({ at, theirTz, same }: { at: Date; theirTz: string; same: boolean }) {
  return (
    <span className="block leading-tight">
      <span className="num block text-[12.5px] whitespace-nowrap text-ink-2">
        {day(at)} · {time(at)}
      </span>
      {!same && <span className="num block text-[11.5px] whitespace-nowrap text-muted">{`${time(at, theirTz)} ${tzLabel(theirTz, at)} their time`}</span>}
    </span>
  );
}
