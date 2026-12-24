"use client";

import Link from "@/components/Link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Building2, CalendarDays, CalendarPlus, Coffee, ExternalLink, Mail, MessageSquareText, NotebookPen, Pencil, Send, StickyNote, UserRound } from "lucide-react";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { chatDayKey, chatRecords, type ChatRecord } from "@/lib/chatEvidence";
import { answerMeeting } from "@/lib/meetingActions";
import { MeetingTypeMenu, targetOf } from "@/components/ToVerify";
import { teamSourceLabel } from "@/lib/coverageGrid";
import { officeSourceLabel } from "@/lib/officeEvidence";
import { STATUS_LABEL, type Contact, type Status } from "@/lib/types";
import { editPatch, type ContactEdit } from "@/lib/contactEdit";
import { Path, RecordHeader, RelatedCard, Tabs, Timeline, type TimelineItem } from "@/components/crm";
import { NameWarning } from "@/components/NameWarning";
import { EmailGuessNote } from "@/components/EmailGuessNote";
import { Badge, Button, Card, Empty, Modal, toast } from "@/components/ui";
import { CallInvite } from "@/components/Scheduling";
import { PersonEmail } from "@/components/PersonEmail";
import { ContactOpens, OpenBadge } from "@/components/OpenBadge";
import { vpPlusWarning } from "@/lib/seniority";
import { rulesOf } from "@/lib/outreach";
import { InlineEdit } from "@/components/InlineEdit";
import { openContactEditor } from "@/components/EditContact";
import { useLocationTeamOptions } from "@/components/LocationTeam";
import { PlannedConnectionField } from "@/components/ConnectionChip";
import { FindEmailInline } from "@/components/FindEmail";

/**
 * A person (docs/DESIGN.md L-2, HubSpot's record layout): About on the left, activity in the middle, related records
 * on the right. Opened from global search, Things to think about and bank pages. `?id=<contact id>`.
 */
export default function PersonPage() {
  return (
    <Suspense>
      <Person />
    </Suspense>
  );
}

type Stage = "found" | "emailed" | "replied" | "talked" | "referral";
const STAGES: { id: Stage; label: string }[] = [
  { id: "found", label: "Found" },
  { id: "emailed", label: "Emailed" },
  { id: "replied", label: "Replied" },
  { id: "talked", label: "Talked" },
  { id: "referral", label: "Referral" },
];

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
const fmtTime = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const toDay = (iso?: string) => (iso ? iso.slice(0, 10) : "");
const fromDay = (v: string) => (v ? new Date(`${v}T12:00:00`).toISOString() : undefined);
const STATUS_OPTIONS = (Object.keys(STATUS_LABEL) as Status[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }));
const dayDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

function stageOf(c: Contact, chats: ChatRecord[]): Stage {
  if (c.referral) return "referral";
  if (chats.some((r) => r.state === "confirmed" || r.state === "likely")) return "talked";
  if (c.repliedAt || c.lastHeardAt || c.mail?.lastIn) return "replied";
  if (c.sentAt || c.lastEmailedAt) return "emailed";
  return "found";
}

function Person() {
  const id = useSearchParams().get("id") ?? "";
  const contacts = useStore((s) => s.contacts);
  const settingsPhone = useStore((s) => s.settings.profile.phone);
  const c = contacts.find((x) => x.id === id);
  const [tab, setTab] = useState<"activity" | "chats" | "history">("activity");
  const [inviting, setInviting] = useState(false);
  const [now] = useState(() => Date.now());
  const chats = useMemo(() => (c ? chatRecords(c, now) : []), [c, now]);
  const { locations, teams } = useLocationTeamOptions();

  if (!c)
    return (
      <Card>
        <Empty icon={<UserRound className="size-6" />} title="Person not found">
          They may have been removed. Search for someone in the bar at the top.
        </Empty>
      </Card>
    );

  const team = teamSourceLabel(c);
  const office = officeSourceLabel(c, settingsPhone);
  const counted = chats.filter((r) => r.state === "confirmed" || r.state === "likely").length;
  const toCheck = chats.filter((r) => r.state === "check").length;
  const bankKey = canonBank(c.bank);
  const colleagues = contacts.filter((x) => x.id !== c.id && canonBank(x.bank) === bankKey);
  const referredTo = (c.referral?.to ?? []).map((t) => ({ ...t, c: t.contactId ? contacts.find((x) => x.id === t.contactId) : undefined }));
  const referrer = c.referredBy?.contactId ? contacts.find((x) => x.id === c.referredBy!.contactId) : undefined;
  // Every field below saves on its own (lib/contactEdit.ts: what you set is marked as yours and never re-guessed).
  const save = (edit: ContactEdit) => {
    const { patch, event } = editPatch(c, edit);
    if (!Object.keys(patch).length) return;
    useStore.getState().updateContact(c.id, patch, event);
    toast.ok("Saved.");
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <RecordHeader
        icon={<UserRound className="size-5" />}
        eyebrow="Person"
        title={c.name}
        actions={
          <>
            <Button icon={<Pencil className="size-4" />} onClick={() => openContactEditor(c.id)}>
              Edit
            </Button>
            <Button icon={<CalendarPlus className="size-4" />} onClick={() => setInviting(true)}>
              Send invite
            </Button>
            <Link href={`/log?log=${encodeURIComponent(c.id)}&kind=coffee_chat`} className="inline-flex h-8 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover">
              <NotebookPen className="size-4" /> Log a chat
            </Link>
            <Link href={`/prep?id=${encodeURIComponent(c.id)}`} className="inline-flex h-8 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover">
              <Coffee className="size-4" /> Prep
            </Link>
            {c.email && (
              <a href={`https://mail.google.com/mail/u/0/#search/${encodeURIComponent(`from:${c.email} OR to:${c.email}`)}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover">
                <Mail className="size-4" /> Open in Gmail
              </a>
            )}
            <EmailThem c={c} />
          </>
        }
        fields={[
          {
            label: "Bank",
            value: (
              <span className="inline-flex items-start gap-1">
                <InlineEdit label="Bank" value={c.bank} onSave={(v) => save({ bank: v })} />
                {c.bank && (
                  <Link href={`/bank?key=${encodeURIComponent(bankKey)}`} className="grid size-5 place-items-center rounded text-brass-ink hover:bg-hover" title={`Open ${c.bank}`} aria-label={`Open ${c.bank}`}>
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                )}
              </span>
            ),
          },
          { label: "Title", value: <InlineEdit label="Title" value={c.position} onSave={(v) => save({ position: v })} /> },
          {
            label: "Team",
            value: (
              <InlineEdit
                label="Team"
                value={team.confirmed ? (c.team ?? team.team ?? "") : ""}
                suggestions={teams}
                placeholder={team.team ? `${team.team}?` : "Tech, Healthcare…"}
                onSave={(v) => save({ team: v })}
                display={team.team ? <span className={team.confirmed ? "" : "text-amber italic"}>{team.team}{team.confirmed ? "" : "?"} <span className="text-[12px] text-muted not-italic">({team.source})</span></span> : undefined}
              />
            ),
          },
          {
            label: "Office",
            value: (
              <InlineEdit
                label="Office"
                value={c.location}
                suggestions={locations}
                placeholder="SF, NY, Menlo Park…"
                onSave={(v) => save({ location: v })}
                display={
                  <span className={office.confirmed ? "" : "text-amber italic"} title={office.conflict}>
                    {c.location || office.office}
                    {office.confirmed ? "" : "?"} <span className="text-[12px] text-muted not-italic">({office.source}{office.conflict ? `; ${office.conflict}` : ""})</span>
                  </span>
                }
              />
            ),
          },
          { label: "Status", value: <InlineEdit label="Status" kind="select" options={STATUS_OPTIONS} value={c.status} display={STATUS_LABEL[c.status]} onSave={(v) => save({ status: v as Status })} /> },
          { label: "Chats", value: <>{counted}{toCheck > 0 && <span className="text-amber"> (+{toCheck} to confirm)</span>}</> },
          // Opens of their latest tracked email (owner, 2026-12-03: tracking "more integrated into the platform").
          { label: "Opens", value: <OpenBadge c={c} fallback={<span className="text-muted">Not tracked</span>} /> },
        ]}
      >
        <Path steps={STAGES} current={stageOf(c, chats)} label="Relationship" />
      </RecordHeader>

      <NameWarning c={c} />
      <EmailGuessNote c={c} />
      <SeniorNotice c={c} />
      <PersonEmail c={c} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[280px_minmax(0,1fr)_280px]">
        <RelatedCard title="About" icon={<UserRound />}>
          <dl className="grid gap-2 text-[13px]">
            <Field label="Name" value={<InlineEdit label="Name" value={c.name} onSave={(v) => save({ name: v })} />} />
            <Field
              label="Email"
              value={
                <>
                  <InlineEdit label="Email" kind="email" value={c.email} display={c.email ? <span className="break-all">{c.email}</span> : undefined} onSave={(v) => save({ email: v })} />
                  {/* No address, or one that isn't verified: look it up here (lib/emailFind.ts). */}
                  <FindEmailInline c={c} />
                </>
              }
            />
            {(c.aliases?.length ?? 0) > 0 && <Field label="Also writes from" value={c.aliases!.join(", ")} />}
            <ContactOpens c={c} />
            <Field
              label="LinkedIn"
              value={
                <span className="inline-flex max-w-full items-start gap-1">
                  <InlineEdit label="LinkedIn URL" kind="url" value={c.linkedin} display={c.linkedin ? <span className="break-all">{c.linkedin.replace(/^https?:[/][/](www[.])?/, "")}</span> : undefined} onSave={(v) => save({ linkedin: v })} />
                  {c.linkedin && (
                    <a className="grid size-5 shrink-0 place-items-center rounded text-brass-ink hover:bg-hover" href={c.linkedin} target="_blank" rel="noreferrer" aria-label="Open LinkedIn profile" title="Open LinkedIn profile">
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </span>
              }
            />
            <Field label="Phone" value={<InlineEdit label="Phone" kind="tel" value={c.phone ?? ""} onSave={(v) => save({ phone: v })} />} />
            <Field label="School" value={<InlineEdit label="School" value={c.school ?? ""} onSave={(v) => save({ school: v })} />} />
            <PlannedConnectionField c={c} />
            <Field label="First emailed" value={<InlineEdit label="First emailed" kind="date" value={toDay(c.sentAt)} display={fmt(c.sentAt)} onSave={(v) => save({ sentAt: fromDay(v) })} />} />
            <Field label="Last emailed" value={<InlineEdit label="Last emailed" kind="date" value={toDay(c.lastEmailedAt ?? c.lastTouchAt ?? c.sentAt)} display={fmt(c.lastEmailedAt ?? c.lastTouchAt ?? c.sentAt)} onSave={(v) => save({ lastTouchAt: fromDay(v) })} />} />
            <Field label="Follow-ups sent" value={<InlineEdit label="Follow-ups sent" kind="number" value={String(c.followUps)} onSave={(v) => save({ followUps: Number(v) || 0 })} />} />
            <Field label="Last heard from" value={fmt(c.lastHeardAt ?? c.repliedAt)} />
            {c.call && <Field label="Call" value={fmtTime(c.call.at)} />}
            <Field label="Snooze reminders until" value={<InlineEdit label="Snooze reminders until" kind="date" value={toDay(c.snoozeUntil)} display={c.snoozeUntil ? fmt(c.snoozeUntil) : undefined} onSave={(v) => save({ snoozeUntil: fromDay(v) })} />} />
            <Field label="Notes" value={<InlineEdit label="Notes" kind="textarea" value={c.comment} display={c.comment ? <span className="whitespace-pre-line">{c.comment}</span> : undefined} placeholder="How you know them, what you talked about…" onSave={(v) => save({ comment: v })} />} />
          </dl>
        </RelatedCard>

        <Card className="min-w-0">
          <Tabs
            className="px-2"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "activity", label: "Activity" },
              { id: "chats", label: "Chats", count: chats.filter((r) => r.state !== "rejected").length },
              { id: "history", label: "History", count: c.history.length },
            ]}
          />
          <div className="p-4">
            {tab === "activity" && <Timeline items={activity(c, chats)} />}
            {tab === "chats" && <ChatsList c={c} chats={chats} />}
            {tab === "history" && (
              <Timeline
                items={[...c.history]
                  .reverse()
                  .slice(0, 80)
                  .map((h, i) => ({ id: `h${i}`, icon: <StickyNote />, title: h.note ?? h.type.replace("_", " "), meta: fmtTime(h.at) }))}
              />
            )}
          </div>
        </Card>

        <div className="grid content-start gap-3">
          <RelatedCard title={c.bank || "Bank"} icon={<Building2 />} count={colleagues.length} footer={c.bank ? <Link href={`/bank?key=${encodeURIComponent(bankKey)}`} className="text-brass-ink hover:underline">View bank</Link> : undefined}>
            {colleagues.length ? (
              <ul className="grid gap-1.5 text-[13px]">
                {colleagues.slice(0, 6).map((x) => (
                  <li key={x.id} className="flex items-baseline justify-between gap-2">
                    <Link href={`/person?id=${encodeURIComponent(x.id)}`} className="truncate text-brass-ink hover:underline">
                      {x.name}
                    </Link>
                    <span className="shrink-0 text-[12px] text-muted">{STATUS_LABEL[x.status]}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted">Nobody else here yet.</p>
            )}
          </RelatedCard>
          {(c.referredBy || referredTo.length > 0) && (
            <RelatedCard title="Referrals" icon={<ArrowUpRight />}>
              <ul className="grid gap-1.5 text-[13px]">
                {c.referredBy && (
                  <li>
                    Referred by{" "}
                    {referrer ? (
                      <Link href={`/person?id=${encodeURIComponent(referrer.id)}`} className="text-brass-ink hover:underline">
                        {c.referredBy.name}
                      </Link>
                    ) : (
                      c.referredBy.name
                    )}{" "}
                    <span className="text-muted">· {fmt(c.referredBy.at)}</span>
                  </li>
                )}
                {referredTo.map((t) => (
                  <li key={t.name}>
                    Referred you to{" "}
                    {t.c ? (
                      <Link href={`/person?id=${encodeURIComponent(t.c.id)}`} className="text-brass-ink hover:underline">
                        {t.name}
                      </Link>
                    ) : (
                      t.name
                    )}
                  </li>
                ))}
              </ul>
            </RelatedCard>
          )}
        </div>
      </div>
      <Modal open={inviting} onClose={() => setInviting(false)} title={`Invite ${c.name} to a call`} wide>
        {inviting && <CallInvite c={c} onClose={() => setInviting(false)} />}
      </Modal>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

/** Emails (the conversation Coverage read from Gmail, else the dates it knows), chats and the call, newest first. */
function activity(c: Contact, chats: ChatRecord[]): TimelineItem[] {
  const items: (TimelineItem & { at: string })[] = [];
  const msgs = c.mail?.messages ?? [];
  for (const m of msgs)
    items.push({
      id: `m:${m.id}`,
      at: m.at,
      icon: m.dir === "in" ? <ArrowDownLeft /> : <ArrowUpRight />,
      tone: m.dir === "in" ? "green" : "blue",
      title: (
        <a href={`https://mail.google.com/mail/u/0/#all/${m.threadId}`} target="_blank" rel="noreferrer" className="hover:underline">
          {m.dir === "in" ? `${c.name.split(" ")[0]} wrote` : "You wrote"}: {m.subject || "(no subject)"}
        </a>
      ),
      meta: fmtTime(m.at),
      body: m.snippet,
    });
  if (!msgs.length) {
    if (c.sentAt) items.push({ id: "sent", at: c.sentAt, icon: <ArrowUpRight />, tone: "blue", title: "First email", meta: fmtTime(c.sentAt) });
    if (c.lastEmailedAt && c.lastEmailedAt !== c.sentAt) items.push({ id: "last", at: c.lastEmailedAt, icon: <ArrowUpRight />, tone: "blue", title: "Your latest email", meta: fmtTime(c.lastEmailedAt) });
    if (c.repliedAt) items.push({ id: "rep", at: c.repliedAt, icon: <ArrowDownLeft />, tone: "green", title: "They replied", meta: fmtTime(c.repliedAt) });
    if (c.lastHeardAt && c.lastHeardAt !== c.repliedAt) items.push({ id: "heard", at: c.lastHeardAt, icon: <ArrowDownLeft />, tone: "green", title: "They wrote again", meta: fmtTime(c.lastHeardAt) });
  }
  for (const r of chats) {
    if (r.state === "rejected") continue;
    items.push({
      id: `chat:${r.day}`,
      at: r.at,
      icon: <MessageSquareText />,
      tone: r.state === "check" ? "amber" : "green",
      title: r.state === "check" ? "Chat? (not counted until you confirm)" : "Chat",
      meta: `${dayDate(r.day)} · ${r.sources.map((s) => s.label.toLowerCase()).join(", ")}`,
    });
  }
  for (const x of c.interviews ?? []) items.push({ id: `iv:${x.ref}`, at: x.at, icon: <CalendarDays />, title: x.kind === "screen" ? "HR screener" : `Interview${x.round ? ` (${x.round.toLowerCase()})` : ""}`, meta: fmtTime(x.at) });
  if (c.call && Date.parse(c.call.at) > Date.now()) items.push({ id: "call", at: c.call.at, icon: <CalendarDays />, title: "Call coming up", meta: fmtTime(c.call.at) });
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

function ChatsList({ c, chats }: { c: Contact; chats: ChatRecord[] }) {
  const interviews = c.interviews ?? [];
  if (!chats.length && !interviews.length) return <p className="text-[13px] text-muted">No chats found: nothing on your calendar with them, no logged chat, no thank-you email.</p>;
  const say = (r: ChatRecord, kind: "chat") => {
    const res = answerMeeting(targetOf(c, r), kind);
    toast.ok(res.said, [{ label: "Undo", onClick: res.undo }]);
  };
  const clear = (day: string) => {
    const verdicts = { ...(c.chatVerdicts ?? {}) };
    delete verdicts[day];
    useStore.getState().updateContact(c.id, { chatVerdicts: Object.keys(verdicts).length ? verdicts : undefined });
  };
  const TONE = { confirmed: "green", likely: "blue", check: "amber", rejected: "neutral" } as const;
  const WORD = { confirmed: "Counted", likely: "Counted (thank-you owed)", check: "To confirm", rejected: "Not a chat" };
  return (
    <div className="grid gap-3">
      <p className="text-[12px] text-muted">A chat counts when two sources agree (your calendar + a thank-you email), or you logged / confirmed it. One source alone is asked about instead of counted.</p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {interviews.map((x) => (
          <li key={x.ref} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1 basis-[260px] text-[13px]">
              <span className="font-semibold text-ink">{dayDate(chatDayKey(x.at))}</span>
              <div className="text-ink-2">{x.kind === "screen" ? "A call with HR, not a coffee chat." : x.scheduler ? "They set up your interview. Not a coffee chat." : "They interviewed you. Not a coffee chat."}</div>
            </div>
            <MeetingTypeMenu target={{ id: x.ref, contactIds: [c.id], at: x.at, end: x.end, firm: c.bank }} kind={x.kind} round={x.round} />
          </li>
        ))}
        {chats.map((r) => (
          <li key={r.day} className="flex flex-wrap items-start gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1 basis-[260px]">
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="font-semibold text-ink">{dayDate(r.day)}</span>
                <Badge tone={TONE[r.state]}>{WORD[r.state]}</Badge>
              </div>
              <div className="text-[13px] text-ink-2">{r.why}</div>
              <ul className="mt-0.5 text-[12px] text-muted">
                {r.sources.map((s, i) => (
                  <li key={i}>
                    {s.label}: {fmtTime(s.at)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {r.state === "check" && (
                <Button size="sm" onClick={() => say(r, "chat")}>
                  Yes, we talked
                </Button>
              )}
              {c.chatVerdicts?.[r.day] ? (
                <Button size="sm" variant="ghost" onClick={() => clear(r.day)}>
                  Undo my answer
                </Button>
              ) : (
                <MeetingTypeMenu target={targetOf(c, r)} kind={r.state === "rejected" ? "no" : "chat"} unsure={r.state === "check"} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Draft & schedule this one person (owner, 2026-11-28: "can't auto-draft & auto-email directly on a contact"):
 * lib/outreachRun.ts#draftAndSchedule. Only for people you haven't emailed; a template that needs a fact opens
 * Drafts to ask.
 */
function EmailThem({ c }: { c: Contact }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (c.sentAt || (c.status !== "new" && c.status !== "drafted")) return null;
  const queued = !!c.serverSend || c.gmailSchedule?.state === "waiting" || c.gmailSchedule?.state === "scheduled";
  if (queued) return <span className="inline-flex h-8 items-center text-[12px] text-muted">Scheduled</span>;
  const go = async (allowSmall = false) => {
    setBusy(true);
    try {
      const { draftAndSchedule } = await import("@/lib/outreachRun");
      const r = await draftAndSchedule([c.id], { allowSmall });
      // One cold email on its own (owner, 2026-12-04: first emails go out 5 at a time): ask, with a way through.
      if (r.small) {
        toast.info(r.err[r.err.length - 1], [
          { label: "Schedule anyway", onClick: () => void go(true) },
          { label: "Pick more at this bank", href: `/bank?key=${encodeURIComponent(canonBank(c.bank))}#desks` },
        ]);
        return;
      }
      if (r.needs.length) {
        toast.info("The template needs a fact first (like their school). Opening Drafts.");
        router.push(`/drafts?ids=${encodeURIComponent(c.id)}`);
        return;
      }
      // The VP+ rule stopped it: say yes for this one person right from the message, or change the rule.
      r.err.forEach((m) =>
        toast.err(
          m,
          /VP or above/.test(m)
            ? [
                {
                  label: `Email ${c.firstName || c.name} anyway`,
                  onClick: () => {
                    allowSenior(c);
                    void go(allowSmall);
                  },
                },
                { label: "Change the VP rule", href: "/settings?tab=outreach#senior" },
              ]
            : undefined,
        ),
      );
      r.info.forEach((m) => toast.info(m));
      r.ok.forEach((m) => toast.ok(m));
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="primary" icon={<Send className="size-4" />} loading={busy} onClick={() => void go()} title={c.draft ? "Put the draft in Gmail and schedule it" : "Write the first email, put it in Gmail, schedule it"}>
      {c.draft ? "Schedule email" : "Draft & schedule"}
    </Button>
  );
}

/** "Email them anyway" for one VP+ (lib/seniority.ts reads `seniorOk` as a tie: warned, never blocked). */
function allowSenior(c: Contact, on = true) {
  useStore.getState().updateContact(c.id, { seniorOk: on ? new Date().toISOString() : undefined }, { at: new Date().toISOString(), type: "note", note: on ? "You chose to email them although they're VP or above" : "Back under your VP+ rule" });
  toast.ok(on ? `OK: ${c.firstName || c.name} can be drafted and scheduled like anyone else.` : "Back under your VP+ rule.");
}

/**
 * Your VP+ rule, said where it bites (owner, 2026-12-01: "trying to email a VP and I can't override the setting or get
 * to the settings"): why Coverage won't draft / schedule them, with the override and the setting one click away.
 */
function SeniorNotice({ c }: { c: Contact }) {
  const settings = useStore((s) => s.settings);
  const w = vpPlusWarning(c, rulesOf(settings));
  if (!w) return null;
  if (c.seniorOk)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-panel px-4 py-2 text-[13px]">
        <span className="text-ink-2">{w.title}: you chose to email them anyway.</span>
        <button type="button" onClick={() => allowSenior(c, false)} className="text-[12px] font-medium text-brass-ink hover:underline">
          Undo
        </button>
      </div>
    );
  if (w.tie) return null;
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber/30 bg-amber-soft px-4 py-2.5 text-[13px]">
      <span className="min-w-0 flex-1 basis-[280px] text-amber">
        <b>{w.title}</b> is VP or above. Your rule skips them unless you share a tie, so Coverage won&apos;t draft or schedule an email to them.
      </span>
      <Button size="sm" variant="primary" onClick={() => allowSenior(c)}>
        Email them anyway
      </Button>
      <Link href="/settings?tab=outreach#senior" className="text-[12px] font-medium text-brass-ink hover:underline">
        Change the VP rule
      </Link>
    </div>
  );
}
