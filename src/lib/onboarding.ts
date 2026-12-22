import { STARTER_TARGETS, canonBank, type TargetBank } from "./banks";
import type { DeskTarget } from "./desks";
import type { OutreachRules } from "./outreach";
import type { EmailHook, Settings } from "./types";
import { TASTE_MAX, type Taste } from "./taste";
import { SECTOR_TARGETS, defaultFirmsFor, sectorById, sectorFirmKeys, sectorGroups, sectorsOf, type SectorId } from "./sectors";

/**
 * Guided setup (owner, 2026-11-30: "I want to send this to a friend & he will need hella onboarding"): your year,
 * what you're recruiting for, and each recruiting CYCLE kept apart (a sophomore recruits for the sophomore summer now
 * and the junior summer analyst role next year: different timelines, different firms). International students get
 * sponsorship flags and firms from the other markets they can work in (Canada: the big five banks + PE / pensions).
 * Pure: the setup page (app/start) and `npm run check:onboarding` use it.
 */

/** The guided setup's steps (app/start). Most of the setup is bundled here; each section's tour does the rest. */
export const SETUP_STEPS = ["You", "Resume & LinkedIn", "Work authorization", "What you're recruiting for", "Top 10 firms", "Offices & timeline", "Your story", "Connect"] as const;

export type SchoolYear = "freshman" | "sophomore" | "junior" | "senior" | "masters";
export type CycleKind = "freshman" | "sophomore" | "junior" | "fulltime";
/** Months as "YYYY-MM". Typical timing, editable: every school and firm differs. */
export interface CycleTimeline {
  network?: string;
  apps?: string;
  interviews?: string;
}
export interface RecruitingCycle {
  /** The summer it's for (the start year for full-time). */
  summer: number;
  kind: CycleKind;
  roles: string[];
  offices: string[];
  teams: string[];
  /** Firm names as you picked them (matched by canonBank). */
  firms: string[];
  timeline: CycleTimeline;
}
export type WorkAuth = "citizen" | "sponsor" | "unsure";
export interface RecruitingProfile {
  year: SchoolYear;
  gradYear: number;
  cycles: RecruitingCycle[];
  /** The summer you're working on now (the default board, the Home card on top). */
  focus: number;
  workAuth: WorkAuth;
  /** Where you're from (free text: "Canada", "India"…). */
  homeCountry?: string;
  /** Other markets you could work in ("Canada", "UK"…): their firms are suggested. */
  alsoWork: string[];
  /** Your own word on a firm (canonBank key → sponsors or not); beats the built-in list. */
  sponsorship?: Record<string, "yes" | "no">;
  /**
   * The sectors you recruit for, in order (owner, 2026-12-17; ≤ 2 recommended): which firm lists setup offers, and what
   * job and people searches look for. Undefined = investment banking (accounts from before this).
   */
  sectors?: SectorId[];
  /**
   * The sophomore internship (owner, 2026-12-22: "on onboarding make sure to ask if they've found a sophomore
   * internship or not"): found = that cycle is done, so setup and the Process board drop it; looking = it's on
   * More → Sophomore summer, kept apart from the junior summer analyst process. Undefined = not asked (not a sophomore).
   */
  sophomore?: "looking" | "found";
}

export const YEAR_LABEL: Record<SchoolYear, string> = {
  freshman: "Freshman",
  sophomore: "Sophomore",
  junior: "Junior",
  senior: "Senior",
  masters: "Master's / other",
};
export const CYCLE_LABEL: Record<CycleKind, string> = {
  freshman: "Freshman program",
  sophomore: "Sophomore internship",
  junior: "Junior summer analyst",
  fulltime: "Full-time",
};
export const cycleName = (c: Pick<RecruitingCycle, "kind" | "summer">) => `${c.kind === "fulltime" ? "Full-time" : `Summer ${c.summer}`} · ${c.kind === "fulltime" ? `start ${c.summer}` : CYCLE_LABEL[c.kind]}`;

export const ROLES = ["Investment banking", "Private equity", "Sales & trading", "Asset management", "Consulting", "Corporate development"];
export const OFFICES = ["NY", "SF", "LA", "Chicago", "Texas", "Toronto", "London", "Other"];
export const TEAMS = ["Generalist", "Tech", "Healthcare", "Industrials", "Consumer", "FIG", "Energy", "RX", "Sponsors", "Real Estate"];
export const MARKETS = ["Canada", "UK", "Hong Kong", "Singapore"];

/** The school year now ends in May: Aug–Dec belongs to next spring's class. */
const yearEnd = (now: Date) => (now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear());

/** Your graduation year from your year in school (seniors graduate this spring). */
export function gradYearFor(year: SchoolYear, now = new Date()): number {
  const end = yearEnd(now);
  return { senior: end, masters: end, junior: end + 1, sophomore: end + 2, freshman: end + 3 }[year];
}

/** The cycles still ahead of you: summers before graduation that haven't started, then full-time. */
/** Your cycles without the sophomore one when you've said you already have that internship. */
export const activeCycles = <C extends { kind: CycleKind }>(cycles: C[], r?: Pick<RecruitingProfile, "sophomore">): C[] => (r?.sophomore === "found" ? cycles.filter((c) => c.kind !== "sophomore") : cycles);

export function cyclesFor(year: SchoolYear, gradYear: number, now = new Date()): { summer: number; kind: CycleKind }[] {
  const all: { summer: number; kind: CycleKind }[] =
    year === "masters"
      ? [{ summer: gradYear - 1, kind: "junior" }, { summer: gradYear, kind: "fulltime" }]
      : [
          { summer: gradYear - 3, kind: "freshman" },
          { summer: gradYear - 2, kind: "sophomore" },
          { summer: gradYear - 1, kind: "junior" },
          { summer: gradYear, kind: "fulltime" },
        ];
  // A summer that has already started (June or later this year) is past.
  const first = now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();
  const ahead = all.filter((c) => c.summer >= first);
  // Full-time only matters once the junior summer is the next one (or past).
  return ahead.filter((c) => c.kind !== "fulltime" || !ahead.some((x) => x.kind === "sophomore" || x.kind === "freshman"));
}

const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;

/**
 * Typical IB timing (2026), as a starting point you edit: junior summer analyst roles open in the January a year and a
 * half before the summer (networking starts the fall before); sophomore programs open the fall before; freshman
 * programs a little later; full-time (no return offer) the August before.
 */
export function defaultTimeline(kind: CycleKind, summer: number): CycleTimeline {
  switch (kind) {
    case "junior":
      return { network: ym(summer - 2, 9), apps: ym(summer - 1, 1), interviews: ym(summer - 1, 2) };
    case "sophomore":
      return { network: ym(summer - 1, 6), apps: ym(summer - 1, 9), interviews: ym(summer - 1, 11) };
    case "freshman":
      return { network: ym(summer - 1, 9), apps: ym(summer - 1, 11), interviews: ym(summer, 1) };
    case "fulltime":
      return { network: ym(summer - 1, 6), apps: ym(summer - 1, 8), interviews: ym(summer - 1, 9) };
  }
}

export function monthLabel(m?: string) {
  const r = (m ?? "").match(/^(\d{4})-(\d{2})/);
  if (!r) return "";
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(r[2]) - 1]} ${r[1]}`;
}

export type Phase = "early" | "networking" | "applications" | "interviews" | "summer" | "past";
export const PHASE_LABEL: Record<Phase, string> = {
  early: "Not started",
  networking: "Networking",
  applications: "Applications open",
  interviews: "Interviews",
  summer: "Summer",
  past: "Done",
};

/** Where a cycle is today, and the next date coming. */
export function phaseOf(c: Pick<RecruitingCycle, "timeline" | "summer" | "kind">, now = new Date()): { phase: Phase; next?: { label: string; month: string } } {
  const cur = ym(now.getFullYear(), now.getMonth() + 1);
  const t = c.timeline;
  const steps: [Phase, string | undefined][] = [
    ["networking", t.network],
    ["applications", t.apps],
    ["interviews", t.interviews],
    ["summer", ym(c.summer, 6)],
  ];
  let phase: Phase = "early";
  for (const [p, m] of steps) if (m && m <= cur) phase = p;
  if (cur > ym(c.summer, 8)) phase = "past";
  const next = steps.find(([, m]) => m && m > cur);
  return { phase, next: next ? { label: PHASE_LABEL[next[0]], month: next[1]! } : undefined };
}

/**
 * A new cycle with sensible picks for your sectors: IB junior = bulge bracket + elite boutiques, sophomore / freshman =
 * bulge bracket; other sectors = their first tier (mega funds, tier 1 VCs…). Roles = your sectors' names.
 */
export function newCycle(summer: number, kind: CycleKind, sectors: SectorId[] = ["ib"]): RecruitingCycle {
  return {
    summer,
    kind,
    roles: sectors.map((id) => sectorById(id).label),
    offices: ["NY"],
    teams: ["Generalist"],
    firms: defaultFirmsFor(kind, sectors),
    timeline: defaultTimeline(kind, summer),
  };
}

/**
 * Changing your sectors: each cycle gains the new sectors' suggested firms and loses the built-in firms of the ones
 * you dropped (firms you typed or picked from another list stay). Roles follow.
 */
export function withSectors(rp: RecruitingProfile, sectors: SectorId[]): RecruitingProfile {
  const before = sectorsOf(rp);
  const added = sectors.filter((s) => !before.includes(s));
  const dropped = before.filter((s) => !sectors.includes(s));
  const gone = new Set(dropped.flatMap((id) => [...sectorFirmKeys(id)]));
  // A firm in a sector you keep stays even if a dropped sector also lists it.
  for (const id of sectors) for (const k of sectorFirmKeys(id)) gone.delete(k);
  const cycles = rp.cycles.map((c) => ({
    ...c,
    roles: sectors.map((id) => sectorById(id).label),
    firms: [...new Set([...c.firms.filter((f) => !gone.has(canonBank(f))), ...defaultFirmsFor(c.kind, added)])],
  }));
  return { ...rp, sectors, cycles };
}

// ── Firms ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Firms by market, for the setup's firm picker. The US list is the starter IB list. */
export const MARKET_FIRMS: Record<string, TargetBank[]> = {
  Canada: [
    ...["RBC Capital Markets", "TD Securities", "BMO Capital Markets", "Scotiabank", "CIBC Capital Markets", "National Bank Financial"].map((name) => ({ name, tier: "Investment Bank", source: "setup" })),
    ...["Brookfield", "Onex", "OMERS Private Equity", "CPP Investments", "Ontario Teachers' Pension Plan", "Birch Hill Equity Partners"].map((name) => ({ name, tier: "Private Equity", source: "setup" })),
  ],
  UK: ["Rothschild & Co.", "Barclays", "HSBC", "Lazard", "Evercore", "PJT Partners"].map((name) => ({ name, tier: "Investment Bank", source: "setup" })),
  "Hong Kong": ["HSBC", "CICC", "Goldman Sachs", "Morgan Stanley", "JP Morgan", "UBS"].map((name) => ({ name, tier: "Investment Bank", source: "setup" })),
  Singapore: ["DBS", "HSBC", "UBS", "Goldman Sachs", "JP Morgan"].map((name) => ({ name, tier: "Investment Bank", source: "setup" })),
};

/**
 * Firms widely reported NOT to sponsor work visas for US IB roles (owner, 2026-11-30: Deutsche Bank). A starting point
 * only: policies change by program and year, so the app says "reported" and the posting is the source of truth. Mark a
 * firm yourself in setup (or `recruiting.sponsorship`) to override.
 */
export const NO_SPONSOR_REPORTED = ["Deutsche Bank", "Wells Fargo", "Truist", "KeyBanc Capital Markets", "PNC", "Citizens", "Fifth Third", "Regions"];
const NO_SPONSOR = new Set(NO_SPONSOR_REPORTED.map(canonBank));

/** "no" = doesn't sponsor (yours, else reported), "yes" = you marked it does, undefined = unknown. */
export function sponsorshipOf(firm: string, rp?: Pick<RecruitingProfile, "sponsorship">): { value?: "yes" | "no"; yours: boolean } {
  const key = canonBank(firm);
  const mine = rp?.sponsorship?.[key];
  if (mine) return { value: mine, yours: true };
  return { value: NO_SPONSOR.has(key) ? "no" : undefined, yours: false };
}

/** Show a sponsorship warning for this firm? Only when you need sponsorship and it (reportedly) doesn't. */
export const sponsorWarning = (firm: string, rp?: RecruitingProfile) => rp?.workAuth === "sponsor" && sponsorshipOf(firm, rp).value === "no";

/** Markets whose firms you get: the ones you ticked, plus where you're from ("canada" / "Canadian" → Canada). */
export function marketsOf(rp: Pick<RecruitingProfile, "alsoWork" | "homeCountry">): string[] {
  const home = (rp.homeCountry ?? "").trim().toLowerCase();
  const fromHome = home ? Object.keys(MARKET_FIRMS).filter((m) => home.startsWith(m.toLowerCase().slice(0, 5)) || (m === "UK" && /\b(uk|england|britain|british|scotland|wales)\b/.test(home))) : [];
  return [...new Set([...rp.alsoWork, ...fromHome])].filter((m) => MARKET_FIRMS[m]);
}

/**
 * The firm picker's groups: each of your sectors' tiers (IB: BB / EB / MM; PE: mega funds … lower middle market; VC: tier
 * 1, tier 2, seed, local funds for your offices…), then each market you can work in (marked recommended; their PE firms
 * only when you recruit for PE).
 */
export function firmGroups(rp: Pick<RecruitingProfile, "alsoWork" | "homeCountry" | "workAuth" | "sectors"> & { cycles?: RecruitingCycle[] }): { title: string; recommended?: boolean; firms: TargetBank[] }[] {
  const sectors = sectorsOf(rp);
  const offices = [...new Set((rp.cycles ?? []).flatMap((c) => c.offices))];
  const groups: { title: string; recommended?: boolean; firms: TargetBank[] }[] = sectorGroups(sectors, offices).map((g) => ({ title: g.title, firms: g.firms }));
  for (const m of marketsOf(rp).reverse()) {
    const firms = MARKET_FIRMS[m].filter((f) => f.tier !== "Private Equity" || sectors.includes("pe"));
    if (sectors.includes("ib") || firms.some((f) => f.tier === "Private Equity")) groups.unshift({ title: `${m} (you can work there)`, recommended: true, firms });
  }
  return groups;
}

/** Picked firms minus the ones that (reportedly) don't sponsor, when you need sponsorship. */
export const dropNoSponsor = (firms: string[], rp: RecruitingProfile) => (rp.workAuth === "sponsor" ? firms.filter((f) => sponsorshipOf(f, rp).value !== "no") : firms);

// ── Applying the answers ────────────────────────────────────────────────────────────────────────────────────────

export interface SetupAnswers {
  name: string;
  school: string;
  /** "Bruin" → "Fellow Bruin" in subjects. */
  nickname: string;
  schoolCity: string;
  major: string;
  email: string;
  phone: string;
  linkedin: string;
  hometown: string;
  /** One or two sentences of YOUR experience (the email hook). Empty = no hook: nothing is ever made up. */
  pitch: string;
  club: string;
  recruiting: RecruitingProfile;
  /** Your top 10 banks, in order, with the teams you're after at each (owner, 2026-12-13) → `taste`. */
  top?: { name: string; teams: string[] }[];
  /**
   * The office and groups per bank (owner, 2026-12-16: "ask them about each group for each bank during onboarding";
   * most banks let you apply to one office) → `coverage.deskPick`. Keyed by the bank's name; "" office = not picked.
   */
  desks?: Record<string, { office: string; teams: string[] }>;
}

/** The setup's top 10 as your recruiting taste (confirmed: you picked it). Offices = your cycles' offices. */
export function tasteFromSetup(top: { name: string; teams: string[] }[], cycles: RecruitingCycle[]): Taste {
  const seen = new Set<string>();
  const firms = top
    .map((f) => ({ key: canonBank(f.name), name: f.name.trim(), teams: [...new Set(f.teams)] }))
    .filter((f) => f.key && !seen.has(f.key) && seen.add(f.key))
    .slice(0, TASTE_MAX);
  const at = new Date().toISOString();
  return { version: 1, updatedAt: at, confirmedAt: at, firms, offices: [...new Set(cycles.flatMap((c) => c.offices))] };
}

/** Your top banks are in every cycle you set up (boards, desks and firm lists then include them). */
export const withTopFirms = (cycles: RecruitingCycle[], top: { name: string }[] = []): RecruitingCycle[] =>
  cycles.map((c) => ({ ...c, firms: [...c.firms, ...top.map((f) => f.name).filter((n) => !c.firms.some((x) => canonBank(x) === canonBank(n)))] }));

/** Your email rules from your own school / hometown (a new account must not inherit the owner's UCLA / Seattle hooks). */
export function rulesFrom(a: SetupAnswers): OutreachRules {
  const school = [a.school, a.nickname, a.nickname && `${a.nickname}s`].filter(Boolean).join(", ");
  return {
    school: { match: school },
    grad: { name: "", match: "" },
    city: { label: "", match: "" },
    system: { label: "", match: "" },
    state: { label: "", match: "" },
    hometown: { demonym: "", match: a.hometown },
    heritage: { word: "" },
    volunteer: [],
    sports: [],
    seniorExceptions: ["school", "hometown"],
  };
}

/** Your hooks: your own sentence for everyone (or none). Never the owner's tech-deal sentence. */
export function hooksFrom(a: SetupAnswers): EmailHook[] {
  return [{ id: "hook_generic", name: "My background", text: a.pitch.trim(), teams: [], fallback: true }];
}

/** Desks for Bank coverage: each cycle's offices × teams over that cycle's firms (same desk in two cycles = both lists). */
export function desksFrom(cycles: RecruitingCycle[], id: (i: number) => string): DeskTarget[] {
  const m = new Map<string, DeskTarget>();
  for (const c of cycles)
    for (const o of c.offices)
      for (const t of c.teams) {
        const k = `${o}|${t}`;
        const d = m.get(k) ?? { id: id(m.size), location: o, team: t, scope: "banks" as const, tiers: [], banks: [], enabled: true };
        d.banks = [...new Set([...d.banks, ...c.firms])];
        m.set(k, d);
      }
  return [...m.values()];
}

/** Which board(s) a firm is on (`coverage.processCycle`): its one cycle's summer, or "both" when it's in several. */
export function boardsFrom(cycles: RecruitingCycle[]): Record<string, number | "both"> {
  const out: Record<string, number | "both"> = {};
  for (const c of cycles)
    for (const f of c.firms) {
      const k = canonBank(f);
      out[k] = out[k] === undefined || out[k] === c.summer ? c.summer : "both";
    }
  return out;
}

/** Firms to add to your list (any not already known: workbook targets / added / the starter list). */
export function firmsToAdd(cycles: RecruitingCycle[], known: TargetBank[]): TargetBank[] {
  const have = new Set(known.map((t) => canonBank(t.name)));
  const tierOf = new Map([...STARTER_TARGETS, ...SECTOR_TARGETS, ...Object.values(MARKET_FIRMS).flat()].map((t) => [canonBank(t.name), t.tier]));
  const out: TargetBank[] = [];
  for (const f of cycles.flatMap((c) => c.firms)) {
    const k = canonBank(f);
    if (have.has(k)) continue;
    have.add(k);
    out.push({ name: f, tier: tierOf.get(k) ?? "Investment Bank", source: "setup" });
  }
  return out;
}

/** The profile fields setup fills (keeps anything else you had). */
export function profileFrom(a: SetupAnswers, p: Settings["profile"]): Settings["profile"] {
  return {
    ...p,
    name: a.name.trim() || p.name,
    school: a.school.trim() || p.school,
    year: `Class of ${a.recruiting.gradYear}`,
    major: a.major.trim() || p.major,
    email: a.email.trim() || p.email,
    phone: a.phone.trim() || p.phone,
    linkedin: a.linkedin.trim() || p.linkedin,
    hometown: a.hometown.trim() || p.hometown,
    pitch: a.pitch.trim() || p.pitch,
    club: a.club.trim() || p.club,
    schoolNickname: a.nickname.trim() || p.schoolNickname,
    schoolCity: a.schoolCity.trim() || p.schoolCity,
  };
}

/** My info's work-authorization answers (autofill), from setup. "Not sure" leaves them for you. */
export function workAuthAnswers(w: WorkAuth): { authorized: string; sponsorNow: string; sponsorFuture: string } | null {
  if (w === "citizen") return { authorized: "yes", sponsorNow: "no", sponsorFuture: "no" };
  if (w === "sponsor") return { authorized: "", sponsorNow: "", sponsorFuture: "yes" };
  return null;
}
