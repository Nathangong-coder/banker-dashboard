"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Bell, Check, Flame, ListTodo, Mail, Undo2, X } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader } from "@/components/crm";
import { IceCube } from "@/components/navData";
import { ChecklistTodo } from "@/components/Checklists";
import { Button, Card, Kpi, toast } from "@/components/ui";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import { reminderRows } from "@/lib/thinkAbout";
import { todoBoard, todoGroup, todoItems, type TodoItem } from "@/lib/todoList";
import { useTaste } from "@/lib/tasteActions";
import { chatVerdict, dismissNudge, reminderDone } from "@/lib/nudgeActions";
import { AddReminder } from "@/components/AddReminder";

/**
 * To-do (owner, 2026-11-24; a dashboard since 2026-12-16: "a dashboard of cold & warm outreach to-do processes… it
 * serves to be a homepage of to-do tasks… make sure it is clear what [a] reminder is about"). L-3 workspace: a
 * highlights strip, then Cold outreach and Warm outreach side by side, each split into the jobs it holds, then
 * Reminders & checks, each reminder saying where it came from. Every row: who, what and why, when, and one way to
 * act (open the thread, Done, or Not needed).
 */
const DAY = 86_400_000;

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

export default function TodoPage() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const reminders = useStore((s) => s.coverage.reminders);
  const [now] = useState(() => Date.now());
  const taste = useTaste();
  const items = useMemo(() => todoItems(contacts, banks, fu, reminders, now, taste), [contacts, banks, fu, reminders, now, taste]);
  const board = useMemo(() => todoBoard(items), [items]);
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const take = (text: string, run: () => () => void) => setUndo({ text, run: run() });
  // "+ New → Reminder" in the header opens /todo?new=reminder.
  const [adding, setAdding] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("new") === "reminder");

  const counted = items.filter((i) => !i.soon);
  const overdue = counted.filter((i) => todoGroup(i.due, now) === "overdue").length;
  const today = counted.filter((i) => todoGroup(i.due, now) === "today").length;
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const row = (i: TodoItem) => {
    const d = dueText(i.due, now);
    const name = i.c?.name;
    const rem = i.reminderId ? reminderRows(contacts, reminders).find((r) => r.id === i.reminderId) : undefined;
    const thread = i.c ? (i.c.mail?.messages?.at(-1)?.threadId ?? i.c.threadId) : undefined;
    // Follow-ups: "Follow-up #2 to Jane Park" → the person, and "Follow-up #2 · No reply since your last email".
    const primary = i.kind === "reminder" || i.kind === "referral" ? i.title : (name ?? i.title);
    const detail =
      i.kind === "follow_up" && name ? `${i.title.replace(` to ${name}`, "")} · ${i.soon ? "ready to draft" : i.why}` : i.kind === "reminder" ? (name ? `${name}${i.c?.bank ? ` · ${i.c.bank}` : ""}` : (i.why ?? "")) : i.kind === "chat" ? i.why : i.why;
    return (
      <li key={i.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-2 hover:bg-subtle">
        <span className={cn("num pt-0.5 text-[12px] font-medium whitespace-nowrap", i.soon ? "text-muted" : d.tone)}>{i.soon ? `Due ${dueText(i.due, now).text}` : d.text}</span>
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
          <span className="block truncate text-[12px] text-muted">{detail}</span>
          {i.kind === "reminder" && (
            <span className="mt-0.5 block text-[12px] text-ink-2">
              <span className="text-muted">{i.source === "You added it" ? "You added this reminder" : `From ${i.source}`}</span>
              {i.quote && <span className="italic">: &ldquo;{i.quote.length > 140 ? `${i.quote.slice(0, 140)}…` : i.quote}&rdquo;</span>}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1">
          {i.kind === "chat" && i.c && i.chatDay && (
            <>
              <Button size="sm" variant="secondary" onClick={() => (chatVerdict(i.c!, i.chatDay!, "yes"), toast.ok(`Counted the chat with ${i.c!.name}.`))}>
                It happened
              </Button>
              <Button size="sm" variant="ghost" onClick={() => (chatVerdict(i.c!, i.chatDay!, "no"), toast.ok("Won't count that one."))}>
                No
              </Button>
            </>
          )}
          {rem && (
            <Button size="sm" variant="secondary" icon={<Check className="size-3.5" />} onClick={() => take(`"${rem.note}" done.`, () => reminderDone(rem))}>
              Done
            </Button>
          )}
          {thread && i.kind !== "reminder" && i.kind !== "chat" && (
            <a href={gmailThreadUrl(thread)} target="_blank" rel="noreferrer" title="Open the thread in Gmail" aria-label={`Open the thread with ${name} in Gmail`} className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-brass-ink">
              <Mail className="size-3.5" />
            </a>
          )}
          {i.dismissKey && i.c && (
            <button
              type="button"
              onClick={() => take(`${i.c!.name}: taken off. It comes back after the next email either way.`, () => dismissNudge(i.c!, i.dismissKey!))}
              className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink"
              aria-label={`Not needed: ${i.title}`}
              title="Not needed: take it off here, the lists and the 9 PM text"
            >
              <X className="size-4" />
            </button>
          )}
        </span>
      </li>
    );
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<ListTodo />}
        title="To-do"
        actions={
          <Button icon={<Bell className="size-3.5" />} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            Add reminder
          </Button>
        }
      />
      {adding && <AddReminder contacts={contacts} />}
      <div className="kpi-strip !mb-0">
        <Kpi label="Overdue" value={overdue} sub={overdue ? "past their day" : "none"} tone={overdue ? "bad" : undefined} />
        <Kpi label="Due today" value={today} />
        <StripLink onClick={() => jump("todo-cold")} label="Cold follow-ups" value={board.cold.due.length} sub={board.cold.soon.length ? `+${board.cold.soon.length} to draft ahead` : undefined} />
        <StripLink onClick={() => jump("todo-warm")} label="Warm to-dos" value={board.counts.warm} />
        <StripLink onClick={() => jump("todo-other")} label="Reminders & checks" value={board.counts.other} />
      </div>
      {undo && (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2 text-[12.5px] text-ink-2">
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
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-2">
        <Board id="todo-cold" icon={<IceCube className="size-4" />} title="Cold outreach" what="People who haven't replied yet" href="/followups" link="Draft & schedule in Cold outreach" empty="No follow-ups due. New ones show up 5 days after your last email.">
          <Section title="Follow-ups due" hint="7+ days since your last email, no reply" items={board.cold.due} row={row} />
          <Section title="Draft ahead" hint="Day 5–6: draft now, it goes out on day 7" items={board.cold.soon} row={row} />
        </Board>
        <Board id="todo-warm" icon={<Flame className="size-4" />} title="Warm outreach" what="People you're talking to" href="/think" link="Open Warm follow-ups" empty="Nobody is waiting on you.">
          <Section title="Replies you owe" hint="They wrote last" items={board.warm.reply} row={row} />
          <Section title="Thank-yous" hint="After a call or chat, no email since" items={board.warm.thank} row={row} />
          <Section title="Check-ins & nudges" hint="Gone quiet after you wrote" items={board.warm.checkIn} row={row} />
        </Board>
      </div>
      <Board id="todo-other" icon={<Bell className="size-4" />} title="Reminders & checks" what="Your reminders, plus ones Coverage read in emails and chat notes" empty="No reminders this week.">
        <Section title="Reminders" hint="Due this week" items={board.other.reminders} row={row} />
        <Section title="Did these chats happen?" hint="Only one source shows them, so they aren't counted yet" items={board.other.chats} row={row} />
        <Section title="Referral steps" items={board.other.referrals} row={row} />
      </Board>
      <ChecklistTodo />
    </div>
  );
}

function StripLink({ onClick, label, value, sub }: { onClick: () => void; label: string; value: number; sub?: string }) {
  return (
    <button type="button" onClick={onClick} className="min-w-0 flex-1 px-4 py-2 text-left hover:bg-subtle">
      <span className="block truncate text-[12px] text-muted">{label}</span>
      <span className="flex items-baseline gap-2">
        <span className="num text-[18px] leading-tight font-semibold text-ink">{value}</span>
        {sub && <span className="truncate text-[12px] text-muted">{sub}</span>}
      </span>
    </button>
  );
}

/** One side of the dashboard (K-1): title + what it's for, its sections, a link to the page that does the work. */
function Board({ id, icon, title, what, href, link, empty, children }: { id: string; icon: ReactNode; title: string; what: string; href?: string; link?: string; empty: string; children: ReactNode }) {
  const kids = (Array.isArray(children) ? children : [children]).filter((k) => (k as { props?: { items?: unknown[] } })?.props?.items?.length);
  return (
    <Card id={id} className="scroll-mt-28 overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
        <span className="grid size-7 place-items-center rounded-md bg-brass-soft text-brass-ink" aria-hidden="true">
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-semibold text-ink">{title}</span>
          <span className="block truncate text-[12px] text-muted">{what}</span>
        </span>
        {href && link && (
          <Link href={href} className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap text-brass-ink hover:underline">
            {link} <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
      {kids.length ? kids : <p className="px-4 py-6 text-center text-[12.5px] text-muted">{empty}</p>}
    </Card>
  );
}

function Section({ title, hint, items, row }: { title: string; hint?: string; items: TodoItem[]; row: (i: TodoItem) => ReactNode }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 6);
  return (
    <section className="border-b border-line last:border-b-0">
      <h3 className="flex items-baseline gap-1.5 bg-subtle px-4 py-1.5 text-[12.5px] font-semibold text-ink">
        {title} <span className="num font-normal text-muted">({items.length})</span>
        {hint && <span className="ml-1 truncate font-normal text-muted">· {hint}</span>}
      </h3>
      <ul className="divide-y divide-line">{shown.map(row)}</ul>
      {items.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-line px-4 py-1.5 text-left text-[12.5px] font-medium text-brass-ink hover:bg-subtle">
          Show {items.length - shown.length} more
        </button>
      )}
    </section>
  );
}
