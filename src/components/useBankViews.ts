"use client";

import { useMemo, useState } from "react";
import { bankKey, useStore } from "@/lib/store";
import { nextAction } from "@/lib/followups";
import { bankTally, focusOn, targetDesks, type BankTally, type Desk, type WarmOf } from "@/lib/bankDesks";
import { relationshipItem } from "@/lib/reminders";
import { LABELS } from "@/lib/digestFormat";
import { buildCoverage, type CoverageRow, type FirmRating } from "@/lib/coverage";
import { DESK_PRESETS } from "@/lib/desks";
import { bankUrgency, bankWork, officeSlots, officesFor, relationshipKind, wasEmailed, type OfficeSlot } from "@/lib/bankWork";
import { bankHealth, type BankHealth } from "@/lib/bankHealth";
import { appState } from "@/lib/nightProgress";
import { columnFor, isBankFirm, placeKey, type Cycle } from "@/lib/processTracker";
import { appRowForCycle, targetSummer } from "@/lib/programs";
import { canonBank } from "@/lib/banks";
import { screenAt } from "@/lib/meetings";
import { isPrivateEquity } from "@/lib/bankTabs";
import type { ProgressBank } from "@/lib/digestFormat";
import type { Contact } from "@/lib/types";
import type { BankDetailView } from "./BankDetail";
import { toggleTasteFirm, useTaste } from "@/lib/tasteActions";
import { inTaste, tasteOffices, tasteRank, tasteTeams, type Taste } from "@/lib/taste";

type State = ReturnType<typeof useStore.getState>;
import { vpPlusWarning } from "@/lib/seniority";
import { rulesOf } from "@/lib/outreach";

/**
 * Every bank you're tracking with what the Process tracker and Bank coverage show for it (owner, 2026-11-21):
 * health (lib/bankHealth.ts), urgency incl. the earliest application deadline you track there, the column it sits in,
 * the application state, offices and how full they are, and the target number of contacts.
 */
export interface BankView extends BankDetailView {
  health: BankHealth;
  slots: OfficeSlot[];
  column: { id: string; set: boolean };
  app: ProgressBank["app"];
  /** Contacts you want at this bank (yours, else the cap × the offices you recruit for). */
  target: number;
  targetSet: boolean;
  emailed: number;
  starred: boolean;
  /** Place in your top 10 (0 = first), 99 = not in it. Lists sort by this first. */
  topRank: number;
  deadline?: string;
  /** Your last HR screener here (lib/meetings.ts). */
  screenAt?: string;
  pe: boolean;
  /** Not a bank (RCLCO): hidden behind "Other firms" unless you say it is one. */
  other: boolean;
  /** The color score shown: yours (`coverage.processColor`) when set, else the health score. */
  color: number | null;
  colorSet: boolean;
  /** This cycle has an application / program here, or you placed it on this cycle's board. */
  inCycle: boolean;
  /** You pinned which board(s) it is on (`coverage.processCycle`). */
  pinned: boolean;
  /** Your usual desks here (the plan's, else DESK_PRESETS where it hires). */
  deskBase: Desk[];
  /** The desks counted: deskBase, or your pick for this bank, narrowed by the focus. */
  desks: Desk[];
  /** Emailed / outstanding of cap × desks / live, over `desks` only (lib/bankDesks.ts). */
  tally: BankTally;
  /** A focus is on and no desk here matches it. */
  outOfFocus: boolean;
}

const NO_RATINGS: Record<string, FirmRating> = {};

/** Is a bank on this cycle's board? Your pin (a year or "both") wins; else the target board always, the other when used. */
export function onBoard(pin: number | "both" | undefined, cyc: Cycle, usedHere: boolean) {
  if (pin === "both") return true;
  if (typeof pin === "number") return pin === cyc.cycle;
  return cyc.cycle === cyc.target || usedHere;
}

/** Pin a bank to one Process tracker board (a summer year), both, or back to automatic (null). */
export function setBoard(key: string, pin: number | "both" | null) {
  useStore.getState().setCoverage((c) => {
    const m = { ...(c.processCycle ?? {}) };
    if (pin === null) delete m[key];
    else m[key] = pin;
    return { ...c, processCycle: m };
  });
}
const CLOSED = new Set(["rejected", "withdrawn", "offer"]);

/** The last few answers (Home, Process, Bank coverage and a bank's page ask the same question one after another). */
let recent: { inputs: unknown[]; out: { views: BankView[]; rows: CoverageRow[]; cycle: Cycle } }[] = [];

/**
 * `scoped`: the recruiting plan's desks decide which banks are listed (Bank coverage). Unscoped: every bank on your
 * list that isn't hidden (the Process tracker: a bank never vanishes because a desk filter doesn't reach it).
 */
export function useBankViews(scoped: boolean, cycleYear?: number): { views: BankView[]; rows: CoverageRow[]; cycle: Cycle } {
  const contacts = useStore((s) => s.contacts);
  const tables = useStore((s) => s.tables);
  const targets = useStore((s) => s.targets);
  const coverage = useStore((s) => s.coverage);
  const banks = useStore((s) => s.banks);
  const followUp = useStore((s) => s.settings.followUp);
  const outreachRules = useStore((s) => s.settings.outreach);
  const jobs = useStore((s) => s.apply.jobs);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const classYear = useStore((s) => s.settings.profile.year);
  const taste = useTaste();
  // "Now" for deadlines and live / awaiting: fixed per mount (the page re-reads it when you come back).
  // (To the minute, so the next page showing the same banks gets the same answer back instead of working it out again.)
  const [now] = useState(() => Math.floor(Date.now() / 60_000) * 60_000);
  return useMemo(
    () => bankViews({ contacts, tables, targets, coverage, banks, followUp, outreachRules, jobs, gradDate, classYear, scoped, cycleYear, now, taste }),
    [contacts, tables, targets, coverage, banks, followUp, outreachRules, jobs, gradDate, classYear, scoped, cycleYear, now, taste],
  );
}

function bankViews(args: {
  contacts: Contact[];
  tables: State["tables"];
  targets: State["targets"];
  coverage: State["coverage"];
  banks: State["banks"];
  followUp: State["settings"]["followUp"];
  outreachRules: State["settings"]["outreach"];
  jobs: State["apply"]["jobs"];
  gradDate: string;
  classYear: string;
  scoped: boolean;
  cycleYear: number | undefined;
  now: number;
  taste: Taste | null;
}) {
  const { contacts, tables, targets, coverage, banks, followUp, outreachRules, jobs, gradDate, classYear, scoped, cycleYear, now, taste } = args;
  const inputs = Object.values(args);
  const hit = recent.find((x) => x.inputs.every((v, i) => Object.is(v, inputs[i])));
  if (hit) return hit.out;
  const target = targetSummer([gradDate, classYear]);
  const cyc: Cycle = { cycle: cycleYear ?? target, target };
  const rows = buildCoverage({ contacts, tables, targets, coverage: scoped ? coverage : { ...coverage, plan: undefined }, banks, followUp });
  const ratings = coverage.ratings ?? NO_RATINGS;
  const cap = Math.max(1, followUp.livePerBank);
  const warmOf = warmRule(now);
  // VP+ with no tie (your rule; outreachRun#seniorBlocked): shown as held on the bank page, never offered to email.
  const rules = rulesOf({ outreach: outreachRules });
  const held = (c: Contact) => {
    const w = vpPlusWarning(c, rules);
    return !!w && !w.tie;
  };
  const views: BankView[] = [];
  for (const r of rows) {
    if (r.bucket === "hidden" || (scoped && r.notOffered)) continue;
    const empty = r.desks.find((d) => d.state === "empty")?.target;
    const w = bankWork({ name: r.name, contacts: r.allContacts, allContacts: contacts, banks, followUp, emptyDesk: empty, now });
    const deadline = jobs
      .filter((j) => canonBank(j.company) === r.key && !CLOSED.has(j.status) && j.deadline && Date.parse(j.deadline) >= now - 86_400_000)
      .map((j) => j.deadline!)
      .sort()[0];
    // Only this cycle's summer analyst applications count (an insight program isn't one).
    const applied = (r.applied ?? []).filter((a) => appRowForCycle(a.program, cyc.cycle, cyc.target));
    const u = bankUrgency({ tier: r.tier, applied, name: r.name }, w, { stars: ratings[r.key]?.stars, timeline: deadline ? { deadline } : undefined, now });
    const offices = officesFor(r.name, r.desks, DESK_PRESETS, r.specialty?.teams);
    const deskBase = offices.map((o) => ({ office: o.office, team: o.team }));
    const desks = targetDesks(deskBase, coverage.deskPick?.[r.key], coverage.deskFocus, inTaste(taste, r.key) ? { teams: tasteTeams(taste, r.key), offices: tasteOffices(taste, r.key) } : undefined);
    const tally = bankTally(r.allContacts, desks, cap, (c) => nextAction(c, followUp, banks[bankKey(c.bank, c.region)]), now, warmOf, held);
    const slots = officeSlots(r.allContacts, offices, cap, now);
    const set = coverage.processTargets?.[r.key];
    const health = bankHealth(r.allContacts);
    const mine = coverage.processColor?.[r.key];
    const column = columnFor(r, coverage, jobs, cyc);
    const app = appState(r, jobs, cyc);
    views.push({
      r,
      w,
      u,
      people: r.allContacts,
      unsorted: [],
      health,
      slots,
      column,
      app,
      target: set ?? cap * Math.max(1, offices.length),
      targetSet: set !== undefined,
      emailed: r.allContacts.filter(wasEmailed).length,
      // Starred = one of your top 10 (recruiting taste, owner 2026-12-13).
      starred: inTaste(taste, r.key),
      topRank: tasteRank(taste, r.key),
      deadline,
      screenAt: screenAt(coverage.meetings, r.key),
      pe: isPrivateEquity(r.tier),
      other: !isBankFirm(r, coverage),
      color: mine ?? health.score,
      colorSet: mine !== undefined,
      pinned: coverage.processCycle?.[r.key] !== undefined,
      deskBase,
      desks,
      tally,
      outOfFocus: focusOn(coverage.deskFocus) && !desks.length,
      inCycle: onBoard(coverage.processCycle?.[r.key], cyc, !!app || column.set || !!coverage.processAt?.[placeKey(r.key, cyc)]),
    });
  }
  const out = { views, rows, cycle: cyc };
  recent = [{ inputs, out }, ...recent].slice(0, 3);
  return out;
}

/** Star / unstar a bank = add it to / take it off your top 10 (lib/tasteActions.ts; an 11th asks which to replace). */
export function toggleStar(key: string, name?: string) {
  toggleTasteFirm(key, name);
}

/** Move a bank to a Process tracker column (null = back to the automatic guess), on one cycle's board. */
export function moveToColumn(key: string, column: string | null, cyc?: Cycle) {
  const k = placeKey(key, cyc);
  useStore.getState().setCoverage((c) => {
    const at = { ...(c.processAt ?? {}) };
    if (column) at[k] = column;
    else delete at[k];
    return { ...c, processAt: at };
  });
}

/** The number of contacts you want at a bank (null = back to the default). */
export function setTarget(key: string, n: number | null) {
  useStore.getState().setCoverage((c) => {
    const t = { ...(c.processTargets ?? {}) };
    if (n === null || !Number.isFinite(n)) delete t[key];
    else t[key] = Math.max(0, Math.min(50, Math.round(n)));
    return { ...c, processTargets: t };
  });
}

/** Your own color for a bank, as a health score (null = back to automatic). */
export function setColor(key: string, score: number | null) {
  useStore.getState().setCoverage((c) => {
    const m = { ...(c.processColor ?? {}) };
    if (score === null) delete m[key];
    else m[key] = Math.max(0, Math.min(100, Math.round(score)));
    return { ...c, processColor: m };
  });
}

/** Mark a firm as a bank / not a bank (null = automatic). */
export function setFirmKind(key: string, kind: "bank" | "other" | null) {
  useStore.getState().setCoverage((c) => {
    const m = { ...(c.firmKind ?? {}) };
    if (kind === null) delete m[key];
    else m[key] = kind;
    return { ...c, firmKind: m };
  });
}

/** Short words for a desk's warm to-dos (the 9 PM text's relationship labels, same rules as "What to do here"). */
const WARM_WORDS: Record<string, string> = {
  [LABELS.thankToday]: "Thank-you (call today)",
  [LABELS.infoSession]: "Info session thank-you",
  [LABELS.thankOwed]: "Thank-you owed",
  [LABELS.replyOwed]: "They wrote back: reply",
  [LABELS.checkIn]: "Check in",
  [LABELS.quiet]: "Went quiet: nudge",
};

function warmRule(now: number): WarmOf {
  const d = new Date(now);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return (c) => {
    if (c.status === "ignored") return null;
    const rel = relationshipItem(c, today, end);
    const kind = rel && relationshipKind(rel.label);
    return kind && rel ? { kind, what: WARM_WORDS[rel.label] ?? rel.label } : null;
  };
}
