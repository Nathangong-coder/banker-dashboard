"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, CircleHelp, Undo2 } from "lucide-react";
import Link from "@/components/Link";
import { Button, Card, Menu, toast } from "@/components/ui";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import type { Contact } from "@/lib/types";
import type { ChatRecord } from "@/lib/chatEvidence";
import { NO_MEETINGS, settled, verifyRows, type MeetingAnswer, type MeetingRec, type VerifyRow } from "@/lib/meetings";
import { KIND_WORD, answerMeeting } from "@/lib/meetingActions";
import { usePhone } from "@/lib/usePhone";

/**
 * To verify (owner, 2026-12-24: "under like today there's a to verify… with easy yes/no buttons"): every meeting
 * Coverage isn't sure about, asked as one question with Yes / No. "No" asks what it was. The answer goes straight to the
 * chat count, the bank's Process step and Outreach (lib/meetingActions.ts), says what it changed, and can be undone.
 * Under it, folded: the meetings Coverage sorted itself, each with a menu to change it.
 */
const PICK: { kind: MeetingAnswer; label: string }[] = [
  { kind: "chat", label: "Coffee chat" },
  { kind: "interview", label: "Interview" },
  { kind: "screen", label: "HR screener" },
  { kind: "no", label: "None of these" },
];
const DAY = 86_400_000;

const when = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const at = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** What to verify, across everyone or at one bank. */
export function useVerifyRows(now: number, only?: (c: Contact) => boolean): VerifyRow[] {
  const contacts = useStore((s) => s.contacts);
  const meetings = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  return useMemo(() => {
    const rows = verifyRows(meetings, contacts, now);
    if (!only) return rows;
    const ids = new Set(contacts.filter(only).map((c) => c.id));
    return rows.filter((r) => r.contactIds.some((id) => ids.has(id)));
  }, [contacts, meetings, now, only]);
}

type Done = { key: string; at: string; who: string; said: string; undo: () => void };

/** The questions themselves (no card around them): also used on a bank's page. */
/**
 * Meetings to verify are a computer job (owner, 2026-12-24: "meetings to verify should be a desktop-only. just make
 * sure that some banner will pop up to remind ppl about it"): on a phone these render nothing and the
 * "On a computer" banner (components/DesktopTodos.tsx) counts them instead.
 */
export function VerifyList(props: { rows: VerifyRow[]; compact?: boolean }) {
  return usePhone() ? null : <VerifyListWide {...props} />;
}
function VerifyListWide({ rows, compact }: { rows: VerifyRow[]; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState<Done[]>([]);
  const answer = (r: VerifyRow, kind: MeetingAnswer) => {
    const res = answerMeeting(r, kind);
    setOpen(null);
    if (compact) return toast.ok(res.said, [{ label: "Undo", onClick: res.undo }]);
    setDone((d) => [{ key: r.key, at: r.at, who: r.who, said: res.said, undo: res.undo }, ...d.filter((x) => x.key !== r.key)]);
  };
  // What you just answered stays where the question was, so the next one doesn't slide under your pointer.
  const list = [...rows.map((r) => ({ at: r.at, r, d: undefined })), ...done.filter((d) => !rows.some((r) => r.key === d.key)).map((d) => ({ at: d.at, d, r: undefined }))].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <ul className="divide-y divide-line">
      {list.map(({ r, d }) =>
        d ? (
          <li key={`done:${d.key}`} role="status" className={cn("flex items-center gap-3 bg-subtle py-2 text-[12.5px] text-ink-2", !compact && "px-4")}>
            <span className="min-w-0 flex-1">
              <span className="font-semibold text-ink">{d.who}:</span> {d.said}
            </span>
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-1 font-medium text-brass-ink hover:underline"
              onClick={() => {
                d.undo();
                setDone((x) => x.filter((y) => y !== d));
              }}
            >
              <Undo2 className="size-3.5" aria-hidden="true" /> Undo
            </button>
          </li>
        ) : (
          <li key={r.key} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5", !compact && "px-4")}>
            <div className="min-w-0 flex-1 basis-[260px]">
              <div className="text-[13px] text-ink">
                {r.contactIds.length ? (
                  <Link href={`/person?id=${encodeURIComponent(r.contactIds[0])}`} className="font-semibold hover:text-brass-ink hover:underline">
                    {r.who}
                  </Link>
                ) : (
                  <span className="font-semibold">{r.who}</span>
                )}
                <span className="text-muted">
                  {!compact && r.firm && r.firm !== r.who ? ` · ${r.firm}` : ""} · {when(r.at)}
                  {r.id ? `, ${at(r.at)}` : ""}
                </span>
              </div>
              <div className="text-[13px] text-ink-2">{open === r.key ? "What was it?" : r.question}</div>
              {open !== r.key && (
                <div className="text-[12px] text-muted">
                  {r.title && !compact ? <>&ldquo;{r.title}&rdquo; · </> : null}
                  {r.why.replace(/ [^.?]*\?$/, "")}
                </div>
              )}
            </div>
            {open === r.key ? (
              <div role="group" aria-label={`What was the meeting with ${r.who}?`} className="flex flex-wrap gap-2">
                {PICK.filter((p) => p.kind !== r.guess).map((p) => (
                  <Button key={p.kind} size="sm" variant="secondary" className="max-md:h-11" onClick={() => answer(r, p.kind)}>
                    {p.label}
                  </Button>
                ))}
                <Button size="sm" variant="ghost" className="max-md:h-11" onClick={() => setOpen(null)}>
                  Back
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" className="min-w-14 max-md:h-11" aria-label={`Yes. ${r.who}: ${r.question}`} onClick={() => answer(r, r.guess)}>
                  Yes
                </Button>
                <Button size="sm" variant="secondary" className="min-w-14 max-md:h-11" aria-label={`No. ${r.who}: ${r.question}`} onClick={() => setOpen(r.key)}>
                  No
                </Button>
              </div>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

/** Home: one line to the list, only when there's something to answer. */
export function ToVerifyLink() {
  return usePhone() ? null : <ToVerifyLinkWide />;
}
function ToVerifyLinkWide() {
  const [now] = useState(() => Date.now());
  const n = useVerifyRows(now).length;
  if (!n) return null;
  return (
    <Link href="/todo#to-verify" className="group flex min-h-11 items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2 text-[13px] text-ink-2 hover:bg-subtle">
      <CircleHelp className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <span>
        <span className="num font-semibold text-ink">{n}</span> {n === 1 ? "meeting" : "meetings"} to verify: coffee chat or interview?
      </span>
      <span className="ml-auto font-medium text-brass-ink group-hover:underline">Answer</span>
    </Link>
  );
}

export function ToVerify() {
  return usePhone() ? null : <ToVerifyWide />;
}
function ToVerifyWide() {
  const contacts = useStore((s) => s.contacts);
  const meetings = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  const [now] = useState(() => Date.now());
  const rows = useVerifyRows(now);
  const [show, setShow] = useState(false);
  const [all, setAll] = useState(false);
  const sortedByUs = useMemo(
    () =>
      Object.values(meetings)
        .filter((r) => settled(r) && !rows.some((x) => x.id === r.id) && (r.kind !== "no" || r.by === "you") && Date.parse(r.at) > now - 60 * DAY)
        .sort((a, b) => b.at.localeCompare(a.at)),
    [meetings, rows, now],
  );
  if (!rows.length && !sortedByUs.length) return null;
  const shown = all ? rows : rows.slice(0, 6);
  const count = (k: MeetingAnswer) => sortedByUs.filter((r) => r.kind === k).length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const summary = [count("chat") && plural(count("chat"), "coffee chat"), count("interview") && plural(count("interview"), "interview"), count("screen") && plural(count("screen"), "HR screener")].filter(Boolean).join(", ");
  return (
    <Card className="overflow-hidden" id="to-verify">
      <h2 className="flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold text-ink">
        <CircleHelp className="size-4 text-muted" aria-hidden="true" />
        To verify <span className="num text-[13px] font-normal text-muted">{rows.length}</span>
      </h2>
      <div className="border-t border-line">
        {!rows.length && <p className="px-4 pt-2.5 text-[13px] text-muted">Nothing to verify.</p>}
        <VerifyList rows={shown} />
        {rows.length > shown.length && (
          <button type="button" onClick={() => setAll(true)} className="w-full border-t border-line px-4 py-2 text-left text-[12.5px] font-medium text-brass-ink hover:bg-subtle">
            Show {rows.length - shown.length} more
          </button>
        )}
      </div>
      {sortedByUs.length > 0 && (
        <div className="border-t border-line">
          <button type="button" aria-expanded={show} onClick={() => setShow((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2 text-left text-[12.5px] text-muted hover:bg-subtle">
            <ChevronRight className={cn("size-3.5 shrink-0 transition-transform", show && "rotate-90")} aria-hidden="true" />
            <span className="font-medium text-ink-2">Already sorted</span> <span className="truncate">{summary}</span>
          </button>
          {show && (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto border-t border-line">
              {sortedByUs.map((r) => (
                <SortedRow key={r.id} r={r} contacts={contacts} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function SortedRow({ r, contacts }: { r: MeetingRec; contacts: Contact[] }) {
  const names = r.people.map((id) => contacts.find((c) => c.id === id)?.name).filter(Boolean).join(", ");
  return (
    <li className="flex items-center gap-3 px-4 py-1.5">
      <span className="num w-20 shrink-0 text-[12px] text-muted">{new Date(r.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink">
          {names || r.firm || r.title}
          {names && r.firm ? <span className="text-muted"> · {r.firm}</span> : null}
        </span>
        <span className="block truncate text-[12px] text-muted">{r.why}</span>
      </span>
      <MeetingTypeMenu target={{ id: r.id, contactIds: r.people, at: r.at, end: r.end, firm: r.firm, title: r.title }} kind={r.kind} round={r.round} />
    </li>
  );
}

/** What a meeting was, as a button that changes it: on every place a meeting is listed. */
export function MeetingTypeMenu({ target, kind, round, unsure }: { target: Parameters<typeof answerMeeting>[0]; kind: MeetingAnswer; round?: string; unsure?: boolean }) {
  const word = kind === "no" ? "Not a chat" : kind === "interview" && round ? round : KIND_WORD[kind];
  return (
    <Menu
      label="Change what this meeting was"
      items={PICK.filter((p) => p.kind !== kind || unsure).map((p) => ({
        label: p.label,
        onClick: () => {
          const res = answerMeeting(target, p.kind);
          toast.ok(res.said, [{ label: "Undo", onClick: res.undo }]);
        },
      }))}
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label={`${word}. Change what this meeting was`} className="inline-flex h-7 shrink-0 items-center gap-1 rounded px-2 text-[12.5px] font-medium text-ink-2 hover:bg-hover hover:text-ink max-md:h-11">
          {word}
          {unsure ? "?" : ""}
          <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
        </button>
      )}
    />
  );
}

/** A chat on someone's record → what the menu acts on. */
export const targetOf = (c: Contact, r: ChatRecord) => {
  const ref = r.sources.find((s) => s.source === "calendar" || s.source === "call")?.ref;
  return { id: ref, contactIds: [c.id], at: r.at, firm: c.bank };
};
