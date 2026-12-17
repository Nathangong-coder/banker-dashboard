"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Check, ChevronDown, ChevronRight, Mail, Search, Send, Square, Star, UserSearch, Wand2 } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, Tabs } from "@/components/crm";
import { Badge, Button, Card, Checkbox, Empty, Menu, Modal, toast } from "@/components/ui";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import { PersonLinks } from "@/components/PersonLinks";
import { ScheduledList } from "@/components/ScheduledList";
import { bankKey, useStore } from "@/lib/store";
import { type BoardOffice, type BoardRow } from "@/lib/outreachBoard";
import { useOutreachBoard } from "@/components/useOutreachBoard";
import { BankDeskPicker, SeveralOfficesWarning, desksText } from "@/components/BankDeskPicker";
import type { BankView } from "@/components/useBankViews";
import { nextAction, pendingFollowUpDraft } from "@/lib/followups";
import { followUpTemplate } from "@/lib/template";
import { templateCheck } from "@/lib/templateCheck";
import { draftFollowUp } from "@/lib/followUpDraft";
import { draftFirstEmails, draftNotes, scheduleDrafts, sendModeOf } from "@/lib/outreachRun";
import { BatchSchedule } from "@/components/BatchSchedule";
import { readProfilesFor, startPeopleSearch, stopPeopleSearch, usePeopleRun } from "@/lib/peopleRun";
import { enrichContacts } from "@/lib/actions";
import { useExtension } from "@/lib/applyBridge";
import { emailUsable, rulesOf } from "@/lib/outreach";
import { isVpPlus } from "@/lib/seniority";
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
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const linkedinOn = useExtension((s) => !!s.features.linkedinPeople);
  const extVersion = useExtension((s) => s.version);
  const run = usePeopleRun();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // The people the last Draft step wrote: "Review in Drafts" opens them already ticked.
  const [lastDrafted, setLastDrafted] = useState<string[]>([]);
  const [batch, setBatch] = useState<Contact[] | null>(null);

  // Banks you're interviewing with / got an offer from, and closed ones, are left out of the steps (owner, 2026-12-16).
  const { board, running, closed, viewOf } = useOutreachBoard({ held: true });
  const several = board.filter((r) => r.officeChoice === "several");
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

  /* ---- the four steps; each takes a list of people (the whole board, or one bank) ---- */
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
  const draft = (list: Contact[]) =>
    step("draft", async () => {
      const r = await draftFirstEmails(list.map((c) => c.id));
      if (r.needs.length) {
        toast.info(`${r.needs.length} template${r.needs.length > 1 ? "s need" : " needs"} a fact first (like their school). Opening Drafts to ask.`);
        router.push(`/drafts?ids=${list.map((c) => c.id).join(",")}`);
        return;
      }
      const notes = draftNotes(r);
      notes.err.forEach((m) => toast.err(m));
      notes.info.forEach((m) => toast.info(m));
      if (notes.ok) toast.ok(`${notes.ok} Check them in Drafts, or schedule them.`);
      setLastDrafted(r.drafted.map((c) => c.id));
    });
  // Opens the schedule dialog with every name listed (leave anyone out, change any time). It never makes Gmail drafts:
  // people whose draft isn't in Gmail are named and left out (owner, 2026-12-03: "I didn't approve of them getting
  // drafts"; this button used to put the whole board's drafts into Gmail first).
  const schedule = (list: Contact[]) => setBatch(list);

  const firstHooks = !rules.searchHooksAt;
  const [tab, setTab] = useState<OutTab>("first");
  const followUpsDue = useMemo(() => dueFollowUps(contacts, banks, settings.followUp).length, [contacts, banks, settings.followUp]);
  // The step the bank list shows: the furthest one with work (schedule → draft → emails → people) until you pick one.
  const counts: Record<Stage, number> = { people: missing, emails: needEmail.length, draft: ready.length, schedule: drafted.length };
  const auto: Stage = counts.schedule ? "schedule" : counts.draft ? "draft" : counts.emails ? "emails" : "people";
  const [picked, setPicked] = useState<Stage | null>(null);
  const stage = picked ?? auto;
  const stageBanks = board.filter(STAGE_OF[stage]);
  const peopleOf = (s: Stage) => (s === "emails" ? needEmail : s === "draft" ? ready : s === "schedule" ? drafted : []);

  const act = (s: Stage) =>
    s === "people" ? (linkedinOn ? findPeople(missingRows) : router.push("/find")) : s === "emails" ? findEmails(needEmail) : s === "draft" ? draft(ready) : schedule(drafted);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<Send className="size-[18px]" />}
        title="Outreach"
        actions={
          <>
            <span className="hidden text-[12.5px] text-ink-2 md:inline">{sendModeOf(settings) === "coverage" ? "Coverage sends your emails" : "You schedule emails in Gmail"}</span>
            <Menu
              items={[
                { label: "Search hooks", hint: "What gets typed into LinkedIn", onClick: () => router.push("/settings?tab=email&sub=search") },
                { label: "Find people page", hint: "LinkedIn, Google or Apollo search", onClick: () => router.push("/find") },
                { label: "Drafts", hint: "Write, check and schedule first emails in bulk", onClick: () => router.push("/drafts") },
                { label: "Cold outreach", hint: "Follow-ups due, drafted, scheduled", onClick: () => router.push("/followups") },
              ]}
            />
          </>
        }
      />

      <Card className="overflow-visible">
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "first", label: "First emails" },
            { id: "followups", label: "Follow-ups due", count: followUpsDue },
            { id: "scheduled", label: "Scheduled" },
          ]}
        />

        {tab === "first" && (
          <>
            {firstHooks && (
              <p className="flex flex-wrap items-center gap-x-2 border-b border-line bg-amber-soft px-4 py-2 text-[12.5px] text-ink-2">
                <Star className="size-3.5 text-amber" aria-hidden="true" />
                Rank your search hooks first: they decide who Find people looks for at each bank.
                <Link href="/settings?tab=email&sub=search" className="font-medium text-brass-ink hover:underline">
                  Set them
                </Link>
              </p>
            )}
            <StageStrip stage={stage} counts={counts} banks={{ people: missingRows.length, emails: board.filter(STAGE_OF.emails).length, draft: board.filter(STAGE_OF.draft).length, schedule: board.filter(STAGE_OF.schedule).length }} onPick={setPicked} />

            {/* What this step does, who it touches, and the one button for it. */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold text-ink">{STAGES[stage].title(counts[stage])}</div>
                <div className="text-[12.5px] text-muted">{STAGES[stage].hint}</div>
              </div>
              {stage === "people" && linkedinOn && (
                <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
                  <Checkbox checked={run.findEmails} onChange={(v) => run.set({ findEmails: v })} label="Then find their emails" /> Then find their emails
                </label>
              )}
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
            {!linkedinOn && extVersion && stage === "people" && <p className="border-b border-line px-4 py-2 text-[12px] text-muted">To search LinkedIn from here, turn on “LinkedIn people search” in the Coverage extension&apos;s Options, then reload this tab.</p>}

            {several.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-2 border-b border-line bg-amber-soft px-4 py-2 text-[12.5px] text-ink-2">
                {plural(several.length, "bank")} count{several.length === 1 ? "s" : ""} more than one office ({several.slice(0, 3).map((r) => r.bank).join(", ")}
                {several.length > 3 ? ` +${several.length - 3}` : ""}). Most banks let you apply to one: pick it on the bank&apos;s row, or all at once in
                <Link href="/settings?tab=outreach#bank-desks" className="font-medium text-brass-ink hover:underline">
                  Settings → Offices &amp; groups
                </Link>
              </p>
            )}
            <BankTable board={board} rows={stageBanks} stage={stage} people={peopleOf(stage)} open={open} setOpen={setOpen} busy={busy} linkedinOn={linkedinOn} viewOf={viewOf} onFind={(r) => findPeople([r])} onEmails={findEmails} onDraft={draft} onSchedule={schedule} />
            <LeftOut running={running} closed={closed} />
          </>
        )}
        {tab === "followups" && <FollowUps contacts={contacts} banks={banks} templates={templates} />}
        {tab === "scheduled" && (
          <div className="p-3">
            <ScheduledList />
          </div>
        )}
      </Card>

      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} />}
      </Modal>
    </div>
  );
}

type OutTab = "first" | "followups" | "scheduled";
type Stage = "people" | "emails" | "draft" | "schedule";

/** Which banks each step lists. */
const STAGE_OF: Record<Stage, (r: BoardRow) => boolean> = {
  people: (r) => r.missing > 0,
  emails: (r) => r.needEmail.length > 0,
  draft: (r) => r.ready.length > 0,
  schedule: (r) => r.drafted.length > 0,
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const STAGES: Record<Stage, { n: number; label: string; unit: (n: number, banks: number) => string; title: (n: number) => string; hint: string; button: (n: number, li: boolean) => string; icon: React.ReactNode; busy: string }> = {
  people: {
    n: 1,
    label: "Find people",
    unit: (n, b) => (n ? `to find at ${plural(b, "bank")}` : "every office has enough"),
    title: (n) => (n ? `${plural(n, "person", "people")} still to find` : "Every office has enough people"),
    hint: "Each office you target gets up to your cap of people emailed. These banks still have room.",
    button: (n, li) => (li ? "Search LinkedIn" : "Find people"),
    icon: <Search className="size-4" />,
    busy: "find",
  },
  emails: {
    n: 2,
    label: "Find emails",
    unit: (n, b) => (n ? `without a checked email, ${plural(b, "bank")}` : "everyone found has one"),
    title: (n) => (n ? `${plural(n, "person", "people")} need an email address` : "Everyone found has an email"),
    hint: "Apollo, then Hunter. Only checked (verified) addresses get a draft.",
    button: (n) => `Find ${n || ""} emails`.replace("  ", " "),
    icon: <AtSign className="size-4" />,
    busy: "emails",
  },
  draft: {
    n: 3,
    label: "Draft",
    unit: (n, b) => (n ? `ready to write, ${plural(b, "bank")}` : "nobody waiting"),
    title: (n) => (n ? `${plural(n, "email")} ready to draft` : "Nobody is ready to draft"),
    hint: "Written from your first-email template with their connection. Nothing is sent: you check them in Drafts.",
    button: (n) => `Draft ${plural(n, "email")}`,
    icon: <Wand2 className="size-4" />,
    busy: "draft",
  },
  schedule: {
    n: 4,
    label: "Schedule",
    unit: (n, b) => (n ? `drafted, not scheduled, ${plural(b, "bank")}` : "nothing waiting"),
    title: (n) => (n ? `${plural(n, "draft")} to schedule` : "Nothing to schedule"),
    hint: "You pick the day and time for each in the next step; Gmail sends them.",
    button: (n) => `Schedule ${n}`,
    icon: <Send className="size-4" />,
    busy: "schedule",
  },
};

/** The four steps of a first email as one strip; the picked one lists its banks below. */
function StageStrip({ stage, counts, banks, onPick }: { stage: Stage; counts: Record<Stage, number>; banks: Record<Stage, number>; onPick: (s: Stage) => void }) {
  const order: Stage[] = ["people", "emails", "draft", "schedule"];
  return (
    <div data-tour="outreach-steps" role="tablist" aria-label="Steps of a first email" className="grid grid-cols-2 border-b border-line md:grid-cols-4">
      {order.map((s, i) => {
        const on = s === stage;
        const done = !counts[s];
        return (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(s)}
            className={cn("relative flex flex-col items-start gap-0.5 px-4 pt-3 pb-3 text-left", i > 0 && "md:border-l md:border-line", i % 2 === 1 && "border-l border-line md:border-l", i >= 2 && "max-md:border-t max-md:border-line", on ? "bg-brass-soft" : "hover:bg-subtle")}
          >
            <span className="flex items-center gap-1.5 text-[12px] text-muted">
              <span className={cn("num grid size-[18px] place-items-center rounded-full text-[11px] font-semibold", done ? "bg-green-soft text-green" : on ? "bg-brass-strong text-white" : "bg-hover text-ink-2")}>{done ? <Check className="size-3" /> : STAGES[s].n}</span>
              {STAGES[s].label}
            </span>
            <span className={cn("num text-[22px] leading-tight font-semibold", done ? "text-muted" : "text-ink")}>{counts[s]}</span>
            <span className="text-[12px] text-muted">{STAGES[s].unit(counts[s], banks[s])}</span>
            {on && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-brass-strong" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/** The follow-ups the tab counts: due, with an email, not already on its way. */
function dueFollowUps(contacts: Contact[], banks: ReturnType<typeof useStore.getState>["banks"], fu: ReturnType<typeof useStore.getState>["settings"]["followUp"]) {
  return contacts
    .map((c) => ({ c, a: nextAction(c, fu, banks[bankKey(c.bank, c.region)]) }))
    .filter(({ c, a }) => a.kind === "follow_up" && a.isDue && !a.unknownDate && !!c.email && !c.serverSend && c.gmailSchedule?.state !== "waiting" && c.gmailSchedule?.state !== "scheduled")
    .sort((x, y) => (x.a.due?.getTime() ?? 0) - (y.a.due?.getTime() ?? 0));
}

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
        <Check className="size-3.5 text-green" aria-label="full" />
      ) : (
        <span className="inline-flex gap-[3px]" aria-hidden="true">
          {cells.map((k, i) => (
            <span key={i} className={cn("size-3 rounded-[3px]", k === "emailed" ? "bg-brass-strong" : k === "found" ? "border border-brass-strong bg-brass-soft" : "border border-line-2")} />
          ))}
        </span>
      )}
    </span>
  );
}

function BankTable(p: {
  board: BoardRow[];
  rows: BoardRow[];
  stage: Stage;
  people: Contact[];
  open: string | null;
  setOpen: (k: string | null) => void;
  busy: string | null;
  linkedinOn: boolean;
  viewOf: Map<string, BankView>;
  onFind: (r: BoardRow) => void;
  onEmails: (list: Contact[]) => void;
  onDraft: (list: Contact[]) => void;
  onSchedule: (list: Contact[]) => void;
}) {
  const [all, setAll] = useState(false);
  // The bank whose office / groups picker is open (from its warning or the opened row).
  const [picking, setPicking] = useState<string | null>(null);
  if (!p.board.length)
    return (
      <Empty icon={<Mail className="size-5" />} title="No banks yet">
        Import your spreadsheet or add banks on Bank coverage → Settings.
      </Empty>
    );
  const rows = all ? p.board : p.rows;
  return (
    <div data-tour="outreach-board">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 pb-2 text-[12px] text-muted">
        <span className="text-[13px] font-semibold text-ink">{all ? `All ${p.board.length} banks` : `${plural(rows.length, "bank")} at this step`}</span>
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
          {all ? "Only this step" : "Show every bank"}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 pb-4 text-[12.5px] text-muted">No bank needs this step right now.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((r) => {
            const isOpen = p.open === r.key;
            const here = p.stage === "emails" ? r.needEmail : p.stage === "draft" ? r.ready : p.stage === "schedule" ? r.drafted : [];
            return (
              <li key={r.key}>
                <div className={cn("grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 md:grid-cols-[1.25rem_13rem_minmax(0,1fr)_11rem]", isOpen ? "bg-subtle" : "hover:bg-subtle")}>
                  <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${r.bank}`} onClick={() => p.setOpen(isOpen ? null : r.key)} className="text-muted hover:text-ink">
                    {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                  <span className="min-w-0">
                    <Link href={`/bank?key=${encodeURIComponent(r.key)}`} className="block truncate text-[13px] font-semibold text-ink hover:underline">
                      {r.bank}
                    </Link>
                    <span className="block truncate text-[12px] text-muted">
                      {r.tier ?? "Bank"}
                      {here.length ? ` · ${here.slice(0, 2).map((c) => c.name.split(" ")[0]).join(", ")}${here.length > 2 ? ` +${here.length - 2}` : ""}` : r.missing ? ` · ${r.missing} to find` : ""}
                    </span>
                    {r.officeChoice === "several" && picking !== r.key && <SeveralOfficesWarning offices={[...new Set(r.offices.map((o) => o.office))]} onPick={() => setPicking(r.key)} />}
                  </span>
                  <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 max-md:col-span-3 max-md:col-start-2 max-md:row-start-2">
                    {r.offices.map((o) => (
                      <Seats key={`${o.office}|${o.team}`} o={o} />
                    ))}
                  </span>
                  <span className="text-right max-md:col-start-3 max-md:row-start-1">
                    <RowAction r={r} stage={p.stage} busy={p.busy} linkedinOn={p.linkedinOn} onFind={p.onFind} onEmails={p.onEmails} onDraft={p.onDraft} onSchedule={p.onSchedule} />
                  </span>
                </div>
                {picking === r.key && p.viewOf.get(r.key) && (
                  <div className="border-t border-line bg-subtle px-4 py-3 md:pl-12">
                    <div className="mb-1.5 text-[12.5px] font-semibold text-ink">Which office and groups at {r.bank}?</div>
                    <BankDeskPicker v={p.viewOf.get(r.key)!} onDone={() => setPicking(null)} />
                  </div>
                )}
                {isOpen && (
                  <div className="bg-subtle px-4 pb-3 md:pl-12">
                    <BankPeople r={r} stage={p.stage} busy={p.busy} linkedinOn={p.linkedinOn} onPickDesks={() => setPicking(r.key)} onFind={() => p.onFind(r)} onEmails={p.onEmails} onDraft={p.onDraft} onSchedule={p.onSchedule} />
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

/** The bank's button for the step you're on (else its own next step). */
function RowAction({ r, stage, busy, linkedinOn, onFind, onEmails, onDraft, onSchedule }: { r: BoardRow; stage: Stage; busy: string | null; linkedinOn: boolean; onFind: (r: BoardRow) => void; onEmails: (l: Contact[]) => void; onDraft: (l: Contact[]) => void; onSchedule: (l: Contact[]) => void }) {
  const want: Stage = stage === "schedule" && r.drafted.length ? "schedule" : stage === "draft" && r.ready.length ? "draft" : stage === "emails" && r.needEmail.length ? "emails" : stage === "people" && r.missing ? "people" : r.drafted.length ? "schedule" : r.ready.length ? "draft" : r.needEmail.length ? "emails" : r.missing ? "people" : (null as never);
  if (!want) return <span className="text-[12px] text-muted">Enough people</span>;
  if (want === "schedule") return <Button size="sm" disabled={!!busy} onClick={() => onSchedule(r.drafted)}>Schedule {r.drafted.length}</Button>;
  if (want === "draft") return <Button size="sm" disabled={!!busy} onClick={() => onDraft(r.ready)}>Draft {r.ready.length}</Button>;
  if (want === "emails") return <Button size="sm" disabled={!!busy} onClick={() => onEmails(r.needEmail)}>Find {plural(r.needEmail.length, "email")}</Button>;
  if (linkedinOn) return <Button size="sm" disabled={!!busy} onClick={() => onFind(r)}>Search LinkedIn</Button>;
  return (
    <Link href={`/find?banks=${encodeURIComponent(r.bank)}`} className="text-[12.5px] font-medium text-brass-ink hover:underline">
      Find people
    </Link>
  );
}

/** The people a step is about at one bank (owner, 2026-12-16: under JP Morgan → Find emails, only Mitchell Steimle). */
const STEP_PEOPLE: Record<Stage, (r: BoardRow) => Contact[]> = {
  people: (r) => r.found,
  emails: (r) => r.needEmail,
  draft: (r) => [...r.ready, ...r.held],
  schedule: (r) => r.drafted,
};
const STEP_NOUN: Record<Stage, string> = { people: "found, not emailed yet", emails: "without an email address", draft: "ready to draft", schedule: "drafted, not scheduled" };

/** One bank opened: the people at the step you're on, with their draft right there; the rest one click away. */
function BankPeople({ r, stage, busy, linkedinOn, onPickDesks, onFind, onEmails, onDraft, onSchedule }: { r: BoardRow; stage: Stage; busy: string | null; linkedinOn: boolean; onPickDesks: () => void; onFind: () => void; onEmails: (l: Contact[]) => void; onDraft: (l: Contact[]) => void; onSchedule: (l: Contact[]) => void }) {
  const [peek, setPeek] = useState<string | null>(null);
  const [everyone, setEveryone] = useState(false);
  const router = useRouter();
  // Pick exactly who gets emailed (owner, 2026-11-28: "select all + be selective in who I choose").
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [vp, setVp] = useState(false);
  const [sending, setSending] = useState(false);
  // The connection each first email will use; strongest first (lib/plannedConnection.ts).
  const stepList = STEP_PEOPLE[stage](r);
  const list = everyone ? r.found : stepList;
  const plans = useConnectionPlans(list);
  const found = useMemo(() => byConnection(list, (c) => plans.get(c.id)), [list, plans]);
  const pickable = list.filter((c) => emailUsable(c) && !(c.draft?.gmailDraftId && (c.serverSend || c.gmailSchedule)));
  const allOn = pickable.length > 0 && pickable.every((c) => sel.has(c.id));
  const flip = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const emailSelected = async (allowSmall = false) => {
    setSending(true);
    try {
      const { draftAndSchedule } = await import("@/lib/outreachRun");
      const res = await draftAndSchedule([...sel], { allowSenior: vp, allowSmall });
      // 1–4 first emails (they go out 5 at a time): ask, with a way through.
      if (res.small) return void toast.info(res.err[res.err.length - 1], [{ label: "Schedule anyway", onClick: () => void emailSelected(true) }]);
      if (res.needs.length) {
        toast.info("A template needs a fact first (like their school). Opening Drafts.");
        router.push(`/drafts?ids=${[...sel].join(",")}`);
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
  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
        <span>
          Going for: <span className="text-ink-2">{desksText(r.offices.map((o) => ({ office: o.office, team: o.team })))}</span>
          {r.officeChoice === "picked" ? " (your pick)" : ""}
        </span>
        <button type="button" className="font-medium text-brass-ink hover:underline" onClick={onPickDesks}>
          Change office &amp; groups
        </button>
        {r.elsewhere.length > 0 && (
          <span title={r.elsewhere.map((c) => `${c.name} (${c.region || "office unknown"})`).join(", ")}>
            · {plural(r.elsewhere.length, "person", "people")} at other offices, left out
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {r.missing > 0 && (linkedinOn ? <Button size="sm" disabled={!!busy} icon={<Search className="size-3.5" />} onClick={onFind}>Search LinkedIn for {r.missing}</Button> : <Link href={`/find?banks=${encodeURIComponent(r.bank)}`} className="self-center text-[12px] font-medium text-brass-ink hover:underline">Find people at {r.bank} →</Link>)}
        {r.needEmail.length > 0 && <Button size="sm" disabled={!!busy} icon={<AtSign className="size-3.5" />} onClick={() => onEmails(r.needEmail)}>Find {r.needEmail.length} emails</Button>}
        {r.ready.length > 0 && <Button size="sm" disabled={!!busy} icon={<Wand2 className="size-3.5" />} onClick={() => onDraft(r.ready)}>Draft {r.ready.length}</Button>}
        {r.drafted.length > 0 && <Button size="sm" variant="primary" disabled={!!busy} icon={<Send className="size-3.5" />} onClick={() => onSchedule(r.drafted)}>Schedule {r.drafted.length}</Button>}
      </div>
      {list.length ? (
        <div className="divide-y divide-line rounded border border-line bg-panel">
          <div className="flex items-center gap-2 px-3 py-1.5 text-[12px] text-muted">
            <span className="font-medium text-ink-2">{everyone ? `Everyone found here (${r.found.length})` : `${plural(stepList.length, "person", "people")} ${STEP_NOUN[stage]}`}</span>
            {r.found.length > stepList.length && (
              <button type="button" className="ml-auto font-medium text-brass-ink hover:underline" onClick={() => setEveryone((v) => !v)}>
                {everyone ? "Only this step" : `Show all ${r.found.length} found here`}
              </button>
            )}
          </div>
          {pickable.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 bg-subtle px-3 py-1.5 text-[12px]">
              <label className="flex items-center gap-1.5 text-ink-2">
                <Checkbox checked={allOn} onChange={(on) => setSel(on ? new Set(pickable.map((c) => c.id)) : new Set())} label="Select everyone" /> Select all
              </label>
              {r.held.length > 0 && (
                <label className="flex items-center gap-1.5 text-ink-2" title="Your rule is VPs and below unless you share a tie">
                  <Checkbox checked={vp} onChange={setVp} label="Include VP+" /> Include VP+
                </label>
              )}
              <Button size="sm" variant="primary" className="ml-auto" icon={<Send className="size-3.5" />} loading={sending} disabled={!sel.size || !!busy} onClick={() => void emailSelected()}>
                Draft &amp; schedule {sel.size || ""}
              </Button>
            </div>
          )}
          {found.map((c) => {
            const state = !emailUsable(c) ? "Needs email" : c.draft ? (c.draft.gmailDraftId ? "In Gmail" : "Drafted") : r.held.includes(c) ? "VP+: skipped (your rule)" : "Ready to draft";
            return (
              <div key={c.id} className="px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {pickable.includes(c) ? <Checkbox checked={sel.has(c.id)} onChange={() => flip(c.id)} label={`Email ${c.name}`} /> : <span className="w-3.5" />}
                  <><Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold hover:underline">
                    {c.name}
                  </Link><EditContactButton id={c.id} name={c.name} className="ml-0.5 align-middle" /></>
                  <span className="text-[12px] text-muted">{[c.position, c.region, teamOf(c)].filter(Boolean).join(" · ")}</span>
                  {isVpPlus(c.position) && <Badge tone="amber">VP+</Badge>}
                  <EmailGuessNote c={c} compact />
                  <ConnectionChip plan={plans.get(c.id)} className="min-w-0 max-w-[45%]" />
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
        <div className="text-[12px] text-muted">
          {r.found.length ? `Nobody ${STEP_NOUN[stage]} here.` : "Nobody found and not emailed here yet."}
          {r.found.length > 0 && (
            <button type="button" className="ml-2 font-medium text-brass-ink hover:underline" onClick={() => setEveryone(true)}>
              Show the {r.found.length} found here
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The banks the steps leave out because you're already in a process with them, or it closed. */
function LeftOut({ running, closed }: { running: BoardRow[]; closed: BoardRow[] }) {
  const [show, setShow] = useState(false);
  if (!running.length && !closed.length) return null;
  const names = (l: BoardRow[]) => l.map((r) => r.bank).join(", ");
  return (
    <div className="border-t border-line px-4 py-2.5 text-[12.5px] text-muted">
      <span>
        Left out:{" "}
        {running.length > 0 && (
          <span title={names(running)}>
            {plural(running.length, "bank")} you&apos;re interviewing with or have an offer from
          </span>
        )}
        {running.length > 0 && closed.length > 0 && " · "}
        {closed.length > 0 && <span title={names(closed)}>{plural(closed.length, "closed process", "closed processes")}</span>}. The Process tracker decides this.
      </span>
      <button type="button" className="ml-2 font-medium text-brass-ink hover:underline" onClick={() => setShow((v) => !v)}>
        {show ? "Hide" : "Show which"}
      </button>
      {show && (
        <ul className="mt-1.5 space-y-0.5">
          {[...running.map((r) => ({ r, why: "in a process" })), ...closed.map((r) => ({ r, why: "closed" }))].map(({ r, why }) => (
            <li key={r.key}>
              <Link href={`/bank?key=${encodeURIComponent(r.key)}`} className="text-ink-2 hover:underline">
                {r.bank}
              </Link>{" "}
              · {why}
              {r.ready.length + r.drafted.length > 0 ? ` · ${r.ready.length + r.drafted.length} still ready or drafted here` : ""}
            </li>
          ))}
          <li>
            <Link href="/process" className="font-medium text-brass-ink hover:underline">
              Move a bank on the Process tracker
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}

/* ---------------- follow-ups: your template, word for word ---------------- */

function FollowUps({ contacts, banks, templates }: { contacts: Contact[]; banks: ReturnType<typeof useStore.getState>["banks"]; templates: ReturnType<typeof useStore.getState>["templates"] }) {
  const settings = useStore((s) => s.settings);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const rows = useMemo(() => dueFollowUps(contacts, banks, settings.followUp), [contacts, banks, settings.followUp]);
  const toDraft = rows.filter(({ c }) => !off.has(c.id) && pendingFollowUpDraft(c)?.step !== c.followUps + 1);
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
      toast.ok(s.mode === "coverage" ? `Scheduled ${s.n} follow-ups (6–8 days after your last email, random times in your send window).` : s.note ?? `${s.n} added to "To schedule in Gmail" (see Scheduled below).`);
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
          Everything else is on <Link href="/followups" className="text-brass-ink hover:underline">Cold outreach</Link>.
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
