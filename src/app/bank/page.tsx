"use client";

import Link from "@/components/Link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Briefcase, Building2, CalendarDays, CircleHelp, ExternalLink, Globe, MessageSquareText, Pencil, Search, Star } from "lucide-react";
import { useStore } from "@/lib/store";
import { columnsOf } from "@/lib/processTracker";
import { chatCount, chatsToCheck } from "@/lib/chatEvidence";
import { settled } from "@/lib/meetings";
import { canonBank } from "@/lib/banks";
import type { Contact } from "@/lib/types";
import { keepNetworking } from "@/lib/meetingActions";
import { MeetingTypeMenu, VerifyList, useVerifyRows } from "@/components/ToVerify";
import { BankPeople } from "@/components/BankPeople";
import { moveToColumn, toggleStar, useBankViews } from "@/components/useBankViews";
import { Path, RecordHeader, RelatedCard } from "@/components/crm";
import { Button, Card, Empty } from "@/components/ui";
import { cn } from "@/lib/util";
import { careersFor, hostOf } from "@/lib/firmProfile";
import { FirmEditor, fetchFirmInfo, saveFirm } from "@/components/FirmEditor";
import { openedLabel } from "@/lib/applied";
import { EditContactButton } from "@/components/EditContact";
import { DeskDashboard } from "@/components/DeskDashboard";
import { BankGmailButton } from "@/components/GmailLabelLinks";
import { deskLabel, type DeskTodo } from "@/lib/bankDesks";
import type { BankView } from "@/components/useBankViews";

/**
 * A bank (docs/DESIGN.md L-2): highlights + the Process tracker's steps as a Path (one click sets the step), the people
 * and what to do in the main column, why it's ranked and chats to confirm in the rail. `?key=<canonBank key>`.
 */
export default function BankPage() {
  return (
    <Suspense>
      <Bank />
    </Suspense>
  );
}

const APP_WORD = { applied: "Applied", open: "Posting tracked", closed: "Closed" } as const;

function Bank() {
  const params = useSearchParams();
  const key = params.get("key") ?? "";
  const [editing, setEditing] = useState(() => params.get("edit") === "1");
  const boards = useStore((s) => s.apply.finder.boards);
  const jobs = useStore((s) => s.apply.jobs);
  const { views, cycle } = useBankViews(false);
  const coverage = useStore((s) => s.coverage);
  const v = views.find((x) => x.r.key === key);
  const [now] = useState(() => Date.now());
  const profile = v ? coverage.firms?.[v.r.key] : undefined;
  const needsInfo = !!v && !profile?.source;
  const name = v?.r.name;
  // The first visit looks the firm up on Wikipedia once (marked as from Wikipedia; Edit to change it).
  useEffect(() => {
    if (!needsInfo || !name) return;
    let off = false;
    void fetchFirmInfo(name)
      .then((w) => {
        if (off) return;
        const at = new Date().toISOString();
        if (!w.found) return saveFirm(key, { source: { kind: "none", at } });
        const cur = useStore.getState().coverage.firms?.[key] ?? {};
        saveFirm(key, { about: w.about, website: cur.website ?? w.website, hq: cur.hq ?? w.hq, founded: cur.founded ?? w.founded, employees: cur.employees ?? w.employees, source: { kind: "wikipedia", url: w.url, at } });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [needsInfo, name, key]);
  const atBank = useCallback((c: Contact) => canonBank(c.bank) === key, [key]);
  const checks = useVerifyRows(now, atBank);
  const interviews = useMemo(() => Object.values(coverage.meetings ?? {}).filter((m) => (m.kind === "interview" || m.kind === "screen") && settled(m) && canonBank(m.firm ?? "") === key).sort((a, b) => b.at.localeCompare(a.at)), [coverage.meetings, key]);
  const talked = useMemo(
    () => (v ? v.r.allContacts.map((c) => ({ c, n: chatCount(c, now), q: chatsToCheck(c, now).length })).filter((x) => x.n || x.q).sort((a, b) => b.n - a.n) : []),
    [v, now],
  );

  if (!v)
    return (
      <Card>
        <Empty icon={<Building2 className="size-6" />} title="Bank not found">
          It may be hidden on Banks. Search for a bank in the bar at the top.
        </Empty>
      </Card>
    );

  const careers = careersFor(v.r.key, v.r.name, profile, boards, jobs);
  const steps = columnsOf(coverage).map((c) => ({ id: c.id, label: c.label }));
  const enc = encodeURIComponent;
  const offices = v.desks.map(deskLabel).join(" · ");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <RecordHeader
        icon={<Building2 className="size-5" />}
        eyebrow="Bank"
        title={v.r.name}
        actions={
          <>
            <Button icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button icon={<Star className={cn("size-4", v.starred && "fill-current")} />} onClick={() => toggleStar(v.r.key, v.r.name)} aria-pressed={v.starred}>
              {v.starred ? "Starred" : "Star"}
            </Button>
            <BankGmailButton bank={v.r.name} />
            <Link href={`/find?banks=${enc(v.r.name)}`} className="inline-flex h-8 items-center gap-1.5 rounded bg-brass-strong px-3 text-[13px] font-medium text-white hover:bg-brass-hover">
              <Search className="size-4" /> Find people
            </Link>
          </>
        }
        fields={[
          { label: "Tier", value: v.r.tier || "—" },
          { label: "Teams & offices", value: offices || "—" },
          { label: `Summer ${cycle.cycle}`, value: v.app ? APP_WORD[v.app] : "No application yet" },
          { label: "Emailed", value: v.tally.emailed },
          { label: "Waiting on a reply", value: `${v.tally.outstanding} of ${v.tally.capacity}` },
          { label: "Chats", value: <>{v.health.chats}{v.health.toCheck > 0 && <span className="text-amber"> (+{v.health.toCheck} to confirm)</span>}</> },
        ]}
      >
        <div id="bank-path" className="scroll-mt-28">
          <Path steps={steps} current={v.column.id} onPick={(id) => moveToColumn(v.r.key, id === v.column.id ? null : id, cycle)} label="Process step" />
        </div>
        <div className="mt-1.5 text-[12px] text-muted">
          {v.column.set ? (
            <>
              Step set by you.{" "}
              <button type="button" className="text-brass-ink hover:underline" onClick={() => moveToColumn(v.r.key, null, cycle)}>
                Use the automatic step
              </button>
            </>
          ) : (
            "Step guessed from your applications and emails. Click a step to set it."
          )}
        </div>
      </RecordHeader>

      <BankSummary v={v} steps={steps} onChangeStep={() => document.getElementById("bank-path")?.scrollIntoView({ behavior: "smooth", block: "center" })} />

      <DeskDashboard v={v} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <BankPeople v={v} />
        <div className="grid content-start gap-3">
          <RelatedCard
            title="About"
            icon={<BookOpen />}
            actions={
              <button type="button" onClick={() => setEditing(true)} className="text-[12px] text-brass-ink hover:underline">
                Edit
              </button>
            }
          >
            {profile?.about ? (
              <>
                <p className="text-[13px] whitespace-pre-line text-ink-2">{profile.about}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
                  {profile.hq && <Fact label="Headquarters" value={profile.hq} />}
                  {profile.founded && <Fact label="Founded" value={profile.founded} />}
                  {profile.employees && <Fact label="Employees" value={profile.employees} />}
                </dl>
                <p className="mt-2 text-[12px] text-muted">
                  {profile.source?.kind === "wikipedia" ? (
                    <>
                      From{" "}
                      <a href={profile.source.url} target="_blank" rel="noreferrer" className="text-brass-ink hover:underline">
                        Wikipedia
                      </a>
                    </>
                  ) : (
                    "Written by you"
                  )}
                </p>
              </>
            ) : (
              <p className="text-[13px] text-muted">{needsInfo ? "Looking it up on Wikipedia…" : "Nothing yet. Edit to add what the firm does."}</p>
            )}
            {profile?.notes && <p className="mt-2 border-t border-line pt-2 text-[13px] whitespace-pre-line text-ink">{profile.notes}</p>}
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-line pt-2 text-[12.5px]">
              <dt className="text-muted">Job portal</dt>
              <dd>
                <a href={careers.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 text-brass-ink hover:underline" title={careers.source === "search" ? "No portal saved yet: Edit to add it" : undefined}>
                  <Briefcase className="size-3.5 shrink-0" /> <span className="truncate">{careers.label}</span>
                </a>
              </dd>
              {profile?.website && (
                <>
                  <dt className="text-muted">Website</dt>
                  <dd>
                    <a href={profile.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brass-ink hover:underline">
                      <Globe className="size-3.5" /> {hostOf(profile.website)} <ExternalLink className="size-3" />
                    </a>
                  </dd>
                </>
              )}
              <dt className="text-muted">SA opened</dt>
              <dd>
                <OpenedField bankKey={v.r.key} />
              </dd>
            </dl>
          </RelatedCard>
          <RelatedCard title="Chats here" icon={<MessageSquareText />} count={v.health.chats}>
            {talked.length ? (
              <ul className="grid gap-1.5 text-[13px]">
                {talked.map(({ c, n, q }) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-2">
                    <><Link href={`/person?id=${enc(c.id)}`} className="truncate text-brass-ink hover:underline">
                      {c.name}
                    </Link><EditContactButton id={c.id} name={c.name} className="ml-0.5 align-middle" /></>
                    <span className="shrink-0 text-[12px] text-muted">
                      {n} chat{n === 1 ? "" : "s"}
                      {q > 0 && <span className="text-amber"> +{q} to confirm</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted">No chats here yet.</p>
            )}
            <p className="mt-2 text-[12px] text-muted">Counted when your calendar and a thank-you email agree, or you logged / confirmed it.</p>
          </RelatedCard>
          {interviews.length > 0 && (
            <RelatedCard title="Interviews" icon={<CalendarDays />} count={interviews.length}>
              <ul className="grid gap-1 text-[13px]">
                {interviews.map((m) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate">
                      {new Date(m.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      <span className="text-muted"> · {m.people.map((id) => v.r.allContacts.find((c) => c.id === id)?.name).filter(Boolean).join(", ") || "Interviewer not on the invite"}</span>
                    </span>
                    <MeetingTypeMenu target={{ id: m.id, contactIds: m.people, at: m.at, end: m.end, firm: m.firm, title: m.title }} kind={m.kind} round={m.round} />
                  </li>
                ))}
              </ul>
            </RelatedCard>
          )}
          {checks.length > 0 && (
            <RelatedCard title="To verify" icon={<CircleHelp />} count={checks.length}>
              <VerifyList rows={checks} compact />
            </RelatedCard>
          )}
        </div>
      </div>
      {editing && <FirmEditor r={v.r} open onClose={() => setEditing(false)} />}
    </div>
  );
}

/**
 * When this bank's Summer Analyst application opened (owner, 2026-12-01: "good for knowing if I still have a chance"):
 * from a posting Find jobs saw, else "open by" the day you applied (lib/applied.ts), or the date you set here.
 */
function OpenedField({ bankKey }: { bankKey: string }) {
  const o = useStore((s) => s.coverage.opened?.[bankKey]);
  const [edit, setEdit] = useState(false);
  const set = (at: string | null) => {
    useStore.getState().setCoverage((cov) => {
      const opened = { ...(cov.opened ?? {}) };
      if (at) opened[bankKey] = { at, source: "manual" };
      else delete opened[bankKey];
      return { ...cov, opened };
    });
    setEdit(false);
  };
  if (edit)
    return (
      <span className="inline-flex items-center gap-1.5">
        <input type="date" defaultValue={o?.at} autoFocus aria-label="Date the application opened" className="h-7 rounded border border-line-2 bg-panel px-1.5 text-[12px]" onChange={(e) => e.target.value && set(e.target.value)} />
        {o && (
          <button type="button" onClick={() => set(null)} className="text-[12px] text-muted hover:text-ink">
            Clear
          </button>
        )}
      </span>
    );
  return (
    <button type="button" onClick={() => setEdit(true)} className="text-left hover:underline" title={o ? `${o.source === "manual" ? "Set by you" : o.source === "posting" ? `From the posting${o.note ? `: ${o.note}` : ""}` : `From your application${o.note ? `: ${o.note}` : ""}`}. Click to change.` : "Click to set the date"}>
      {o ? openedLabel(o) : <span className="text-muted">Not known · set</span>}
    </button>
  );
}

/** Interviewing here: outreach pauses (Send emails leaves the bank out at these steps, lib/outreachBoard.ts#filterReason). */
const INTERVIEW_STEPS = new Set(["first", "superday", "offer"]);
const TODO_FIRST: DeskTodo["kind"][] = ["reply", "thank", "follow_up", "check_in"];
const TODO_VERB: Record<DeskTodo["kind"], string> = { reply: "reply to", thank: "thank", follow_up: "follow up with", check_in: "check in with" };

/**
 * One plain sentence above the desks (spec 2026-12-18, R5): who you know here, who replied, who talked with you, and
 * the next step, from the same to-dos the desk columns list (lib/bankDesks.ts#deskStats). Interviewing here = a calm
 * "outreach paused" line instead of a next step.
 */
function BankSummary({ v, steps, onChangeStep }: { v: BankView; steps: { id: string; label: string }[]; onChangeStep: () => void }) {
  const people = v.r.allContacts;
  const replied = people.filter((c) => c.repliedAt || c.status === "replied" || c.status === "call_scheduled").length;
  const talked = v.health.chats;
  const todos = [...v.tally.desks.flatMap((d) => d.todo), ...v.tally.unplaced.todo].filter((t) => !t.soon);
  const next = todos.sort((a, b) => TODO_FIRST.indexOf(a.kind) - TODO_FIRST.indexOf(b.kind))[0];
  const first = (name: string) => name.split(" ")[0];
  const step = steps.find((s) => s.id === v.column.id);
  const paused = INTERVIEW_STEPS.has(v.column.id);
  const ok = useStore((s) => !!s.coverage.screenOk?.[v.r.key]);
  const bits = [
    people.length ? `You know ${people.length} ${people.length === 1 ? "person" : "people"} here` : "You don't know anyone here yet",
    replied ? `${replied} replied` : "",
    talked ? `${talked} talked with you` : "",
  ].filter(Boolean);
  return (
    <div className="grid gap-2">
      {paused && step && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-blue-soft px-4 py-2 text-[13px] text-ink-2">
          <span>
            <span className="font-semibold text-ink">Outreach paused here:</span> you&rsquo;re interviewing ({step.label}
            {step.id === "superday" ? ", the final round" : ""}).
          </span>
          <button type="button" onClick={onChangeStep} className="font-medium text-brass-ink hover:underline">
            Change the step
          </button>
        </div>
      )}
      {!paused && v.screenAt && !ok && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-blue-soft px-4 py-2 text-[13px] text-ink-2">
          <span>
            <span className="font-semibold text-ink">Networking eased off here:</span> you spoke with HR on {new Date(v.screenAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, so it&rsquo;s off Outreach.
          </span>
          <button type="button" onClick={() => keepNetworking(v.r.key)} className="font-medium text-brass-ink hover:underline">
            Keep networking
          </button>
        </div>
      )}
      <p className="px-1 text-[13px] text-ink-2">
        {bits.join(" · ")}.
        {!paused && next && (
          <>
            {" "}
            <span className="font-semibold text-ink">Next:</span> {TODO_VERB[next.kind]}{" "}
            <Link href={`/person?id=${encodeURIComponent(next.c.id)}`} className="font-medium text-brass-ink hover:underline">
              {first(next.c.name)}
            </Link>
            .
          </>
        )}
        {!paused && !replied && !talked && people.some((c) => c.sentAt) && (
          <>
            {" "}
            <Link href={`/reapproach?bank=${encodeURIComponent(v.r.key)}`} className="font-medium text-brass-ink hover:underline">
              Nobody has answered: what to change
            </Link>
          </>
        )}
        {!paused && !next && !people.length && (
          <>
            {" "}
            <span className="font-semibold text-ink">Next:</span>{" "}
            <Link href={`/find?banks=${encodeURIComponent(v.r.name)}`} className="font-medium text-brass-ink hover:underline">
              find people here
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}
