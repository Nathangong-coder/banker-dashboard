import { canonBank } from "./banks";
import { looseSameName } from "./duplicates";
import { detectRegion } from "./region";
import type { Contact } from "./types";
import { linkedinSlug, personName, splitName } from "./util";

/**
 * Finding someone's email from a name / LinkedIn, made visible and refinable (owner, 2026-12-04: "make the email
 * search / Apollo email search / refinement easier… hard for me to go from name / LinkedIn to the email"). Pure: what
 * the enrich route makes of an Apollo / Hunter answer (each step in words, the best address even when it isn't used),
 * what each outcome lets you do, the lines pasted into the "Find emails" box, and the patches a save writes.
 * `npm run check:emailfind` covers it with mocked Apollo / Hunter answers.
 *
 * Rules kept from before: only a verified address (Apollo "verified", Hunter "valid") is saved without your click; a
 * match that disagrees with what we know (LinkedIn, last name, firm, city) is a different person and is discarded,
 * never offered. An unverified address can be used "anyway" (`contact.emailAccepted`): drafting then goes ahead with
 * a warning (outreach.ts#emailUsable), and Gmail labels still say CHECK.
 */

export type FindSource = "apollo" | "hunter";

/** One thing a lookup tried, for the words under a result. */
export interface FindStep {
  source: FindSource;
  kind: "verified" | "unverified" | "no_email" | "no_match" | "mismatch" | "skipped" | "nothing";
  email?: string;
  status?: string;
  score?: number;
  /** Who a discarded match was ("Managing Director, London"). */
  who?: string;
  /** Why it was discarded / skipped. */
  why?: string;
}

/** An address a source has for them that wasn't used (not verified). Never a discarded match's. */
export interface FindCandidate {
  email: string;
  source: FindSource;
  status: string;
  score?: number;
}

/** What /api/enrich returns per person. */
export interface EnrichResult {
  id: string;
  email: string | null;
  source: FindSource | null;
  emailStatus?: string;
  linkedin?: string;
  title?: string;
  location?: string;
  headline?: string;
  domain?: string;
  /** The firm Apollo's match works at (a LinkedIn-only lookup has no bank of its own). */
  firm?: string;
  /** The matched person's name (a LinkedIn link whose slug doesn't spell it out). */
  name?: string;
  /** Every step in words, joined (older callers keep it in the contact's history). */
  note?: string;
  steps?: FindStep[];
  candidates?: FindCandidate[];
}

/** What we know about the person, as sent to the route. */
export interface LookupPerson {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  bank: string;
  domain?: string;
  linkedin?: string;
  region?: string;
  location?: string;
}

// ---- Matching (used by the route) -----------------------------------------------------------------------------------

const slugOf = (u?: string | null) => u?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]?.toLowerCase();
const plain = (s?: string | null) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
const sameFirm = (a: string, b: string) => {
  const x = canonBank(a);
  const y = canonBank(b);
  return x === y || x.includes(y) || y.includes(x);
};

/**
 * Is this match really our person? Apollo has matched the wrong person before (a London MD for an SF analyst), so the
 * match must agree with what we know from LinkedIn / the sheet: LinkedIn URL, last name, firm, and city.
 */
export function mismatch(c: LookupPerson, m: { linkedin?: string | null; lastName?: string | null; firm?: string | null; where?: string; country?: string | null }): string | undefined {
  const a = slugOf(c.linkedin);
  const b = slugOf(m.linkedin);
  if (a && b && a !== b) return `a different LinkedIn profile (/in/${b})`;
  // Apollo search hides last names ("S."), so only compare full ones.
  if (m.lastName && m.lastName.length > 2 && c.lastName && plain(m.lastName) !== plain(c.lastName)) return `their last name is ${m.lastName}, not ${c.lastName}`;
  if (m.firm && c.bank && !sameFirm(m.firm, c.bank)) return `they work at ${m.firm}, not ${c.bank}`;
  const known = c.region && c.region !== "Other" ? c.region : undefined;
  if (known && m.country && !/^(us|usa|united states)/i.test(m.country)) return `they're in ${[m.where, m.country].filter(Boolean).join(", ")}, not ${known}`;
  const theirs = m.where ? detectRegion(m.where) : "Other";
  if (known && theirs !== "Other" && theirs !== known) return `they're in ${m.where}, but ${c.name} is in ${known}`;
  return undefined;
}

/** The parts of Apollo's people/bulk_match answer we read. */
export interface ApolloMatch {
  first_name?: string;
  last_name?: string;
  name?: string;
  email?: string | null;
  email_status?: string | null;
  personal_emails?: string[];
  linkedin_url?: string | null;
  title?: string | null;
  headline?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  organization?: { name?: string; primary_domain?: string } | null;
}

/** A real address or null (Apollo returns placeholders like email_not_unlocked@domain.com). */
export function apolloEmail(p: ApolloMatch | null | undefined, allowPersonal: boolean): string | null {
  if (!p) return null;
  const e = p.email ?? "";
  if (e && !/not_unlocked|@domain\.com$/i.test(e)) return e;
  if (allowPersonal && p.personal_emails?.length) return p.personal_emails[0];
  return null;
}

const shortTitle = (t?: string | null) => {
  const s = (t ?? "").trim();
  if (!s) return "";
  if (/managing director/i.test(s)) return "MD";
  if (/vice president/i.test(s)) return "VP";
  return s.length > 40 ? `${s.slice(0, 38)}…` : s;
};

/** Apollo's match for one person → the step, the verified address or the unused candidate, and what it tells us. */
export function readApollo(c: LookupPerson, p: ApolloMatch | null | undefined, allowPersonal: boolean): { step: FindStep; email?: string; candidate?: FindCandidate; info?: Partial<EnrichResult> } {
  if (!p) return { step: { source: "apollo", kind: "no_match" } };
  const where = [p.city, p.state].filter(Boolean).join(", ");
  const wrong = mismatch(c, { linkedin: p.linkedin_url, lastName: p.last_name, firm: p.organization?.name, where, country: p.country });
  if (wrong) {
    const place = p.country && !/^(us|usa|united states)/i.test(p.country) ? p.city || p.country : p.city || where;
    const who = [shortTitle(p.title), place].filter(Boolean).join(", ");
    return { step: { source: "apollo", kind: "mismatch", who: who || undefined, why: wrong } };
  }
  const info: Partial<EnrichResult> = {
    name: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.name || undefined,
    linkedin: p.linkedin_url ?? undefined,
    title: p.title ?? undefined,
    headline: p.headline ?? undefined,
    location: where || undefined,
    domain: p.organization?.primary_domain,
    firm: p.organization?.name,
  };
  const email = apolloEmail(p, allowPersonal);
  if (!email) return { step: { source: "apollo", kind: "no_email" }, info };
  const status = (p.email_status ?? "").trim();
  if (status === "verified") return { step: { source: "apollo", kind: "verified", email, status }, email, info };
  return { step: { source: "apollo", kind: "unverified", email, status: status || "unverified" }, candidate: { email, source: "apollo", status: status || "unverified" }, info };
}

/** The parts of Hunter's email-finder answer we read. */
export interface HunterFind {
  email?: string;
  score?: number;
  linkedin_url?: string | null;
  company?: string | null;
  last_name?: string | null;
  position?: string | null;
  verification?: { status?: string | null };
}

export function readHunter(c: LookupPerson, found: HunterFind | null | undefined): { step: FindStep; email?: string; status?: string; candidate?: FindCandidate } {
  if (!found?.email) return { step: { source: "hunter", kind: "nothing" } };
  const wrong = mismatch(c, { linkedin: found.linkedin_url, lastName: found.last_name, firm: found.company });
  if (wrong) return { step: { source: "hunter", kind: "mismatch", why: wrong, who: shortTitle(found.position) || undefined } };
  const status = (found.verification?.status ?? "").trim() || "unverified";
  if (status === "valid") return { step: { source: "hunter", kind: "verified", email: found.email, status, score: found.score }, email: found.email, status: `valid (hunter score ${found.score ?? "?"})` };
  return { step: { source: "hunter", kind: "unverified", email: found.email, status, score: found.score }, candidate: { email: found.email, source: "hunter", status, score: found.score } };
}

// ---- Words ----------------------------------------------------------------------------------------------------------

const NAME: Record<FindSource, string> = { apollo: "Apollo", hunter: "Hunter" };
const STATUS_WORD: Record<string, string> = {
  extrapolated: "extrapolated (a guess from the firm's pattern)",
  guessed: "guessed",
  likely_to_engage: "likely to engage (not checked)",
  unavailable: "unavailable",
  accept_all: "accept-all (the firm's server takes any address, so it can't be checked)",
  unknown: "unknown",
  invalid: "invalid",
  webmail: "a personal webmail address",
  disposable: "disposable",
};
export const statusWord = (s?: string) => (s ? (STATUS_WORD[s.toLowerCase()] ?? s) : "unverified");

/** One step in plain words. */
export function stepText(s: FindStep): string {
  const n = NAME[s.source];
  switch (s.kind) {
    case "verified":
      return `${n}: ${s.email} (verified)`;
    case "unverified":
      return `${n} has ${s.email} but marks it "${statusWord(s.status)}", not verified${s.score !== undefined ? ` (score ${s.score})` : ""}`;
    case "no_email":
      return `${n} found them but has no email for them`;
    case "no_match":
      return `${n} has no match for them`;
    case "mismatch":
      return `${n} matched a different person${s.who ? ` (${s.who})` : ""}: ${s.why}. Discarded`;
    case "skipped":
      return `${n}: skipped (${s.why ?? "not enough to search on"})`;
    case "nothing":
      return `${n}: nothing`;
  }
}

export const noteOf = (steps: FindStep[]) => steps.map(stepText).join(". ") || "No match found";

export type OutcomeState = "found" | "unverified" | "discarded" | "none";
export interface Outcome {
  state: OutcomeState;
  /** The address to show: the verified one, else the best unused candidate. */
  email?: string;
  source?: FindSource;
  status?: string;
  /** One line: what happened. */
  text: string;
  /** Every step in words. */
  steps: string[];
}

/** Rank unused candidates: Hunter's by its confidence score, Apollo's pattern guess as a 60; accept-all / unknown lower. */
const candRank = (c: FindCandidate) => (c.source === "hunter" ? (c.score ?? 0) / 100 : 0.6) - (/accept_all|unknown/.test(c.status) ? 0.1 : 0);

export function outcomeOf(r: EnrichResult): Outcome {
  const steps = (r.steps ?? []).map(stepText);
  if (r.email) return { state: "found", email: r.email, source: r.source ?? undefined, status: r.emailStatus, text: `Found ${r.email} (${NAME[r.source ?? "apollo"]}, verified)`, steps };
  const cands = [...(r.candidates ?? [])].filter((c) => !/invalid|disposable/i.test(c.status)).sort((a, b) => candRank(b) - candRank(a));
  const best = cands[0];
  if (best) return { state: "unverified", email: best.email, source: best.source, status: best.status, text: `${NAME[best.source]} has ${best.email} but marks it "${statusWord(best.status)}", not verified`, steps };
  const all = r.steps ?? [];
  if (all.length && all.some((s) => s.kind === "mismatch") && all.every((s) => s.kind === "mismatch" || s.kind === "nothing" || s.kind === "skipped" || s.kind === "no_match"))
    return { state: "discarded", text: stepText(all.find((s) => s.kind === "mismatch")!), steps };
  return { state: "none", text: steps.length ? steps.join(". ") : r.note || "No match found", steps };
}

export type RowAction = "anyway" | "verify" | "add" | "retry";

/**
 * What a result lets you do. Verified + tracked = already saved (nothing to do). An unverified address can be used
 * anyway or checked with Hunter (needs a Hunter key); a discarded match is a different person: never "use anyway".
 * Untracked people can be added (with the verified address; otherwise without one).
 */
export function rowActions(o: Outcome, opts: { tracked: boolean; hunter: boolean }): RowAction[] {
  const out: RowAction[] = [];
  if (o.state === "unverified") {
    out.push("anyway");
    if (opts.hunter) out.push("verify");
  }
  if (!opts.tracked) out.push("add");
  if (o.state === "discarded" || o.state === "none") out.push("retry");
  return out;
}

// ---- Hunter verifier ------------------------------------------------------------------------------------------------

export interface VerifyResult {
  email: string;
  /** Hunter's status: valid / invalid / accept_all / webmail / disposable / unknown, or "pending" (still checking). */
  status: string;
  score?: number;
  result?: string;
}

export function verifyOutcome(v: VerifyResult): { ok: boolean; text: string; emailStatus?: string } {
  if (v.status === "valid") return { ok: true, text: `Hunter checked ${v.email}: valid${v.score !== undefined ? ` (score ${v.score})` : ""}`, emailStatus: `valid (hunter verifier, score ${v.score ?? "?"})` };
  if (v.status === "pending") return { ok: false, text: `Hunter is still checking ${v.email}. Try again in a minute.` };
  if (v.status === "invalid") return { ok: false, text: `Hunter says ${v.email} doesn't exist (invalid). Don't use it.` };
  return { ok: false, text: `Hunter can't confirm ${v.email}: ${statusWord(v.status)}${v.score !== undefined ? ` (score ${v.score})` : ""}.` };
}

// ---- Saving ---------------------------------------------------------------------------------------------------------

/** What a lookup writes on a tracked person (the same as Find emails always wrote): the verified address + profile gaps. */
export function enrichPatch(c: Pick<Contact, "linkedin" | "position" | "headline">, r: EnrichResult): Partial<Contact> {
  return {
    ...(r.email ? { email: r.email, emailSource: r.source ?? undefined, emailStatus: r.emailStatus, emailAccepted: undefined } : {}),
    linkedin: c.linkedin || r.linkedin || "",
    position: c.position || r.title || "",
    headline: r.headline ?? c.headline,
  };
}

/** "Use it anyway": the unverified address, marked as your call (drafting warns; Gmail labels say CHECK). */
export function anywayPatch(cand: { email: string; source: FindSource; status?: string }): Partial<Contact> {
  return { email: cand.email, emailSource: cand.source, emailStatus: cand.status || "unverified", emailAccepted: cand.email };
}

/** Hunter's verifier said valid: a verified Hunter address. */
export function verifiedPatch(email: string, emailStatus: string): Partial<Contact> {
  return { email, emailSource: "hunter", emailStatus, emailAccepted: undefined };
}

// ---- The "Find emails" box ------------------------------------------------------------------------------------------

export interface LookupEntry {
  /** Stable while the line doesn't change: the line's text + how many times it appeared before. */
  key: string;
  line: number;
  raw: string;
  name: string;
  /** typed = written on the line; linkedin = read from the profile link (check it); "" = none. */
  nameFrom: "typed" | "linkedin" | "";
  bank: string;
  linkedin: string;
  /** The firm's email domain, written as "@gs.com" / "gs.com". */
  domain: string;
  /** An address already on the line: nothing to look up. */
  email?: string;
}

const LINKEDIN = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[^\s,;|<>"]+/i;
const DOMAIN = /^@?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})$/i;
const EMAIL = /[^\s<>(),;:"]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;
const HEADER = /^(name|full name|bank|firm|company|linkedin|linkedin url|profile|domain|email)$/i;
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
/** A piece that is only a title / level ("Analyst", "VP - Tech"), not a bank. */
const TITLE_ONLY = /^(?:(?:senior|sr\.?|junior|jr\.?|ib|investment banking|summer)\s+)*(analyst|associate|vp|vice president|svp|avp|director|executive director|md|managing director|intern|banker|partner|principal)\b/i;

/**
 * A name from a profile link, only when the slug spells two names out ("jane-doe-1a2b3c" → Jane Doe). "jdoe" or
 * "janedoe123" can't be split for sure, so they give "" (Apollo matches on the link itself).
 */
export function nameFromSlug(url: string): string {
  const slug = linkedinSlug(url);
  if (!slug) return "";
  const pieces = slug.split(/[-_]+/).filter((p) => /^[a-z]+$/.test(p) && p.length >= 2);
  // Trailing hash-like pieces ("b4a1bc") are cut by the digit test above; a trailing "cfa" / "mba" isn't a name.
  while (pieces.length > 2 && /^(cfa|mba|cpa|jd|phd)$/.test(pieces[pieces.length - 1])) pieces.pop();
  if (pieces.length < 2) return "";
  return pieces.slice(0, 3).map(cap).join(" ");
}

/** One line → a person to look up ("Jane Doe, Goldman Sachs", a LinkedIn link, "Jane Doe, GS, @gs.com", tabs). */
function parseLine(text: string): Omit<LookupEntry, "key" | "line" | "raw"> | null {
  const li = text.match(LINKEDIN)?.[0] ?? "";
  const linkedin = li ? `https://www.linkedin.com/in/${linkedinSlug(li.startsWith("http") ? li : `https://${li}`)}/` : "";
  let rest = li ? text.replace(li, " ") : text;
  const em = rest.match(EMAIL)?.[0];
  if (em) rest = rest.replace(em, " ");
  // "@gs.com" anywhere on the line, even in the same piece as the name ("@gs.com Mary Lin").
  const at = rest.match(/(^|\s)@([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?=\s|,|;|\t|$)/i);
  if (at) rest = rest.replace(at[0], " ");
  const pieces = rest
    .split(/\t|,|;|\||\s[-–—]\s/)
    .map((p) => p.replace(/[<>"“”]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (!li && !em && pieces.length && pieces.every((p) => HEADER.test(p))) return null;
  let domain = at ? at[2].toLowerCase() : "";
  const words: string[] = [];
  for (const p of pieces) {
    const d = p.match(DOMAIN);
    if (d && !/linkedin\.com$/i.test(d[1]) && (p.startsWith("@") || !/\s/.test(p)) && /\./.test(p)) domain ||= d[1].toLowerCase();
    else if (/\p{L}/u.test(p)) words.push(p);
  }
  // A line that is only a link has no typed name; "Jane Doe, Analyst, Goldman Sachs": titles aren't the bank.
  const typed = words[0] && !TITLE_ONLY.test(words[0]) ? personName(words[0]) : "";
  const name = typed || (linkedin ? nameFromSlug(linkedin) : "");
  if (!name && !linkedin) return null;
  const bank = words.slice(typed ? 1 : 0).find((w) => !TITLE_ONLY.test(w)) ?? "";
  return { name, nameFrom: typed ? "typed" : name ? "linkedin" : "", bank, linkedin, domain, ...(em ? { email: em.toLowerCase() } : {}) };
}

/** The pasted text → one entry per line (blank lines, list markers and a header row skipped; ≤ 200). */
export function parseLookup(text: string): LookupEntry[] {
  const out: LookupEntry[] = [];
  const seen = new Map<string, number>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (out.length >= 200) return;
    const clean = line.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, "").trim();
    if (!clean || clean.startsWith("#")) return;
    const e = parseLine(clean);
    if (!e) return;
    const n = seen.get(clean) ?? 0;
    seen.set(clean, n + 1);
    out.push({ ...e, key: `${clean}#${n}`, line: i + 1, raw: clean });
  });
  return out;
}

/** A tracked person as a line of the box (so a pre-filled list can be edited and run again). */
export function lineFor(c: Pick<Contact, "name" | "bank" | "linkedin">): string {
  return [c.name, c.bank, c.linkedin].filter(Boolean).join(", ");
}

/** Someone you track: the same LinkedIn profile, then the same name at that bank (any bank when the line has none and only one fits). */
export function trackedMatch(e: Pick<LookupEntry, "name" | "bank" | "linkedin">, contacts: Contact[]): Contact | undefined {
  const slug = e.linkedin ? linkedinSlug(e.linkedin) : "";
  if (slug) {
    const c = contacts.find((x) => x.linkedin && linkedinSlug(x.linkedin) === slug);
    if (c) return c;
  }
  if (!e.name) return undefined;
  if (e.bank) {
    const key = canonBank(e.bank);
    return contacts.find((x) => x.bank && canonBank(x.bank) === key && looseSameName(e.name, x.name));
  }
  const hits = contacts.filter((x) => looseSameName(e.name, x.name) && x.name.split(" ").length > 1);
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * The person to send to the route: the line wins where it says something (a refined name, link, firm or domain), the
 * tracked person fills the rest (their office for the city check). Undefined + why when there's nothing to search on.
 */
export function lookupPerson(e: LookupEntry, c: Contact | undefined, fallback: { bank?: string; domain?: (bank: string) => string | undefined } = {}): { person?: LookupPerson; why?: string } {
  if (e.email) return { why: "Has an address already: add it with Add people on the bank page" };
  const name = e.name || c?.name || "";
  const bank = e.bank || c?.bank || fallback.bank || "";
  const linkedin = e.linkedin || c?.linkedin || "";
  if (!linkedin && !name) return { why: "Type a name or paste their LinkedIn link" };
  if (!linkedin && !bank) return { why: "Add their bank: “Jane Doe, Goldman Sachs”" };
  const split = e.name ? splitName(e.name) : c ? { first: c.firstName, last: c.lastName } : splitName(name);
  return {
    person: {
      id: c?.id ?? e.key,
      firstName: split.first,
      lastName: split.last,
      name,
      bank,
      domain: e.domain || (bank ? fallback.domain?.(bank) : undefined) || undefined,
      linkedin: linkedin || undefined,
      region: c?.region,
      location: c?.location || undefined,
    },
  };
}

/** "Uses about N Apollo credits" before a run (bulk_match spends about one per person; Hunter only for the rest). */
export function creditNote(n: number, keys: { apollo: number; hunter: number }): string {
  if (!n) return "";
  const parts: string[] = [];
  if (keys.apollo) parts.push(`Uses about ${n} Apollo credit${n === 1 ? "" : "s"} (one per person)`);
  if (keys.hunter) parts.push(keys.apollo ? "Hunter only for people Apollo can't verify (1 credit each when it finds one)" : `Uses up to ${n} Hunter credit${n === 1 ? "" : "s"}`);
  return parts.join(". ");
}

/** "4 Apollo keys · 1 Hunter key", or what's missing. */
export function keysLine(keys: { apollo: number; hunter: number }): string {
  const p = (n: number, w: string) => `${n} ${w} key${n === 1 ? "" : "s"}`;
  if (!keys.apollo && !keys.hunter) return "No Apollo or Hunter key yet";
  return [keys.apollo ? p(keys.apollo, "Apollo") : "no Apollo key", keys.hunter ? p(keys.hunter, "Hunter") : "no Hunter key"].join(" · ");
}
