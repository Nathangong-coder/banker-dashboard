import type { BankMeta, Contact, Region, Settings } from "./types";
import type { ContactTable } from "./workbook";
import { STARTER_TARGETS, canonBank, type Application, type TargetBank } from "./banks";
import { LIVE_STATUSES, nextAction } from "./followups";
import { DAY } from "./util";
import { DEFAULT_OFFICES_PER_BANK, activeDesks, deskOffice, deskStatus, inScope, pickOffices, targetAppliesTo, type DeskStatus, type DeskTarget } from "./desks";
import { specialtyOf, type Specialty } from "./specialty";
import { inferTeam } from "./locationTeam";
import { applyNote } from "./offices";

export type Bucket = "reached" | "ready" | "cold" | "hidden";

/**
 * The four columns on Bank coverage. Reached banks split by whether there's room to email more people:
 * awaiting = as many people emailed as the cap allows (on every desk you're applying to), could_max = room left
 * (e.g. 1 of 2), not_reached = contacts but nobody emailed, cold = no contacts.
 */
export type Stage = "awaiting" | "could_max" | "not_reached" | "cold";

export interface CoverageRow {
  key: string;
  name: string;
  tier?: string;
  bucket: Bucket;
  /** Contacts on the checked desks (every contact at the bank when no desk is checked). Counts below are over these. */
  contacts: Contact[];
  /** Every contact at the bank, whatever their desk. */
  allContacts: Contact[];
  /** Unscoped totals, so a card can say "+3 contacts on other desks". */
  all: { reached: number; contacts: number };
  reached: number;
  replied: number;
  live: number;
  withEmail: number;
  regions: Record<Region, number>;
  lastOutreach?: string;
  due: number;
  /** Reached out, but nobody replied and nothing's in flight for 3+ weeks. */
  quiet: boolean;
  /** The recruiting plan's desks that apply to this bank, and where each stands. */
  desks: DeskStatus[];
  /** Every checked desk that applies here is at an office the bank doesn't hire into. Left out of the counts. */
  notOffered: boolean;
  /**
   * Offices the checked desks reach at this bank (only ones it hires into), and the ones being applied to: at most
   * `cap` (you can usually apply to 2). `note` = the COVERAGE tab's "# offices/groups you can apply to".
   */
  offices: { all: string[]; picked: string[]; cap: number; note?: string };
  /** Submitted summer analyst applications to this firm (from the applications tab). */
  applied?: Application[];
  /** A specialist firm's teams (lib/specialty.ts); desks for other teams are "not offered". */
  specialty?: Specialty;
  /** Which of the four columns it's in (hidden banks keep the stage they'd have). */
  stage: Stage;
  /** People emailed vs. how many the cap allows here (cap × desks being applied to; just the cap with no desks). */
  slots: { emailed: number; max: number };
}

export type CoverageSettings = {
  hidden: string[];
  added: TargetBank[];
  includeStarter: boolean;
  plan?: DeskTarget[];
  /** How many offices you can apply to per bank (default 2). */
  officesPerBank?: number;
  /** Offices picked by hand per bank (canonBank key → ["SF", "NY"]); otherwise picked automatically. */
  officePick?: Record<string, string[]>;
  /** Specialist-firm teams set by hand (canonBank key → teams; null = full-service, overriding the built-in list). */
  specialty?: Record<string, string[] | null>;
  /** Your own rating of each firm (canonBank key), shown next to the computed score on /firms. */
  ratings?: Record<string, FirmRating>;
  /** Coffee-chat bank briefs (/prep, components/BankBrief.tsx), cached per canonBank key until "Refresh". */
  bankBriefs?: Record<string, BankBrief>;
  /**
   * Stages set by hand on the coverage board ("referral" | "chatted" | "emailed" | "outreach" | "cold"), keyed by
   * `bankWork.ts#stageKey`: canonBank key, or key|office|team for one desk. They win over the stage the contacts imply.
   */
  stages?: Record<string, string>;
  /** Process tracker (owner, 2026-11-21; lib/processTracker.ts): bank key → column id, set by dragging. */
  processAt?: Record<string, string>;
  /**
   * Which Process tracker board a bank is on, by hand (owner, 2026-11-22: "can't move something from 2028 to 2027"):
   * a summer year = only that board, "both" = both. Unset = the automatic rule (the target summer always; the year
   * before when there's an application or you placed it there).
   */
  processCycle?: Record<string, number | "both">;
  /** Starred ("most tracked") banks: bank key → true. The 9 PM text's Big banks message lists these first. */
  processStars?: Record<string, boolean>;
  /** Target number of contacts per bank (like the workbook's ACTIVE BAY tab). */
  processTargets?: Record<string, number>;
  /**
   * The desks you target at a bank, set by you (bank page → Desks): bank key → desk ids "SF|Tech". Overrides the
   * plan's desks for that bank only (owner, 2026-12-04: "adjust each bank to only 1 team / location").
   */
  deskPick?: Record<string, string[]>;
  /** Banks you dismissed from Outreach home (key → when), shown under "Filtered banks" with Bring back. */
  outreachDismissed?: Record<string, string>;
  /** Narrow every bank to some offices / teams on the Process board and bank pages (lib/bankDesks.ts). */
  deskFocus?: { offices?: string[]; teams?: string[] };
  /** Your own color for a bank on the Process tracker, as a health score 0–100 (owner: a chat that went badly). */
  processColor?: Record<string, number>;
  /** A firm's tier set by you (Corrections), over what your lists say. */
  tierOf?: Record<string, string>;
  /** Office facts set by you (Corrections), "<bank key>|<office code>" → hires / teams (lib/offices.ts). */
  officeFacts?: Record<string, { hires?: boolean; teams?: string }>;
  /** Saved views on Bank coverage (docs/DESIGN.md L-4): which offices show, etc. View id → view. */
  views?: Record<string, import("./coverageGrid").CoverageView>;
  /** Things to think about (app/think, lib/thinkAbout.ts): reminders you added, and your done / new date on found ones. */
  reminders?: Record<string, import("./thinkAbout").Reminder>;
  /** When each bank's Summer Analyst application opened (lib/applied.ts#OpenedAt). Bank key → date + where it came from. */
  opened?: Record<string, import("./applied").OpenedAt>;
  /** What each meeting was: chat, interview, HR screener or neither, and your answers (lib/meetings.ts). Event id → record. */
  meetings?: import("./meetings").Meetings;
  /** Application emails (lib/applyAsks.ts): what you decided per firm (not needed, drafted, asked). Bank key → decision. */
  asks?: import("./applyAsks").Asks;
  /** Banks you put back on Outreach after an HR screener (key → when). */
  screenOk?: Record<string, string>;
  /** A firm is / isn't a bank, set by you (else: a tier from your lists, or a known bank = bank; anything else = other). */
  firmKind?: Record<string, "bank" | "other">;
  /** Company record facts (the bank page's Edit, lib/firmProfile.ts): name, links, about text. Bank key → profile. */
  firms?: Record<string, import("./firmProfile").FirmProfile>;
  /** The tracker's columns in order (default PROCESS_COLUMNS). */
  processColumns?: { id: string; label: string; hint?: string }[];
};

/** A deal the bank advised on, found in web results (api/prep/bank). Every field comes from a cited source. */
export interface BriefDeal {
  target: string;
  acquirer: string;
  /** "$2.1B", or "undisclosed". */
  value: string;
  date: string;
  subVertical: string;
  /** "advised the seller", "financial advisor to Adobe"… */
  bankRole: string;
  whyNotable: string;
  /** One line the student could say or ask in a chat. */
  talkingPoint: string;
  sourceTitle: string;
  sourceLink: string;
}

/** "Recent deals + why this bank" for coffee chats with someone at `bank`. */
export interface BankBrief {
  bank: string;
  generatedAt: string;
  /** The sub-verticals searched (from settings.prep.interests at the time). */
  interests: string[];
  deals: BriefDeal[];
  /** What the search turned up when no deal could be supported ("not found in results"). */
  dealsNote?: string;
  why: {
    bullets: { text: string; fromNotes: boolean; source?: string }[];
    spoken: string;
    /** No notes of yours went in: a version anyone could use. */
    generic: boolean;
  };
  sources: { title: string; link: string }[];
}

export interface FirmRating {
  /** 1–5, your gut feel (culture, people, fit). */
  stars?: number;
  notes?: string;
  updatedAt: string;
}

const REACHED = new Set(["sent", "followed_up", "replied", "call_scheduled", "done"]);
const REPLIED = new Set(["replied", "call_scheduled", "done"]);

/** An email actually went out (a known sent date, or a status that implies one). */
const wasReached = (c: Contact) => !!c.sentAt || REACHED.has(c.status);

/**
 * Every bank the user could be recruiting at, from: contacts, bank tabs (even empty ones), target-list tabs,
 * hand-added banks, and (optionally) the starter IB list. Merged by canonical name.
 *
 * With desks checked in the plan, the view is scoped to them: banks no checked desk applies to drop out, and the
 * bucket and counts come only from contacts on a checked desk (a bank with NY Generalist people but nobody on
 * SF Tech is cold in an SF-Tech-only view). With nothing checked, every contact counts.
 */
export function buildCoverage(args: {
  contacts: Contact[];
  tables: ContactTable[];
  targets: TargetBank[];
  coverage: CoverageSettings;
  banks: Record<string, BankMeta>;
  followUp: Settings["followUp"];
}): CoverageRow[] {
  const { contacts, tables, targets, coverage, banks, followUp } = args;
  const rows = new Map<string, CoverageRow>();
  const ensure = (name: string, tier?: string) => {
    const key = canonBank(name);
    let r = rows.get(key);
    if (!r) {
      r = {
        key, name, tier, bucket: "cold", contacts: [], allContacts: [], all: { reached: 0, contacts: 0 }, reached: 0, replied: 0, live: 0, withEmail: 0,
        regions: { SF: 0, LA: 0, NY: 0, CHI: 0, Other: 0 }, due: 0, quiet: false, desks: [], notOffered: false,
        offices: { all: [], picked: [], cap: DEFAULT_OFFICES_PER_BANK },
        stage: "cold", slots: { emailed: 0, max: 0 },
      };
      rows.set(key, r);
    }
    if (!r.tier && tier) r.tier = tier;
    return r;
  };

  // Names from contacts win for display (that's how the user spells them).
  for (const c of contacts) ensure(c.bank).allContacts.push(c);
  for (const t of tables) if (!/^prospects$/i.test(t.sheet)) ensure(t.bank);
  for (const t of targets) {
    const r = ensure(t.name, t.tier);
    if (t.applied?.length) r.applied = [...(r.applied ?? []), ...t.applied];
  }
  for (const t of coverage.added) ensure(t.name, t.tier);
  if (coverage.includeStarter) for (const t of STARTER_TARGETS) ensure(t.name, t.tier);

  // Tiers you set on Corrections win over the lists.
  for (const [key, tier] of Object.entries(coverage.tierOf ?? {})) {
    const r = rows.get(key);
    if (r && tier) r.tier = tier;
  }
  const hidden = new Set(coverage.hidden);
  const active = activeDesks(coverage.plan);
  const cap = coverage.officesPerBank ?? DEFAULT_OFFICES_PER_BANK;
  const now = Date.now();
  const out: CoverageRow[] = [];
  for (const r of rows.values()) {
    const applicable = active.filter((t) => targetAppliesTo(t, r));
    if (active.length && !applicable.length && !hidden.has(r.key)) continue;
    // Only ~2 offices per bank: desks at offices you aren't applying to drop out of the scope and the counts.
    r.specialty = withEvidence(specialtyOf(r.name, coverage.specialty), r.applied);
    const statuses = applicable.map((t) => deskStatus(t, r.allContacts, r.name, r.specialty?.teams));
    // A desk that isn't offered here (no seats, or the office recruits another team) doesn't use up an office pick.
    const offered = applicable.filter((_, i) => statuses[i].state !== "not_offered");
    const picked = pickOffices(offered, r.allContacts, cap, coverage.officePick?.[r.key]);
    r.offices = { all: [...new Set(offered.map(deskOffice))], picked, cap, note: applyNote(r.name) };
    const applying = applicable.filter((t) => !offered.includes(t) || picked.includes(deskOffice(t)));
    r.contacts = active.length ? r.allContacts.filter((c) => inScope(c, applying)) : r.allContacts;
    r.all = { reached: r.allContacts.filter(wasReached).length, contacts: r.allContacts.length };
    let last = 0;
    for (const c of r.contacts) {
      if (wasReached(c)) r.reached++;
      if (REPLIED.has(c.status) || c.repliedAt) r.replied++;
      if (LIVE_STATUSES.has(c.status)) r.live++;
      if (c.email) r.withEmail++;
      r.regions[c.region]++;
      const t = new Date(c.lastTouchAt ?? c.sentAt ?? 0).getTime();
      if (t > last) last = t;
      const a = nextAction(c, followUp, banks[`${c.bank}|${c.region}`]);
      if (a.isDue && (a.kind === "follow_up" || a.kind === "move_on")) r.due++;
    }
    if (last) r.lastOutreach = new Date(last).toISOString();
    r.quiet = r.reached > 0 && r.replied === 0 && r.live === 0 && !!last && now - last > 21 * DAY;
    r.desks = statuses.map((d, i) => (applying.includes(applicable[i]) ? d : { ...d, state: "not_applying" as const }));
    r.notOffered = r.desks.length > 0 && r.desks.every((d) => d.state === "not_offered" || d.state === "not_applying");
    const working = r.contacts.filter((c) => c.status !== "ignored");
    r.bucket = hidden.has(r.key) ? "hidden" : r.reached > 0 ? "reached" : working.length > 0 ? "ready" : "cold";
    // Room to email more? Per desk being applied to when desks are checked (the cap is per desk), else for the bank.
    const perDesk = Math.max(1, followUp.livePerBank);
    const open = r.desks.filter((d) => d.state !== "not_offered" && d.state !== "not_applying");
    const emailedOn = (people: Contact[]) => people.filter(wasReached).length;
    r.slots = open.length
      ? { emailed: open.reduce((n, d) => n + Math.min(perDesk, emailedOn(d.people)), 0), max: perDesk * open.length }
      : { emailed: Math.min(r.reached, perDesk), max: perDesk };
    r.stage = r.reached > 0 ? (r.slots.emailed >= r.slots.max ? "awaiting" : "could_max") : working.length > 0 ? "not_reached" : "cold";
    // Your name for the firm (bank page → Edit) wins over the spelling in the sheet.
    const rename = coverage.firms?.[r.key]?.name?.trim();
    if (rename) r.name = rename;
    out.push(r);
  }
  return out;
}

export type ScoreUnit = "banks" | "desks";

/**
 * The scoreboard numbers. "banks" counts each bank once by its bucket. "desks" counts every (bank × checked desk)
 * pair once: emailed/replied = reached, ready/needs-email = ready, empty = cold ("not offered" desks don't count).
 */
export function scoreboard(rows: CoverageRow[], unit: ScoreUnit) {
  const visible = rows.filter((r) => r.bucket !== "hidden" && !r.notOffered);
  const counts = { reached: 0, ready: 0, cold: 0 };
  if (unit === "banks") for (const r of visible) counts[r.bucket as keyof typeof counts]++;
  else
    for (const r of visible)
      for (const d of r.desks) {
        if (d.state === "emailed" || d.state === "replied") counts.reached++;
        else if (d.state === "ready" || d.state === "needs_email") counts.ready++;
        else if (d.state === "empty") counts.cold++;
      }
  const total = counts.reached + counts.ready + counts.cold;
  const replied = unit === "banks" ? visible.filter((r) => r.replied > 0).length : visible.reduce((n, r) => n + r.desks.filter((d) => d.state === "replied").length, 0);
  return { ...counts, total, replied, pct: total ? Math.round((counts.reached / total) * 100) : 0 };
}

export const TIER_ORDER = ["Bulge Bracket", "Elite Boutique", "Middle Market", "Investment Bank", "Private Equity", "Venture Capital", "Hedge Fund", "Asset Management", "Quant Trading"];

export function tierRank(t?: string) {
  const i = t ? TIER_ORDER.indexOf(t) : -1;
  return i < 0 ? TIER_ORDER.length : i;
}

/** Emails that went out in [from, to): first emails by `sentAt`, plus the latest follow-up by `lastTouchAt`. */
export function outreachBetween(contacts: Contact[], from: number, to: number) {
  const inside = (d?: string) => {
    if (!d) return false;
    const t = new Date(d).getTime();
    return t >= from && t < to;
  };
  let n = 0;
  for (const c of contacts) {
    if (inside(c.sentAt)) n++;
    if (c.followUps > 0 && c.lastTouchAt !== c.sentAt && inside(c.lastTouchAt)) n++;
  }
  return n;
}

/**
 * Guardrail on the built-in specialty list: a team your own data shows at the firm always counts. Applying to a
 * "Technology Investment Banking" program at a firm listed as Healthcare means it has a Tech desk for you.
 */
export function withEvidence(sp: Specialty | undefined, applied?: Application[]): Specialty | undefined {
  if (!sp) return sp;
  const evidence: { team: string; from: string }[] = [];
  for (const a of applied ?? []) {
    const t = inferTeam(a.program);
    if (t && t.confidence === "high" && !sp.teams.includes(t.team) && t.team !== "M&A") evidence.push({ team: t.team, from: `your application (${a.program})` });
  }
  return evidence.length ? { ...sp, teams: [...new Set([...sp.teams, ...evidence.map((e) => e.team)])], evidence } : sp;
}
