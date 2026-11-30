"use client";

import { create } from "zustand";
import { useStore } from "./store";
import { callApi } from "./api";
import { sendCommand } from "./applyBridge";
import { addProspects, enrichContacts } from "./actions";
import { canonBank } from "./banks";
import { hasKey } from "./keys";
import { rulesOf, seniorSkipReason } from "./outreach";
import { linkedinSlug } from "./util";
import { cardToCandidate, parsePeopleCard, peopleQueries, searchHooksOf, seniorityOf, worksAtNow, type RawCard, type Seniority } from "./peopleSearch";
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

export interface PeopleRun {
  running: boolean;
  phase: "idle" | "searching" | "verifying" | "emails" | "done";
  text?: string;
  searched: number;
  total: number;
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
  added: [],
  results: [],
  need: {},
  opts: DEFAULT_OPTS,
  findEmails: true,
  set: (p) => set(p),
}));

const keyOf = (bank: string, office: string) => `${canonBank(bank)}|${office}`;
/** Candidates waiting for their profile check, by slug (session only). */
const pending = new Map<string, Prospect & { office: string }>();

/** Start a run. Returns how many searches were queued. */
export async function startSearch(targets: RunTarget[], opts: RunOptions): Promise<number> {
  const st = useStore.getState();
  const hooks = searchHooksOf(st.settings, rulesOf(st.settings));
  const need: Record<string, number> = {};
  const searches = targets.flatMap((t) =>
    t.offices
      .filter((o) => o.need > 0)
      .flatMap((o) => {
        need[keyOf(t.bank, o.office)] = o.need;
        return peopleQueries(t.bank, o, hooks).map((q) => ({ url: q.url, bank: t.bank, office: o.office, hookId: q.hookId, label: q.label }));
      }),
  );
  if (!searches.length) throw new Error(hooks.some((h) => h.on) ? "Pick at least one bank and office that still needs people." : "Turn on at least one search hook.");
  if (!opts.levels.length) throw new Error("Pick at least one level (analysts, associates…).");
  if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
  pending.clear();
  const r = await sendCommand<{ started: boolean; total: number }>("findPeople", { searches, perSearch: opts.perSearch ?? 10, watch: opts.watch === true });
  usePeopleRun.getState().set({
    running: true,
    phase: "searching",
    searched: 0,
    total: r.total,
    added: [],
    results: [],
    need,
    opts,
    findEmails: opts.findEmails,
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

/** Read the LinkedIn profiles of these people (for tailored emails): only ones with a LinkedIn link and no profile yet. */
export async function readProfilesFor(ids: string[], watch = false): Promise<number> {
  const people = useStore
    .getState()
    .contacts.filter((c) => ids.includes(c.id) && !c.profile?.text && linkedinSlug(c.linkedin))
    .map((c) => ({ id: c.id, slug: linkedinSlug(c.linkedin) }));
  if (!people.length) return 0;
  const r = await sendCommand<{ total: number }>("readProfiles", { people, watch });
  usePeopleRun.getState().set({ running: true, text: `Reading ${r.total} LinkedIn profiles…` });
  return r.total;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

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

/** One search's result cards (untrusted: they come from a web page). Answers `enough` when the office is full. */
function peopleFound(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const bank = str(p.bank, 120);
  const office = str(p.office, 40);
  const hook = str(p.hookId, 40);
  if (!bank) return { ok: false };
  const run = usePeopleRun.getState();
  const k = keyOf(bank, office);
  const raw = (Array.isArray(p.cards) ? p.cards : []).slice(0, 25) as RawCard[];
  const st = useStore.getState();
  const rules = rulesOf(st.settings);
  const hookLabel = searchHooksOf(st.settings, rules).find((h) => h.id === hook)?.label;
  let left = run.need[k] ?? 0;
  let results = run.results;
  const added: string[] = [];
  const known = [...st.contacts, ...[...pending.values()]];
  for (const card of raw.map(parsePeopleCard).filter((c) => c.slug && c.name)) {
    if (results.some((r) => r.slug === card.slug)) continue;
    const cand = cardToCandidate(card, bank, office || undefined);
    const base: Omit<RunPerson, "state" | "why"> = { slug: card.slug, name: cand.name, bank, office, title: card.headline, location: card.location, linkedin: cand.linkedin };
    const note = (state: ResultState, why: string, contactId?: string) => (results = upsertResult(results, { ...base, state, why, contactId }));
    if (tracked(cand, known)) continue; // already yours: not news
    if (cand.verdict === "no") {
      note("skipped", cand.reasons ?? "Not at this bank now");
      continue;
    }
    if (cand.verdict === "maybe" && !/school:/i.test(cand.reasons ?? "")) {
      note("check", cand.reasons ?? "Not sure");
      continue;
    }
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
    if (left <= 0) {
      note("skipped", `${office || bank} already has enough people`);
      continue;
    }
    left--;
    const prospect = { ...cand, reasons: hookLabel ? `LinkedIn search: ${hookLabel}` : "LinkedIn search" };
    if (run.opts.verify) {
      pending.set(card.slug, { ...prospect, office });
      note("verifying", "Checking their profile says they work here now");
    } else {
      const c = addOne(prospect);
      if (c) added.push(c.id);
      note("added", hookLabel ? `Matched on ${hookLabel.toLowerCase()}` : "Matched", c?.id);
    }
  }
  run.set({ searched: run.searched + 1, added: [...run.added, ...added], results, need: { ...run.need, [k]: left } });
  return { ok: true, enough: left <= 0, key: `${bank}|${office}` };
}

async function peopleStatus(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const text = str(p.text, 300);
  const done = p.done === true;
  const run = usePeopleRun.getState();
  run.set({ text, running: !done });
  if (!done) return { ok: true };
  // The search finished: check the matches on their profiles, then wrap up.
  if (p.profiles !== true && pending.size) {
    const people = [...pending.keys()].map((slug) => ({ id: `li:${slug}`, slug }));
    try {
      const r = await sendCommand<{ total: number }>("readProfiles", { people, watch: false });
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
  await finish(p.error === true ? "LinkedIn search stopped" : "LinkedIn search done", text);
  return { ok: true };
}

async function finish(title: string, text: string) {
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

/** Laptop (a browser notification) + phone (WhatsApp, else ntfy) when a long run ends. Quiet when neither is set up. */
async function pingDone(title: string, message: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body: message, tag: "coverage-people" });
  } catch {
    // Notifications blocked: the toast is enough.
  }
  const st = useStore.getState();
  const k = st.settings.keys;
  const body = `${message}\n${window.location.origin}/find`;
  try {
    if (k.whatsappPhone && k.whatsappApiKey) await callApi("/api/notify", { channel: "whatsapp", title, message: `*${title}*\n${body}`, whatsapp: { phone: k.whatsappPhone, apiKey: k.whatsappApiKey } }, st.settings);
    else if (k.ntfyTopic) await callApi("/api/notify", { channel: "ntfy", title, message: body, ntfy: { server: k.ntfyServer || "https://ntfy.sh", topic: k.ntfyTopic } }, st.settings);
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
  const id = str(p.id, 200);
  const slug = decodeURIComponent(str(p.slug, 120)).toLowerCase();
  const text = str(p.text, 8000);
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
    if (v.ok === true) {
      const c = addOne(cand, text);
      run.set({ added: c ? [...run.added, c.id] : run.added, results: upsertResult(run.results, { ...cur, state: "added", why: `Verified: works at ${v.company} now`, contactId: c?.id }) });
    } else if (v.ok === false) {
      // Free their slot so a later search can fill it.
      const k = keyOf(cand.bank, cand.office);
      run.set({ need: { ...run.need, [k]: (run.need[k] ?? 0) + 1 }, results: upsertResult(run.results, { ...cur, state: "skipped", why: v.company ? `Their profile says ${v.company} now` : "Not at this bank now (profile)" }) });
    } else run.set({ results: upsertResult(run.results, { ...cur, state: "check", why: "Couldn't read their current job on LinkedIn" }) });
    return { ok: true };
  }
  const c = useStore.getState().contacts.find((x) => x.id === id);
  // The page must be the person we asked for (the slug on file), never whoever LinkedIn redirected to.
  if (!c || linkedinSlug(c.linkedin) !== slug) return { ok: false };
  useStore.getState().updateContact(c.id, { profile: { text, source: "linkedin", capturedAt: new Date().toISOString() } }, { at: new Date().toISOString(), type: "note", note: "LinkedIn profile read (for tailored emails)" });
  return { ok: true };
}

/** Add someone the run left for you to check (you looked at them and they're right). */
export function addChecked(slug: string) {
  const run = usePeopleRun.getState();
  const r = run.results.find((x) => x.slug === slug);
  if (!r) return;
  const c = addOne({ id: `li:${slug}`, name: r.name, bank: r.bank, title: r.title, snippet: "", linkedin: r.linkedin, source: "linkedin", location: r.location || undefined, verdict: "match" });
  if (c) run.set({ added: [...run.added, c.id], results: upsertResult(run.results, { ...r, state: "added", why: "Added by you", contactId: c.id }) });
}

export const PEOPLE_HANDLERS: Record<string, (payload: unknown) => unknown> = { peopleFound, peopleStatus, profileRead };
