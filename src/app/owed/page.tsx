"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Bell, Check, CircleCheck, ListTodo, Mail, PenLine, Sparkles, Undo2, X } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, QueueGroup } from "@/components/crm";
import { SmartReplyButton } from "@/components/SmartReply";
import { ChecklistTodo } from "@/components/Checklists";
import { Button, Card } from "@/components/ui";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import { reminderRows } from "@/lib/thinkAbout";
import { todoGroup, todoItems, type TodoItem, type TodoItemKind } from "@/lib/todoList";
import { queueCounts, splitQueues } from "@/lib/queues";
import { NO_MEETINGS } from "@/lib/meetings";
import { useTaste } from "@/lib/tasteActions";
import { dismissNudge, reminderDone } from "@/lib/nudgeActions";
import { ToVerify } from "@/components/ToVerify";
import { markThanked } from "@/lib/meetingActions";
import { useApplyAsks } from "@/components/useApplyAsks";
import { askHref } from "@/lib/applyAsks";
import { skipAsk } from "@/lib/askActions";
import { AddReminder } from "@/components/AddReminder";


/**
 * Today (owner + council of test users, 2026-12-18: "each page should only have 1 real job"; spec
 * docs/superpowers/specs/2026-12-18-one-job-per-page.md). Its one job: what you owe people already talking to you
 * (replies, thank-yous, check-ins, chats to confirm, referral steps, reminders), from lib/queues.ts#splitQueues' `today`
 * queue, grouped Overdue / Today / This week (docs/DESIGN.md L-3). Cold follow-ups are stage 4's job and anything on
 * its way is Scheduled's: those get one quiet line each at the top, never their own list here.
 */
const DAY = 86_400_000;
const JOB = "What you owe people already talking to you: replies, thank-yous, check-ins and reminders.";

/** One short word for what the row asks of you (the row's second line starts with it). */
const KIND: Record<TodoItemKind, string> = {
  reply: "Reply",
  thank: "Thank-you",
  check_in: "Check in",
  quiet: "Nudge",
  follow_up: "Follow-up",
  reminder: "Reminder",
  chat: "Did this chat happen?",
  referral: "Referral step",
  ask: "Application email",
};

function dueText(iso: string, now: number) {
  const g = todoGroup(iso, now);
  if (g === "today") return { text: "Today", tone: "text-ink" };
  if (g === "overdue") {
    const start = new Date(new Date(now).toDateString()).getTime();
    const days = Math.max(1, Math.ceil((start - Date.parse(iso)) / DAY));
    return { text: `${days} day${days === 1 ? "" : "s"} late`, tone: "text-red" };
  }
  return { text: new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" }), tone: "text-muted" };
}

/** An interview's thank-you: due at a time, not a day. */
function timedText(iso: string, now: number) {
  const time = new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (todoGroup(iso, now) !== "today") return dueText(iso, now);
  return Date.parse(iso) < now ? { text: `Late: ${time}`, tone: "text-red" } : { text: `By ${time}`, tone: "text-red" };
}

export default function OwedPage() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const reminders = useStore((s) => s.coverage.reminders);
  const meetings = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  const setupDone = useStore((s) => !!s.settings.onboarding?.doneAt);
  const outreachRules = useStore((s) => s.settings.outreach);
  const [now] = useState(() => Date.now());
  const taste = useTaste();
  const asks = useApplyAsks(now);
  const items = useMemo(() => todoItems(contacts, banks, fu, reminders, now, taste, meetings, asks), [contacts, banks, fu, reminders, now, taste, meetings, asks]);
  const queues = useMemo(() => splitQueues(items, contacts, now), [items, contacts, now]);
  // The other queues' numbers, the same ones their bar links show (lib/queues.ts#queueCounts).
  const counts = useMemo(() => queueCounts(items, contacts, now, { outreach: outreachRules }), [items, contacts, now, outreachRules]);
  const firstReady = counts.firstEmailsReady;
  const callsThisWeek = useMemo(
    () =>
      contacts.filter((c) => {
        const t = c.call?.at ? Date.parse(c.call.at) : NaN;
        return t >= now - 2 * 3_600_000 && t <= now + 7 * DAY;
      }).length,
    [contacts, now],
  );
  const followUpsDue = counts.followUpsDue;

  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const take = (text: string, run: () => () => void) => setUndo({ text, run: run() });
  // "+ New → Reminder" in the header opens /owed?new=reminder.
  const [adding, setAdding] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("new") === "reminder");

  const groups = useMemo(() => {
    const g = { overdue: [] as TodoItem[], today: [] as TodoItem[], week: [] as TodoItem[] };
    for (const i of queues.today) {
      // Meetings to verify have their own list on top.
      if (i.kind === "chat") continue;
      const k = todoGroup(i.due, now);
      (k === "overdue" ? g.overdue : k === "today" ? g.today : g.week).push(i);
    }
    return g;
  }, [queues.today, now]);

  // The other queues, one quiet line each; zeros are left out.
  const others: { n: number; text: string; href: string; to: string }[] = [
    { n: followUpsDue, text: `follow-up${followUpsDue === 1 ? "" : "s"} due`, href: "/followups", to: "Follow-ups due" },
    { n: firstReady, text: `first email${firstReady === 1 ? "" : "s"} ready`, href: "/outreach", to: "Outreach home" },
    { n: counts.scheduled, text: "on their way", href: "/outgoing", to: "Scheduled emails" },
    { n: callsThisWeek, text: `call${callsThisWeek === 1 ? "" : "s"} this week`, href: "/prep", to: "Prep" },
  ].filter((o) => o.n > 0);

  const row = (i: TodoItem) => {
    const d = i.timed ? timedText(i.due, now) : dueText(i.due, now);
    const name = i.c?.name;
    const rem = i.reminderId ? reminderRows(contacts, reminders).find((r) => r.id === i.reminderId) : undefined;
    const thread = i.c ? (i.c.mail?.messages?.at(-1)?.threadId ?? i.c.threadId) : undefined;
    const primary = i.kind === "reminder" || i.kind === "referral" ? i.title : (name ?? i.title);
    const detail = i.kind === "reminder" ? (name ? `${name}${i.c?.bank ? ` · ${i.c.bank}` : ""}` : (i.why ?? "")) : i.why;
    return (
      <li key={i.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2 hover:bg-subtle">
        <span className={cn("num pt-0.5 text-[12px] font-medium whitespace-nowrap", d.tone)}>{d.text}</span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-ink">
            {i.c && i.kind !== "reminder" ? (
              <Link href={`/person?id=${encodeURIComponent(i.c.id)}`} className="hover:text-brass-ink hover:underline">
                {primary}
              </Link>
            ) : (
              primary
            )}
            {i.c?.bank && i.kind !== "reminder" && <span className="font-normal text-muted"> · {i.c.bank}</span>}
          </span>
          <span className="block truncate text-[12px] text-muted">
            <span className="text-ink-2">{KIND[i.kind]}</span>
            {detail ? ` · ${detail}` : ""}
          </span>
          {i.kind === "reminder" && (
            <span className="mt-0.5 block text-[12px] text-ink-2">
              <span className="text-muted">{i.source === "You added it" ? "You added this reminder" : `From ${i.source}`}</span>
              {i.quote && <span className="italic">: &ldquo;{i.quote.length > 140 ? `${i.quote.slice(0, 140)}…` : i.quote}&rdquo;</span>}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1">
          {i.meetingId && (
            <Button size="sm" variant="secondary" icon={<Check className="size-3.5" />} onClick={() => take("Marked as thanked.", () => markThanked(i.meetingId!))}>
              Thanked
            </Button>
          )}
          {rem && (
            <Button size="sm" variant="secondary" icon={<Check className="size-3.5" />} onClick={() => take(`"${rem.note}" done.`, () => reminderDone(rem))}>
              Done
            </Button>
          )}
          {i.kind === "reply" && i.c && (
            <Link href={`/smart-reply?id=${encodeURIComponent(i.c.id)}`} className="inline-flex h-7 items-center gap-1 rounded border border-line-2 bg-panel px-2 text-[12px] font-medium whitespace-nowrap text-brass-ink hover:bg-hover max-md:h-11 max-md:px-3" aria-label={`Write a reply to ${name}`}>
              <Sparkles className="size-3.5" aria-hidden="true" /> Reply
            </Link>
          )}
          {i.askKey && i.c && (
            <Link href={askHref(i.askKey, i.c.id)} className="inline-flex h-7 items-center gap-1 rounded border border-line-2 bg-panel px-2 text-[12px] font-medium whitespace-nowrap text-brass-ink hover:bg-hover max-md:h-11 max-md:px-3" aria-label={`Write the application email to ${name}`}>
              <PenLine className="size-3.5" aria-hidden="true" /> Write
            </Link>
          )}
          {thread && i.kind !== "reminder" && (
            <a href={gmailThreadUrl(thread)} target="_blank" rel="noreferrer" title="Open the thread in Gmail" aria-label={`Open the thread with ${name} in Gmail`} className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-brass-ink">
              <Mail className="size-3.5" />
            </a>
          )}
          {i.askKey && (
            <button
              type="button"
              onClick={() => take(`${i.c?.bank ?? "This firm"}: no application email needed.`, () => skipAsk(i.askKey!))}
              className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink"
              aria-label={`Not needed: ${i.title}`}
              title="Not needed at this firm"
            >
              <X className="size-4" />
            </button>
          )}
          {i.dismissKey && i.c && (
            <button
              type="button"
              onClick={() => take(`${i.c!.name}: taken off. It comes back after the next email either way.`, () => dismissNudge(i.c!, i.dismissKey!))}
              className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink"
              aria-label={`Not needed: ${i.title}`}
              title="Not needed: take it off here and the 9 PM text"
            >
              <X className="size-4" />
            </button>
          )}
        </span>
      </li>
    );
  };

  const total = groups.overdue.length + groups.today.length + groups.week.length;
  const next = others[0];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<ListTodo />}
        title="What you owe"
        sub={JOB}
        actions={
          <>
            <SmartReplyButton />
            <Button icon={<Bell className="size-3.5" />} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
              Add reminder
            </Button>
          </>
        }
      />
      {adding && <AddReminder contacts={contacts} />}

      {others.length > 0 && (
        <nav aria-label="Other lists" className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-[12.5px] text-muted">
          {others.map((o) => (
            <Link key={o.text} href={o.href} className="group inline-flex items-center gap-1 hover:text-ink">
              <span className="num font-semibold text-ink">{o.n}</span> {o.text}
              <ArrowRight className="size-3" aria-hidden="true" />
              <span className="font-medium text-brass-ink group-hover:underline">{o.to}</span>
            </Link>
          ))}
        </nav>
      )}

      {undo && (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2 text-[12.5px] text-ink-2" role="status">
          {undo.text}
          <button
            type="button"
            className="ml-auto inline-flex items-center gap-1 font-medium text-brass-ink hover:underline"
            onClick={() => {
              undo.run();
              setUndo(null);
            }}
          >
            <Undo2 className="size-3.5" /> Undo
          </button>
        </div>
      )}

      <ToVerify />

      {!contacts.length ? (
        <GetSetUp setupDone={setupDone} />
      ) : (
        <Card className="overflow-hidden pb-1">
          {total ? (
            <>
              <Group title="Overdue" tone="red" items={groups.overdue} row={row} />
              <Group title="Today" items={groups.today} row={row} />
              <Group title="This week" items={groups.week} row={row} />
            </>
          ) : (
            <div className="flex flex-col items-center px-6 py-12 text-center">
              <CircleCheck className="mb-2 size-6 text-green" aria-hidden="true" />
              <div className="text-[14px] font-semibold text-ink">You&rsquo;re caught up.</div>
              <p className="mt-1 max-w-md text-[13px] text-muted">Nobody you&rsquo;re talking to is waiting on you. Replies, thank-yous and check-ins show up here when they&rsquo;re due.</p>
              {next && (
                <Link href={next.href} className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-brass-ink hover:underline">
                  {next.n} {next.text} in {next.to} <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </Card>
      )}
      <ChecklistTodo />
    </div>
  );
}

function Group({ title, items, row, tone }: { title: string; items: TodoItem[]; row: (i: TodoItem) => ReactNode; tone?: "red" }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 12);
  return (
    <QueueGroup title={title} count={items.length} tone={tone}>
      <ul className="divide-y divide-line border-y border-line">{shown.map(row)}</ul>
      {items.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full px-4 py-1.5 text-left text-[12.5px] font-medium text-brass-ink hover:bg-subtle">
          Show {items.length - shown.length} more
        </button>
      )}
    </QueueGroup>
  );
}

/** A first-time account with nobody in it yet: the two things that fill this page. */
function GetSetUp({ setupDone }: { setupDone: boolean }) {
  const steps = [
    { done: setupDone, label: "Finish your recruiting setup", why: "Your school, the firms you're going for, offices and your story.", href: "/start" },
    { done: false, label: "Find people at your banks", why: "Coverage searches LinkedIn for bankers who fit, then finds their emails.", href: "/find" },
  ];
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-4 py-2.5 text-[14px] font-semibold text-ink">Get set up</div>
      <ol className="divide-y divide-line">
        {steps.map((s, n) => (
          <li key={s.href} className="flex items-center gap-3 px-4 py-2.5">
            <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold", s.done ? "bg-green-soft text-green" : "bg-subtle text-muted")} aria-hidden="true">
              {s.done ? <Check className="size-3.5" /> : n + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[13px] font-semibold", s.done ? "text-muted line-through" : "text-ink")}>
                {s.label}
                {s.done && <span className="sr-only"> (done)</span>}
              </span>
              <span className="block text-[12px] text-muted">{s.why}</span>
            </span>
            {!s.done && (
              <Link href={s.href} className="inline-flex items-center gap-1 text-[13px] font-medium whitespace-nowrap text-brass-ink hover:underline">
                Start <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ol>
      <p className="border-t border-line px-4 py-2 text-[12px] text-muted">Once people write back, what you owe them shows up here.</p>
    </Card>
  );
}
