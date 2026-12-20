"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Check, ChevronRight, Mail, Search, Send, Square, UserSearch, Wand2 } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, Tabs } from "@/components/crm";
import { Button, Card, Checkbox, Empty, Menu, Modal, toast } from "@/components/ui";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import { PersonLinks } from "@/components/PersonLinks";
import { useTaste } from "@/lib/tasteActions";
import { todoItems } from "@/lib/todoList";
import { splitQueues } from "@/lib/queues";
import { bankKey, useStore } from "@/lib/store";
import { type BoardOffice, type BoardRow } from "@/lib/outreachBoard";
import { useOutreachBoard, type FilteredBank } from "@/components/useOutreachBoard";
import { BankDeskPicker, SeveralOfficesWarning, desksText } from "@/components/BankDeskPicker";
import type { BankView } from "@/components/useBankViews";
import { nextAction, pendingFollowUpDraft } from "@/lib/followups";
import { followUpTemplate } from "@/lib/template";
import { templateCheck } from "@/lib/templateCheck";
import { draftFollowUp } from "@/lib/followUpDraft";
import { draftFirstEmails, draftNotes, scheduleDrafts } from "@/lib/outreachRun";
import { BatchSchedule } from "@/components/BatchSchedule";
import { readProfilesFor, startPeopleSearch, stopPeopleSearch, usePeopleRun } from "@/lib/peopleRun";
import { enrichContacts } from "@/lib/actions";
import { useExtension } from "@/lib/applyBridge";
import { emailUsable, rulesOf } from "@/lib/outreach";
import { teamOf } from "@/lib/locationTeam";
import { hasKey } from "@/lib/keys";
import { cn, fmtDate, pool } from "@/lib/util";
import type { Contact } from "@/lib/types";
import { EditContactButton } from "@/components/EditContact";
import { EmailGuessNote } from "@/components/EmailGuessNote";
import { ConnectionChip, useConnectionPlans } from "@/components/ConnectionChip";
import { byConnection } from "@/lib/plannedConnection";

/**
 * Outreach home (owner, 2026-11-27: "within the click of 3–4 buttons… draft & schedule send emails, and within 2
 * clicks schedule generic follow-ups, very easy to check the AI isn't tweaking"). docs/DESIGN.md L-3 (a queue of
 * work): the four steps of a cold email as one row of buttons (find people → find emails → draft → schedule), the
 * banks still missing people ranked by prestige and how many are missing (darker = more missing; open one to work
 * on that bank alone, drafts included), and the follow-ups due as your template word for word.
 */

export default function OutreachHome() {
  const router = useRouter();
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const linkedinOn = useExtension((s) => !!s.features.linkedinPeople);
  const extVersion = useExtension((s) => s.version);
  const run = usePeopleRun();
  const [busy, setBusy] = useState<string | null>(null);
  // The people the last Draft step wrote: "Review in Drafts" opens them already ticked.
  const [lastDrafted, setLastDrafted] = useState<string[]>([]);
  const [batch, setBatch] = useState<Contact[] | null>(null);

  // Dismissed banks, banks where someone referred you this week, and banks at first round or later / closed sit under
  // "Filtered banks" (owner, 2026-12-17); the steps only list the rest.
  const { board, filtered, viewOf } = useOutreachBoard({ held: true });
  const missingRows = board.filter((r) => r.missing > 0);
  const all = (f: (r: BoardRow) => Contact[]) => board.flatMap(f);
  const needEmail = all((r) => r.needEmail);
  const ready = all((r) => r.ready);
  const drafted = all((r) => r.drafted);
  const missing = missingRows.reduce((n, r) => n + r.missing, 0);
  const rules = rulesOf(settings);

  const step = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  /* ---- the four steps; each takes a list of people (the whole board, or the ones you ticked at one bank) ---- */
  const findPeople = (rows: BoardRow[]) =>
    step("find", async () => {
      const n = await startPeopleSearch(rows, { findEmails: run.findEmails });
      toast.ok(`Started ${n} LinkedIn searches in a background tab. Coverage pings you when it's done.`);
    });
  const findEmails = (list: Contact[]) =>
    step("emails", async () => {
      if (!hasKey(settings, "apollo") && !hasKey(settings, "hunter")) throw new Error("Add an Apollo or Hunter key in Settings → Data & AI to look up emails.");
      const r = await enrichContacts(list.map((c) => c.id));
      toast.ok(`Found ${r.found} of ${r.attempted} emails.`);
    });
  const draft = (list: Contact[], allowSenior = false) =>
    step("draft", async () => {
      const r = await draftFirstEmails(
        list.map((c) => c.id),
        { allowSenior },
      );
      if (r.needs.length) {
        toast.info(`${r.needs.length} template${r.needs.length > 1 ? "s need" : " needs"} a fact first (like their school). Opening Drafts to ask.`);
        router.push(`/drafts?ids=${list.map((c) => c.id).join(",")}`);
        return;
      }
      const notes = draftNotes(r);
      notes.err.forEach((m) => toast.err(m));
      notes.info.forEach((m) => toast.info(m));
      if (notes.ok) toast.ok(`${notes.ok} Check them in Drafts, or schedule them.`, [{ label: "Check them", onClick: () => router.push(`/drafts?ids=${r.drafted.map((c) => c.id).join(",")}`) }]);
      setLastDrafted(r.drafted.map((c) => c.id));
    });
  // Opens the schedule dialog with every name listed (leave anyone out, change any time). It never makes Gmail drafts.
  const schedule = (list: Contact[]) => setBatch(list);

  // ?tab=followups (Today's "6 follow-ups due â†’ Send emails") opens that tab.
  const [tab, setTab] = useState<OutTab>(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "followups" ? "followups" : "first"));
  const dueRows = useDueFollowUps();
  const followUpsDue = dueRows.length;
  // The step shown: the furthest one with work (schedule → draft → emails → people) until you pick one.
  const counts: Record<Stage, number> = { people: missing, emails: needEmail.length, draft: ready.length, schedule: drafted.length };
  const auto: Stage = counts.schedule ? "schedule" : counts.draft ? "draft" : counts.emails ? "emails" : "people";
  const [picked, setPicked] = useState<Stage | null>(null);
  const stage = picked ?? auto;
  const stageBanks = board.filter(STAGE_OF[stage]);

  const act = (s: Stage) =>
    s === "people" ? (linkedinOn ? findPeople(missingRows) : router.push("/find")) : s === "emails" ? findEmails(needEmail) : s === "draft" ? draft(ready) : schedule(drafted);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<Send className="size-[18px]" />}
        title="Send emails"
        sub="Get cold emails out: first emails and the follow-ups that are due."
        actions={
          <Menu
            label="More for Send emails"
            items={[
              { label: "Search hooks", hint: "What gets typed into LinkedIn", onClick: () => router.push("/settings?tab=email&sub=search") },
              { label: "Offices & groups per bank", hint: "Pick the office you're going for at each bank", onClick: () => router.push("/settings?tab=outreach#bank-desks") },
              { label: "Find people page", hint: "LinkedIn, Google or Apollo search", onClick: () => router.push("/find") },
              { label: "Drafts", hint: "Write, check and schedule first emails in bulk", onClick: () => router.push("/drafts") },
              { label: "Follow-ups", hint: "Every follow-up: history, calendar, who's waiting on a reply", onClick: () => router.push("/followups") },
              { label: "Scheduled", hint: "What's going out and when", onClick: () => router.push("/outgoing") },
            ]}
          />
        }
      />

      <Card className="relative overflow-visible">
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "first", label: "First emails" },
            { id: "followups", label: "Follow-ups due", count: followUpsDue },
          ]}
        />
        {/* What's on its way is Scheduled's job (one place per job, spec 2026-12-18): a link, not a third copy of that list. */}
        <Link href="/outgoing" className="absolute top-0 right-3 hidden h-10 items-center gap-1 text-[12.5px] font-medium text-brass-ink hover:underline sm:inline-flex">
          See what&rsquo;s scheduled <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>

        {tab === "first" && (
          <>
            <StepTabs stage={stage} counts={counts} onPick={setPicked} />

            {/* The step in one line, and its one button. */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold text-ink">{STAGES[stage].title(counts[stage], stageBanks.length)}</div>
                <div className="text-[12.5px] text-muted">
                  {STAGES[stage].hint}
                  {stage === "people" && !rules.searchHooksAt && (
                    <>
                      {" "}
                      <Link href="/settings?tab=email&sub=search" className="font-medium text-brass-ink hover:underline">
                        Rank your search hooks
                      </Link>{" "}
                      first: they decide who gets searched for.
                    </>
                  )}
                  {stage === "people" && !linkedinOn && extVersion && " To search LinkedIn from here, turn on “LinkedIn people search” in the extension's Options."}
                </div>
              </div>
              {stage === "people" && linkedinOn && <LabeledCheck checked={run.findEmails} onChange={(v) => run.set({ findEmails: v })} label="Then find their emails" />}
              {stage === "draft" && linkedinOn && ready.some((c) => !c.profile?.text && c.linkedin) && (
                <Button size="sm" icon={<UserSearch className="size-3.5" />} loading={busy === "profiles"} onClick={() => step("profiles", async () => toast.ok(`Reading ${await readProfilesFor(ready.map((c) => c.id))} profiles in a background tab.`))} title="So the draft can mention their path from X to Y">
                  Read their LinkedIn first
                </Button>
              )}
              {stage === "draft" && lastDrafted.length > 0 && (
                <Link href={`/drafts?ids=${lastDrafted.join(",")}`} className="text-[12.5px] font-medium text-brass-ink hover:underline">
                  Review the {lastDrafted.length} just drafted
                </Link>
              )}
              <Button variant="primary" icon={STAGES[stage].icon} loading={busy === STAGES[stage].busy} disabled={!counts[stage] || (stage === "people" && run.running)} onClick={() => act(stage)}>
                {STAGES[stage].button(counts[stage], linkedinOn)}
              </Button>
            </div>

            {run.text && (
              <div className="flex flex-wrap items-center gap-2 border-b border-line bg-subtle px-4 py-2 text-[12.5px]">
                {run.running && <span className="size-2 animate-pulse rounded-full bg-brass-strong" aria-hidden="true" />}
                <span className="flex-1">{run.text}</span>
                {run.running && run.total > 0 && (
                  <span className="num text-muted">
                    {run.searched}/{run.total} searches · {run.added.length} added
                  </span>
                )}
                {run.running && (
                  <Button size="sm" variant="ghost" icon={<Square className="size-3" />} onClick={() => void stopPeopleSearch().catch((e) => toast.err((e as Error).message))}>
                    Stop
                  </Button>
                )}
                {!run.running && run.added.length > 0 && (
                  <Link href={`/drafts?ids=${run.added.join(",")}`} className="font-medium text-brass-ink hover:underline">
                    Open the {run.added.length} new people in Drafts
                  </Link>
                )}
              </div>
            )}

            <BankList board={board} rows={stageBanks} stage={stage} busy={busy} linkedinOn={linkedinOn} viewOf={viewOf} onFind={(r) => findPeople([r])} onEmails={findEmails} onDraft={draft} onSchedule={schedule} />
            <FilteredBanks filtered={filtered} />
          </>
        )}
        {tab === "followups" && <FollowUps rows={dueRows} templates={templates} />}
      </Card>

      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} />}
      </Modal>
    </div>
  );
}

type OutTab = "first" | "followups";
type Stage = "people" | "emails" | "draft" | "schedule";
const ORDER: Stage[] = ["people", "emails", "draft", "schedule"];

/** Which banks each step lists. */
const STAGE_OF: Record<Stage, (r: BoardRow) => boolean> = {
  people: (r) => r.missing > 0,
  emails: (r) => r.needEmail.length > 0,
  draft: (r) => r.ready.length > 0,
  schedule: (r) => r.drafted.length > 0,
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const atBanks = (b: number) => (b ? ` at ${plural(b, "bank")}` : "");
const STAGES: Record<Stage, { label: string; title: (n: number, banks: number) => string; hint: string; button: (n: number, li: boolean) => string; icon: React.ReactNode; busy: string; count: (r: BoardRow) => string }> = {
  people: {
    label: "Find people",
    title: (n, b) => (n ? `${plural(n, "person", "people")} to find${atBanks(b)}` : "Every office has enough people"),
    hint: "Each office you're going for gets up to your cap of people emailed.",
    button: (_n, li) => (li ? "Search LinkedIn" : "Find people"),
    icon: <Search className="size-4" />,
    busy: "find",
    count: (r) => `${r.missing} to find`,
  },
  emails: {
    label: "Find emails",
    title: (n, b) => (n ? `${plural(n, "person", "people")} need an email${atBanks(b)}` : "Everyone found has an email"),
    hint: "Apollo, then Hunter. A guessed address is marked as a guess wherever you draft.",
    button: (n) => `Find ${plural(n, "email")}`,
    icon: <AtSign className="size-4" />,
    busy: "emails",
    count: (r) => `${r.needEmail.length} need an email`,
  },
  draft: {
    label: "Draft",
    title: (n, b) => (n ? `${plural(n, "email")} ready to draft${atBanks(b)}` : "Nobody is ready to draft"),
    hint: "Written from your first-email template with their connection. Nothing is sent: you check them in Drafts.",
    button: (n) => `Draft ${plural(n, "email")}`,
    icon: <Wand2 className="size-4" />,
    busy: "draft",
    count: (r) => `${r.ready.length} to draft`,
  },
  schedule: {
    label: "Schedule",
    title: (n, b) => (n ? `${plural(n, "draft")} to schedule${atBanks(b)}` : "Nothing to schedule"),
    hint: "You pick the day and time for each; Gmail sends them.",
    button: (n) => `Schedule ${n}`,
    icon: <Send className="size-4" />,
    busy: "schedule",
    count: (r) => `${r.drafted.length} to schedule`,
  },
};

/** The four steps of a first email as numbered tabs with their counts (the picked one lists its banks below). */
function StepTabs({ stage, counts, onPick }: { stage: Stage; counts: Record<Stage, number>; onPick: (s: Stage) => void }) {
  return (
    <div data-tour="outreach-steps" role="tablist" aria-label="Steps of a first email" className="flex overflow-x-auto border-b border-line px-3">
      {ORDER.map((s, i) => {
        const on = s === stage;
        const done = !counts[s];
        return (
          <button key={s} type="button" role="tab" aria-selected={on} onClick={() => onPick(s)} className={cn("relative flex shrink-0 items-center gap-2 px-3 py-2.5 text-[13px]", on ? "font-semibold text-ink" : "text-ink-2 hover:text-ink")}>
            <span className={cn("num grid size-5 place-items-center rounded-full text-[11px] font-semibold", done ? "bg-green-soft text-green" : on ? "bg-brass-strong text-white" : "bg-hover text-ink-2")}>{done ? <Check className="size-3" /> : i + 1}</span>
            {STAGES[s].label}
            <span className={cn("num text-[12px]", done ? "text-muted" : "text-ink-2")}>{counts[s]}</span>
            {on && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t bg-brass-strong" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The follow-ups the tab lists: Send emails' queue (lib/queues.ts#splitQueues `send`, due now), so the tab, the bar's
 * count and Today's "N follow-ups due" line are the same people; anyone with an email on its way is on Scheduled.
 */
function useDueFollowUps() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const reminders = useStore((s) => s.coverage.reminders);
  const taste = useTaste();
  const [now] = useState(() => Date.now());
  return useMemo(() => {
    const { send } = splitQueues(todoItems(contacts, banks, fu, reminders, now, taste), contacts, now);
    return send
      .filter((i) => !i.soon && i.c)
      .map((i) => ({ c: i.c!, a: nextAction(i.c!, fu, banks[bankKey(i.c!.bank, i.c!.region)], new Date(now)) }))
      .sort((x, y) => (x.a.due?.getTime() ?? 0) - (y.a.due?.getTime() ?? 0));
  }, [contacts, banks, fu, reminders, taste, now]);
}
type DueRow = ReturnType<typeof useDueFollowUps>[number];

/* ---------------- the banks at the picked step ---------------- */

/** One office's seats: filled = emailed, outlined = found, empty = still to find. */
function Seats({ o }: { o: BoardOffice }) {
  const cells = [...Array(o.awaiting).fill("emailed"), ...Array(o.found).fill("found"), ...Array(o.missing).fill("empty")] as ("emailed" | "found" | "empty")[];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={o.full ? `${o.office} ${o.team}: someone is talking with you or referred you here` : `${o.office} ${o.team}: ${o.awaiting} emailed, ${o.found} found, ${o.missing} to find`}>
      <span className={cn("text-[12px]", o.full || !o.missing ? "text-muted" : "text-ink-2")}>
        {o.office} {o.team}
      </span>
      {o.full ? (
        <Check className="size-3.5 text-green" aria-label="full: someone is talking with you or referred you here" />
      ) : (
        <>
          <span className="inline-flex gap-[3px]" aria-hidden="true">
            {cells.map((k, i) => (
              <span key={i} className={cn("size-3 rounded-[3px]", k === "emailed" ? "bg-brass-strong" : k === "found" ? "border border-brass-strong bg-brass-soft" : "border border-line-2")} />
            ))}
          </span>
          <span className="sr-only">
            : {o.awaiting} emailed, {o.found} found, {o.missing} to find
          </span>
        </>
      )}
    </span>
  );
}

const dismissBank = (r: BoardRow) => {
  const at = new Date().toISOString();
  useStore.getState().setCoverage((c) => ({ ...c, outreachDismissed: { ...(c.outreachDismissed ?? {}), [r.key]: at } }));
  toast.ok(`${r.bank} moved to Filtered banks.`, [{ label: "Undo", onClick: () => restoreBank(r.key) }]);
};
const restoreBank = (key: string) =>
  useStore.getState().setCoverage((c) => {
    const next = { ...(c.outreachDismissed ?? {}) };
    delete next[key];
    return { ...c, outreachDismissed: next };
  });

type StepFns = { busy: string | null; linkedinOn: boolean; onFind: (r: BoardRow) => void; onEmails: (l: Contact[]) => void; onDraft: (l: Contact[], allowSenior?: boolean) => void; onSchedule: (l: Contact[]) => void };

function BankList(p: { board: BoardRow[]; rows: BoardRow[]; stage: Stage; viewOf: Map<string, BankView> } & StepFns) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  // The bank whose office / groups picker is open (from its warning or its ⋯ menu).
  const [picking, setPicking] = useState<string | null>(null);
  if (!p.board.length)
    return (
      <Empty icon={<Mail className="size-5" />} title="No banks yet">
        Import your spreadsheet or add banks on Banks → Settings.
      </Empty>
    );
  const rows = all ? p.board : p.rows;
  return (
    <div data-tour="outreach-board">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 pb-2 text-[12px] text-muted">
        <span className="text-[13px] font-semibold text-ink">{all ? `All ${p.board.length} banks` : "Banks"}</span>
        <span className="inline-flex items-center gap-1">
          <span className="size-3 rounded-[3px] bg-brass-strong" /> emailed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-3 rounded-[3px] border border-brass-strong bg-brass-soft" /> found
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-3 rounded-[3px] border border-line-2" /> to find
        </span>
        <button type="button" className="ml-auto font-medium text-brass-ink hover:underline" onClick={() => setAll((v) => !v)}>
          {all ? "Only banks at this step" : `Show all ${p.board.length} banks`}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-line px-4 py-4 text-[12.5px] text-muted">No bank needs this step right now.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((r) => {
            const isOpen = open === r.key;
            const v = p.viewOf.get(r.key);
            const count = STAGE_OF[p.stage](r) ? STAGES[p.stage].count(r) : nextCount(r);
            return (
              <li key={r.key}>
                <div className={cn("flex items-center gap-2 pr-2", isOpen ? "bg-subtle" : "hover:bg-subtle")}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : r.key)}
                    className="grid min-w-0 flex-1 grid-cols-[1rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-2.5 pl-4 text-left md:grid-cols-[1rem_14rem_minmax(0,1fr)]"
                  >
                    <ChevronRight className={cn("size-4 text-muted transition-transform", isOpen && "rotate-90")} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-ink">{r.bank}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {r.tier ?? "Bank"} · {count}
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 max-md:col-start-2">
                      {r.offices.map((o) => (
                        <Seats key={`${o.office}|${o.team}`} o={o} />
                      ))}
                    </span>
                  </button>
                  {r.officeChoice === "several" && picking !== r.key && <SeveralOfficesWarning offices={[...new Set(r.offices.map((o) => o.office))]} onPick={() => setPicking(r.key)} />}
                  <Menu
                    label={`More for ${r.bank}`}
                    items={[
                      ...(v ? [{ label: "Change office & groups", onClick: () => setPicking(r.key) }] : []),
                      { label: "Open bank page", onClick: () => router.push(`/bank?key=${encodeURIComponent(r.key)}`) },
                      { label: "Dismiss from Outreach", hint: "Moves it to Filtered banks; bring it back any time", onClick: () => dismissBank(r) },
                    ]}
                  />
                </div>
                {picking === r.key && v && (
                  <div className="border-t border-line bg-subtle px-4 py-3 md:pl-11">
                    <div className="mb-1.5 text-[12.5px] font-semibold text-ink">Which office and groups at {r.bank}?</div>
                    <BankDeskPicker v={v} onDone={() => setPicking(null)} />
                  </div>
                )}
                {isOpen && (
                  <div className="bg-subtle px-4 pb-3 md:pl-11">
                    <BankPeople key={p.stage} r={r} stage={STAGE_OF[p.stage](r) ? p.stage : nextStage(r)} onPickDesks={() => setPicking(r.key)} busy={p.busy} linkedinOn={p.linkedinOn} onFind={p.onFind} onEmails={p.onEmails} onDraft={p.onDraft} onSchedule={p.onSchedule} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** A bank's own next step (when listed under "all banks" at a step it doesn't need). */
const nextStage = (r: BoardRow): Stage => (r.drafted.length ? "schedule" : r.ready.length ? "draft" : r.needEmail.length ? "emails" : "people");
const nextCount = (r: BoardRow) => (r.drafted.length || r.ready.length || r.needEmail.length || r.missing ? STAGES[nextStage(r)].count(r) : "enough people");

/** The people a step is about at one bank (owner, 2026-12-16: under JP Morgan → Find emails, only Mitchell Steimle). */
const STEP_PEOPLE: Record<Stage, (r: BoardRow) => Contact[]> = {
  people: (r) => r.found,
  emails: (r) => r.needEmail,
  draft: (r) => [...r.ready, ...r.held],
  schedule: (r) => r.drafted,
};
const STEP_NOUN: Record<Stage, string> = { people: "found, not emailed yet", emails: "without an email address", draft: "ready to draft", schedule: "drafted, not scheduled" };

/** One bank opened: the people at this step, ticked, with one button for them; everyone found here one click away. */
function BankPeople({ r, stage, busy, linkedinOn, onPickDesks, onFind, onEmails, onDraft, onSchedule }: { r: BoardRow; stage: Stage; onPickDesks: () => void } & StepFns) {
  const [peek, setPeek] = useState<string | null>(null);
  const [everyone, setEveryone] = useState(false);
  const [vp, setVp] = useState(false);
  const [sending, setSending] = useState(false);
  const router = useRouter();
  const stepList = STEP_PEOPLE[stage](r);
  const list = everyone ? r.found : stepList;
  const plans = useConnectionPlans(list);
  const people = useMemo(() => byConnection(list, (c) => plans.get(c.id)), [list, plans]);
  // Who the button can act on: at "everyone", people with an email not already on their way (draft & schedule).
  const canPick = (c: Contact) =>
    everyone || stage === "people" ? emailUsable(c) && !(c.draft?.gmailDraftId && (c.serverSend || c.gmailSchedule)) && (vp || !r.held.includes(c)) : stage === "draft" ? vp || !r.held.includes(c) : true;
  const pickable = people.filter(canPick);
  // The people at this step start ticked: you see who before the button does anything.
  const [sel, setSel] = useState<Set<string>>(() => new Set(stage === "people" ? [] : STEP_PEOPLE[stage](r).filter((c) => !r.held.includes(c)).map((c) => c.id)));
  const chosen = pickable.filter((c) => sel.has(c.id));
  const allOn = pickable.length > 0 && pickable.every((c) => sel.has(c.id));
  const flip = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const draftAndSchedule = async (allowSmall = false) => {
    setSending(true);
    try {
      const { draftAndSchedule: run } = await import("@/lib/outreachRun");
      const res = await run(chosen.map((c) => c.id), { allowSenior: vp, allowSmall });
      if (res.small) return void toast.info(res.err[res.err.length - 1], [{ label: "Schedule anyway", onClick: () => void draftAndSchedule(true) }]);
      if (res.needs.length) {
        toast.info("A template needs a fact first (like their school). Opening Drafts.");
        router.push(`/drafts?ids=${chosen.map((c) => c.id).join(",")}`);
        return;
      }
      res.err.forEach((m) => toast.err(m));
      res.info.forEach((m) => toast.info(m));
      res.ok.forEach((m) => toast.ok(m));
      setSel(new Set());
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const n = chosen.length;
  const action =
    everyone || stage === "people"
      ? { label: `Draft & schedule ${n || ""}`, run: () => void draftAndSchedule() }
      : stage === "emails"
        ? { label: `Find ${n || ""} email${n === 1 ? "" : "s"}`, run: () => onEmails(chosen) }
        : stage === "draft"
          ? { label: `Draft ${n || ""}`, run: () => onDraft(chosen, vp) }
          : { label: `Schedule ${n || ""}`, run: () => onSchedule(chosen) };

  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
        <span>
          Going for <span className="text-ink-2">{desksText(r.offices.map((o) => ({ office: o.office, team: o.team })))}</span>
          {r.officeChoice === "picked" ? " (your pick)" : ""}
        </span>
        <button type="button" className="font-medium text-brass-ink hover:underline" onClick={onPickDesks}>
          Change
        </button>
        {r.elsewhere.length > 0 && <span title={r.elsewhere.map((c) => `${c.name} (${c.region || "office unknown"})`).join(", ")}>· {plural(r.elsewhere.length, "person", "people")} at other offices, left out</span>}
        <Link href={`/bank?key=${encodeURIComponent(r.key)}`} className="ml-auto font-medium text-brass-ink hover:underline">
          Bank page
        </Link>
      </div>

      {list.length ? (
        <div className="divide-y divide-line rounded-lg border border-line bg-panel">
          <div className="flex min-h-10 flex-wrap items-center gap-3 px-3 py-1.5 text-[12px]">
            {pickable.length > 0 && <Checkbox checked={allOn} onChange={(on) => setSel(on ? new Set(pickable.map((c) => c.id)) : new Set())} label="Select everyone" />}
            <span className="font-medium text-ink-2">{everyone ? `Everyone found here (${r.found.length})` : `${plural(stepList.length, "person", "people")} ${STEP_NOUN[stage]}`}</span>
            {r.held.length > 0 && (stage === "draft" || stage === "people" || everyone) && <LabeledCheck checked={vp} onChange={setVp} label="Include VPs and above" title="Your rule: VPs and above are too senior to email first unless you have something in common" />}
            <span className="flex-1" />
            {stage === "people" && !everyone && r.missing > 0 && (linkedinOn ? <Button size="sm" disabled={!!busy} icon={<Search className="size-3.5" />} onClick={() => onFind(r)}>Search LinkedIn for {r.missing}</Button> : <Link href={`/find?banks=${encodeURIComponent(r.bank)}`} className="font-medium text-brass-ink hover:underline">Find people here</Link>)}
            {pickable.length > 0 && (
              <Button size="sm" variant="primary" loading={sending} disabled={!n || !!busy} onClick={action.run}>
                {action.label}
              </Button>
            )}
          </div>
          {people.map((c) => {
            const state = !emailUsable(c) ? "Needs email" : c.draft ? (c.draft.gmailDraftId ? "In Gmail" : "Drafted") : r.held.includes(c) ? "Too senior to email first (your rule)" : "Ready to draft";
            return (
              <div key={c.id} className="px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {pickable.includes(c) ? <Checkbox checked={sel.has(c.id)} onChange={() => flip(c.id)} label={`Pick ${c.name}`} /> : <span className="w-3.5" />}
                  <span className="inline-flex items-center">
                    <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold hover:underline">
                      {c.name}
                    </Link>
                    <EditContactButton id={c.id} name={c.name} className="ml-0.5" />
                  </span>
                  <span className="text-[12px] text-muted">{[c.position, c.region, teamOf(c)].filter(Boolean).join(" · ")}</span>
                  <ConnectionChip plan={plans.get(c.id)} className="min-w-0 max-w-[45%]" />
                  <EmailGuessNote c={c} compact />
                  <span className="ml-auto text-[12px] text-ink-2">{state}</span>
                  {c.draft && (
                    <button type="button" onClick={() => setPeek(peek === c.id ? null : c.id)} className="text-[12px] font-medium text-brass-ink hover:underline">
                      {peek === c.id ? "Hide draft" : "See draft"}
                    </button>
                  )}
                  <PersonLinks c={c} />
                </div>
                {peek === c.id && c.draft && (
                  <div className="mt-2 rounded border border-line bg-subtle p-3 text-[13px]">
                    <div className="mb-1 font-semibold">{c.draft.subject}</div>
                    <div className="whitespace-pre-wrap text-ink-2">{c.draft.body.replace(/\*([^*\n]+)\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")}</div>
                    <Link href={`/drafts?ids=${encodeURIComponent(c.id)}`} className="mt-2 inline-block text-[12px] font-medium text-brass-ink hover:underline">
                      Edit in Drafts →
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
          {r.found.length ? `Nobody ${STEP_NOUN[stage]} here.` : "Nobody found and not emailed here yet."}
          {stage === "people" && r.missing > 0 && (linkedinOn ? <Button size="sm" disabled={!!busy} icon={<Search className="size-3.5" />} onClick={() => onFind(r)}>Search LinkedIn for {r.missing}</Button> : <Link href={`/find?banks=${encodeURIComponent(r.bank)}`} className="font-medium text-brass-ink hover:underline">Find people here</Link>)}
        </div>
      )}
      {r.found.length > stepList.length && (
        <button type="button" className="text-[12px] font-medium text-brass-ink hover:underline" onClick={() => setEveryone((v) => !v)}>
          {everyone ? "Only this step" : `Show everyone found here (${r.found.length})`}
        </button>
      )}
    </div>
  );
}

const FILTER_GROUPS: { reason: FilteredBank["reason"]; title: string; why: (f: FilteredBank) => string }[] = [
  { reason: "referred", title: "Referred you this week", why: (f) => (f.referrer ? `${f.referrer.name} referred you ${dateShort(f.referrer.referral!.at)}` : "Referral this week") },
  { reason: "running", title: "In a process (first round or later)", why: (f) => PROCESS_LABEL[f.row.column ?? ""] ?? "In a process" },
  { reason: "closed", title: "Closed", why: () => "Closed on the Process tracker" },
  { reason: "dismissed", title: "Dismissed by you", why: (f) => (f.at ? `Dismissed ${dateShort(f.at)}` : "Dismissed") },
];
const PROCESS_LABEL: Record<string, string> = { first: "First round", superday: "Superday", offer: "Offer" };
const dateShort = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Banks kept out of the steps, folded, by reason; each with the way back. */
function FilteredBanks({ filtered }: { filtered: FilteredBank[] }) {
  const [show, setShow] = useState(false);
  if (!filtered.length) return null;
  return (
    <div className="border-t border-line">
      <button type="button" aria-expanded={show} onClick={() => setShow((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-subtle">
        <ChevronRight className={cn("size-4 text-muted transition-transform", show && "rotate-90")} aria-hidden="true" />
        <span className="text-[13px] font-semibold text-ink">Filtered banks</span>
        <span className="num text-[12px] text-muted">{filtered.length}</span>
        <span className="truncate text-[12px] text-muted">
          {FILTER_GROUPS.map((g) => [g, filtered.filter((f) => f.reason === g.reason).length] as const)
            .filter(([, k]) => k)
            .map(([g, k]) => `${k} ${g.title.split(" (")[0].toLowerCase()}`)
            .join(" · ")}
        </span>
      </button>
      {show && (
        <div className="space-y-3 px-4 pb-3 md:pl-11">
          {FILTER_GROUPS.map((g) => {
            const list = filtered.filter((f) => f.reason === g.reason);
            if (!list.length) return null;
            return (
              <section key={g.reason}>
                <h3 className="mb-1 text-[12px] font-semibold text-ink-2">
                  {g.title} <span className="num font-normal text-muted">{list.length}</span>
                </h3>
                <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
                  {list.map((f) => (
                    <li key={f.row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12.5px]">
                      <Link href={`/bank?key=${encodeURIComponent(f.row.key)}`} className="font-semibold text-ink hover:underline">
                        {f.row.bank}
                      </Link>
                      <span className="text-muted">{g.why(f)}</span>
                      <span className="ml-auto">
                        {f.reason === "dismissed" ? (
                          <button type="button" className="font-medium text-brass-ink hover:underline" onClick={() => restoreBank(f.row.key)}>
                            Bring back
                          </button>
                        ) : f.reason === "referred" ? (
                          <button type="button" className="font-medium text-brass-ink hover:underline" onClick={() => dismissBank(f.row)} title="Keep it out after the week is up too">
                            Keep filtered
                          </button>
                        ) : (
                          <Link href="/process" className="font-medium text-brass-ink hover:underline">
                            Process tracker
                          </Link>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A checkbox with its words beside it. */
function LabeledCheck({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; title?: string }) {
  return (
    <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2" title={title}>
      <Checkbox checked={checked} onChange={onChange} label={label} /> {label}
    </label>
  );
}

/* ---------------- follow-ups: your template, word for word ---------------- */

function FollowUps({ rows, templates }: { rows: DueRow[]; templates: ReturnType<typeof useStore.getState>["templates"] }) {
  const settings = useStore((s) => s.settings);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  // No address on file = can't be drafted (listed so the count matches; their row says so).
  const toDraft = rows.filter(({ c }) => !off.has(c.id) && !!c.email && pendingFollowUpDraft(c)?.step !== c.followUps + 1);
  const toSchedule = rows.filter(({ c }) => !off.has(c.id) && pendingFollowUpDraft(c)?.step === c.followUps + 1);

  const draftAll = async () => {
    setBusy("draft");
    let ok = 0;
    const errs: string[] = [];
    // Your template only: no AI, no smart mention (lib/followUpDraft.ts templateOnly).
    await pool(toDraft, 2, async ({ c }) => {
      try {
        if (await draftFollowUp(c, { mailtoFallback: false, templateOnly: true })) ok++;
      } catch (e) {
        errs.push(`${c.name}: ${(e as Error).message}`);
      }
    });
    setBusy(null);
    if (errs.length) toast.err(errs.slice(0, 3).join("; "));
    if (ok) toast.ok(`${ok} follow-up${ok > 1 ? "s" : ""} in Gmail, word for word your template. Check any below, then schedule.`);
  };
  const scheduleAll = async () => {
    setBusy("schedule");
    try {
      const s = await scheduleDrafts(toSchedule.map(({ c }) => c.id));
      if (s.overlap.length) toast.info(`Left out (already in Gmail's Scheduled folder): ${s.overlap.slice(0, 4).join(", ")}`);
      toast.ok(s.mode === "coverage" ? `Scheduled ${s.n} follow-ups (6–8 days after your last email, random times in your send window).` : s.note ?? `${s.n} scheduling in Gmail… (see Scheduled).`);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-ink">{rows.length ? `${plural(rows.length, "follow-up")} due` : "No follow-ups due"}</div>
          <div className="text-[12.5px] text-muted">Your follow-up template with only their name and details filled in. No AI touches these. Untick anyone to leave them out.</div>
        </div>
        <Button size="sm" loading={busy === "draft"} disabled={!toDraft.length || !!busy} onClick={() => void draftAll()}>
          Draft {toDraft.length || ""} in Gmail
        </Button>
        <Button variant="primary" icon={<Send className="size-4" />} loading={busy === "schedule"} disabled={!toSchedule.length || !!busy} onClick={() => void scheduleAll()}>
          Schedule {toSchedule.length || ""}
        </Button>
      </div>
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map(({ c, a }) => {
            const fu = pendingFollowUpDraft(c);
            const mine = fu?.step === c.followUps + 1 ? fu : undefined;
            const t = followUpTemplate(c, templates);
            const check = mine?.body && t ? templateCheck(t.body, mine.body, c, settings) : null;
            const late = a.lateDays ? `${a.lateDays} day${a.lateDays === 1 ? "" : "s"} late` : a.due ? `Due ${fmtDate(a.due.toISOString())}` : "Due now";
            return (
              <li key={c.id} className="px-4 py-2.5">
                <div className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 md:grid-cols-[1rem_7rem_minmax(0,1fr)_10rem_auto]">
                  <Checkbox checked={!off.has(c.id)} onChange={(v) => setOff((x) => { const n = new Set(x); if (v) n.delete(c.id); else n.add(c.id); return n; })} label={`Include ${c.name}`} />
                  <span className={cn("text-[12.5px] max-md:hidden", a.lateDays ? "font-medium text-red" : "text-ink-2")}>{late}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px]">
                      <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold text-ink hover:underline">
                        {c.name}
                      </Link>
                      <span className="text-muted"> · {c.bank}</span>
                    </span>
                    <span className="block truncate text-[12px] text-muted">Follow-up #{c.followUps + 1}<span className="md:hidden"> · {late}</span></span>
                  </span>
                  <span className="text-[12.5px] max-md:hidden">
                    {check ? (
                      check.exact ? (
                        <span className="inline-flex items-center gap-1 text-green">
                          <Check className="size-3.5" /> In Gmail, word for word
                        </span>
                      ) : (
                        <span className="text-amber">In Gmail, edited</span>
                      )
                    ) : mine ? (
                      <span className="text-ink-2">In Gmail</span>
                    ) : !c.email ? (
                      <span className="text-amber">No email address</span>
                    ) : (
                      <span className="text-muted">Not drafted yet</span>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    {(mine?.body || t) && (
                      <Button size="sm" variant="ghost" onClick={() => setPeek(peek === c.id ? null : c.id)} aria-expanded={peek === c.id}>
                        {peek === c.id ? "Hide" : "Read it"}
                      </Button>
                    )}
                    <Menu
                      label={`More for ${c.name}`}
                      items={[
                        { label: "Open their record", onClick: () => router.push(`/person?id=${encodeURIComponent(c.id)}`) },
                        ...(c.mail?.messages?.at(-1)?.threadId ?? c.threadId ? [{ label: "Open the thread in Gmail", onClick: () => window.open(gmailThreadUrl((c.mail?.messages?.at(-1)?.threadId ?? c.threadId)!), "_blank") }] : []),
                      ]}
                    />
                  </span>
                </div>
                {peek === c.id && t && (
                  <div className="md:pl-[8.75rem]">
                    <FollowUpCheck c={c} templateBody={t.body} drafted={mine?.body} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty icon={<Check className="size-5" />} title="No follow-ups due">
          New ones show up 5 days after your last email. Every follow-up so far is on <Link href="/followups" className="text-brass-ink hover:underline">Follow-ups</Link>.
        </Empty>
      )}
    </div>
  );
}

/** The email with what Coverage filled in highlighted: everything else is your template's own words. */
function FollowUpCheck({ c, templateBody, drafted }: { c: Contact; templateBody: string; drafted?: string }) {
  const settings = useStore((s) => s.settings);
  const r = templateCheck(templateBody, drafted ?? "", c, settings);
  return (
    <div className="mt-2 rounded border border-line bg-subtle p-3 text-[13px]">
      <div className="mb-2 text-[12px] text-muted">
        {drafted ? (r.exact ? "Exactly your template. Highlighted = filled in by Coverage." : "This differs from your template (edited in Gmail or here). Below is what your template gives.") : "What drafting will put in Gmail. Highlighted = filled in by Coverage."}
      </div>
      {/\{\{\s*\w+\s*\}\}/.test(r.expected) && (
        <div className="mb-2 text-[12px] text-amber">
          Something isn&apos;t filled in yet ({[...new Set(r.expected.match(/\{\{\s*\w+\s*\}\}/g))].join(", ")}): add it in Settings → Profile or their record. Drafting stops until it is.
        </div>
      )}
      <div className="whitespace-pre-wrap text-ink-2">
        {r.parts.map((part, i) =>
          part.filled ? (
            <mark key={i} className="rounded-sm bg-brass-soft px-0.5 text-brass-ink" title={`Filled in: ${part.filled}`}>
              {part.text}
            </mark>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </div>
      {drafted && !r.exact && (
        <details className="mt-2 text-[12px]">
          <summary className="cursor-pointer text-muted">What&apos;s in Gmail</summary>
          <div className="mt-1 whitespace-pre-wrap text-ink-2">{drafted}</div>
        </details>
      )}
    </div>
  );
}
