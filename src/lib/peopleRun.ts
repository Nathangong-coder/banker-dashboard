"use client";

import { create } from "zustand";
import { useStore } from "./store";
import { callApi } from "./api";
import { textMe } from "./phone";
import { sendCommand } from "./applyBridge";
import { addProspects, enrichContacts } from "./actions";
import { canonBank } from "./banks";
import { aiReady, hasKey } from "./keys";
import { rulesOf, seniorSkipReason } from "./outreach";
import { linkedinSlug } from "./util";
import {
  badPage,
  bankSearchPlan,
  cardToCandidate,
  currentJobLocation,
  locationSkip,
  officeForLocation,
  profileLocation,
  parsePeopleCard,
  peopleSearchUrl,
  rewordSearches,
  searchHooksOf,
  seniorityOf,
  worksAtNow,
  type PlannedSearch,
  type RawCard,
  type SearchOutcome,
  type Seniority,
} from "./peopleSearch";
import type { BoardRow } from "./outreachBoard";
import type { Contact, Prospect } from "./types";
import { toast } from "@/components/ui";

/**
 * Finding people on LinkedIn with the extension (owner, 2026-11-27/28: "the Claude in Chrome strategy", not Google +
 * AI). For every bank × office you pick, one LinkedIn people search per search hook that's on (Settings → Email →
 * Search hooks), run in a background tab of your browser by the extension. Each search's cards come back here
 * (`peopleFound`) and are judged by rules, no AI: at that bank now (LinkedIn's Company filter + the headline), the
 * office, the levels you ticked, your senior rule. With "Verify on their profile" on (default), a match is opened
 * on LinkedIn and only added when its Experience says they work at that bank now (`worksAtNow`); the profile text is
 * kept for tailored emails. Once an office has enough people its remaining searches are skipped. At the end it
 * pings your laptop + phone and (if ticked) looks up the new people's emails. Every person read is listed in
 * `results` with what happened and why.
 */
export type ResultState = "added" | "verifying" | "skipped" | "check";
export interface RunPerson {
  slug: string;
  name: string;
  bank: string;
  office: string;
  title: string;
  location: string;
  linkedin: string;
  state: ResultState;
  why: string;
  contactId?: string;
}

export interface RunTarget {
  bank: string;
  offices: { office: string; team: string; need: number }[];
}

export interface RunOptions {
  levels: Seniority[];
  verify: boolean;
  findEmails: boolean;
  watch?: boolean;
  perSearch?: number;
}

/** One result page the extension read: what was searched and what came of it (newest first on /find). */
export interface PageLog {
  at: string;
  bank: string;
  keywords: string;
  label: string;
  page: number;
  /** People on the page / at that bank / taken (added or being checked). */
  cards: number;
  atBank: number;
  taken: number;
  /** What happens next: "next page", "enough here", "last page"… */
  next: string;
}

/**
 * A run as kept in Search history (owner, 2026-12-04: "I feel scared to leave the tab"): saved while it runs and
 * synced to your account (`fr:<id>` docs), newest first, at most FIND_RUNS_KEPT.
 */
export interface FindRunRecord {
  id: string;
  at: string;
  /** Last saved; a run still `running` that this tab isn't running was cut short (tab closed or reloaded). */
  savedAt: string;
  banks: string[];
  running: boolean;
  text?: string;
  pages: number;
  searches: number;
  verify: boolean;
  added: string[];
  results: RunPerson[];
  log: PageLog[];
}
export const FIND_RUNS_KEPT = 12;

export interface PeopleRun {
  /** This tab's run: the extension sends it back with every page, and pages of another run are refused. */
  runId?: string;
  /** Banks searched (for Search history). */
  banks?: string[];
  running: boolean;
  phase: "idle" | "searching" | "verifying" | "emails" | "done";
  text?: string;
  searched: number;
  total: number;
  /** Result pages read so far, and the one being read now. */
  pages: number;
  current?: { bank: string; label: string; page: number };
  log: PageLog[];
  /** Contact ids added in this run. */
  added: string[];
  results: RunPerson[];
  /** bank|office → how many more this office needs (counts down as people are added or queued to verify). */
  need: Record<string, number>;
  opts: RunOptions;
  /** Kept for the Outreach home's checkbox. */
  findEmails: boolean;
  at?: string;
}

const DEFAULT_OPTS: RunOptions = { levels: ["analyst", "associate"], verify: true, findEmails: true };

export const usePeopleRun = create<PeopleRun & { set: (p: Partial<PeopleRun>) => void }>((set) => ({
  running: false,
  phase: "idle",
  searched: 0,
  total: 0,
  pages: 0,
  log: [],
  added: [],
  results: [],
  need: {},
  opts: DEFAULT_OPTS,
  findEmails: true,
  set: (p) => set(p),
}));

const keyOf = (bank: string, office: string) => `${canonBank(bank)}|${office}`;
/** Candidates waiting for their profile check, by slug (session only). `office` "" = decided from the profile. */
const pending = new Map<string, Prospect & { office: string }>();

/** Per bank, this run: the offices wanted, what was searched and how it went, how often it was reworded. */
interface BankRun {
  bank: string;
  offices: { office: string; team: string }[];
  /** Searches queued for this bank that haven't reported their first page yet. */
  left: number;
  tried: SearchOutcome[];
  /** Searches in a row that found nobody at the bank. */
  bad: number;
  /** Rewording rounds used (at most MAX_ROUNDS). */
  rounds: number;
  /** Per search (keywords): pages in a row with nobody in your offices (or of unknown office) at this bank. */
  dry: Record<string, number>;
  /** Who rewrote them last ("AI" / "fixed"), for the status line. */
  lastBy?: string;
  /** Every search planned for it (reworded ones included): the ones not yet run are the top-up round's. */
  plan: PlannedSearch[];
}
const banks = new Map<string, BankRun>();
const MAX_ROUNDS = 2;
/** Pages in a row with nobody in your offices before a search is dropped. */
const DRY_PAGES = 2;
/**
 * People left out only because their office looked full while others were still being checked (owner, 2026-12-04):
 * when a profile check rejects someone, the next in line is checked instead of the office staying short.
 */
const reserves = new Map<string, Prospect & { office: string }>();
/** Top-up rounds used this run (reserves checked, skipped searches run): at most MAX_TOPUPS. */
let topUps = 0;
const MAX_TOPUPS = 3;

const needLeft = (bank: string) => {
  const b = banks.get(canonBank(bank));
  const need = usePeopleRun.getState().need;
  return (b?.offices ?? []).reduce((n, o) => n + Math.max(0, need[keyOf(bank, o.office)] ?? 0), 0);
};

const toSearch = (bank: string, q: PlannedSearch) => ({ url: q.url, bank, office: "", hookId: q.hookId, label: q.label, pages: q.pages });

/**
 * Start a run. Returns how many searches were queued. One plan per bank (lib/peopleSearch.ts#bankSearchPlan): plain
 * keywords, several pages each, the office decided from where each person works.
 */
export async function startSearch(targets: RunTarget[], opts: RunOptions): Promise<number> {
  const st = useStore.getState();
  const hooks = searchHooksOf(st.settings, rulesOf(st.settings));
  const need: Record<string, number> = {};
  banks.clear();
  const searches = targets.flatMap((t) => {
    const offices = t.offices.filter((o) => o.need > 0);
    if (!offices.length) return [];
    for (const o of offices) need[keyOf(t.bank, o.office)] = o.need;
    const plan = bankSearchPlan(t.bank, offices, hooks, opts.levels);
    banks.set(canonBank(t.bank), { bank: t.bank, offices: offices.map(({ office, team }) => ({ office, team })), left: plan.length, tried: [], bad: 0, rounds: 0, plan: [...plan], dry: {} });
    return plan.map((q) => toSearch(t.bank, q));
  });
  if (!searches.length) throw new Error("Pick at least one bank and office that still needs people.");
  if (!opts.levels.length) throw new Error("Pick at least one level (analysts, associates…).");
  if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
  pending.clear();
  reserves.clear();
  topUps = 0;
  const runId = crypto.randomUUID();
  // Set before the command: the extension's first page can arrive before sendCommand returns.
  usePeopleRun.getState().set({ runId, banks: [...banks.values()].map((b) => b.bank), at: new Date().toISOString(), running: true, phase: "searching", searched: 0, total: searches.length, pages: 0, current: undefined, log: [], added: [], results: [], need, opts, findEmails: opts.findEmails, text: "Starting…" });
  let r: { started: boolean; total: number };
  try {
    r = await sendCommand<{ started: boolean; total: number }>("findPeople", { searches, perSearch: opts.perSearch ?? 10, watch: opts.watch === true, runId });
  } catch (e) {
    usePeopleRun.getState().set({ running: false, phase: "idle", runId: undefined });
    throw e;
  }
  usePeopleRun.getState().set({
    running: true,
    phase: "searching",
    total: r.total,
    text: `Starting ${r.total} LinkedIn searches…`,
    at: new Date().toISOString(),
  });
  return r.total;
}

/** The Outreach home's button: every office on these board rows that's still missing people. */
export function startPeopleSearch(rows: BoardRow[], opts: { findEmails: boolean; watch?: boolean }): Promise<number> {
  const prev = usePeopleRun.getState().opts;
  return startSearch(
    rows.map((r) => ({ bank: r.bank, offices: r.offices.map((o) => ({ office: o.office, team: o.team, need: o.missing })) })),
    { ...prev, findEmails: opts.findEmails, watch: opts.watch },
  );
}

export const stopPeopleSearch = () => sendCommand("stopPeople", {});

/** The run drafting started for itself (`readProfilesNow`): its end is quiet (no toast, no phone text). */
let quietRun = "";

/** Read the LinkedIn profiles of these people (for tailored emails): only ones with a LinkedIn link and no profile yet. */
export async function readProfilesFor(ids: string[], watch = false, quiet = false): Promise<number> {
  const people = useStore
    .getState()
    .contacts.filter((c) => ids.includes(c.id) && !c.profile?.text && linkedinSlug(c.linkedin))
    .map((c) => ({ id: c.id, slug: linkedinSlug(c.linkedin) }));
  if (!people.length) return 0;
  const runId = crypto.randomUUID();
  if (quiet) quietRun = runId;
  usePeopleRun.getState().set({ runId });
  const r = await sendCommand<{ total: number }>("readProfiles", { people, watch, runId });
  usePeopleRun.getState().set({ running: true, text: `Reading ${r.total} LinkedIn profiles…` });
  return r.total;
}

/** 20 to 50 seconds each on LinkedIn (up to three pages: the profile, then Experience and Education if it didn't show them); one that takes over 90 isn't waited for. */
const PROFILE_WAIT_MS = 90_000;

/**
 * Read a few profiles and wait for them, for the draft being written right now. Resolves when they're read, or with
 * whatever arrived when LinkedIn / the extension stops or stalls. Does nothing while another LinkedIn run is on (a
 * new run would cut it off); throws when the extension can't read (off, today's limit).
 */
export async function readProfilesNow(ids: string[]): Promise<void> {
  if (usePeopleRun.getState().running) return;
  const n = await readProfilesFor(ids, false, true);
  if (!n) return;
  const { runId } = usePeopleRun.getState();
  await new Promise<void>((resolve) => {
    const over = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(() => {
      if (usePeopleRun.getState().runId === runId) usePeopleRun.getState().set({ running: false });
      over();
    }, n * PROFILE_WAIT_MS);
    const stop = usePeopleRun.subscribe((s) => {
      if (!s.running || s.runId !== runId) over();
    });
  });
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** A message for another tab's run (or one this tab lost on a reload) is refused, so it never lands silently. */
function ownRun(p: Record<string, unknown>) {
  const run = usePeopleRun.getState();
  const id = str(p.runId, 60);
  if (!run.runId || (id && id !== run.runId)) throw new Error("This Coverage tab isn't running that search (it was reloaded, or another tab started it)");
}

const tracked = (p: { name: string; bank: string; linkedin: string }, contacts: { name: string; bank: string; linkedin: string }[]) => {
  const slug = linkedinSlug(p.linkedin);
  return contacts.find((c) => (slug && linkedinSlug(c.linkedin) === slug) || (c.name.toLowerCase().trim() === p.name.toLowerCase().trim() && canonBank(c.bank) === canonBank(p.bank)));
};

function upsertResult(list: RunPerson[], r: RunPerson): RunPerson[] {
  const i = list.findIndex((x) => x.slug === r.slug);
  if (i < 0) return [r, ...list].slice(0, 400);
  const next = [...list];
  next[i] = { ...next[i], ...r };
  return next;
}

function addOne(p: Prospect, profile?: string): Contact | undefined {
  const st = useStore.getState();
  const [c] = addProspects([p], !!st.workbook);
  if (c && profile) useStore.getState().updateContact(c.id, { profile: { text: profile, source: "linkedin", capturedAt: new Date().toISOString() } });
  return c;
}

const keywordsOf = (url: string) => {
  try {
    return new URL(url).searchParams.get("keywords") ?? "";
  } catch {
    return "";
  }
};

/**
 * New searches for a bank whose searches find nobody there (owner, 2026-12-03): your AI model reads the keywords
 * tried and how they did (`api/people/keywords`), else fixed rewordings. At most MAX_ROUNDS per bank per run.
 */
async function reword(b: BankRun): Promise<PlannedSearch[]> {
  if (b.rounds >= MAX_ROUNDS) return [];
  b.rounds++;
  const st = useStore.getState();
  const triedWords = b.tried.map((t) => t.keywords);
  if (aiReady(st.settings)) {
    try {
      const hooks = searchHooksOf(st.settings, rulesOf(st.settings)).filter((h) => h.on && h.keywords.trim()).map((h) => h.keywords.trim());
      const r = await callApi<{ searches: string[]; why: string }>(
        "/api/people/keywords",
        { bank: b.bank, offices: b.offices, levels: usePeopleRun.getState().opts.levels, hooks, tried: b.tried.slice(-30) },
        st.settings,
      );
      const fresh = (r.searches ?? []).filter((k) => !triedWords.some((t) => t.toLowerCase() === k.toLowerCase()));
      if (fresh.length) {
        b.lastBy = "AI";
        return fresh.map((k, i) => ({ keywords: k, hookId: "ai", label: `AI suggestion${r.why && i === 0 ? ` (${r.why.slice(0, 80)})` : ""}`, pages: 2, url: peopleSearchUrl(k) }));
      }
    } catch {
      // The AI couldn't answer: the fixed rewordings below.
    }
  }
  b.lastBy = "fixed";
  return rewordSearches(b.bank, b.offices, triedWords);
}

/**
 * One page of one search (untrusted: it comes from a web page). Answers `enough` (the bank has everyone it needs),
 * `nextPage` (worth reading the next page) and `more` (reworded searches to add when this bank's turn up nobody).
 */
async function peopleFound(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  ownRun(p);
  const bank = str(p.bank, 120);
  const hook = str(p.hookId, 40);
  const label = str(p.label, 120);
  const page = Math.max(1, Math.min(10, Number(p.page) || 1));
  const keywords = keywordsOf(str(p.url, 800));
  if (!bank) return { ok: false };
  const b = banks.get(canonBank(bank));
  // A bank this tab didn't plan: never answer "enough" for it (that once ended every bank after one page).
  if (!b) throw new Error(`This tab has no search planned for ${bank}`);
  const offices = b?.offices ?? [];
  const run = usePeopleRun.getState();
  const need = { ...run.need };
  const raw = (Array.isArray(p.cards) ? p.cards : []).slice(0, 25) as RawCard[];
  const st = useStore.getState();
  const rules = rulesOf(st.settings);
  let results = run.results;
  const added: string[] = [];
  const known = [...st.contacts, ...[...pending.values()]];
  let atBank = 0;
  let useful = 0;
  const cards = raw.map(parsePeopleCard).filter((c) => c.slug && c.name);
  for (const card of cards) {
    const cand = cardToCandidate(card, bank);
    if (cand.verdict !== "no") atBank++;
    if (results.some((r) => r.slug === card.slug)) continue;
    const where = officeForLocation(card.location, offices);
    const base: Omit<RunPerson, "state" | "why"> = { slug: card.slug, name: cand.name, bank, office: where.office ?? "", title: card.headline, location: card.location, linkedin: cand.linkedin };
    const note = (state: ResultState, why: string, contactId?: string) => (results = upsertResult(results, { ...base, state, why, contactId }));
    if (tracked(cand, known)) continue; // already yours: not news
    if (cand.verdict === "no") {
      note("skipped", cand.reasons ?? "Not at this bank now");
      continue;
    }
    // Where they work comes first (owner, 2026-12-04: São Paulo / UK / Dubai bankers with a vague title were left
    // "to check"): someone in an office you're not after is out whatever their title says.
    const away = locationSkip(where, card.location);
    if (away) {
      note("skipped", away);
      continue;
    }
    // In one of your offices, or office not known yet: this page still has people worth reading on for.
    useful++;
    const level = seniorityOf(card.headline);
    if (!level) {
      note("check", "Title doesn't say their level");
      continue;
    }
    if (!run.opts.levels.includes(level)) {
      note("skipped", `${level === "senior" ? "Director or above" : level[0].toUpperCase() + level.slice(1)}: not a level you picked`);
      continue;
    }
    const senior = seniorSkipReason({ position: cand.position || cand.title, headline: cand.title, school: cand.school, comment: cand.snippet, location: cand.location ?? "", profile: undefined }, rules);
    if (senior) {
      note("skipped", senior);
      continue;
    }
    if (where.office && (need[keyOf(bank, where.office)] ?? 0) <= 0) {
      if (run.opts.verify) reserves.set(card.slug, { ...cand, reasons: `LinkedIn search: ${label || hook}`, office: where.office });
      note("skipped", run.opts.verify ? `${where.office} looks full while others are checked (next in line if one fails)` : `${where.office} already has enough people`);
      continue;
    }
    const prospect = { ...cand, reasons: `LinkedIn search: ${label || hook}` };
    // Profile reads are limited (40 a day): office-unknown people are checked only up to twice what the bank still needs.
    const unsure = [...pending.values()].filter((x) => !x.office && canonBank(x.bank) === canonBank(bank)).length;
    if (run.opts.verify && !where.office && unsure >= 2 * Math.max(1, needLeft(bank))) {
      note("check", `At ${bank}; office unclear${card.location ? ` (LinkedIn shows "${card.location}")` : ""}. Enough others are being checked first.`);
      continue;
    }
    if (run.opts.verify) {
      if (where.office) need[keyOf(bank, where.office)]--;
      pending.set(card.slug, { ...prospect, office: where.office ?? "" });
      note("verifying", where.office ? "Checking their profile says they work here now" : "Checking their profile: works here now, and which office");
    } else if (where.office) {
      need[keyOf(bank, where.office)]--;
      const c = addOne({ ...prospect, region: where.region });
      if (c) added.push(c.id);
      note("added", `Matched (${label || "LinkedIn search"})`, c?.id);
    } else note("check", card.location ? `At ${bank}; LinkedIn shows "${card.location}", so the office is unclear` : `At ${bank}; no location on LinkedIn, so the office is unclear`);
  }
  // How this search went, and whether to read on, reword, or stop.
  let more: ReturnType<typeof toSearch>[] = [];
  if (b) {
    b.tried.push({ keywords, page, cards: cards.length, atBank });
    if (page === 1) b.left = Math.max(0, b.left - 1);
    b.bad = badPage({ cards: cards.length, atBank }) ? (page === 1 ? b.bad + 1 : b.bad) : 0;
  }
  const taken = results.filter((r) => r.state === "added" || r.state === "verifying").length - run.results.filter((r) => r.state === "added" || r.state === "verifying").length;
  run.set({ added: [...run.added, ...added], results, need, pages: run.pages + 1 });
  const left = needLeft(bank);
  // Read on while pages have people at this bank in one of your offices (or office not known yet), up to 10 pages a
  // search; 2 pages in a row with nobody there = next search (owner, 2026-12-04: 36 pages of Houlihan Lokey's NY /
  // London / Chicago bankers for 2 in SF, because any page with someone at the bank used to count).
  const dry = b ? (b.dry[keywords] = useful > 0 ? 0 : (b.dry[keywords] ?? 0) + 1) : 0;
  const nextPage = left > 0 && atBank > 0 && cards.length >= 5 && dry < DRY_PAGES;
  const next =
    left <= 0
      ? "enough people for this bank, its other searches are skipped"
      : !cards.length
        ? "no results on this page"
        : !atBank
          ? "nobody here works there now, next search"
          : dry >= DRY_PAGES
            ? `${DRY_PAGES} pages with nobody in your offices, next search`
            : cards.length < 5
              ? "last page"
              : "next page";
  usePeopleRun.getState().set({ log: [{ at: new Date().toISOString(), bank, keywords, label, page, cards: cards.length, atBank, taken, next }, ...usePeopleRun.getState().log].slice(0, 300) });
  if (b && left > 0 && page === 1 && (b.bad >= 2 || b.left === 0)) {
    const extra = await reword(b);
    b.bad = 0;
    b.left += extra.length;
    b.plan.push(...extra);
    more = extra.map((q) => toSearch(bank, q));
    if (more.length) usePeopleRun.getState().set({ total: usePeopleRun.getState().total + more.length, text: `${bank}: searches weren't finding people who work there, so ${b.lastBy === "AI" ? "your AI model" : "Coverage"} reworded them (${more.map((m) => keywordsOf(m.url)).join(" · ")}).` });
  }
  return { ok: true, enough: left <= 0, nextPage, more, key: bank };
}

async function peopleStatus(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  ownRun(p);
  const text = str(p.text, 300);
  const done = p.done === true;
  const run = usePeopleRun.getState();
  run.set({ text, running: !done });
  if (!done) {
    // Where the search is: search pos of total (skipped searches count as done), and the page being read.
    const pos = Number(p.pos) || 0;
    const total = Number(p.total) || run.total;
    if (p.profiles !== true && pos) run.set({ searched: Math.max(0, pos - 1), total, current: { bank: str(p.bank, 120), label: str(p.url, 800) ? keywordsOf(str(p.url, 800)) : "", page: Number(p.page) || 1 } });
    return { ok: true };
  }
  if (quietRun && quietRun === run.runId) return { ok: true };
  run.set({ current: undefined, searched: run.phase === "searching" ? run.total : run.searched });
  // The search finished: check the matches on their profiles, then wrap up.
  if (p.profiles !== true && pending.size) {
    const people = [...pending.keys()].map((slug) => ({ id: `li:${slug}`, slug }));
    try {
      const r = await sendCommand<{ total: number }>("readProfiles", { people, watch: false, runId: run.runId });
      run.set({ running: true, phase: "verifying", text: `${text} Checking ${r.total} profile${r.total === 1 ? "" : "s"}…` });
      return { ok: true };
    } catch (e) {
      // Couldn't check them (daily limit, extension off): keep them for you to check, never add unverified.
      for (const [slug] of pending) run.set({ results: upsertResult(usePeopleRun.getState().results, { ...usePeopleRun.getState().results.find((x) => x.slug === slug)!, state: "check", why: `Not verified: ${(e as Error).message}` }) });
      pending.clear();
    }
  }
  if (p.profiles === true) {
    // Anyone whose profile wasn't read (limit, stopped) stays for you to check.
    for (const [slug] of pending) {
      const cur = usePeopleRun.getState().results.find((x) => x.slug === slug);
      if (cur) usePeopleRun.getState().set({ results: upsertResult(usePeopleRun.getState().results, { ...cur, state: "check", why: "Profile not read (stopped or today's limit)" }) });
    }
    pending.clear();
  }
  // An office still short after the checks: next in line first, then the searches it skipped.
  if (p.error !== true && !p.stopped && (await topUp(text))) return { ok: true };
  await finish(p.error === true ? "LinkedIn search stopped" : "LinkedIn search done", text);
  return { ok: true };
}

/**
 * Offices still short after the profile checks (someone turned out to work elsewhere): check the people set aside as
 * "next in line", else run the searches that were skipped because the office looked full. Returns true when a new
 * round started (its "done" comes back here).
 */
async function topUp(text: string): Promise<boolean> {
  const run = usePeopleRun.getState();
  if (topUps >= MAX_TOPUPS) return false;
  const need = { ...run.need };
  const next: string[] = [];
  for (const [slug, r] of reserves) {
    const k = keyOf(r.bank, r.office);
    if ((need[k] ?? 0) <= 0) continue;
    need[k]--;
    reserves.delete(slug);
    pending.set(slug, r);
    next.push(slug);
  }
  if (next.length) {
    topUps++;
    let results = run.results;
    for (const slug of next) {
      const cur = results.find((x) => x.slug === slug);
      if (cur) results = upsertResult(results, { ...cur, state: "verifying", why: "Next in line: checking their profile" });
    }
    run.set({ need, results, phase: "verifying", running: true, text: `${text} Someone didn't check out, so ${next.length} next in line ${next.length === 1 ? "is" : "are"} being checked…` });
    try {
      await sendCommand("readProfiles", { people: next.map((slug) => ({ id: `li:${slug}`, slug })), watch: run.opts.watch === true, runId: run.runId });
      return true;
    } catch {
      for (const slug of next) pending.delete(slug);
      return false;
    }
  }
  const rest = [...banks.values()].flatMap((b) => {
    if (needLeft(b.bank) <= 0) return [];
    const tried = new Set(b.tried.map((t) => t.keywords.toLowerCase()));
    const left = b.plan.filter((q) => !tried.has(q.keywords.toLowerCase()));
    b.left = left.length;
    return left.map((q) => toSearch(b.bank, q));
  });
  if (!rest.length) return false;
  topUps++;
  run.set({ phase: "searching", running: true, searched: 0, total: rest.length, current: undefined, text: `${text} Still short, so it's running the ${rest.length} search${rest.length === 1 ? "" : "es"} it had skipped…` });
  try {
    await sendCommand("findPeople", { searches: rest, perSearch: run.opts.perSearch ?? 10, watch: run.opts.watch === true, runId: run.runId });
    return true;
  } catch {
    return false;
  }
}

async function finish(title: string, text: string) {
  // Whoever was still waiting in line: their office filled up.
  for (const [slug, r] of reserves) {
    const cur = usePeopleRun.getState().results.find((x) => x.slug === slug);
    if (cur) usePeopleRun.getState().set({ results: upsertResult(usePeopleRun.getState().results, { ...cur, why: `${r.office} already has enough people` }) });
  }
  reserves.clear();
  const run = usePeopleRun.getState();
  const added = run.added.length;
  const check = run.results.filter((r) => r.state === "check").length;
  const line = `${text} Added ${added} ${added === 1 ? "person" : "people"}${check ? `, ${check} for you to check` : ""}.`;
  run.set({ text: line, phase: "done", running: false });
  toast.ok(line);
  await pingDone(title, line);
  const s = useStore.getState().settings;
  if (added && run.opts.findEmails && (hasKey(s, "apollo") || hasKey(s, "hunter"))) {
    run.set({ text: `${line} Finding their emails…`, running: true, phase: "emails" });
    try {
      const r = await enrichContacts(run.added);
      run.set({ text: `${line} Found ${r.found} of ${r.attempted} emails.`, running: false, phase: "done" });
    } catch (e) {
      run.set({ text: `${line} Email lookup failed: ${(e as Error).message}`, running: false, phase: "done" });
    }
  }
}

/** Laptop (a browser notification) + phone (lib/phone.ts) when a long run ends. Quiet when neither is set up. */
async function pingDone(title: string, message: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body: message, tag: "coverage-people" });
  } catch {
    // Notifications blocked: the toast is enough.
  }
  const body = `${message}\n${window.location.origin}/find`;
  try {
    await textMe(title, body);
  } catch (e) {
    toast.err(`Couldn't ping your phone: ${(e as Error).message}`);
  }
}

/**
 * A profile the extension read. `li:<slug>` = a search match being verified (added only if their Experience says
 * they work at that bank now); otherwise a contact's profile, kept as `contact.profile` for tailored emails.
 */
function profileRead(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  ownRun(p);
  const id = str(p.id, 200);
  const slug = decodeURIComponent(str(p.slug, 120)).toLowerCase();
  const text = str(p.text, 12000);
  if (!text) return { ok: false };
  if (id.startsWith("li:")) {
    const key = [...pending.keys()].find((s) => s.toLowerCase() === slug);
    const cand = key ? pending.get(key) : undefined;
    if (!cand || !key) return { ok: false };
    pending.delete(key);
    const v = worksAtNow(text, cand.bank);
    const run = usePeopleRun.getState();
    const cur = run.results.find((x) => x.slug === key);
    if (!cur) return { ok: true };
    const k0 = cand.office ? keyOf(cand.bank, cand.office) : "";
    const free = () => (k0 ? { [k0]: (run.need[k0] ?? 0) + 1 } : {});
    if (v.ok === true) {
      // Which office: their current job's location beats the card (which can be their college town).
      const offices = banks.get(canonBank(cand.bank))?.offices ?? [];
      // Their current job's location, else where their profile says they are: both beat the card (which can say
      // only "United States", or their college town).
      const job = currentJobLocation(text) ?? profileLocation(text);
      const where = officeForLocation(job, offices);
      const away = locationSkip(where, job);
      if (away) {
        run.set({ need: { ...run.need, ...free() }, results: upsertResult(run.results, { ...cur, state: "skipped", why: `${away.replace(/^Works/, `Works at ${v.company}`)}` }) });
        return { ok: true };
      }
      const office = where.office ?? (job ? undefined : cand.office || undefined);
      if (!office) {
        run.set({ need: { ...run.need, ...free() }, results: upsertResult(run.results, { ...cur, state: "check", why: `Works at ${v.company} now; office unclear (${job ? `LinkedIn says "${job}"` : "their profile doesn't say where"})` }) });
        return { ok: true };
      }
      const k = keyOf(cand.bank, office);
      // Counted against the card's office already; a different office takes one of its own slots.
      const need = { ...run.need, ...(k !== k0 ? { ...free(), [k]: (run.need[k] ?? 0) - 1 } : {}) };
      if (k !== k0 && (run.need[k] ?? 0) <= 0) {
        run.set({ need: { ...run.need, ...free() }, results: upsertResult(run.results, { ...cur, state: "skipped", why: `${office} already has enough people` }) });
        return { ok: true };
      }
      const c = addOne({ ...cand, region: where.region ?? cand.region, location: job ?? cand.location }, text);
      run.set({ need, added: c ? [...run.added, c.id] : run.added, results: upsertResult(run.results, { ...cur, office, state: "added", why: `Verified: works at ${v.company}${job ? ` in ${job}` : ""} now`, contactId: c?.id }) });
    } else if (v.ok === false) {
      // Free their slot so a later search can fill it.
      run.set({ need: { ...run.need, ...free() }, results: upsertResult(run.results, { ...cur, state: "skipped", why: v.company ? `Their profile says ${v.company} now` : "Not at this bank now (profile)" }) });
    } else {
      // No Experience to read: their profile's own location can still rule them out (London, Charlotte…).
      const top = profileLocation(text);
      const away = locationSkip(officeForLocation(top, banks.get(canonBank(cand.bank))?.offices ?? []), top);
      if (away) run.set({ need: { ...run.need, ...free() }, results: upsertResult(run.results, { ...cur, state: "skipped", why: away }) });
      else run.set({ results: upsertResult(run.results, { ...cur, state: "check", why: "Couldn't read their current job on LinkedIn" }) });
    }
    return { ok: true };
  }
  const c = useStore.getState().contacts.find((x) => x.id === id);
  // The page must be the person we asked for (the slug on file), never whoever LinkedIn redirected to.
  if (!c || linkedinSlug(c.linkedin) !== slug) return { ok: false };
  useStore.getState().updateContact(c.id, { profile: { text, source: "linkedin", capturedAt: new Date().toISOString() } }, { at: new Date().toISOString(), type: "note", note: "LinkedIn profile read (for tailored emails)" });
  return { ok: true };
}

/** Add someone the run left for you to check (you looked at them and they're right). */
export function addChecked(slug: string, fromRun?: string) {
  const run = usePeopleRun.getState();
  const past = fromRun && fromRun !== run.runId ? useStore.getState().findRuns.find((x) => x.id === fromRun) : undefined;
  const r = (past ? past.results : run.results).find((x) => x.slug === slug);
  if (!r) return;
  const c = addOne({ id: `li:${slug}`, name: r.name, bank: r.bank, title: r.title, snippet: "", linkedin: r.linkedin, source: "linkedin", location: r.location || undefined, verdict: "match" });
  if (!c) return;
  const done: RunPerson = { ...r, state: "added", why: "Added by you", contactId: c.id };
  if (past) useStore.getState().saveFindRun({ ...past, added: [...past.added, c.id], results: upsertResult(past.results, done) });
  else run.set({ added: [...run.added, c.id], results: upsertResult(run.results, done) });
}

/* ---------------- Search history ---------------- */

/** This run as a history record (results / log capped so a run stays one small sync doc). */
function recordOf(r: PeopleRun): FindRunRecord | undefined {
  if (!r.runId) return undefined;
  return {
    id: r.runId,
    at: r.at ?? new Date().toISOString(),
    savedAt: new Date().toISOString(),
    banks: r.banks ?? [],
    running: r.running,
    text: r.text,
    pages: r.pages,
    searches: r.total,
    verify: r.opts.verify,
    added: r.added,
    results: r.results.slice(0, 250),
    log: r.log.slice(0, 80),
  };
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
const saveRun = () => {
  saveTimer = undefined;
  const rec = recordOf(usePeopleRun.getState());
  if (rec) useStore.getState().saveFindRun(rec);
};
// Saved a couple of seconds after each change while it runs, and right away when it ends.
if (typeof window !== "undefined")
  usePeopleRun.subscribe((s, prev) => {
    if (!s.runId || (s.results === prev.results && s.log === prev.log && s.text === prev.text && s.running === prev.running && s.added === prev.added)) return;
    if (!s.running) {
      if (saveTimer) clearTimeout(saveTimer);
      saveRun();
    } else if (!saveTimer) saveTimer = setTimeout(saveRun, 2000);
  });

export const PEOPLE_HANDLERS: Record<string, (payload: unknown) => unknown> = { peopleFound, peopleStatus, profileRead };
