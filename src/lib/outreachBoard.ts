import { inTaste, tasteRank, type Taste } from "./taste";
import type { BankMeta, Contact, Settings } from "./types";
import type { ContactTable } from "./workbook";
import type { TargetBank } from "./banks";
import { buildCoverage, type CoverageSettings } from "./coverage";
import { DESK_PRESETS, locationMatches } from "./desks";
import { onThisDesk } from "./bankDesks";
import { PRESTIGE, officeSlots, officesFor } from "./bankWork";
import { isPrivateEquity } from "./bankTabs";
import { emailUsable } from "./outreach";
import { pendingSend } from "./followups";
import { tierIndex } from "./segments";

/**
 * The Outreach home's board (owner, 2026-11-27: "rank based on prestige & people missing, darker the more people
 * you're missing"). Per bank and office you recruit for: how many people you still need to email to reach your cap
 * (`followUp.livePerBank`), counting anyone already emailed and waiting AND anyone found but not emailed yet (they're
 * on their way). Then the people at the bank by step: no verified email yet → ready to draft → drafted, not queued.
 * Pure: the page passes the coverage rows (`boardInputs`), the check script passes made-up ones.
 */
export interface BoardOffice {
  office: string;
  team: string;
  /** Emailed, waiting on a reply. */
  awaiting: number;
  /** Found, not emailed yet. */
  found: number;
  /** People still to find and email here (0 when someone is live / referred you, or the cap is met). */
  missing: number;
  full: boolean;
}

export interface BoardRow {
  key: string;
  bank: string;
  tier?: string;
  /** 0–1: your stars on Bank coverage → Analytics, else the tier. */
  prestige: number;
  starred: boolean;
  offices: BoardOffice[];
  missing: number;
  /** 0 (nothing missing) … 4 (everyone missing): the row's shade. */
  shade: 0 | 1 | 2 | 3 | 4;
  /** Found, not emailed (not moved on). */
  found: Contact[];
  needEmail: Contact[];
  ready: Contact[];
  /** VP+ without a tie (your rule): drafting skips them unless you tick "Include VP+" on Drafts. */
  held: Contact[];
  /** Drafted, not queued to send yet. */
  drafted: Contact[];
  score: number;
  /**
   * Most banks let you apply to one office (owner, 2026-12-16): "picked" = you chose this bank's desks
   * (`coverage.deskPick`), "one" = only one office anyway, "several" = more than one and you haven't picked (warned).
   */
  officeChoice: "picked" | "one" | "several";
  /** Found, not emailed, at an office you're not going for here (or no office known): kept off the steps. */
  elsewhere: Contact[];
  /** The Process tracker column (`applied`, `first`, `superday`, `offer`, `closed`…), when known. */
  column?: string;
  /** Your last HR screener there (lib/meetings.ts): networking eases off, like at first round. */
  screenAt?: string;
}

export interface BoardInput {
  key: string;
  name: string;
  tier?: string;
  allContacts: Contact[];
  offices: { office: string; team: string }[];
  /** You picked this bank's desks yourself. */
  picked?: boolean;
  column?: string;
  screenAt?: string;
}

/** Interviewing / offer ("a strong process", owner 2026-12-16) or closed: Outreach home leaves these banks out. */
export type ProcessState = "active" | "running" | "closed";
export function processState(column?: string): ProcessState {
  if (column === "first" || column === "superday" || column === "offer") return "running";
  if (column === "closed") return "closed";
  return "active";
}

/** A referral in the last week: someone at the bank referred you (`contact.referral.at`) within 7 days. */
export const ACTIVE_REFERRAL_DAYS = 7;
export function activeReferral(contacts: Contact[], now = Date.now()): Contact | undefined {
  const since = now - ACTIVE_REFERRAL_DAYS * 86_400_000;
  return contacts.filter((c) => c.referral?.at && Date.parse(c.referral.at) >= since).sort((a, b) => Date.parse(b.referral!.at) - Date.parse(a.referral!.at))[0];
}

/**
 * Why Outreach home keeps a bank out of the steps (owner, 2026-12-17: "a bigger subsection… call it filtered banks"):
 * you dismissed it, someone there referred you this week, you're at first round or later, or the process closed.
 * Undefined = the bank stays in the steps. Your dismissal wins, then the referral, then the Process column, then an HR
 * screener (owner, 2026-12-24: it "acts sort of like a 1st round", so networking eases off until you bring it back).
 */
export type FilterReason = "dismissed" | "referred" | "running" | "screen" | "closed";
export function filterReason(row: Pick<BoardRow, "key" | "column" | "screenAt">, contacts: Contact[], dismissed: Record<string, string> | undefined, now = Date.now()): FilterReason | undefined {
  if (dismissed?.[row.key]) return "dismissed";
  if (activeReferral(contacts, now)) return "referred";
  const st = processState(row.column);
  return st === "active" ? (row.screenAt ? "screen" : undefined) : st;
}

const notEmailed = (c: Contact) => (c.status === "new" || c.status === "drafted") && !c.sentAt;
/** Already on its way (followups.ts#pendingSend: the same test as the desk dashboard and Follow-ups). */
const queued = (c: Contact, now = Date.now()) => !!pendingSend(c, now);

export function shadeFor(missing: number, total: number): BoardRow["shade"] {
  if (missing <= 0 || total <= 0) return 0;
  return Math.max(1, Math.min(4, Math.ceil((4 * missing) / total))) as BoardRow["shade"];
}

export function outreachBoard(inputs: BoardInput[], opts: { cap: number; stars?: Record<string, number>; now?: number; held?: (c: Contact) => boolean; taste?: Taste | null }): BoardRow[] {
  const isHeld = opts.held ?? (() => false);
  const cap = Math.max(1, opts.cap);
  const rows = inputs.map((r): BoardRow => {
    const desks = r.offices.map((o) => ({ office: o.office, team: o.team }));
    // Two teams at one office split its people by team (lib/bankDesks.ts#onThisDesk); one desk per office = everyone there.
    const offices = desks.map((d): BoardOffice => {
      const here = r.allContacts.filter((c) => onThisDesk(c, d, desks));
      const s = officeSlots(here, [d], cap, opts.now)[0];
      const found = here.filter(notEmailed).length;
      return { office: d.office, team: d.team, awaiting: s.awaiting.length, found, missing: s.full ? 0 : Math.max(0, cap - s.awaiting.length - found), full: s.full };
    });
    const atTarget = (c: Contact) => !desks.length || desks.some((d) => locationMatches(d.office, c));
    const notYet = r.allContacts.filter(notEmailed);
    const found = notYet.filter(atTarget);
    const elsewhere = notYet.filter((c) => !atTarget(c));
    const officeCount = new Set(desks.map((d) => d.office)).size;
    const missing = offices.reduce((n, o) => n + o.missing, 0);
    const stars = opts.stars?.[r.key];
    const prestige = stars ? stars / 5 : (PRESTIGE[r.tier ?? ""] ?? 0.4);
    const total = cap * Math.max(1, offices.length);
    return {
      key: r.key,
      bank: r.name,
      tier: r.tier,
      prestige,
      starred: !!stars || inTaste(opts.taste, r.key),
      offices,
      missing,
      shade: shadeFor(missing, total),
      found,
      needEmail: found.filter((c) => !emailUsable(c)),
      // A draft you deleted in Gmail = no (lib/deletedDraft.ts): not "ready" again until you bring it back.
      ready: found.filter((c) => emailUsable(c) && !c.draft && !c.deletedDraft && !isHeld(c) && !queued(c, opts.now)),
      held: found.filter((c) => emailUsable(c) && !c.draft && isHeld(c)),
      drafted: found.filter((c) => !!c.draft && !queued(c, opts.now)),
      // Prestige first, then how much is missing (a share, so a 1-office bank isn't buried).
      score: prestige * 0.7 + (missing / total) * 0.3,
      officeChoice: r.picked ? "picked" : officeCount > 1 ? "several" : "one",
      elsewhere,
      column: r.column,
      screenAt: r.screenAt,
    };
  });
  // Your top 10 first, in your order (recruiting taste); then banks with room, then prestige.
  return rows.sort(
    (a, b) =>
      tasteRank(opts.taste, a.key) - tasteRank(opts.taste, b.key) ||
      Number(b.missing > 0) - Number(a.missing > 0) ||
      b.score - a.score ||
      Number(b.starred) - Number(a.starred) ||
      b.missing - a.missing ||
      a.bank.localeCompare(b.bank),
  );
}

/**
 * What a bank needs next on Outreach home (owner, 2026-12-15: sections instead of one long list): ready = people to
 * email (or drafts to schedule) → emails = found people with no checked address → people = room left, nobody to email
 * → full = enough people there. `check:pageviews`.
 */
export type BoardSectionId = "ready" | "emails" | "people" | "full";
export function boardSection(r: Pick<BoardRow, "ready" | "drafted" | "needEmail" | "missing">): BoardSectionId {
  if (r.ready.length || r.drafted.length) return "ready";
  if (r.needEmail.length) return "emails";
  if (r.missing > 0) return "people";
  return "full";
}

/**
 * The board's inputs from your data: the same banks as Bank coverage (not hidden, not PE, offered somewhere). A bank
 * with no tier on your lists gets the built-in one (Goldman = bulge bracket), so prestige still ranks it.
 */
export function boardInputs(s: { contacts: Contact[]; tables: ContactTable[]; targets: TargetBank[]; coverage: CoverageSettings; banks: Record<string, BankMeta>; followUp: Settings["followUp"] }): BoardInput[] {
  const tiers = tierIndex(s.targets, s.coverage.added ?? []);
  return buildCoverage(s)
    .filter((r) => r.bucket !== "hidden" && !r.notOffered && !isPrivateEquity(r.tier))
    .map((r) => ({ key: r.key, name: r.name, tier: r.tier || tiers.get(r.key), allContacts: r.allContacts, offices: officesFor(r.name, r.desks, DESK_PRESETS, r.specialty?.teams) }))
    .filter((r) => r.offices.length);
}

/** Stars from Bank coverage → Analytics, by bank key. */
export function starsOf(coverage: CoverageSettings): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(coverage.ratings ?? {})) if (v?.stars) out[k] = v.stars;
  return out;
}
