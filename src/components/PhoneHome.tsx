"use client";

import Link from "@/components/Link";
import { useMemo, useState, type ComponentType } from "react";
import { CalendarClock, CalendarPlus, ChevronRight, Coffee, HeartHandshake, Layers, NotebookPen, Presentation } from "lucide-react";
import { metAt, recentSessions } from "@/lib/thankYou";
import { sessionName } from "./InfoSessionActions";
import { SmartReplyButton } from "./SmartReply";
import { EmailFlowPicker } from "./EmailFlowPicker";
import { useEmailFlow } from "@/lib/emailFlow";
import { useStore } from "@/lib/store";
import { relationshipItem } from "@/lib/reminders";
import { LABELS } from "@/lib/digestFormat";
import type { Contact, InfoSession } from "@/lib/types";

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Thank-yous after a chat or call. Someone met at an info session is owed a first email instead (owner, 2026-12-24). */
const THANKS = new Set<string>([LABELS.thankToday, LABELS.thankOwed]);
const when = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return `${day}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
};

/** Who's owed a thank-you right now (a chat today, or one still owed). */
export function useOwedThanks(): { c: Contact; label: string }[] {
  const contacts = useStore((s) => s.contacts);
  const [now] = useState(() => new Date());
  return useMemo(() => {
    const day = localDay(now);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return contacts.flatMap((c) => {
      const it = relationshipItem(c, day, end);
      return it && THANKS.has(it.label) ? [{ c, label: it.label }] : [];
    });
  }, [contacts, now]);
}

/** People met at an info session in the last two weeks who haven't been emailed yet, with the session. */
export function useSessionFollowUps(): { c: Contact; s: InfoSession }[] {
  const contacts = useStore((s) => s.contacts);
  const sessions = useStore((s) => s.infoSessions);
  const [now] = useState(() => Date.now());
  return useMemo(() => recentSessions(sessions, now, 14).flatMap((s) => metAt(s, contacts).filter((c) => !c.sentAt && !c.draft?.gmailDraftId).map((c) => ({ c, s }))), [contacts, sessions, now]);
}

function Tile({ href, icon: Icon, title, line, count }: { href: string; icon: ComponentType<{ className?: string }>; title: string; line: string; count?: number }) {
  return (
    <Link href={href} className="relative flex min-h-[132px] flex-col justify-between rounded-2xl border border-line bg-panel p-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)] active:bg-hover">
      <span className="grid size-11 place-items-center rounded-xl bg-brass-soft text-brass-ink" aria-hidden="true">
        <Icon className="size-6" />
      </span>
      <span>
        <span className="block text-[16px] leading-tight font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{line}</span>
      </span>
      {count ? (
        <span className="num absolute top-3 right-3 rounded-full bg-brass-strong px-2 text-[12px] leading-6 font-semibold text-white" aria-label={`${count} waiting`}>
          {count}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * Home on a phone (owner, 2026-12-24: "re-design the homepage of the mobile app so it's only the most important
 * things"): big tiles for the jobs done on the go (thank-you email, info session email, calendar invite, info session
 * notes, prep for a chat, interview prep), Smart reply (people waiting on an answer), then who's owed a thank-you, who you met at an
 * info session and haven't emailed, and what's coming up. The charts stay on the computer's home page.
 */
export function PhoneHome({ title }: { title: string }) {
  const owed = useOwedThanks();
  const met = useSessionFollowUps();
  // Together (one Thank-you email screen) or Separate (a tile each): lib/emailFlow.ts.
  const together = useEmailFlow() === "together";
  const sessionLink = (sid: string, cid: string) => `${together ? "/thank-you" : "/session-email"}?session=${encodeURIComponent(sid)}&id=${encodeURIComponent(cid)}`;
  const contacts = useStore((s) => s.contacts);
  const sessions = useStore((s) => s.infoSessions);
  const toReview = sessions.reduce((n, x) => n + (x.pending?.length ?? 0), 0);
  const [now] = useState(() => Date.now());
  const coming = useMemo(() => {
    const soon = now + 14 * 864e5;
    const calls = contacts
      .filter((c) => c.call?.at && Date.parse(c.call.at) > now && Date.parse(c.call.at) < soon)
      .map((c) => ({ key: `c:${c.id}`, at: c.call!.at, title: `Chat with ${c.name}`, sub: c.bank, href: `/prep?id=${encodeURIComponent(c.id)}` }));
    const infos = sessions
      .filter((x) => x.start && Date.parse(x.start) > now && Date.parse(x.start) < soon)
      .map((x) => ({ key: `s:${x.id}`, at: x.start, title: sessionName(x), sub: "Info session", href: `/info-sessions?id=${encodeURIComponent(x.id)}` }));
    return [...calls, ...infos].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 5);
  }, [contacts, sessions, now]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <h1 className="pt-1 text-[24px] leading-tight font-bold text-ink">{title}</h1>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        {together ? (
          <Tile href="/thank-you" icon={HeartHandshake} title="Thank-you email" line="After a coffee chat or an info session" count={owed.length + met.length} />
        ) : (
          <>
            <Tile href="/thank-you" icon={HeartHandshake} title="Thank-you email" line="After a coffee chat or call" count={owed.length} />
            <Tile href="/session-email" icon={Presentation} title="Info session email" line="To someone you met there" count={met.length} />
          </>
        )}
        <Tile href="/invite" icon={CalendarPlus} title="Calendar invite" line="Set up a coffee chat" />
        <Tile href="/info-sessions" icon={NotebookPen} title="Info session notes" line="Who you met, what they said" count={toReview} />
        <Tile href="/prep" icon={Coffee} title="Prep for a chat" line="Brief and questions" />
        <Tile href="/practice" icon={Layers} title="Interview prep" line="Flashcards to practice" />
      </div>
      <SmartReplyButton big />

      <section aria-labelledby="owed-h">
        <h2 id="owed-h" className="mb-2 text-[13px] font-semibold text-muted">
          Owed a thank-you
        </h2>
        {owed.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {owed.slice(0, 6).map(({ c, label }) => (
              <li key={c.id}>
                <Link href={`/thank-you?id=${encodeURIComponent(c.id)}`} className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink">{c.name}</span>
                    <span className="block truncate text-[12.5px] text-muted">{[c.bank, label].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-[13px] font-medium text-brass-ink">Write</span>
                  <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">Nobody right now. After your next chat, they&apos;ll show up here.</p>
        )}
      </section>

      {met.length > 0 && (
        <section aria-labelledby="met-h">
          <h2 id="met-h" className="mb-2 text-[13px] font-semibold text-muted">
            Met at an info session, not emailed yet
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {met.slice(0, 6).map(({ c, s }) => (
              <li key={`${s.id}:${c.id}`}>
                <Link href={sessionLink(s.id, c.id)} className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink">{c.name}</span>
                    <span className="block truncate text-[12.5px] text-muted">{sessionName(s)}</span>
                  </span>
                  <span className="text-[13px] font-medium text-brass-ink">Write</span>
                  <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="soon-h">
        <h2 id="soon-h" className="mb-2 text-[13px] font-semibold text-muted">
          Coming up
        </h2>
        {coming.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {coming.map((x) => (
              <li key={x.key}>
                <Link href={x.href} className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-hover">
                  <CalendarClock className="size-5 shrink-0 text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink">{x.title}</span>
                    <span className="block truncate text-[12.5px] text-muted">
                      {when(x.at)} · {x.sub}
                    </span>
                  </span>
                  <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">No chats or info sessions in the next two weeks.</p>
        )}
      </section>

      <Link href="/todo" className="flex min-h-12 items-center justify-between rounded-xl border border-line bg-panel px-4 text-[14px] font-medium text-ink active:bg-hover">
        Where every step stands
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </Link>

      <section aria-labelledby="view-h" className="grid gap-2">
        <h2 id="view-h" className="text-[13px] font-semibold text-muted">
          Thank-you & info session emails
        </h2>
        <EmailFlowPicker compact />
      </section>
    </div>
  );
}
