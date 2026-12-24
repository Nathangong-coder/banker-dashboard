"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/Link";
import { CalendarDays, CalendarSync, ChevronRight, Coffee, ExternalLink, MessagesSquare, NotebookPen, Presentation, Video } from "lucide-react";
import { useStore } from "@/lib/store";
import { meetingsIn, linkedinFor, needsLog, type CalendarChat } from "@/lib/calendarDay";
import { cn } from "@/lib/util";
import type { Contact, InfoSession } from "@/lib/types";
import { Badge, Button, Card, Empty, Kpi, PageHeader, Segmented, toast } from "@/components/ui";
import { MeetingTypeMenu, ToVerify } from "@/components/ToVerify";
import { NO_MEETINGS, knownOf } from "@/lib/meetings";
import { serverOn } from "@/components/InfoSessionActions";
import { BACK, AHEAD, syncCalendar, useCal } from "@/components/CalendarActions";

const DAY = 86_400_000;

type Item = { kind: "chat" | "interview"; at: string; end: string; chat: CalendarChat; c?: Contact } | { kind: "session"; at: string; end: string; s: InfoSession };
type When = "upcoming" | "past" | "all";
type Show = "all" | "chat" | "interview" | "session";

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const dayLabel = (iso: string, now: number) => {
  const d = new Date(iso);
  const t = new Date(now);
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / DAY);
  const date = d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  return diff === 0 ? `Today · ${date}` : diff === 1 ? `Tomorrow · ${date}` : diff === -1 ? `Yesterday · ${date}` : date;
};
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const ymd = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function CalendarPage() {
  const settings = useStore((s) => s.settings);
  const contacts = useStore((s) => s.contacts);
  const sessions = useStore((s) => s.infoSessions);
  const recs = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  const { events, syncedAt, calendar } = useCal();
  const connected = serverOn({ settings });
  const [busy, setBusy] = useState(false);
  const [when, setWhen] = useState<When>("upcoming");
  const [show, setShow] = useState<Show>("all");
  const [now, setNow] = useState(() => Date.now());

  const sync = useCallback(async (quiet: boolean) => {
    setBusy(true);
    try {
      const r = await syncCalendar();
      if (!quiet)
        toast.ok(r.calendar ? `Synced: ${r.chats} coffee chat${r.chats === 1 ? "" : "s"}${r.updated ? `, ${r.updated} ${r.updated === 1 ? "person" : "people"} updated` : ""}.` : "The server can't read your calendar yet.");
    } catch (e) {
      if (!quiet) toast.err((e as Error).message);
    } finally {
      setBusy(false);
      setNow(Date.now());
    }
  }, []);

  // Read it on open (unless it was read in the last 5 minutes).
  useEffect(() => {
    if (!connected || (syncedAt && Date.now() - syncedAt < 30 * 60_000)) return;
    const t = setTimeout(() => void sync(true), 0);
    return () => clearTimeout(t);
  }, [connected, syncedAt, sync]);

  const byId = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const meetings = useMemo(() => meetingsIn(events, contacts, settings.profile.name.trim().split(/\s+/)[0], knownOf(recs)), [events, contacts, settings.profile.name, recs]);
  const items = useMemo<Item[]>(() => {
    const item = (kind: "chat" | "interview") => (chat: CalendarChat): Item => ({ kind, at: chat.start, end: chat.end, chat, c: chat.contactId ? byId.get(chat.contactId) : undefined });
    const chats = [...meetings.chats.map(item("chat")), ...meetings.interviews.map(item("interview"))];
    const ss = sessions
      .filter((s) => Date.parse(s.start) >= now - BACK && Date.parse(s.start) <= now + AHEAD)
      .map((s): Item => ({ kind: "session", at: s.start, end: s.end, s }));
    return [...chats, ...ss].sort((a, b) => a.at.localeCompare(b.at));
  }, [meetings, sessions, byId, now]);

  const stats = useMemo(() => {
    const t = new Date(now);
    const today = items.filter((i) => dayKey(i.at) === dayKey(t.toISOString()));
    const weekEnd = now + 7 * DAY;
    const ahead = items.filter((i) => Date.parse(i.at) >= now && Date.parse(i.at) <= weekEnd);
    const toLog = items.filter((i) => i.kind === "chat" && needsLog(i.chat, i.c, now));
    return {
      today: today.length,
      todayChats: today.filter((i) => i.kind === "chat").length,
      chats: ahead.filter((i) => i.kind === "chat").length,
      sessions: ahead.filter((i) => i.kind === "session").length,
      toLog: toLog.length,
    };
  }, [items, now]);

  const shown = items.filter(
    (i) =>
      (show === "all" || i.kind === show) &&
      (when === "all" || (when === "upcoming" ? Date.parse(i.end) >= new Date(now).setHours(0, 0, 0, 0) : Date.parse(i.end) < now)),
  );
  const list = when === "past" ? [...shown].reverse() : shown;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        title="Calendar"
        sub="Coffee chats and info sessions from your Google Calendar. After each chat: log how it went and connect on LinkedIn."
        right={
          connected && (
            <Button variant="primary" icon={<CalendarSync className="size-4" />} loading={busy} onClick={() => sync(false)}>
              Sync Google Calendar
            </Button>
          )
        }
      />

      {(!connected || calendar === false) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-panel px-4 py-2.5 text-[13px] text-ink-2">
          <CalendarSync className="size-4 shrink-0 text-brass" />
          {calendar === false ? "Your Google connection doesn't include Calendar yet: reconnect with Calendar ticked." : "To read Google Calendar, turn on automatic sending with Calendar ticked."}
          <Link href="/reminders" className="font-medium text-navy hover:underline">
            Open Reminders
          </Link>
        </div>
      )}

      <div className="kpi-strip">
        <Kpi label="Today" value={stats.today} sub={stats.todayChats ? `${stats.todayChats} coffee chat${stats.todayChats === 1 ? "" : "s"}` : "nothing to prep"} />
        <Kpi label="Coffee chats" value={stats.chats} sub="next 7 days" />
        <Kpi label="Info sessions" value={stats.sessions} sub="next 7 days" />
        <Kpi label="To log" value={stats.toLog} sub={stats.toLog ? "chats without notes yet" : "all caught up"} tone={stats.toLog ? "bad" : "good"} />
      </div>

      <ToVerify />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <Segmented
            value={when}
            onChange={setWhen}
            options={[
              ["upcoming", "Upcoming"],
              ["past", "Past 3 weeks"],
              ["all", "All"],
            ]}
          />
          <Segmented
            className="ml-auto"
            value={show}
            onChange={setShow}
            options={[
              ["all", "All"],
              ["chat", "Coffee chats"],
              ["interview", "Interviews"],
              ["session", "Info sessions"],
            ]}
          />
        </div>
        {list.length === 0 ? (
          <Empty icon={<CalendarDays className="size-7" />} title={when === "past" ? "Nothing in the last 3 weeks" : "Nothing coming up"}>
            {connected ? "Coffee chats show up when someone you track (or someone at one of your banks) is invited, or the title names them." : "Connect Google Calendar on Follow-ups → Reminders."}
          </Empty>
        ) : (
          <ul>
            {list.map((i, n) => {
              const head = n === 0 || dayKey(list[n - 1].at) !== dayKey(i.at);
              return (
                <Fragment key={i.kind === "session" ? i.s.id : i.chat.id}>
                  {head && <li className="border-b border-line bg-subtle px-4 py-1.5 text-[11.5px] font-medium tracking-wide text-muted uppercase">{dayLabel(i.at, now)}</li>}
                  {i.kind === "session" ? <SessionRow s={i.s} now={now} /> : <ChatRow item={i} now={now} />}
                </Fragment>
              );
            })}
          </ul>
        )}
      </Card>
      <LeftOut list={meetings.leftOut} />
      {syncedAt && <p className="-mt-2 text-[12px] text-muted">Last synced {new Date(syncedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.</p>}
    </div>
  );
}

/** Meetings that could be taken for a chat but aren't counted, and why: check them here if someone is missing. */
function LeftOut({ list }: { list: CalendarChat[] }) {
  const [open, setOpen] = useState(false);
  // A weekly meeting is one line.
  const rows = [...new Map([...list].filter((e) => e.kind !== "info").reverse().map((e) => [e.title.trim().toLowerCase(), e])).values()];
  if (!rows.length) return null;
  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] hover:bg-subtle">
        <ChevronRight className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-90")} />
        <span className="font-semibold text-ink">Not counted as chats</span>
        <span className="text-muted">{rows.length}</span>
      </button>
      {open && (
        <ul className="border-t border-line">
          {rows.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 border-b border-line px-4 py-2 last:border-b-0">
              <span className="num w-[72px] shrink-0 text-[12px] text-muted">{new Date(e.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{e.title || "Untitled"}</span>
              <span className="w-full pl-[84px] text-[12px] text-muted sm:w-auto sm:pl-0">{e.why}</span>
              <MeetingTypeMenu target={{ id: e.id, contactIds: e.contactIds ?? [], at: e.start, end: e.end, firm: e.firm, title: e.title }} kind="no" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const rowCls = "group flex items-center gap-3 border-b border-line px-4 py-2.5 hover:bg-subtle";
const actionCls = "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-ink-2 hover:bg-hover hover:text-ink";

function ChatRow({ item, now }: { item: Exclude<Item, { kind: "session" }>; now: number }) {
  const { chat, c } = item;
  const interview = item.kind === "interview";
  const type = interview ? (chat.kind === "screen" ? "screen" : "interview") : "chat";
  const done = Date.parse(chat.end) <= now;
  const log = !interview && needsLog(chat, c, now);
  return (
    <li className={rowCls}>
      <span className="num w-[72px] shrink-0 text-[12.5px] text-muted">{time(chat.start)}</span>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brass-soft text-brass-ink">
        {interview ? <MessagesSquare className="size-4" /> : <Coffee className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-medium text-ink">{c && !interview ? c.name : chat.title.trim() || "Untitled"}</div>
        <div className="truncate text-[12px] text-muted">{interview ? [chat.kind === "screen" ? "HR screener" : (chat.round ?? "Interview"), c?.bank ?? chat.firm, c?.name].filter(Boolean).join(" · ") : c ? [c.position, c.bank, chat.title].filter(Boolean).join(" · ") : [chat.firm, "Not in your tracker"].filter(Boolean).join(" · ")}</div>
      </div>
      <span className="flex shrink-0 items-center gap-1">
        <MeetingTypeMenu target={{ id: chat.id, contactIds: chat.contactIds ?? (chat.contactId ? [chat.contactId] : []), at: chat.start, end: chat.end, firm: chat.firm ?? c?.bank, title: chat.title }} kind={type} round={chat.round} unsure={chat.sure === false} />
        {log && <Badge tone="amber">Log it</Badge>}
        {!done && chat.link && (
          <a href={chat.link} target="_blank" rel="noreferrer" className={actionCls} title="Join link">
            <Video className="size-3.5" />
          </a>
        )}
        {c && !done && (
          <Link href={`/prep?id=${encodeURIComponent(c.id)}`} className={actionCls}>
            Prep
          </Link>
        )}
        {done && !interview && (
          <Link
            href={c ? `/log?log=${encodeURIComponent(c.id)}&kind=coffee_chat&date=${ymd(chat.start)}` : "/log"}
            className={cn(actionCls, log && "text-brass-ink")}
            title="Notes, doc link and an AI grade; fills their Conversation row in the tracker"
          >
            <NotebookPen className="size-3.5" /> Log how it went
          </Link>
        )}
        {c && (
          <a href={linkedinFor(c)} target="_blank" rel="noreferrer" className={actionCls} title={c.linkedin ? "Open their profile to connect" : "Search LinkedIn for them"}>
            LinkedIn <ExternalLink className="size-3" />
          </a>
        )}
      </span>
    </li>
  );
}

function SessionRow({ s, now }: { s: InfoSession; now: number }) {
  const done = Date.parse(s.end) <= now;
  return (
    <li className={rowCls}>
      <span className="num w-[72px] shrink-0 text-[12.5px] text-muted">{s.allDay ? "All day" : time(s.start)}</span>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-chart-soft text-ink-2">
        <Presentation className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-medium text-ink">{s.title.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim() || s.firm}</div>
        <div className="truncate text-[12px] text-muted">{["Info session", s.firm, s.location].filter(Boolean).join(" · ")}</div>
      </div>
      <span className="flex shrink-0 items-center gap-1">
        {!done && s.link && (
          <a href={s.link} target="_blank" rel="noreferrer" className={actionCls} title="Join link">
            <Video className="size-3.5" />
          </a>
        )}
        <Link href={`/info-sessions?id=${encodeURIComponent(s.id)}`} className={actionCls}>
          {done ? "Who you met" : "Open"}
        </Link>
      </span>
    </li>
  );
}
