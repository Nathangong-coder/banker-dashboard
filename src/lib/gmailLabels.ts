import type { Contact, GmailLabelSettings } from "./types";
import type { JobApplication } from "./apply";
import { canonBank } from "./banks";
import { teamOf } from "./locationTeam";
import { deskKey } from "./desks";
import { officeOf } from "./offices";
import { pendingFollowUpDraft } from "./followups";
import { gmailLabelUrl } from "./gmailLinks";

/**
 * Gmail labels that mirror the tracker (owner, 2026-11-23: "improve email labelling… for users that are more manual and
 * want to see changes"). It follows the owner's own scheme, read from their Gmail: `IB/SF`, `IB/SF/Bank/Harris
 * Williams`, `IB/NY/Group/Tech`, `Outreach/Sent - waiting`, `Outreach/Replied`. Coverage only ever REMOVES the four
 * state labels below (the state moved on); office / bank / group labels are only added, and labels you made yourself
 * ("DO NOT SEND - MOVED ON", "HOLD - desk full", "Good") are never touched. Every change is shown before it's applied
 * and kept in a log you can undo.
 */
export const STATE = {
  waiting: "Outreach/Sent - waiting",
  replied: "Outreach/Replied",
  movedOn: "Outreach/Moved on",
  bounced: "Outreach/Bounced",
} as const;
const STATE_SET = new Set<string>(Object.values(STATE));

/**
 * Action labels on emails that haven't gone out yet (outreach rules A5; owner, 2026-11-29): each Gmail draft Coverage
 * made gets one of these, so Gmail itself shows what to do with it. They come off once the email is sent.
 *  - CHECK: something about the address or the person needs a look first (not verified, Gmail shows the address as
 *    someone else's, LinkedIn says they left, VP+ without a shared tie);
 *  - HOLD: their desk (bank x office x team) already has as many people emailed and waiting as your cap allows;
 *  - SEND NOW: everything else.
 */
export const ACTION = {
  sendNow: "Outreach/SEND NOW",
  hold: "Outreach/HOLD - desk full",
  check: "Outreach/CHECK - email or role",
} as const;
const ACTION_SET = new Set<string>(Object.values(ACTION));
export const isActionLabel = (l: string) => ACTION_SET.has(l);

export const DEFAULT_LABELS: GmailLabelSettings = { state: true, office: true, bank: true, action: true, auto: false };

export type DraftAction = { contactId: string; name: string; draftId: string; subject: string; label: string; why: string };

/**
 * One action label per unsent Gmail draft (first emails and follow-ups). `checkWhy` = the reason to look first, if
 * any (the caller adds your seniority rule); `cap` = people emailed and waiting per desk. Drafted first emails at a
 * desk take its free slots oldest draft first; the rest are HOLD. Follow-ups never wait for a desk (they're live).
 */
export function draftActions(contacts: Contact[], cap: number, checkWhy: (c: Contact) => string | undefined): DraftAction[] {
  const waiting = new Map<string, number>();
  for (const c of contacts)
    if ((c.status === "sent" || c.status === "followed_up") && !c.repliedAt) waiting.set(deskKey(c), (waiting.get(deskKey(c)) ?? 0) + 1);
  const firsts = contacts
    .filter((c) => c.draft?.gmailDraftId && !c.sentAt && (c.status === "new" || c.status === "drafted"))
    .sort((a, b) => (a.draft!.createdAt ?? "").localeCompare(b.draft!.createdAt ?? ""));
  const out: DraftAction[] = [];
  const taken = new Map<string, number>();
  for (const c of firsts) {
    const base = { contactId: c.id, name: c.name, draftId: c.draft!.gmailDraftId!, subject: c.draft!.subject };
    const why = checkWhy(c);
    if (why) {
      out.push({ ...base, label: ACTION.check, why });
      continue;
    }
    const k = deskKey(c);
    const used = (waiting.get(k) ?? 0) + (taken.get(k) ?? 0);
    if (used >= cap) {
      out.push({ ...base, label: ACTION.hold, why: `${waiting.get(k) ?? 0} emailed and waiting at this desk${taken.get(k) ? ` + ${taken.get(k)} draft(s) ahead of it` : ""} (your cap is ${cap})` });
      continue;
    }
    taken.set(k, (taken.get(k) ?? 0) + 1);
    out.push({ ...base, label: ACTION.sendNow, why: "Ready: verified address, room on the desk" });
  }
  for (const c of contacts) {
    const f = pendingFollowUpDraft(c);
    if (!f?.gmailDraftId || c.repliedAt) continue;
    const why = checkWhy(c);
    out.push({ contactId: c.id, name: c.name, draftId: f.gmailDraftId, subject: f.subject ?? "", label: why ? ACTION.check : ACTION.sendNow, why: why ?? `Follow-up #${f.step} ready` });
  }
  return out;
}

/**
 * The changes for each draft, given its message's current label NAMES (drafts Gmail no longer has are left out).
 * Only the action label Coverage put on before (`applied`) is taken off; one you added by hand stays. `more` = other
 * labels the draft should carry (bank / office / group), so the email has them once it's scheduled or sent; with
 * `action: false` the action label itself is left out.
 */
export function planDraftLabels(
  actions: DraftAction[],
  current: Map<string, string[]>,
  applied: Record<string, string> = {},
  opts: { action?: boolean; more?: Map<string, string[]> } = {},
): LabelChange[] {
  const out: LabelChange[] = [];
  const withAction = opts.action !== false;
  for (const a of actions) {
    const have = current.get(a.draftId);
    if (!have) continue;
    const want = [...(withAction ? [a.label] : []), ...(opts.more?.get(a.contactId) ?? [])];
    const add = [...new Set(want)].filter((l) => !have.includes(l));
    const mine = applied[a.contactId];
    const remove = withAction && mine && mine !== a.label && have.includes(mine) ? [mine] : [];
    if (add.length || remove.length) out.push({ threadId: "", draftId: a.draftId, contactId: a.contactId, name: a.name, subject: a.subject, add, remove, why: a.why });
  }
  return out;
}

export function stateLabel(c: Contact): string | null {
  if (c.outcome?.kind === "bounced" || c.outcome?.kind === "left") return STATE.bounced;
  if (c.repliedAt || ["replied", "call_scheduled", "done"].includes(c.status)) return STATE.replied;
  if (c.status === "ignored") return STATE.movedOn;
  if (c.status === "sent" || c.status === "followed_up") return STATE.waiting;
  return null;
}

/** A bank label: IB/Bank/<bank> (every office) or IB/<office>/Bank/<bank>; the bank part is group 1. */
const BANK_LABEL = /^IB\/(?:[^/]+\/)?Bank\/(.+)$/;

/** The bank's part of the label: a bank label you already have for it (by canonBank) wins over the tracker's name. */
export function bankSegment(bank: string, existing: string[]) {
  const key = canonBank(bank);
  // "Houlihan" is your label for Houlihan Lokey: the same key, or one key starting the other (4+ letters).
  const same = (k: string) => k === key || (Math.min(k.length, key.length) >= 4 && (key.startsWith(k) || k.startsWith(key)));
  const mine = existing.map((n) => n.match(BANK_LABEL)?.[1]).find((b) => b && same(canonBank(b)));
  return (mine ?? bank).replace(/\//g, "-").trim();
}

/**
 * One label per bank across every office and every kind of email (owner, 2026-12-04: "tag each bank's emails, bankers
 * or application, with that bank's name so I can easily search for them"): IB/Bank/<bank>, next to the owner's own
 * IB/<office>/Bank/<bank> labels, reusing their name for the bank ("Houlihan").
 */
export const bankLabel = (bank: string, existing: string[]) => `IB/Bank/${bankSegment(bank, existing)}`;

/** The office part of a banker's labels: their region, or Texas from the location (TX desks: Houston / Dallas). */
export function officeCode(c: Pick<Contact, "region" | "location">): string | undefined {
  if (c.region !== "Other") return c.region;
  return officeOf(c.location ?? "") === "TX" ? "TX" : undefined;
}

/** A desk's office (bankDesks: "SF", "Texas"…) as it appears in labels. */
export const labelOffice = (office: string) => (office === "Texas" ? "TX" : office);

/** The bank label names in your Gmail (IB/Bank/…, IB/SF/Bank/…), kept so Coverage's links open the label you have. */
export const knownBankLabels = (names: string[]) => [...new Set(names.filter((n) => BANK_LABEL.test(n)))].sort().slice(0, 400);

/** Gmail, opened on every email with this bank (the IB/Bank/<bank> label). */
export const bankGmailUrl = (bank: string, known: string[] = []) => gmailLabelUrl(bankLabel(bank, known));
/** Gmail, opened on the bankers you emailed at one office of a bank (IB/<office>/Bank/<bank>). */
export const officeGmailUrl = (bank: string, office: string, known: string[] = []) => gmailLabelUrl(`IB/${labelOffice(office)}/Bank/${bankSegment(bank, known)}`);

export function wantedLabels(c: Contact, rules: GmailLabelSettings, existing: string[]): string[] {
  const out: string[] = [];
  if (rules.state) {
    const s = stateLabel(c);
    if (s) out.push(s);
  }
  if (rules.bank !== false && c.bank) out.push(bankLabel(c.bank, existing));
  const office = officeCode(c);
  if (rules.office && office) {
    out.push(`IB/${office}`);
    if (c.bank) out.push(`IB/${office}/Bank/${bankSegment(c.bank, existing)}`);
    const team = teamOf(c);
    if (team) out.push(`IB/${office}/Group/${team.replace(/\//g, "-")}`);
  }
  return out;
}

/** The labels a draft (or a just-scheduled email) should carry: bank / office / group, never a state label. */
export const placeLabels = (c: Contact, rules: GmailLabelSettings, existing: string[]) => wantedLabels(c, { ...rules, state: false }, existing);

/**
 * Application emails (confirmations, interviews…: `job.emails`, message ids) get the firm's bank label too. `current` =
 * each message's label NAMES (messages Gmail no longer has are left out).
 */
export function planAppLabels(jobs: JobApplication[], rules: GmailLabelSettings, current: Map<string, string[]>, existing: string[]): LabelChange[] {
  if (rules.bank === false) return [];
  const out: LabelChange[] = [];
  for (const j of jobs) {
    if (!j.company?.trim()) continue;
    const label = bankLabel(j.company, existing);
    for (const e of j.emails ?? []) {
      const have = current.get(e.id);
      if (!have || have.includes(label)) continue;
      out.push({ threadId: "", messageId: e.id, contactId: `job:${j.id}`, name: `${j.company} application`, subject: e.subject, add: [label], remove: [], why: j.role });
    }
  }
  return out;
}

/** `applied` after some changes were made (forward) or undone (back). */
export function nextApplied(applied: Record<string, string>, changes: Pick<LabelChange, "contactId" | "add" | "remove">[], undo = false): Record<string, string> {
  const out = { ...applied };
  for (const ch of changes) {
    const added = (undo ? ch.remove : ch.add).find((l) => ACTION_SET.has(l));
    const removed = (undo ? ch.add : ch.remove).find((l) => ACTION_SET.has(l));
    if (added) out[ch.contactId] = added;
    else if (removed && out[ch.contactId] === removed) delete out[ch.contactId];
  }
  return out;
}

/** Threads to label: ones you wrote in (cold outreach and replies), from the conversation Coverage keeps per person. */
export const threadsOf = (c: Contact) => [...new Set([...(c.mail?.messages ?? []).filter((m) => m.dir === "out").map((m) => m.threadId), ...(c.threadId ? [c.threadId] : [])])];

/** One thread (or, with `draftId`, one Gmail draft; with `messageId`, one message) to change, and why. */
export type LabelChange = { threadId: string; draftId?: string; messageId?: string; contactId: string; name: string; subject: string; add: string[]; remove: string[]; why?: string };

/** What would change, given each thread's current label NAMES. */
export function planLabels(contacts: Contact[], rules: GmailLabelSettings, current: Map<string, string[]>, existing: string[]): LabelChange[] {
  const out: LabelChange[] = [];
  for (const c of contacts) {
    if (c.mail?.otherPerson) continue;
    const want = wantedLabels(c, rules, existing);
    // A follow-up draft waiting in the thread keeps its action label; otherwise the email went out, so the one
    // Coverage put on comes off (never one you added yourself).
    const draftInThread = !!pendingFollowUpDraft(c);
    const mine = rules.applied?.[c.id];
    for (const t of threadsOf(c)) {
      const have = current.get(t);
      if (!have) continue;
      const add = want.filter((l) => !have.includes(l));
      const remove = [
        ...(rules.state ? have.filter((l) => STATE_SET.has(l) && !want.includes(l)) : []),
        ...(rules.action !== false && !draftInThread && mine && have.includes(mine) ? [mine] : []),
      ];
      if (add.length || remove.length) {
        const subject = c.mail?.messages.find((m) => m.threadId === t)?.subject ?? c.draft?.subject ?? "";
        out.push({ threadId: t, contactId: c.id, name: c.name, subject, add, remove });
      }
    }
  }
  return out;
}
