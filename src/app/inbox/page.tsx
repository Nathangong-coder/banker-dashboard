"use client";

import { useMemo, useState } from "react";
import { Archive, ChevronDown, ChevronRight, ExternalLink, Undo2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { GROUP_TITLE, sortInbox, type InboxGroup, type InboxThread, type InboxVerdict } from "@/lib/inboxSort";
import { Button, Card, Empty, PageHeader, toast } from "@/components/ui";
import { cn } from "@/lib/util";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const threadUrl = (id: string) => `https://mail.google.com/mail/u/0/#all/${id}`;

/**
 * Clean inbox (owner, 2026-12-16): read the Gmail inbox, sort each thread into keep / archive with the reason
 * (lib/inboxSort.ts), and archive only what you leave ticked. Archive = Gmail's Archive; Undo puts them back.
 */
export default function InboxPage() {
  const contacts = useStore((s) => s.contacts);
  const [threads, setThreads] = useState<InboxThread[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [log, setLog] = useState<{ at: string; ids: string[]; undone?: boolean }[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("coverage:inboxCleanups") ?? "[]");
    } catch {
      return [];
    }
  });
  const verdicts = useMemo(() => (threads ? sortInbox(threads, contacts) : []), [threads, contacts]);
  const groups = useMemo(() => {
    const by = new Map<InboxGroup, InboxVerdict[]>();
    for (const v of verdicts) by.set(v.group, [...(by.get(v.group) ?? []), v]);
    return [...by.entries()].map(([group, items]) => ({ group, keep: items[0].keep, items }));
  }, [verdicts]);

  const read = async () => {
    setBusy("Reading your inbox…");
    try {
      const { readInbox } = await import("@/lib/inboxRun");
      const t = await readInbox(300, (d, n) => setBusy(`Reading your inbox… ${d} of ${n}`));
      setThreads(t);
      // Everything Coverage would archive starts ticked; you untick what to keep.
      setPicked(new Set(sortInbox(t, useStore.getState().contacts).filter((v) => !v.keep).map((v) => v.thread.id)));
    } catch (e) {
      toast.err(e instanceof Error ? e.message : "Couldn't read Gmail.");
    } finally {
      setBusy(null);
    }
  };
  const archive = async () => {
    const list = verdicts.filter((v) => picked.has(v.thread.id)).map((v) => v.thread);
    if (!list.length) return;
    setBusy(`Archiving ${list.length}…`);
    try {
      const { archiveThreads, cleanupLog, undoCleanup } = await import("@/lib/inboxRun");
      const run = await archiveThreads(list);
      setThreads((t) => t?.filter((x) => !run.ids.includes(x.id)) ?? null);
      setPicked(new Set());
      setLog(cleanupLog());
      toast.ok(`Archived ${run.ids.length} conversation${run.ids.length === 1 ? "" : "s"}. They're under All Mail.`, [
        {
          label: "Undo",
          onClick: async () => {
            const n = await undoCleanup(run.at);
            setLog(cleanupLog());
            toast.ok(`${n} back in your inbox.`);
            read();
          },
        },
      ]);
    } catch (e) {
      toast.err(e instanceof Error ? e.message : "Couldn't archive.");
    } finally {
      setBusy(null);
    }
  };
  const undo = async (at: string) => {
    const { cleanupLog, undoCleanup } = await import("@/lib/inboxRun");
    const n = await undoCleanup(at);
    setLog(cleanupLog());
    toast.ok(`${n} back in your inbox.`);
  };
  const flip = (set: Set<string>, k: string) => {
    const n = new Set(set);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  };
  const keepN = verdicts.filter((v) => !picked.has(v.thread.id)).length;

  return (
    <>
      <PageHeader
        title="Clean inbox"
        sub="Keeps replies you owe, interviews, people you've talked with or who referred you, starred, unread and this week. Archives the rest after you check it."
        right={
          <Button variant={threads ? "secondary" : "primary"} onClick={read} disabled={!!busy}>
            {threads ? "Read again" : "Sort my inbox"}
          </Button>
        }
      />
      {busy && <div className="text-[12.5px] text-muted">{busy}</div>}
      {!threads ? (
        <Card>
          <Empty icon={<Archive className="size-6" />} title="Nothing is archived until you click">
            Coverage reads your Gmail inbox (asks for Gmail&apos;s modify permission once), sorts every conversation and ticks the ones it would archive. You untick anything to
            keep, then press Archive. Archived mail stays under All Mail and Undo puts it back.
          </Empty>
        </Card>
      ) : !verdicts.length ? (
        <Card>
          <Empty title="Your inbox is empty">Nothing to sort.</Empty>
        </Card>
      ) : (
        <Card>
          <div className="sticky top-14 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-panel px-4 py-2 md:top-[92px]">
            <span className="text-[13px] text-ink-2">
              <span className="num font-semibold">{picked.size}</span> to archive · <span className="num">{keepN}</span> stay
            </span>
            <Button className="ml-auto" variant="primary" icon={<Archive className="size-3.5" />} onClick={archive} disabled={!picked.size || !!busy}>
              Archive {picked.size}
            </Button>
          </div>
          {groups.map(({ group, keep, items }) => {
            const isOpen = open.has(group) || (!keep && items.length <= 8);
            const ticked = items.filter((v) => picked.has(v.thread.id)).length;
            return (
              <section key={group} className="border-b border-line last:border-b-0">
                <div className="flex items-center gap-2 px-4 py-2">
                  <input
                    type="checkbox"
                    aria-label={`Archive all of ${GROUP_TITLE[group]}`}
                    checked={ticked === items.length}
                    ref={(el) => {
                      if (el) el.indeterminate = ticked > 0 && ticked < items.length;
                    }}
                    onChange={() =>
                      setPicked((p) => {
                        const n = new Set(p);
                        for (const v of items) if (ticked === items.length) n.delete(v.thread.id);
                        else n.add(v.thread.id);
                        return n;
                      })
                    }
                  />
                  <button type="button" onClick={() => setOpen((o) => flip(o, group))} aria-expanded={isOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    {isOpen ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
                    <span className="text-[13px] font-semibold text-ink">{GROUP_TITLE[group]}</span>
                    <span className="num text-[12px] text-muted">{items.length}</span>
                    <span className={cn("text-[12px]", keep ? "text-green" : "text-muted")}>{keep ? "stays" : "archive"}</span>
                  </button>
                </div>
                {isOpen && (
                  <ul className="border-t border-line">
                    {items.map((v) => (
                      <li key={v.thread.id} className={cn("flex items-start gap-2 border-b border-line px-4 py-1.5 last:border-b-0", picked.has(v.thread.id) && "bg-subtle")}>
                        <input
                          type="checkbox"
                          className="mt-1"
                          aria-label={`Archive ${v.thread.subject}`}
                          checked={picked.has(v.thread.id)}
                          onChange={() => setPicked((p) => flip(p, v.thread.id))}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="min-w-0 truncate text-[13px] text-ink">{v.thread.subject}</span>
                            <span className="ml-auto shrink-0 text-[12px] text-muted">{day(v.thread.at)}</span>
                          </div>
                          <div className="truncate text-[12px] text-muted">
                            {v.thread.fromName || v.thread.from}
                            {v.thread.count > 1 ? ` (${v.thread.count})` : ""} · {v.reason}
                          </div>
                        </div>
                        <a href={threadUrl(v.thread.id)} target="_blank" rel="noreferrer" aria-label="Open in Gmail" className="mt-0.5 text-muted hover:text-ink">
                          <ExternalLink className="size-3.5" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </Card>
      )}
      {log.length > 0 && (
        <Card className="px-4 py-2">
          <div className="text-[12px] font-semibold text-muted">Recent cleanups</div>
          <ul>
            {log.map((r) => (
              <li key={r.at} className="flex items-center gap-2 py-1 text-[12.5px] text-ink-2">
                {new Date(r.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · archived {r.ids.length}
                {r.undone ? (
                  <span className="text-muted">· undone</span>
                ) : (
                  <Button size="sm" variant="ghost" className="ml-auto" icon={<Undo2 className="size-3.5" />} onClick={() => undo(r.at)}>
                    Undo
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
