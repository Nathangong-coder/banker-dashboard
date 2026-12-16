"use client";

import { useTaste } from "@/lib/tasteActions";
import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Check, ChevronDown, ChevronRight, Mail, Search, Send, Square, Star, UserSearch, Wand2 } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader } from "@/components/crm";
import { Badge, Button, Card, Checkbox, Empty, Menu, Modal, toast } from "@/components/ui";
import { PersonLinks } from "@/components/PersonLinks";
import { ScheduledList } from "@/components/ScheduledList";
import { bankKey, useStore } from "@/lib/store";
import { boardInputs, boardSection, outreachBoard, starsOf, type BoardRow, type BoardSectionId } from "@/lib/outreachBoard";
import { nextAction, pendingFollowUpDraft } from "@/lib/followups";
import { followUpTemplate } from "@/lib/template";
import { templateCheck } from "@/lib/templateCheck";
import { draftFollowUp } from "@/lib/followUpDraft";
import { draftFirstEmails, draftNotes, scheduleDrafts, seniorBlocked, sendModeOf } from "@/lib/outreachRun";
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
  const tables = useStore((s) => s.tables);
  const targets = useStore((s) => s.targets);
  const coverage = useStore((s) => s.coverage);
  const banks = useStore((s) => s.banks);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const linkedinOn = useExtension((s) => !!s.features.linkedinPeople);
  const extVersion = useExtension((s) => s.version);
  const run = usePeopleRun();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // The people the last Draft step wrote: "Review in Email drafts" opens them already ticked.
  const [lastDrafted, setLastDrafted] = useState<string[]>([]);
  const [batch, setBatch] = useState<Contact[] | null>(null);

  const taste = useTaste();
  const board = useMemo(
    () => outreachBoard(boardInputs({ contacts, tables, targets, coverage, banks, followUp: settings.followUp }), { cap: settings.followUp.livePerBank, taste, stars: starsOf(coverage), held: (c) => seniorBlocked(c, settings) }),
    [contacts, tables, targets, coverage, banks, settings, taste],
  );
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
        toast.info(`${r.needs.length} template${r.needs.length > 1 ? "s need" : " needs"} a fact first (like their school). Opening Email drafts to ask.`);
        router.push(`/drafts?ids=${list.map((c) => c.id).join(",")}`);
        return;
      }
      const notes = draftNotes(r);
      notes.err.forEach((m) => toast.err(m));
      notes.info.forEach((m) => toast.info(m));
      if (notes.ok) toast.ok(`${notes.ok} Check them in Email drafts, or schedule them.`);
      setLastDrafted(r.drafted.map((c) => c.id));
    });
  // Opens the schedule dialog with every name listed (leave anyone out, change any time). It never makes Gmail drafts:
  // people whose draft isn't in Gmail are named and left out (owner, 2026-12-03: "I didn't approve of them getting
  // drafts"; this button used to put the whole board's drafts into Gmail first).
  const schedule = (list: Contact[]) => setBatch(list);

  const firstHooks = !rules.searchHooksAt;

  return (
    <div className="space-y-3">
      <ObjectHeader
        icon={<Send className="size-[18px]" />}
        title="Outreach"
        actions={
          <>
            <Button variant="primary" icon={<Search className="size-4" />} loading={busy === "find"} disabled={!missingRows.length || run.running} onClick={() => (linkedinOn ? findPeople(missingRows) : router.push("/find"))}>
              Find people{linkedinOn ? " on LinkedIn" : ""}
            </Button>
            <Menu
              items={[
                { label: "Search hooks", hint: "What gets typed into LinkedIn", onClick: () => router.push("/settings?tab=email&sub=search") },
                { label: "Find people page", hint: "Google / Apollo search, paste results", onClick: () => router.push("/find") },
                { label: "Email drafts", onClick: () => router.push("/drafts") },
                { label: "Cold outreach", hint: "Follow-ups due, drafted, scheduled", onClick: () => router.push("/followups") },
              ]}
            />
          </>
        }
        meta={
          <>
            {missingRows.length} bank{missingRows.length === 1 ? "" : "s"} missing people · {missing} to find · {ready.length} ready to draft · {drafted.length} drafted, not scheduled ·{" "}
            {sendModeOf(settings) === "coverage" ? "Coverage sends them" : "you schedule them in Gmail"}
          </>
        }
      />

      {firstHooks && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber/30 bg-amber-soft px-3 py-2 text-[13px] text-ink-2">
          <Star className="size-4 text-amber" />
          Pick and rank your search hooks first: they decide who “Find people” looks for at each bank.
          <Link href="/settings?tab=email&sub=search" className="font-medium text-brass-ink hover:underline">
            Set them →
          </Link>
        </div>
      )}
      {!linkedinOn && extVersion && <div className="text-[12px] text-muted">To search LinkedIn from here, turn on “LinkedIn people search” in the Coverage extension&apos;s Options (test build), then reload this tab.</div>}
      {run.text && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[13px]">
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
              Open the {run.added.length} new people in Email drafts →
            </Link>
          )}
        </div>
      )}

      <Steps
        busy={busy}
        missing={missing}
        banksMissing={missingRows.length}
        needEmail={needEmail.length}
        ready={ready.length}
        drafted={drafted.length}
        lastDrafted={lastDrafted}
        linkedinOn={linkedinOn}
        findEmailsAfter={run.findEmails}
        onFindEmailsAfter={(v) => run.set({ findEmails: v })}
        onFind={() => (linkedinOn ? findPeople(missingRows) : router.push("/find"))}
        onEmails={() => findEmails(needEmail)}
        onDraft={() => draft(ready)}
        onSchedule={() => schedule(drafted)}
        onProfiles={() => step("profiles", async () => toast.ok(`Reading ${await readProfilesFor(ready.map((c) => c.id))} profiles in a background tab.`))}
        profilesMissing={linkedinOn ? ready.filter((c) => !c.profile?.text && c.linkedin).length : 0}
      />

      <BankTable board={board} open={open} setOpen={setOpen} busy={busy} linkedinOn={linkedinOn} onFind={(r) => findPeople([r])} onEmails={findEmails} onDraft={draft} onSchedule={schedule} />

      <FollowUps contacts={contacts} banks={banks} templates={templates} />

      <ScheduledList />

      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} />}
      </Modal>
    </div>
  );
}

/* ---------------- the four steps ---------------- */

function Steps(p: {
  busy: string | null;
  missing: number;
  banksMissing: number;
  needEmail: number;
  ready: number;
  drafted: number;
  lastDrafted: string[];
  linkedinOn: boolean;
  findEmailsAfter: boolean;
  onFindEmailsAfter: (v: boolean) => void;
  onFind: () => void;
  onEmails: () => void;
  onDraft: () => void;
  onSchedule: () => void;
  onProfiles: () => void;
  profilesMissing: number;
}) {
  const cells = [
    {
      n: 1,
      title: "Find people",
      line: p.missing ? `${p.missing} missing at ${p.banksMissing} bank${p.banksMissing === 1 ? "" : "s"}` : "Every office has enough people",
      action: (
        <>
          <Button size="sm" loading={p.busy === "find"} disabled={!p.missing} onClick={p.onFind}>
            {p.linkedinOn ? "Search LinkedIn" : "Find people"}
          </Button>
          {p.linkedinOn && (
            <label className="flex items-center gap-1.5 text-[12px] text-muted">
              <Checkbox checked={p.findEmailsAfter} onChange={p.onFindEmailsAfter} label="Then find their emails" /> then find emails
            </label>
          )}
        </>
      ),
    },
    {
      n: 2,
      title: "Find emails",
      line: p.needEmail ? `${p.needEmail} without a verified email` : "Everyone found has one",
      action: (
        <Button size="sm" loading={p.busy === "emails"} disabled={!p.needEmail} onClick={p.onEmails}>
          Find {p.needEmail || ""} emails
        </Button>
      ),
    },
    {
      n: 3,
      title: "Draft",
      line: p.ready ? `${p.ready} ready to write` : p.lastDrafted.length ? `${p.lastDrafted.length} just drafted` : "Nobody ready yet",
      action: (
        <>
          <Button size="sm" loading={p.busy === "draft"} disabled={!p.ready} onClick={p.onDraft}>
            Draft {p.ready || ""} emails
          </Button>
          {p.profilesMissing > 0 && (
            <Button size="sm" variant="ghost" icon={<UserSearch className="size-3.5" />} loading={p.busy === "profiles"} onClick={p.onProfiles} title="Read their LinkedIn profiles first, so the AI can write 'your path from X to Y'">
              Read {p.profilesMissing} profiles first
            </Button>
          )}
          {p.lastDrafted.length > 0 && (
            <Link href={`/drafts?ids=${p.lastDrafted.join(",")}`} className="text-[12px] font-medium text-brass-ink hover:underline">
              Review in Email drafts →
            </Link>
          )}
        </>
      ),
    },
    {
      n: 4,
      title: "Schedule",
      line: p.drafted ? `${p.drafted} drafted, not scheduled` : "Nothing waiting",
      action: (
        <Button size="sm" variant={p.drafted ? "primary" : "secondary"} loading={p.busy === "schedule"} disabled={!p.drafted} onClick={p.onSchedule}>
          Schedule {p.drafted || ""}
        </Button>
      ),
    },
  ];
  return (
    <Card data-tour="outreach-steps" className="grid grid-cols-[minmax(0,1fr)] divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
      {cells.map((c) => (
        <div key={c.n} className="flex flex-col gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="num grid size-5 place-items-center rounded-full bg-brass-soft text-[11px] font-semibold text-brass-ink">{c.n}</span>
            <span className="text-[14px] font-semibold">{c.title}</span>
          </div>
          <div className="text-[12px] text-muted">{c.line}</div>
          <div className="mt-auto flex flex-wrap items-center gap-2">{c.action}</div>
        </div>
      ))}
    </Card>
  );
}

/* ---------------- banks missing people ---------------- */

function BankTable(p: {
  board: BoardRow[];
  open: string | null;
  setOpen: (k: string | null) => void;
  busy: string | null;
  linkedinOn: boolean;
  onFind: (r: BoardRow) => void;
  onEmails: (list: Contact[]) => void;
  onDraft: (list: Contact[]) => void;
  onSchedule: (list: Contact[]) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const rows = showFull ? p.board : p.board.filter((r) => r.missing > 0 || r.found.length);
  // Sections by what each bank needs next (owner, 2026-12-15): send → find emails → find people → enough people.
  const groups = BOARD_SECTIONS.map((s) => ({ ...s, rows: rows.filter((r) => boardSection(r) === s.id) })).filter((g) => g.rows.length);
  if (!p.board.length)
    return (
      <Card>
        <Empty icon={<Mail className="size-5" />} title="No banks yet">
          Import your spreadsheet or add banks on Bank coverage → Settings.
        </Empty>
      </Card>
    );
  return (
    <Card data-tour="outreach-board">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h3 className="text-[14px] font-semibold">Banks</h3>
        <label className="flex items-center gap-1.5 text-[12px] text-muted">
          <Checkbox checked={showFull} onChange={setShowFull} label="Show full banks too" /> Show banks with enough people
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="bg-subtle text-[12px] text-muted">
            <tr className="text-left">
              <th className="w-8 px-2 py-2" />
              <th className="px-2 py-2 font-semibold">Bank</th>
              <th className="px-2 py-2 font-semibold">Offices (emailed + found / cap)</th>
              <th className="px-2 py-2 text-right font-semibold" title="People still to find so every office has its cap emailed">To find</th>
              <th className="px-2 py-2 font-semibold">Found, not emailed</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          {groups.map((g) => (
          <tbody key={g.id} className="divide-y divide-line border-t border-line">
            <tr className="bg-panel">
              <td colSpan={6} className="px-4 pt-3 pb-1.5">
                <span className="text-[13px] font-semibold text-ink">{g.title}</span>
                <span className="num ml-2 text-[12px] text-muted">
                  {g.rows.length} {g.rows.length === 1 ? "bank" : "banks"} · {g.hint}
                </span>
              </td>
            </tr>
            {g.rows.map((r) => {
              const isOpen = p.open === r.key;
              return (
                <Fragment key={r.key}>
                  <tr className={cn("cursor-pointer hover:bg-subtle", isOpen && "bg-subtle")} onClick={() => p.setOpen(isOpen ? null : r.key)}>
                    <td className="px-2 py-2 text-muted">{isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</td>
                    <td className="px-2 py-2">
                      <Link href={`/bank?key=${encodeURIComponent(r.key)}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:underline">
                        {r.bank}
                      </Link>
                      <div className="text-[12px] text-muted">
                        {r.tier ?? "Bank"}
                        {r.starred ? " · starred" : ""}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {r.offices.map((o) => (
                          <span key={o.office} className={cn("num whitespace-nowrap", o.missing ? "text-ink" : "text-muted")} title={o.full ? "Someone's live or referred you here" : `${o.awaiting} emailed, ${o.found} found`}>
                            {o.office} {o.team}: {o.full ? "full" : `${o.awaiting + o.found}/${o.awaiting + o.found + o.missing}`}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <span className="num font-semibold">{r.missing || <span className="font-normal text-muted">—</span>}</span>
                    </td>
                    <td className="px-2 py-2 text-[12px] text-ink-2">
                      {[r.needEmail.length && `${r.needEmail.length} need email`, r.ready.length && `${r.ready.length} ready`, r.drafted.length && `${r.drafted.length} drafted`, r.held.length && `${r.held.length} VP+ held`].filter(Boolean).join(" · ") || <span className="text-muted">—</span>}
                    </td>
                    <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <RowAction r={r} busy={p.busy} linkedinOn={p.linkedinOn} onFind={p.onFind} onEmails={p.onEmails} onDraft={p.onDraft} onSchedule={p.onSchedule} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={6} className="bg-subtle px-4 pt-1 pb-3">
                        <BankPeople r={r} busy={p.busy} linkedinOn={p.linkedinOn} onFind={() => p.onFind(r)} onEmails={p.onEmails} onDraft={p.onDraft} onSchedule={p.onSchedule} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          ))}
        </table>
      </div>
    </Card>
  );
}

const BOARD_SECTIONS: { id: BoardSectionId; title: string; hint: string }[] = [
  { id: "ready", title: "Ready to email", hint: "people with a checked email, or drafts to schedule" },
  { id: "emails", title: "Need email addresses", hint: "people found, no checked email yet" },
  { id: "people", title: "Need people", hint: "room on a desk and nobody found to email" },
  { id: "full", title: "Enough people", hint: "every office has its cap emailed or someone live" },
];

/** The one next thing for this bank, as a button. */
function RowAction({ r, busy, linkedinOn, onFind, onEmails, onDraft, onSchedule }: { r: BoardRow; busy: string | null; linkedinOn: boolean; onFind: (r: BoardRow) => void; onEmails: (l: Contact[]) => void; onDraft: (l: Contact[]) => void; onSchedule: (l: Contact[]) => void }) {
  if (r.drafted.length) return <Button size="sm" disabled={!!busy} onClick={() => onSchedule(r.drafted)}>Schedule {r.drafted.length}</Button>;
  if (r.ready.length) return <Button size="sm" disabled={!!busy} onClick={() => onDraft(r.ready)}>Draft {r.ready.length}</Button>;
  if (r.needEmail.length) return <Button size="sm" disabled={!!busy} onClick={() => onEmails(r.needEmail)}>Find {r.needEmail.length} emails</Button>;
  if (r.missing && linkedinOn) return <Button size="sm" disabled={!!busy} onClick={() => onFind(r)}>Search LinkedIn</Button>;
  if (r.missing)
    return (
      <Link href={`/find?banks=${encodeURIComponent(r.bank)}`} className="text-[12px] font-medium text-brass-ink hover:underline">
        Find people →
      </Link>
    );
  return null;
}

/** One bank opened: everyone found and not emailed, with their draft right there. */
function BankPeople({ r, busy, linkedinOn, onFind, onEmails, onDraft, onSchedule }: { r: BoardRow; busy: string | null; linkedinOn: boolean; onFind: () => void; onEmails: (l: Contact[]) => void; onDraft: (l: Contact[]) => void; onSchedule: (l: Contact[]) => void }) {
  const [peek, setPeek] = useState<string | null>(null);
  const router = useRouter();
  // Pick exactly who gets emailed (owner, 2026-11-28: "select all + be selective in who I choose").
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [vp, setVp] = useState(false);
  const [sending, setSending] = useState(false);
  // The connection each first email will use; strongest first (lib/plannedConnection.ts).
  const plans = useConnectionPlans(r.found);
  const found = useMemo(() => byConnection(r.found, (c) => plans.get(c.id)), [r.found, plans]);
  const pickable = r.found.filter((c) => emailUsable(c) && !(c.draft?.gmailDraftId && (c.serverSend || c.gmailSchedule)));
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
        toast.info("A template needs a fact first (like their school). Opening Email drafts.");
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
      <div className="flex flex-wrap gap-2">
        {r.missing > 0 && (linkedinOn ? <Button size="sm" disabled={!!busy} icon={<Search className="size-3.5" />} onClick={onFind}>Search LinkedIn for {r.missing}</Button> : <Link href={`/find?banks=${encodeURIComponent(r.bank)}`} className="self-center text-[12px] font-medium text-brass-ink hover:underline">Find people at {r.bank} →</Link>)}
        {r.needEmail.length > 0 && <Button size="sm" disabled={!!busy} icon={<AtSign className="size-3.5" />} onClick={() => onEmails(r.needEmail)}>Find {r.needEmail.length} emails</Button>}
        {r.ready.length > 0 && <Button size="sm" disabled={!!busy} icon={<Wand2 className="size-3.5" />} onClick={() => onDraft(r.ready)}>Draft {r.ready.length}</Button>}
        {r.drafted.length > 0 && <Button size="sm" variant="primary" disabled={!!busy} icon={<Send className="size-3.5" />} onClick={() => onSchedule(r.drafted)}>Schedule {r.drafted.length}</Button>}
      </div>
      {r.found.length ? (
        <div className="divide-y divide-line rounded border border-line bg-panel">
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
                      Edit in Email drafts →
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-[12px] text-muted">Nobody found and not emailed here yet.</div>
      )}
    </div>
  );
}

/* ---------------- follow-ups: your template, word for word ---------------- */

function FollowUps({ contacts, banks, templates }: { contacts: Contact[]; banks: ReturnType<typeof useStore.getState>["banks"]; templates: ReturnType<typeof useStore.getState>["templates"] }) {
  const settings = useStore((s) => s.settings);
  const [busy, setBusy] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const rows = useMemo(
    () =>
      contacts
        .map((c) => ({ c, a: nextAction(c, settings.followUp, banks[bankKey(c.bank, c.region)]) }))
        .filter(({ c, a }) => a.kind === "follow_up" && a.isDue && !a.unknownDate && !!c.email && !c.serverSend && c.gmailSchedule?.state !== "waiting" && c.gmailSchedule?.state !== "scheduled")
        .sort((x, y) => (x.a.due?.getTime() ?? 0) - (y.a.due?.getTime() ?? 0)),
    [contacts, banks, settings.followUp],
  );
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
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h3 className="text-[14px] font-semibold">Follow-ups due</h3>
          <p className="text-[12px] text-muted">Your follow-up template with only their name and details filled in. No AI touches these.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" loading={busy === "draft"} disabled={!toDraft.length || !!busy} onClick={() => void draftAll()}>
            Draft {toDraft.length || ""} in Gmail
          </Button>
          <Button size="sm" variant="primary" loading={busy === "schedule"} disabled={!toSchedule.length || !!busy} onClick={() => void scheduleAll()}>
            Schedule {toSchedule.length || ""}
          </Button>
        </div>
      </div>
      {rows.length ? (
        <div className="divide-y divide-line">
          {rows.map(({ c, a }) => {
            const fu = pendingFollowUpDraft(c);
            const mine = fu?.step === c.followUps + 1 ? fu : undefined;
            const t = followUpTemplate(c, templates);
            const check = mine?.body && t ? templateCheck(t.body, mine.body, c, settings) : null;
            return (
              <div key={c.id} className="px-4 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Checkbox checked={!off.has(c.id)} onChange={(v) => setOff((x) => { const n = new Set(x); if (v) n.delete(c.id); else n.add(c.id); return n; })} label={`Include ${c.name}`} />
                  <><Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold hover:underline">
                    {c.name}
                  </Link><EditContactButton id={c.id} name={c.name} className="ml-0.5 align-middle" /></>
                  <span className="text-[12px] text-muted">
                    {c.bank} · follow-up #{c.followUps + 1} · due {a.due ? fmtDate(a.due.toISOString()) : "now"}
                  </span>
                  <span className="ml-auto flex items-center gap-2 text-[12px]">
                    {check ? (
                      check.exact ? (
                        <span className="inline-flex items-center gap-1 text-green"><Check className="size-3.5" /> Word for word</span>
                      ) : (
                        <span className="text-amber">Edited</span>
                      )
                    ) : mine ? (
                      <span className="text-muted">In Gmail</span>
                    ) : (
                      <span className="text-muted">Not drafted</span>
                    )}
                    {(mine?.body || t) && (
                      <button type="button" onClick={() => setPeek(peek === c.id ? null : c.id)} className="font-medium text-brass-ink hover:underline">
                        {peek === c.id ? "Hide" : "Check"}
                      </button>
                    )}
                  </span>
                  <PersonLinks c={c} />
                </div>
                {peek === c.id && t && <FollowUpCheck c={c} templateBody={t.body} drafted={mine?.body} />}
              </div>
            );
          })}
        </div>
      ) : (
        <Empty icon={<Check className="size-5" />} title="No follow-ups due">
          Everything else is on <Link href="/followups" className="text-brass-ink hover:underline">Cold outreach</Link>.
        </Empty>
      )}
    </Card>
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
