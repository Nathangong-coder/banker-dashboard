"use client";

import { useEffect, useMemo, useState } from "react";
import { CornerUpLeft, ExternalLink, MessagesSquare, MoreHorizontal, RefreshCw, Search, Undo2 } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, Tabs } from "@/components/crm";
import { Button, Card, Empty, Input, Menu, Select, toast } from "@/components/ui";
import { useStore } from "@/lib/store";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/util";
import { bankDomains } from "@/lib/offSheet";
import { conversationRows, type ThreadGroup, type ThreadRow } from "@/lib/bankerThreads";
import { loadThreadsCache, refreshThreads, setThreadDone, useThreads } from "@/lib/threadsRun";

/**
 * Conversations (owner, 2026-12-16: "ongoing threads is completely inaccurate… it should have like 200 conversations of
 * all my emails with any banker… more intelligently organized"). L-1 object home: every email thread with someone at
 * a bank in the last year, read from Gmail (lib/bankerThreads.ts), in three groups by who owes the next email.
 */
type View = ThreadGroup | "all";
const VIEWS: { id: View; label: string; hint: string }[] = [
  { id: "yours", label: "Your move", hint: "They wrote last and you haven't answered. Oldest first: the longest waiting on you is on top." },
  { id: "waiting", label: "Waiting on them", hint: "A two-way conversation where you wrote last. Newest first." },
  { id: "cold", label: "No reply yet", hint: "Only you have written. Their follow-ups are under Follow-ups." },
  { id: "all", label: "All", hint: "Every thread with a banker in the last year, newest first." },
];
const GROUP_TEXT: Record<ThreadGroup, { label: string; dot: string }> = {
  yours: { label: "Your move", dot: "bg-red" },
  waiting: { label: "Waiting on them", dot: "bg-amber" },
  cold: { label: "No reply yet", dot: "bg-line-2" },
};

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? `${days} days ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
const gmailThread = (id: string) => `https://mail.google.com/mail/u/0/#all/${id}`;

export default function ConversationsPage() {
  const contacts = useStore((s) => s.contacts);
  const mode = useSession((s) => s.mode);
  const { cache, done, busy, noAccess, error } = useThreads();
  const [view, setView] = useState<View>("yours");
  const [q, setQ] = useState("");
  const [bank, setBank] = useState("");

  useEffect(() => {
    loadThreadsCache();
    const stale = !useThreads.getState().cache || Date.now() - Date.parse(useThreads.getState().cache!.at) > 6 * 3_600_000;
    if (stale && mode !== "demo") void refreshThreads();
  }, [mode]);

  const rows = useMemo(() => conversationRows(cache?.threads ?? [], contacts, bankDomains(contacts), done), [cache, contacts, done]);
  const banks = useMemo(() => [...new Set(rows.map((r) => r.bank))].sort((a, b) => a.localeCompare(b)), [rows]);
  const count = (v: View) => rows.filter((r) => v === "all" || r.group === v).length;
  const needle = q.trim().toLowerCase();
  const shown = rows
    .filter((r) => view === "all" || r.group === view)
    .filter((r) => !bank || r.bank === bank)
    .filter((r) => !needle || [r.name, r.bank, r.t.subject, r.t.snippet, ...r.t.people.map((p) => p.email)].some((x) => x.toLowerCase().includes(needle)));
  const all = view === "all" ? [...shown].sort((a, b) => b.t.lastAt.localeCompare(a.t.lastAt)) : shown;
  const people = new Set(rows.flatMap((r) => r.t.people.map((p) => p.email))).size;

  const refresh = () =>
    void refreshThreads().then(() => {
      const s = useThreads.getState();
      if (s.error) toast.err(s.error);
      else if (s.noAccess) toast.info("Coverage can't read your Gmail yet: connect Google in Settings → Account.");
      else if (s.cache) toast.ok(`Read ${s.cache.threads.length} conversations with bankers from Gmail.`);
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<MessagesSquare />}
        title="Conversations"
        actions={
          <Button icon={<RefreshCw className="size-3.5" />} loading={busy} onClick={refresh}>
            Read Gmail again
          </Button>
        }
      />
      {noAccess && !cache ? (
        <Card>
          <Empty icon={<MessagesSquare className="size-6" />} title="Connect Google to see your conversations">
            Coverage reads the threads you have with bankers (read-only) and lists them here.{" "}
            <Link href="/settings?tab=account" className="font-medium text-brass-ink hover:underline">
              Settings → Account
            </Link>
          </Empty>
        </Card>
      ) : (
        <Card className="overflow-visible">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2 border-b border-line px-4 pt-1">
            <Tabs className="border-b-0" value={view} onChange={setView} tabs={VIEWS.map((v) => ({ id: v.id, label: v.label, count: count(v.id) }))} />
            <div className="ml-auto flex flex-wrap items-center gap-2 pb-2">
              <label className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, bank, subject" className="h-8 w-56 pl-8" aria-label="Search conversations" />
              </label>
              <Select value={bank} onChange={(e) => setBank(e.target.value)} className="h-8 w-44" aria-label="Bank">
                <option value="">All banks ({banks.length})</option>
                {banks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <p className="flex flex-wrap items-center gap-x-2 border-b border-line bg-subtle px-4 py-1.5 text-[12px] text-muted">
            <span>{VIEWS.find((v) => v.id === view)!.hint}</span>
            {cache && (
              <span className="ml-auto">
                {rows.length} threads with {people} bankers · read from Gmail {ago(cache.at).toLowerCase()}
                {cache.partial ? " (partly: read again for the rest)" : ""}
              </span>
            )}
          </p>
          {error && !cache && <p className="px-4 py-3 text-[12.5px] text-red">{error}</p>}
          {!cache && busy ? (
            <p className="px-4 py-10 text-center text-[13px] text-muted">Reading your banker threads from Gmail…</p>
          ) : all.length === 0 ? (
            <Empty icon={<MessagesSquare className="size-6" />} title={view === "yours" && !needle && !bank ? "Nobody is waiting on you" : "No conversations here"} />
          ) : (
            <ul className="divide-y divide-line">
              {all.map((r) => (
                <ThreadLine key={r.t.id} r={r} showGroup={view === "all"} done={!!done[r.t.id]} />
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

/** One thread: who (and their bank) · subject and the newest message · how many each way · when, who wrote last. */
function ThreadLine({ r, showGroup, done }: { r: ThreadRow; showGroup: boolean; done: boolean }) {
  const g = GROUP_TEXT[r.group];
  const others = r.t.people.length - 1;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-4 py-2.5 hover:bg-subtle md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_7.5rem_auto]">
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          {showGroup && <span className={cn("size-2 shrink-0 rounded-full", g.dot)} title={g.label} aria-label={g.label} />}
          {r.contact ? (
            <Link href={`/person?id=${encodeURIComponent(r.contact.id)}`} className="truncate text-[13px] font-semibold text-ink hover:text-brass-ink hover:underline">
              {r.name}
            </Link>
          ) : (
            <span className="truncate text-[13px] font-semibold text-ink">{r.name}</span>
          )}
        </span>
        <span className="block truncate text-[12px] text-muted">
          {r.bank}
          {others > 0 ? ` · +${others} more` : ""}
          {!r.contact ? " · not in your tracker" : ""}
        </span>
      </span>
      <span className="min-w-0 max-md:order-3 max-md:col-span-2">
        <span className="block truncate text-[13px] text-ink-2">{r.t.subject || "(no subject)"}</span>
        <span className="block truncate text-[12px] text-muted">
          <span className="font-medium text-ink-2">{r.t.lastDir === "in" ? r.name.split(" ")[0] : "You"}:</span> {r.t.snippet}
        </span>
      </span>
      <span className="text-right max-md:hidden">
        <span className="num block text-[12.5px] text-ink-2">{ago(r.t.lastAt)}</span>
        <span className="num block text-[11.5px] text-muted" title={`${r.t.outCount} from you, ${r.t.inCount} from them`}>
          {r.t.count} email{r.t.count === 1 ? "" : "s"} · {r.t.inCount} from them
        </span>
      </span>
      <span className="flex items-center justify-end gap-1">
        <a href={gmailThread(r.t.id)} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] font-medium text-brass-ink hover:bg-hover">
          {r.group === "yours" ? <CornerUpLeft className="size-3.5" aria-hidden="true" /> : <ExternalLink className="size-3.5" aria-hidden="true" />}
          {r.group === "yours" ? "Reply" : "Open"}
        </a>
        <Menu
          label={`More for ${r.name}`}
          trigger={(toggle) => (
            <button type="button" onClick={toggle} aria-label={`More for ${r.name}`} className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
              <MoreHorizontal className="size-4" />
            </button>
          )}
          items={[
            r.group === "yours" && { label: "No reply needed", hint: "Moves it to Waiting on them until they write again", onClick: () => (setThreadDone(r.t.id, true), toast.ok(`${r.name}: no reply needed.`)) },
            done && { label: "Needs a reply after all", icon: <Undo2 />, onClick: () => setThreadDone(r.t.id, false) },
          ]}
        />
      </span>
    </li>
  );
}
