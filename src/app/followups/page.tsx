"use client";

import { draftFollowUp } from "@/lib/followUpDraft";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/Link";
import { CalendarClock, Check, ChevronDown, Clock, MailPlus, MessageSquare, RefreshCw, Send, Trash2, UserPlus, UserX, X } from "lucide-react";
import { bankKey, useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { isVpPlus } from "@/lib/seniority";
import { followUpKey, nextAction, stageDays, pendingFollowUpDraft, sendLabel, type NextAction } from "@/lib/followups";
import { dismissNudge } from "@/lib/nudgeActions";
import { nextSendSlot, windowLabel, windowOf } from "@/lib/sendWindow";
import { connectGmail, deleteDraft, gmailConnected } from "@/lib/gmail";
import { describeSync, syncAllWithGmail } from "@/lib/gmailSync";
import { type Contact } from "@/lib/types";
import { addDays, cn, dateFormat, fmtDate, relDays } from "@/lib/util";
import { Badge, Button, Card, Empty, Menu, Modal, Progress, Segmented, toast } from "@/components/ui";
import { PersonLinks } from "@/components/PersonLinks";
import { scheduledRows } from "@/lib/scheduledRows";
import { handoffItems } from "@/lib/handoff";
import { gmailSearchUrl } from "@/lib/gmailLinks";

/** "Tue 11/24, 9:07 AM" (your time). */
const whenLabel = dateFormat("en-US", { weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
import { ObjectHeader } from "@/components/crm";
import { IceCube } from "@/components/AppNav";
import { TemplateFollowUps } from "@/components/TemplateFollowUps";
import { ContactModal } from "@/components/ContactModal";
import { googleClientId } from "@/lib/keys";
import { FOLLOW_UP_SPREAD } from "@/lib/sendWindow";
import { cancelSend, earlySends, fixEarlySends, gmailScheduledOverlap, lateSends, moveLateSends, queueSends, syncServer } from "@/lib/serverSync";
import { SeniorGmailCheck } from "@/components/SeniorGmailCheck";
import { replacementLists, ReplacementsTable } from "@/components/Replacements";
import { OffSheetTable } from "@/components/OffSheet";
import { DuplicatesNotice, OffSheetNotice } from "@/components/TrackerHygiene";
import { ScheduledRow } from "@/components/ScheduledRow";
import { BatchSchedule, canSchedule } from "@/components/BatchSchedule";
import { gmailDrafts, gmailNotes, redraftEmails } from "@/lib/outreachRun";
import { Cell, ListTable, NameCell, Notice, Row, RowActions, RowCheckbox } from "@/components/FollowupsUi";
import { OpenBadge } from "@/components/OpenBadge";
import { ColdOverview } from "@/components/ColdOverview";
import { FollowupCalendar } from "@/components/FollowupCalendar";
import { HandoffPanel } from "@/components/HandoffPanel";
import { removeFromHandoff } from "@/lib/handoffActions";


export default function FollowupsPage() {
  const router = useRouter();
  // Reminders moved to its own page (owner, 2026-11-23); old links and Google's return (?server=…) land there.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("tab") === "reminders" || q.get("server")) {
      q.delete("tab");
      router.replace(`/reminders${q.size ? `?${q}` : ""}`);
    }
  }, [router]);
  const toReminders = () => router.push("/reminders");
  // Which list + bank the queue opens on (the overview's counts, or ?view= / ?bank= links). `n` remounts it.
  const [queue, setQueue] = useState<{ view: View; bank?: string; n: number }>(() => {
    const q = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
    const v = q?.get("view");
    return { view: v === "drafted" || v === "scheduled" ? v : "due", bank: q?.get("bank") ?? undefined, n: 0 };
  });
  const [open, setOpen] = useState<Contact | null>(null);
  const [sync, setSync] = useState<{ done: number; total: number } | null>(null);
  const s = useStore();

  const runSync = async () => {
    setSync({ done: 0, total: 1 });
    try {
      await connectGmail(googleClientId(s.settings));
      const r = await syncAllWithGmail({ interactive: true, onProgress: (done, total) => setSync({ done, total }) });
      toast.ok(describeSync(r));
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setSync(null);
    }
  };

  return (
    <>
      <ObjectHeader
        icon={<IceCube className="size-5" />}
        title="Follow-ups due"
        sub="Every follow-up to people who haven't replied: history, calendar, and who's waiting on a reply."
        actions={
          <>
            <SendModeMenu onAuto={toReminders} />
            {sync ? (
              <div className="w-56">
                <Progress value={sync.done} max={sync.total} label={`${sync.done}/${sync.total} checked`} />
              </div>
            ) : (
              <Button icon={<RefreshCw className="size-3.5" />} onClick={runSync} title="Reads Sent mail and your inbox to fill in dates and replies">
                Sync with Gmail
              </Button>
            )}
          </>
        }
      />

      {/* One page (owner, 2026-12-15): firms by where they stand, then what to send, then the calendar (folded). */}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
        <ColdOverview
          onDue={(bank) => {
            setQueue({ view: "due", bank, n: queue.n + 1 });
            requestAnimationFrame(() => document.getElementById("queue")?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }}
        />
        <div id="queue" className="scroll-mt-28">
          <DueList key={queue.n} initialView={queue.view} bank={queue.bank} onClearBank={() => setQueue({ view: queue.view, n: queue.n + 1 })} onOpen={setOpen} onSync={runSync} syncing={!!sync} />
        </div>
        {/* Your template, word for word, in two clicks (owner, 2026-11-27); was Outreach home's second tab until 2026-12-19. */}
        <details className="group rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[14px] font-semibold text-ink hover:bg-subtle">
            <ChevronDown className="size-4 -rotate-90 text-muted transition-transform group-open:rotate-0" aria-hidden="true" />
            Send them word for word
            <span className="text-[12px] font-normal text-muted">Your follow-up template exactly as written, no AI</span>
          </summary>
          <div className="border-t border-line">
            <TemplateFollowUps />
          </div>
        </details>
        <details className="group rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[14px] font-semibold text-ink hover:bg-subtle">
            <ChevronDown className="size-4 -rotate-90 text-muted transition-transform group-open:rotate-0" aria-hidden="true" />
            Calendar of your emails
            <span className="text-[12px] font-normal text-muted">Each day: who you emailed and who wrote back</span>
          </summary>
          <div className="border-t border-line">
            <FollowupCalendar contacts={s.contacts} mode="cold" />
          </div>
        </details>
      </div>

      <ContactModal contact={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * Who sends the drafts made here: Coverage (the server, at each person's slot) or you, with Gmail's Schedule send.
 * Gmail's API has no Schedule send, so the Gmail option means: drafts land in Gmail and you schedule each one there.
 * Same setting as Settings → Email → Sending (`SendModeSwitch`), shown here as a header menu.
 */
function SendModeMenu({ onAuto }: { onAuto: () => void }) {
  const connected = useStore((s) => !!s.settings.server?.email);
  const mode = useStore((s) => s.settings.sendMode);
  const setSettings = useStore((s) => s.setSettings);
  const current = connected && mode === "coverage" ? "coverage" : "gmail";
  const pick = (m: "coverage" | "gmail") => {
    if (m === "coverage" && !connected) return onAuto();
    setSettings((x) => ({ ...x, sendMode: m }));
  };
  const mark = (m: "coverage" | "gmail") => (current === m ? <Check className="text-brass-ink" /> : <span className="block size-4" />);
  return (
    <Menu
      label="How drafts go out"
      trigger={(toggle, open) => (
        <Button variant="ghost" onClick={toggle} aria-expanded={open} aria-haspopup="menu" icon={<Send className="size-3.5" />} title="How drafts go out">
          {current === "coverage" ? "Coverage sends" : "I schedule in Gmail"}
          <ChevronDown className="size-3.5 text-muted" />
        </Button>
      )}
      items={[
        {
          label: "Coverage sends them",
          hint: connected
            ? "Sent from your Gmail at each person's slot, even with the dashboard closed. They wait in Gmail Drafts until then."
            : "Needs a one-time Google sign-in (opens Reminders).",
          icon: mark("coverage"),
          onClick: () => pick("coverage"),
        },
        {
          label: "Gmail Schedule send (I click)",
          hint: "Drafts land in Gmail; open each one and pick the time shown here. Google doesn't let apps create Schedule-send emails, so that click is yours.",
          icon: mark("gmail"),
          onClick: () => pick("gmail"),
        },
      ]}
    />
  );
}

/* ------------------------------------------------------------------ */

function useActions() {
  const s = useStore();
  const now = () => new Date().toISOString();

  const followUpDraft = async (c: Contact) => {
    try {
      if (await draftFollowUp(c, { mailtoFallback: true }))
        toast.ok(`Follow-up draft for ${c.name} is in Gmail${c.threadId ? " (same thread)" : ""}. Schedule it for ${nextSendSlot(c, windowOf(s.settings)).label}.`);
    } catch (e) {
      toast.err((e as Error).message);
    }
  };

  return {
    followUpDraft,
    draftFollowUp,
    markFollowed: (c: Contact) => s.setStatus([c.id], "followed_up", `Follow-up #${c.followUps + 1} sent`),
    markSent: (c: Contact) => s.setStatus([c.id], "sent"),
    replied: (c: Contact) => s.setStatus([c.id], "replied"),
    moveOn: (c: Contact) => s.setStatus([c.id], "ignored", "Moved on"),
    snooze: (c: Contact, days: number) =>
      s.updateContact(c.id, { snoozeUntil: addDays(new Date(), days).toISOString() }, { at: now(), type: "note", note: `Snoozed ${days}d` }),
  };
}

/** Rows a list draws at first. */
const ROWS = 50;

/** The lists inside the Queue card. */
type View = "due" | "drafted" | "scheduled";
/** Side lists opened from their one-line notices (not tabs: owner, 2026-11-23 "a lot of sections that don't make sense"). */
type Side = "offsheet" | "replace" | null;

function DueList({ onOpen, onSync, syncing, initialView = "due", bank, onClearBank }: { onOpen: (c: Contact) => void; onSync: () => void; syncing: boolean; initialView?: View; bank?: string; onClearBank?: () => void }) {
  const { contacts: everyone, banks, settings } = useStore();
  // From the overview's counts: just that bank (canonBank key).
  const contacts = useMemo(() => (bank ? everyone.filter((c) => canonBank(c.bank || "Unknown") === bank) : everyone), [everyone, bank]);
  const act = useActions();
  const [busy, setBusy] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  // Ticked rows: bulk actions use only these (nothing ticked in a list = the whole list).
  const [sel, setSel] = useState<Set<string>>(new Set());
  // The batch schedule dialog (pick a day and/or time for many at once).
  const [batch, setBatch] = useState<Contact[] | null>(null);
  const toggle = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setAll = (ids: string[], on: boolean) => setSel((x) => { const n = new Set(x); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; });
  const { behind, ready, drafted, due, upcoming, scheduled, unknown, kindOf } = useMemo(() => {
    const all = contacts
      .map((c) => ({ c, a: nextAction(c, settings.followUp, banks[bankKey(c.bank, c.region)]) }))
      .filter(({ a }) => ["follow_up", "move_on", "send", "scheduled"].includes(a.kind));
    const kindOf = new Map(all.map(({ c, a }) => [c.id, a.kind]));
    const sorted = all.sort((x, y) => (x.a.due?.getTime() ?? 0) - (y.a.due?.getTime() ?? 0));
    const dated = sorted.filter((x) => !x.a.unknownDate && x.a.kind !== "scheduled");
    const due = dated.filter((x) => x.a.isDue);
    return {
      due,
      // Late ones included, oldest first (owner, 2026-12-04: "not all the people I need to follow up with are on the list").
      behind: due.filter((x) => x.a.kind !== "send"),
      // Oldest draft first.
      drafted: due.filter((x) => x.a.kind === "send").sort((x, y) => (x.c.draft?.createdAt ?? "").localeCompare(y.c.draft?.createdAt ?? "")),
      // Day 5 / 6 since your last email (owner, 2026-12-15): ready to draft ahead, listed with the due ones' tools.
      ready: dated.filter((x) => !x.a.isDue && x.a.kind === "follow_up" && x.a.stage),
      upcoming: dated.filter((x) => !x.a.isDue && !x.a.stage).slice(0, 15),
      scheduled: sorted.filter((x) => x.a.kind === "scheduled"),
      unknown: sorted.filter((x) => x.a.unknownDate).length,
      kindOf,
    };
  }, [contacts, banks, settings.followUp]);

  // Follow-ups that still need a Gmail draft (move-on rows have nothing to send).
  const picked = <T extends { c: Contact }>(list: T[]) => (list.some(({ c }) => sel.has(c.id)) ? list.filter(({ c }) => sel.has(c.id)) : list);
  // Ticked rows from Due and Ready to draft; nothing ticked = everyone due (never the early ones by themselves).
  const behindPick = [...behind, ...ready].some(({ c }) => sel.has(c.id)) ? [...behind, ...ready].filter(({ c }) => sel.has(c.id)) : behind;
  const behindSelected = [...behind, ...ready].some(({ c }) => sel.has(c.id));
  const toDraft = behindPick.filter(({ c, a }) => a.kind === "follow_up" && c.email && !pendingFollowUpDraft(c));
  const draftAll = async (only?: Contact[]) => {
    const list = only ? only.map((c) => ({ c })) : toDraft;
    setBulk({ done: 0, total: list.length });
    let made = 0;
    const failed: string[] = [];
    for (const { c } of list) {
      try {
        await draftFollowUp(c, { mailtoFallback: false });
        made++;
      } catch (e) {
        const msg = (e as Error).message;
        failed.push(`${c.name}: ${msg}`);
        // No template / Gmail / expired session: the rest would fail the same way.
        if (/template|connect gmail|session expired/i.test(msg)) break;
      }
      setBulk((b) => b && { ...b, done: b.done + 1 });
    }
    setBulk(null);
    if (made) {
      // Drafts only (owner, 2026-12-16: "Draft only" used to also list them on "To schedule in Gmail" at times it
      // picked, with no time picker and no extension run, so a batch of 10 sat "waiting"). Scheduling is one click
      // away: the same dialog as every other batch.
      const ids = new Set(list.map(({ c }) => c.id));
      setAll([...ids], false);
      toast.ok(`${made} follow-up draft${made > 1 ? "s" : ""} in Gmail, each in its original thread. Not scheduled yet.`, [
        { label: "Pick times…", onClick: () => setBatch(useStore.getState().contacts.filter((c) => ids.has(c.id))) },
      ]);
    }
    if (failed.length) toast.err(`Not drafted: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? ` (+${failed.length - 3} more)` : ""}`);
  };
  const { draftFollowUp } = act;

  // Automatic sending (the server sends queued Gmail drafts at each person's slot; lib/serverSync.ts).
  const auto = !!settings.server?.email && settings.sendMode === "coverage";
  const toSchedule = behindPick.filter(({ c, a }) => a.kind === "follow_up" && c.email);
  const draftAndSchedule = async (only?: { c: Contact }[], pick?: boolean) => {
    const list = only ?? toSchedule;
    const need = list.filter(({ c }) => !pendingFollowUpDraft(c));
    setBulk({ done: 0, total: need.length });
    const failed: string[] = [];
    for (const { c } of need) {
      try {
        await draftFollowUp(c, { mailtoFallback: false });
      } catch (e) {
        failed.push(`${c.name}: ${(e as Error).message}`);
        if (/template|connect gmail|session expired/i.test((e as Error).message)) break;
      }
      setBulk((b) => b && { ...b, done: b.done + 1 });
    }
    if (pick) {
      setBulk(null);
      if (failed.length) toast.err(`Not drafted: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? ` (+${failed.length - 3} more)` : ""}`);
      const ids = new Set(list.map(({ c }) => c.id));
      setBatch(useStore.getState().contacts.filter((c) => ids.has(c.id)));
      return;
    }
    try {
      // Re-read: drafting just recorded each followUpDraft.
      const ids = new Set(list.map(({ c }) => c.id));
      const why = new Map<string, string>();
      const overlap: string[] = [];
      const n = await queueSends(useStore.getState().contacts.filter((c) => ids.has(c.id)), why, overlap);
      if (n) await import("@/lib/batchRun").then((b) => b.batchAfterScheduling(useStore.getState().contacts.filter((c) => ids.has(c.id) && c.serverSend).map((c) => c.id))).catch(() => null);
      if (overlap.length) toast.info(`Left out, already scheduled in Gmail: ${overlap.slice(0, 5).join(", ")}${overlap.length > 5 ? "…" : ""}.`);
      if (n) toast.ok(`${n} follow-up${n > 1 ? "s" : ""} drafted and scheduled. Each goes out ${windowLabel(windowOf(settings))}, even with the dashboard closed.`);
      if (why.size) toast.info(movedNote(why));
      const held = list.length - n - overlap.length;
      if (held > 0) toast.info(`${held} not scheduled: VP or above (your rule), or no Gmail draft yet. They're still in the list.`);
    } catch (e) {
      failed.push((e as Error).message);
    }
    setBulk(null);
    if (failed.length) toast.err(`Not scheduled: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? ` (+${failed.length - 3} more)` : ""}`);
  };
  const draftedSelected = drafted.some(({ c }) => sel.has(c.id));
  const schedulable = picked(drafted).filter(({ c }) => canSchedule(c));
  // Queued in Coverage or waiting on the Gmail list: their times can still be changed here.
  const retimable = contacts.filter((c) => c.serverSend || c.gmailSchedule?.state === "waiting" || c.gmailSchedule?.state === "failed");
  /** The extension schedules the waiting drafts in Gmail (lib/gmailScheduleRun.ts). */
  const scheduleInGmail = async () => {
    setBusy("handoff");
    try {
      const { runGmailSchedule } = await import("@/lib/gmailScheduleRun");
      toast.ok(await runGmailSchedule());
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const selected = contacts.filter((c) => sel.has(c.id));
  const store = useStore.getState;
  const noteNow = () => new Date().toISOString();

  /** Write these emails again from your template, in place (outreachRun.ts#redraftEmails). */
  const redraft = async (list: Contact[]) => {
    if (!list.length) return;
    setBulk({ done: 0, total: list.length });
    try {
      const r = await redraftEmails(
        list.map((c) => c.id),
        { onProgress: (done, total) => setBulk({ done, total }) },
      );
      if (r.needs.length) toast.err(`${r.needs.length} first email${r.needs.length > 1 ? "s need" : " needs"} a fact first (${r.needs.slice(0, 3).map((n) => `${n.c.name}: ${n.missing.join(", ")}`).join("; ")}). Fill it in on Drafts.`);
      for (const t of r.ok) toast.ok(t);
      for (const t of r.info) toast.info(t);
      if (r.err.length) toast.err(`${r.err.slice(0, 3).join("; ")}${r.err.length > 3 ? ` (+${r.err.length - 3} more)` : ""}`);
    } catch (e) {
      toast.err((e as Error).message);
    }
    setBulk(null);
  };
  /** First-email drafts written here but not in Gmail yet. */
  const putInGmail = async (list: Contact[]) => {
    setBusy("gmail");
    try {
      const g = gmailNotes(await gmailDrafts(list.map((c) => c.id)));
      if (g.ok) toast.ok(g.ok);
      if (g.err.length) toast.err(g.err.join(" "));
    } catch (e) {
      toast.err((e as Error).message);
    }
    setBusy(null);
  };
  /** Draft (if needed) then pick the day / time for these follow-ups. */
  const draftThenPick = (list: Contact[]) => draftAndSchedule(list.map((c) => ({ c })), true);
  const markSentMany = (list: Contact[]) => {
    for (const c of list) {
      if (c.status === "drafted" && !c.sentAt) store().setStatus([c.id], "sent", "Marked sent (Follow-ups)");
      else store().setStatus([c.id], "followed_up", `Follow-up #${c.followUps + 1} sent`);
    }
    toast.ok(`${list.length} marked as sent.`);
  };
  const snoozeMany = (list: Contact[], days: number) => {
    for (const c of list) act.snooze(c, days);
    toast.ok(`${list.length} snoozed ${days} day${days > 1 ? "s" : ""}.`);
  };
  /** Throw away the draft waiting in Gmail (first email or follow-up) and anything queued to send it. */
  const discardDrafts = async (list: Contact[]) => {
    const clientId = googleClientId(settings);
    let gmailGone = 0;
    for (const c of list) {
      const ids = [c.status === "drafted" ? c.draft?.gmailDraftId : undefined, pendingFollowUpDraft(c)?.gmailDraftId].filter((x): x is string => !!x);
      for (const id of ids) {
        try {
          if (clientId) {
            await connectGmail(clientId);
            await deleteDraft(clientId, id);
            gmailGone++;
          }
        } catch {
          /* already gone */
        }
      }
      store().updateContact(
        c.id,
        {
          serverSend: undefined,
          followUpDraft: undefined,
          ...(c.status === "drafted" ? { status: "new" as const, draft: undefined, draftMeta: undefined } : {}),
        },
        { at: noteNow(), type: "note", note: "Draft discarded (Follow-ups)" },
      );
    }
    await syncServer().catch(() => undefined);
    toast.ok(`Discarded ${list.length} draft${list.length === 1 ? "" : "s"}${gmailGone ? ` (${gmailGone} deleted from Gmail)` : ""}.`);
  };
  const cancelSends = async (list: Contact[]) => {
    const q = list.filter((c) => c.serverSend);
    for (const c of q) store().updateContact(c.id, { serverSend: undefined }, { at: noteNow(), type: "note", note: "Scheduled send cancelled" });
    await syncServer().catch(() => undefined);
    toast.ok(q.length ? `Cancelled ${q.length} scheduled send${q.length === 1 ? "" : "s"}. The drafts stay in Gmail.` : "None of those were scheduled by Coverage (Gmail Schedule send can only be cancelled in Gmail).");
  };
  const stopFollowingUp = (list: Contact[]) => {
    store().setStatus(list.map((c) => c.id), "ignored", "Stopped following up (Follow-ups)");
    for (const c of list) if (c.serverSend) store().updateContact(c.id, { serverSend: undefined });
    void syncServer().catch(() => undefined);
    toast.ok(`${list.length} moved to "Moved on": no more follow-ups (saved to your spreadsheet as Moved on).`);
  };
  const deleteContacts = (list: Contact[]) => {
    const fromSheet = list.filter((c) => c.source === "sheet").length;
    const ok = window.confirm(
      `Delete ${list.length} contact${list.length === 1 ? "" : "s"} from the dashboard?${fromSheet ? `\n\n${fromSheet} ${fromSheet === 1 ? "is" : "are"} in your spreadsheet and will come back on the next import unless you delete the row there too (or use "Stop following up" instead).` : ""}`,
    );
    if (!ok) return;
    for (const c of list) if (c.serverSend) store().updateContact(c.id, { serverSend: undefined });
    store().removeContacts(list.map((c) => c.id));
    setSel(new Set());
    void syncServer().catch(() => undefined);
    toast.ok(`Deleted ${list.length} contact${list.length === 1 ? "" : "s"}.`);
  };

  // Which list the card shows. "replace" (Needs a new contact) only appears when someone's outreach failed.
  const [view, setView] = useState<View>(initialView);
  const [side, setSide] = useState<Side>(null);
  const fails = useMemo(() => replacementLists(contacts), [contacts]);
  const replaceCount = fails.suspected.length + fails.failed.length;
  // Every scheduled EMAIL (Gmail's Scheduled folder + Coverage's queue), not one row per person (lib/scheduledRows.ts).
  const gmailScheduled = useStore((s) => s.offSheet.scheduled);
  // Hand-offs (waiting / in Gmail / needs attention) are listed once, by batch, in "Scheduling in Gmail" above.
  const sRows = useMemo(() => scheduledRows(gmailScheduled, contacts).filter((r) => !r.contact?.gmailSchedule || r.contact.serverSend), [gmailScheduled, contacts]);
  const shownView: View = view;
  // Long lists draw their first rows; "Show more" draws the rest (owner, 2026-12-22: speed). Ticking all still means all.
  const [shown, setShown] = useState(ROWS);
  const more = (n: number) =>
    n > shown && (
      <tr className="max-lg:block">
        <td colSpan={5} className="px-4 py-2 text-center max-lg:block">
          <Button size="sm" onClick={() => setShown(shown + 200)}>
            Show {Math.min(200, n - shown)} more of {n - shown}
          </Button>
        </td>
      </tr>
    );

  /** "Select all" for one list (the table header checkbox). */
  const selectAll = (list: { c: Contact }[]) => {
    const ids = list.map(({ c }) => c.id);
    const all = ids.length > 0 && ids.every((id) => sel.has(id));
    return <RowCheckbox label="Select all" checked={all} onChange={() => setAll(ids, !all)} />;
  };

  const row = ({ c, a }: { c: Contact; a: NextAction }) => {
    const fu = pendingFollowUpDraft(c);
    const busyHere = busy === c.id || busy === `sched-${c.id}`;
    const draftOne = async () => {
      setBusy(c.id);
      await act.followUpDraft(c);
      setBusy(null);
    };
    const repliedItem = { label: "Replied", hint: "They wrote back: no more follow-ups", icon: <MessageSquare />, onClick: () => act.replied(c) };
    const snooze = { label: "Snooze 3 days", icon: <Clock />, onClick: () => act.snooze(c, 3) };
    // "This nudge is wrong" (owner, 2026-11-24): off Due, To-do and the 9 PM text until the next email either way.
    const fuKey = followUpKey(c);
    const dismiss = fuKey
      ? { label: "Dismiss (not needed)", hint: "Off this list, To-do and the 9 PM text until the next email either way", icon: <X />, onClick: () => (dismissNudge(c, fuKey), toast.ok(`${c.name}: dismissed.`)) }
      : null;
    return (
      <Row key={c.id} selected={sel.has(c.id)}>
        <Cell shrink>
          <RowCheckbox label={`Select ${c.name}`} checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
        </Cell>
        <Cell main>
          <NameCell
            name={c.name}
            extra={
              <>
                {isVpPlus(c.position || c.headline) && (
                  <span className="ml-1.5 rounded-full bg-red-soft px-1.5 py-px text-[10.5px] font-semibold text-red" title="VP or above">
                    VP+
                  </span>
                )}
                <OpenBadge plain c={c} className="ml-1.5 inline-flex align-middle" />
              </>
            }
            sub={`${c.position || "—"} · ${c.bank}${c.region !== "Other" ? ` (${c.region})` : ""}`}
            onOpen={() => onOpen(c)}
          />
          <PersonLinks c={c} className="mt-0.5" />
        </Cell>
        <Cell>
          {/* Plain text for "drafted, not scheduled" (B-3: a pill only where it changes what you do next; owner,
              2026-12-16: the same green pill on every row, with a time nobody picked). */}
          {a.kind === "send" ? (
            <StepText dot="bg-line-2" main="First email drafted" sub="Not scheduled yet" />
          ) : fu ? (
            <StepText dot="bg-brass-strong" main={`Follow-up #${fu.step} drafted`} sub="Not scheduled yet" href={`https://mail.google.com/mail/u/0/#drafts?compose=${fu.messageId}`} />
          ) : a.stage === "draft" ? (
            <StepText dot="bg-line-2" main={a.label} sub={`Ready to draft, due ${relDays(a.due)}`} />
          ) : (
            <Badge tone={a.kind === "move_on" ? "neutral" : a.stage === "warn" ? "amber" : "red"}>
              {a.label} {a.lateDays ? `· ${a.lateDays} day${a.lateDays === 1 ? "" : "s"} late` : a.stage === "warn" ? "· due tomorrow" : a.due && `· ${relDays(a.due)}`}
            </Badge>
          )}
        </Cell>
        <Cell className="text-[12px] whitespace-nowrap text-muted">
          {a.kind === "send" ? `Drafted ${fmtDate(c.draft?.createdAt)}` : `Emailed ${fmtDate(c.sentAt)}`}
          {c.followUps > 0 && ` · ${c.followUps} follow-up${c.followUps > 1 ? "s" : ""}`}
        </Cell>
        <Cell>
          <RowActions show={sel.has(c.id) || busyHere}>
            {a.kind === "send" ? (
              <>
                {canSchedule(c) ? (
                  <Button size="sm" variant="brass" icon={<Clock className="size-3.5" />} onClick={() => setBatch([c])} title="Pick the day and time: today, any day, or your next send slot">
                    Schedule…
                  </Button>
                ) : c.draft && !c.draft.gmailDraftId ? (
                  <Button size="sm" variant="brass" loading={busy === "gmail"} icon={<MailPlus className="size-3.5" />} onClick={() => putInGmail([c])} title="Create the Gmail draft (resume attached)">
                    Put in Gmail
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => act.markSent(c)} icon={<Check className="size-3.5" />}>
                    Mark sent
                  </Button>
                )}
                <Menu
                  label={`More for ${c.name}`}
                  items={[
                    { label: "Redraft", hint: "Write it again from your template; the Gmail draft is updated in place", icon: <RefreshCw />, onClick: () => void redraft([c]) },
                    canSchedule(c) && { label: "Mark sent", hint: "You sent it yourself", icon: <Check />, onClick: () => act.markSent(c) },
                    { label: "Discard draft", hint: "Delete the draft (in Gmail too) and put them back to not contacted", icon: <Trash2 />, danger: true, onClick: () => void discardDrafts([c]) },
                  ]}
                />
              </>
            ) : a.kind === "follow_up" ? (
              <>
                {c.email ? (
                  <Button
                    size="sm"
                    variant="brass"
                    loading={busy === `sched-${c.id}`}
                    icon={<Clock className="size-3.5" />}
                    onClick={async () => {
                      setBusy(`sched-${c.id}`);
                      await draftAndSchedule([{ c }], true);
                      setBusy(null);
                    }}
                    title="Draft this follow-up in its Gmail thread (if needed), then pick the day and time: today, any day, or your next send slot"
                  >
                    {fu ? "Schedule…" : "Draft & schedule…"}
                  </Button>
                ) : (
                  <Button size="sm" variant="brass" loading={busy === c.id} icon={<MailPlus className="size-3.5" />} onClick={draftOne}>
                    Draft follow-up
                  </Button>
                )}
                <Menu
                  label={`More for ${c.name}`}
                  items={[
                    !!c.email && {
                      label: fu ? "Redraft" : "Draft only",
                      hint: fu ? "Write it again from your template, into the same Gmail draft" : "Write it into the original thread without scheduling it",
                      icon: fu ? <RefreshCw /> : <MailPlus />,
                      disabled: busy === c.id,
                      onClick: () => void (fu ? redraft([c]) : draftOne()),
                    },
                    { label: "Followed up", hint: `Mark follow-up #${c.followUps + 1} as sent`, icon: <Check />, onClick: () => act.markFollowed(c) },
                    repliedItem,
                    snooze,
                    dismiss,
                  ]}
                />
              </>
            ) : (
              <>
                <Button size="sm" onClick={() => act.moveOn(c)} icon={<UserX className="size-3.5" />}>
                  Move on
                </Button>
                <Menu label={`More for ${c.name}`} items={[repliedItem, snooze, dismiss]} />
              </>
            )}
          </RowActions>
        </Cell>
      </Row>
    );
  };

  const views: [View, string, number][] = [
    ["due", "Due", behind.length],
    ["drafted", "Drafted", drafted.length],
    ["scheduled", "Scheduled", sRows.length + handoffItems(contacts).length],
  ];

  const sideTitle: Record<NonNullable<Side>, [string, string]> = {
    offsheet: ["Emailed, not in your tracker", "Bankers you emailed at their work address who have no row in your tracker (e.g. a thank-you sent right after an info session). Add them so follow-ups are timed."],
    replace: ["Needs a new contact", "Bounced emails, people who left, and clear no's: no follow-ups go to them, and their desk gets someone new."],
  };

  // One primary action per list (the rest are per row or in the selection bar).
  const toolbarAction = bulk ? (
    <div className="w-56">
      <Progress value={bulk.done} max={bulk.total} label={`Drafting ${bulk.done}/${bulk.total}`} />
    </div>
  ) : shownView === "due" ? (
    <>
      {!auto && toDraft.length > 0 && (
        <Button size="sm" variant="ghost" icon={<MailPlus className="size-3.5" />} onClick={() => draftAll()} title="Writes each follow-up into its original Gmail thread. Nothing is scheduled: pick times after">
          Draft only
        </Button>
      )}
      {toSchedule.length > 0 && (
        <Button size="sm" variant="primary" icon={<CalendarClock className="size-3.5" />} onClick={() => draftAndSchedule(undefined, true)} title="Writes each follow-up into its original Gmail thread, then lets you pick the day and time (today included)">
          {toSchedule.some(({ c }) => !pendingFollowUpDraft(c)) ? "Draft & schedule" : "Schedule"} {behindSelected ? `${toSchedule.length} selected` : `all ${toSchedule.length}`}…
        </Button>
      )}
    </>
  ) : shownView === "drafted" ? (
    <>
      <Link href="/drafts" className="inline-flex h-7 items-center rounded-lg px-2.5 text-[12.5px] font-medium text-ink-2 hover:bg-hover">
        Open drafts
      </Link>
      {schedulable.length > 0 && (
        <Button size="sm" variant="primary" icon={<CalendarClock className="size-3.5" />} onClick={() => setBatch(schedulable.map(({ c }) => c))} title="Pick the day and time: today, any day, or your next send slots (only drafts already in Gmail)">
          Schedule {draftedSelected ? `${schedulable.length} selected` : `all ${schedulable.length}`}…
        </Button>
      )}
    </>
  ) : shownView === "scheduled" ? (
    // Gmail hand-offs have their own "Change times…" in Scheduling in Gmail; this one is for Coverage's own queue.
    retimable.some((c) => c.serverSend) && (
      <Button
        size="sm"
        variant="primary"
        icon={<Clock className="size-3.5" />}
        onClick={() => {
          const queued = retimable.filter((c) => c.serverSend);
          const ticked = queued.filter((c) => sel.has(c.id));
          setBatch(ticked.length ? ticked : queued);
        }}
        title="Move many at once: today, another day, a new time, or each one by hand"
      >
        Change Coverage send times{retimable.some((c) => c.serverSend && sel.has(c.id)) ? " (selected)" : ""}…
      </Button>
    )
  ) : null;

  const withDraft = selected.filter((c) => (c.status === "drafted" && c.draft) || pendingFollowUpDraft(c));
  // What the selection bar can do with the ticked rows.
  const selSchedulable = selected.filter(canSchedule);
  const selNeedDraft = selected.filter((c) => kindOf.get(c.id) === "follow_up" && c.email && !pendingFollowUpDraft(c));
  const selRedraft = withDraft.filter((c) => c.gmailSchedule?.state !== "scheduled");
  const selNotInGmail = selected.filter((c) => c.status === "drafted" && c.draft && !c.draft.gmailDraftId);
  const selWaiting = selected.filter((c) => c.gmailSchedule?.state === "waiting" || c.gmailSchedule?.state === "failed");

  return (
    <div className="space-y-4">
      {/* Notices: one line each. */}
      <div className="space-y-2 empty:hidden">
        {unknown > 0 && (
          <Notice
            tone="amber"
            icon={<CalendarClock />}
            action={
              <Button size="sm" variant="brass" loading={syncing} onClick={onSync}>
                Fill in from Gmail
              </Button>
            }
          >
            <span title="Gmail can fill in when you actually emailed them, how many follow-ups went out, and whether they replied (the dates are saved to the sheet's Contacted column).">
              <b>{unknown}</b> contact{unknown > 1 ? "s are" : " is"} marked sent without a date, so {unknown > 1 ? "they aren't" : "it isn't"} timed yet.
            </span>
          </Notice>
        )}
        <DuplicatesNotice />
        {bank && (
          <Notice tone="neutral" icon={<Check />} action={<Button size="sm" variant="ghost" onClick={onClearBank}>Show all banks</Button>}>
            Showing <b>{contacts[0]?.bank ?? bank}</b> only.
          </Notice>
        )}
        <OffSheetNotice onView={() => setSide("offsheet")} />
        <EarlySendsBanner />
        <DoubleSendsBanner />
        <LateSendsBanner />
        {replaceCount > 0 && (
          <Notice
            tone={fails.suspected.length ? "amber" : "neutral"}
            icon={<UserPlus />}
            action={
              <Button size="sm" variant="ghost" onClick={() => setSide("replace")}>
                Review
              </Button>
            }
          >
            {fails.suspected.length > 0 && (
              <>
                <b>{fails.suspected.length}</b> repl{fails.suspected.length === 1 ? "y looks" : "ies look"} like a no (confirm first)
                {fails.failed.length > 0 && " · "}
              </>
            )}
            {fails.failed.length > 0 && (
              <>
                <b>{fails.failed.length}</b> {fails.failed.length === 1 ? "desk needs" : "desks need"} a new contact (bounced, left, or said no)
              </>
            )}
          </Notice>
        )}
        <SeniorGmailCheck />
      </div>

      <Card className="overflow-visible">
        {/* One toolbar for the list (owner, 2026-12-16): ticking rows swaps the list's buttons for the bulk actions in
            place, like HubSpot / Salesforce, instead of a bar above that pushed every row down mid-click. Sticky. */}
        <div className="sticky top-14 z-20 flex flex-wrap items-center gap-2 rounded-t-lg border-b border-line bg-panel px-4 py-2.5 md:top-[92px]">
          <Segmented
            value={shownView}
            onChange={setView}
            options={views.map(([v, label, n]) => [
              v,
              <span key={v} className="inline-flex items-center gap-1.5">
                {label}
                <span className={cn("num rounded-full px-1.5 text-[11px]", n && v === "due" ? "bg-red-soft text-red" : "bg-track text-muted")}>{n}</span>
              </span>,
            ])}
          />
          <div className="flex-1" />
          {selected.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[12.5px] text-ink-2">
                <span className="num font-semibold">{selected.length}</span> selected
              </span>
              <button type="button" onClick={() => setSel(new Set())} className="mr-2 text-[12.5px] font-medium text-brass-ink hover:underline">
                Clear
              </button>
          {selNeedDraft.length > 0 ? (
            <Button size="sm" variant="primary" icon={<CalendarClock className="size-3.5" />} onClick={() => draftThenPick([...selNeedDraft, ...selSchedulable.filter((c) => !selNeedDraft.includes(c))])} title="Draft the follow-ups that need one, then pick the day and time for all of them">
              Draft &amp; schedule {selNeedDraft.length + selSchedulable.filter((c) => !selNeedDraft.includes(c)).length}…
            </Button>
          ) : (
            selSchedulable.length > 0 && (
              <Button size="sm" variant="primary" icon={<CalendarClock className="size-3.5" />} onClick={() => setBatch(selSchedulable)} title="Today, any day, a time range, or each one by hand">
                Schedule {selSchedulable.length}…
              </Button>
            )
          )}
          {selRedraft.length > 0 && (
            <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => void redraft(selRedraft)} title="Write them again from your template (AI blanks refilled); Gmail drafts are updated in place and keep their times">
              Redraft {selRedraft.length}
            </Button>
          )}
          <Menu
            label="More for the selected"
            items={[
              selNeedDraft.length > 0 && { label: `Draft ${selNeedDraft.length} follow-up${selNeedDraft.length === 1 ? "" : "s"} only`, hint: "Into each original Gmail thread, at your next send slots", icon: <MailPlus />, onClick: () => void draftAll(selNeedDraft) },
              selNotInGmail.length > 0 && { label: `Put ${selNotInGmail.length} draft${selNotInGmail.length === 1 ? "" : "s"} in Gmail`, hint: "Creates the Gmail drafts (resume attached)", icon: <MailPlus />, onClick: () => void putInGmail(selNotInGmail) },
              selSchedulable.length > 0 && selNeedDraft.length > 0 && { label: `Schedule the ${selSchedulable.length} already drafted…`, icon: <CalendarClock />, onClick: () => setBatch(selSchedulable) },
              { label: "Mark as sent", hint: "You sent them yourself (first email → Sent, follow-up → Followed up)", icon: <Check />, onClick: () => markSentMany(selected) },
              { label: "Mark replied", hint: "They wrote back: no more follow-ups", icon: <MessageSquare />, onClick: () => (store().setStatus(selected.map((c) => c.id), "replied"), toast.ok(`${selected.length} marked replied.`)) },
              "divider",
              { label: "Snooze 1 day", icon: <Clock />, onClick: () => snoozeMany(selected, 1) },
              { label: "Snooze 3 days", icon: <Clock />, onClick: () => snoozeMany(selected, 3) },
              { label: "Snooze a week", icon: <Clock />, onClick: () => snoozeMany(selected, 7) },
              "divider",
              selWaiting.length > 0 && { label: `Stop scheduling ${selWaiting.length} in Gmail`, hint: "The drafts stay in Gmail", icon: <X />, onClick: () => (removeFromHandoff(selWaiting.map((c) => c.id)), toast.ok(`${selWaiting.length} off the list. The drafts stay in Gmail.`)) },
              selected.some((c) => c.serverSend) && { label: "Cancel scheduled sends", hint: "The drafts stay in Gmail", icon: <X />, onClick: () => void cancelSends(selected) },
              withDraft.length > 0 && { label: `Discard ${withDraft.length} draft${withDraft.length === 1 ? "" : "s"}`, hint: "Deleted in Gmail too; first emails go back to not contacted", icon: <Trash2 />, onClick: () => void discardDrafts(withDraft) },
              { label: "Stop following up", hint: "Mark them Moved on: no more follow-ups (kept in your sheet)", icon: <UserX />, onClick: () => (stopFollowingUp(selected), setSel(new Set())) },
              "divider",
              { label: `Delete ${selected.length} contact${selected.length === 1 ? "" : "s"}`, icon: <Trash2 />, danger: true, onClick: () => deleteContacts(selected) },
            ]}
          />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">{toolbarAction}</div>
          )}
        </div>


        {shownView === "due" &&
          (behind.length === 0 && !ready.length && !upcoming.length ? (
            <Empty icon={<Check className="size-6" />} title={due.length || scheduled.length ? "You’re caught up" : "No follow-ups pending"}>
              Once you mark people as sent (or sync with Gmail), reminders show up here {settings.followUp.firstAfterDays} days later.
            </Empty>
          ) : (
            <ListTable head={[selectAll(behind), "Contact", "Next step", "Last email", ""]}>
              {behind.length === 0 && (
                <tr className="max-lg:block">
                  <td colSpan={5} className="px-4 py-6 text-center text-[13px] text-muted max-lg:block">
                    You’re caught up.
                  </td>
                </tr>
              )}
              {behind.slice(0, shown).map(row)}
              {more(behind.length)}
              {ready.length > 0 && (
                <>
                  <tr className="bg-subtle max-lg:block">
                    <td colSpan={5} className="px-4 py-1.5 text-[11px] font-medium tracking-wide text-muted uppercase max-lg:block">
                      <span className="mr-2 inline-block align-middle normal-case">{selectAll(ready)}</span>
                      Ready to draft · {ready.length}
                      <span className="ml-2 normal-case tracking-normal">day {stageDays(settings.followUp, 1).draft}+ since your last email; tick them to draft ahead</span>
                    </td>
                  </tr>
                  {ready.slice(0, shown).map(row)}
                  {more(ready.length)}
                </>
              )}
              {upcoming.length > 0 && (
                <>
                  <tr className="bg-subtle max-lg:block">
                    <td colSpan={5} className="px-4 py-1.5 text-[11px] font-medium tracking-wide text-muted uppercase max-lg:block">
                      Coming up · {upcoming.length}
                    </td>
                  </tr>
                  {upcoming.slice(0, shown).map(({ c, a }) => (
                    <Row key={c.id}>
                      <Cell shrink className="max-lg:hidden" />
                      <Cell main>
                        <NameCell name={c.name} sub={c.bank} onOpen={() => onOpen(c)} />
                      </Cell>
                      <Cell className="text-[12.5px] text-ink-2">{a.label}</Cell>
                      <Cell className="num text-[12px] whitespace-nowrap text-muted">{relDays(a.due)}</Cell>
                      <Cell className="max-lg:hidden" />
                    </Row>
                  ))}
                  {more(upcoming.length)}
                </>
              )}
            </ListTable>
          ))}

        {shownView === "drafted" &&
          (drafted.length === 0 ? (
            <Empty icon={<MailPlus className="size-6" />} title="No unsent drafts">
              First emails you draft show up here until they&apos;re sent or scheduled.
            </Empty>
          ) : (
            <ListTable head={[selectAll(drafted), "Contact", "Next step", "Drafted", ""]}>
              {drafted.slice(0, shown).map(row)}
              {more(drafted.length)}
            </ListTable>
          ))}

        {shownView === "scheduled" && <HandoffPanel onExtension={scheduleInGmail} busy={busy === "handoff"} onRetime={(ids) => setBatch(contacts.filter((c) => ids.includes(c.id)))} />}
        {shownView === "scheduled" &&
          (sRows.length === 0 ? (
            !handoffItems(contacts).length && (
              <Empty icon={<Clock className="size-6" />} title="Nothing scheduled">
                Emails queued with Coverage or Gmail&apos;s Schedule send show up here.
              </Empty>
            )
          ) : (
            <ListTable head={[selectAll(scheduled), "Contact", "Email", "Sends", ""]}>
              {sRows.map((r) =>
                r.contact ? (
                  <ScheduledRow key={r.key} c={r.contact} gmail={r.via === "gmail"} label={whenLabel(r.at)} onOpen={onOpen} selected={sel.has(r.contact.id)} onSelect={() => toggle(r.contact!.id)} />
                ) : (
                  <Row key={r.key}>
                    <Cell shrink className="max-lg:hidden" />
                    <Cell main>
                      <div className="truncate font-medium text-ink">{r.to}</div>
                      <div className="truncate text-[12px] text-muted">Not in your tracker{r.subject ? ` · ${r.subject}` : ""}</div>
                    </Cell>
                    <Cell>
                      <Badge tone={r.stop ? "red" : "neutral"}>{r.stop ? "Labelled HOLD" : "Gmail Schedule send"}</Badge>
                    </Cell>
                    <Cell className="num whitespace-nowrap text-ink-2">{whenLabel(r.at)}</Cell>
                    <Cell>
                      <a href={gmailSearchUrl(`in:scheduled to:${r.to}`)} target="_blank" rel="noreferrer" className="text-[12px] text-brass-ink hover:underline">
                        Open in Gmail
                      </a>
                    </Cell>
                  </Row>
                ),
              )}
            </ListTable>
          ))}

      </Card>

      <Modal open={!!side} onClose={() => setSide(null)} title={side ? sideTitle[side][0] : ""} wide>
        {side && (
          <>
            <p className="mb-3 text-[12.5px] text-muted">{sideTitle[side][1]}</p>
            {side === "offsheet" ? <OffSheetTable /> : <ReplacementsTable onOpen={onOpen} />}
          </>
        )}
      </Modal>

      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} onScheduled={(ids) => setAll(ids, false)} />}
      </Modal>
    </div>
  );
}


/** "3 not on the first open day: Tara Goel (window full on Tue …)…" */
function movedNote(why: Map<string, string>) {
  const names = new Map(useStore.getState().contacts.map((c) => [c.id, c.name]));
  const list = [...why].slice(0, 3).map(([id, w]) => `${names.get(id) ?? id}: ${w}`);
  return `${why.size} not on the first open day. ${list.join(" · ")}${why.size > 3 ? ` (+${why.size - 3} more)` : ""}`;
}

/**
 * People with an email queued in Coverage AND one waiting in Gmail's Schedule send: two emails would go out. Checked
 * against Gmail when this opens (if Gmail is connected this session), with a one-click fix that cancels Coverage's.
 */
function DoubleSendsBanner() {
  const contacts = useStore((s) => s.contacts);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!gmailConnected()) return;
    const queued = useStore.getState().contacts.filter((c) => c.serverSend && new Date(c.serverSend.sendAt) > new Date());
    void gmailScheduledOverlap(queued).catch(() => undefined);
  }, []);
  const now = new Date();
  const both = contacts.filter((c) => c.serverSend && new Date(c.serverSend.sendAt) > now && c.scheduledAt && new Date(c.scheduledAt) > now);
  if (!both.length) return null;
  return (
    <Notice
      tone="red"
      icon={<Clock />}
      action={
        <Button
          size="sm"
          variant="danger"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              for (const c of both) await cancelSend(c);
              toast.ok(`Cancelled Coverage's send for ${both.length}. Their Gmail Schedule-send email still goes out.`);
            } catch (e) {
              toast.err((e as Error).message);
            }
            setBusy(false);
          }}
        >
          Cancel Coverage&apos;s {both.length}
        </Button>
      }
    >
      <b>{both.length}</b> {both.length > 1 ? "people have" : "person has"} an email queued here and another in Gmail&apos;s Schedule send:{" "}
      {both.slice(0, 6).map((c) => `${c.name} (Gmail ${sendLabel(c.scheduledAt!)})`).join(", ")}
      {both.length > 6 ? ` +${both.length - 6} more` : ""}.
    </Notice>
  );
}

/** Queued sends set for a later day than they need to be (e.g. Tue 10/27 when Thu 10/22 is allowed), with a fix. */
function LateSendsBanner() {
  const contacts = useStore((s) => s.contacts);
  const sendWindow = useStore((s) => s.settings.sendWindow);
  const followUp = useStore((s) => s.settings.followUp);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- lateSends reads the window and spacing from the store
  const late = useMemo(() => lateSends(contacts), [contacts, sendWindow, followUp]);
  const [busy, setBusy] = useState(false);
  if (!late.length) return null;
  const day = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" });
  return (
    <Notice
      tone="amber"
      icon={<Clock />}
      action={
        <Button
          size="sm"
          variant="brass"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const moved = await moveLateSends();
              toast.ok(`Moved ${moved.length} earlier: ${moved.slice(0, 3).map((m) => `${m.name} → ${day(m.to)}`).join(", ")}${moved.length > 3 ? "…" : ""}`);
            } catch (e) {
              toast.err((e as Error).message);
            }
            setBusy(false);
          }}
        >
          Move {late.length} earlier
        </Button>
      }
    >
      <b>{late.length}</b> queued follow-up{late.length > 1 ? "s are" : " is"} past the {Math.max(1, followUp.firstAfterDays - FOLLOW_UP_SPREAD)}–{followUp.firstAfterDays + FOLLOW_UP_SPREAD} day range:{" "}
      {late.slice(0, 6).map((x, i) => (
        <span key={x.c.id}>
          {i ? ", " : ""}
          {x.c.name} ({day(x.from)} → {day(x.to)})
        </span>
      ))}
      {late.length > 6 ? ` +${late.length - 6} more` : ""}.
    </Notice>
  );
}

/** Queued follow-ups that would go out sooner than your follow-up spacing (e.g. 5 days after the last one), with a fix. */
function EarlySendsBanner() {
  const contacts = useStore((s) => s.contacts);
  const followUp = useStore((s) => s.settings.followUp);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- earlySends reads the spacing from the store
  const early = useMemo(() => earlySends(contacts), [contacts, followUp]);
  const [busy, setBusy] = useState(false);
  if (!early.length) return null;
  return (
    <Notice
      tone="red"
      icon={<Clock />}
      action={
        <Button
          size="sm"
          variant="danger"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const moved = await fixEarlySends();
              toast.ok(`Moved ${moved.length}: ${moved.slice(0, 3).map((m) => `${m.name} → ${m.to.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" })}`).join(", ")}${moved.length > 3 ? "…" : ""}`);
            } catch (e) {
              toast.err((e as Error).message);
            }
            setBusy(false);
          }}
        >
          Move too-early sends
        </Button>
      }
    >
      <b>{early.length}</b> queued follow-up{early.length > 1 ? "s go" : " goes"} out sooner than {Math.max(1, followUp.nextAfterDays - FOLLOW_UP_SPREAD)} days after your last email (
      {early.slice(0, 4).map((c) => c.name).join(", ")}
      {early.length > 4 ? "…" : ""}).
    </Notice>
  );
}

/** The Next step column without a pill: a dot, what it is, and one muted line. */
function StepText({ dot, main, sub, href }: { dot: string; main: string; sub: string; href?: string }) {
  const title = <span className="text-[12.5px] font-medium text-ink-2">{main}</span>;
  return (
    <span className="flex items-start gap-2">
      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="leading-tight">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="hover:underline" title="Open the draft in Gmail">
            {title}
          </a>
        ) : (
          title
        )}
        <span className="block text-[12px] text-muted">{sub}</span>
      </span>
    </span>
  );
}

