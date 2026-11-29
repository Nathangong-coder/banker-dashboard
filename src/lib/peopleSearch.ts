import type { OutreachRules } from "./outreach";
import type { Prospect, Region, Settings } from "./types";
import { canonBank } from "./banks";
import { detectRegion } from "./region";
import { currentTitle } from "./titles";
import { locationMatches } from "./desks";

/**
 * Finding people on LinkedIn from the extension (owner, 2026-11-27: "find relevant people at each firm based on the
 * hooks I select & rank"). Your search hooks are ranked keyword sets (school, grad school, hometown, …); each bank ×
 * office gets one LinkedIn people search per hook that's on, in your order, ending with a no-hook search. The
 * extension reads the result cards (name, headline, location, LinkedIn's one-line summary) and the dashboard decides
 * here who's a match. Pure, covered by `check:outreachhome`.
 */
export interface SearchHook {
  id: string;
  label: string;
  /** What's typed into LinkedIn after the bank and office ("UCLA"); empty = anyone at the bank. */
  keywords: string;
  on: boolean;
  /**
   * Where it goes in LinkedIn's search: "school" = the School filter (people who went there), "keywords" = free text
   * (a hometown, a club). Undefined = school for the school-type hooks, keywords otherwise.
   */
  field?: "school" | "keywords";
}

const SCHOOL_HOOKS = new Set(["school", "grad", "city", "system", "state"]);
export const hookField = (h: SearchHook) => h.field ?? (SCHOOL_HOOKS.has(h.id) ? "school" : "keywords");

const first = (list: string) => list.split(",").map((x) => x.trim().replace(/\+.*/, "")).filter(Boolean)[0] ?? "";

/**
 * From your outreach rules (Settings → Outreach rules), in the order of the affinity ranking. Never a heritage /
 * ethnicity search: that hook is only read from your own notes.
 */
export function defaultSearchHooks(rules: OutreachRules): SearchHook[] {
  const hooks: SearchHook[] = [
    { id: "school", label: "Your school", keywords: first(rules.school.match), on: true },
    { id: "grad", label: "Your grad school", keywords: first(rules.grad.match), on: true },
    { id: "hometown", label: "Your hometown", keywords: first(rules.hometown.match), on: true },
    { id: "city", label: `${rules.city.label || "City"} schools`, keywords: first(rules.city.match), on: true },
    { id: "system", label: `${rules.system.label || "System"} schools`, keywords: rules.system.label === "UC" ? "University of California" : first(rules.system.match), on: true },
    { id: "state", label: `${rules.state.label || "State"} schools`, keywords: first(rules.state.match), on: false },
  ].filter((h) => h.keywords);
  return [...hooks, { id: "any", label: "Anyone at the bank", keywords: "", on: true }];
}

export const searchHooksOf = (s: Pick<Settings, "outreach">, rules: OutreachRules): SearchHook[] => s.outreach?.searchHooks?.length ? s.outreach.searchHooks : defaultSearchHooks(rules);

const OFFICE_CITY: Record<string, string> = { SF: "San Francisco", NY: "New York", LA: "Los Angeles", Chicago: "Chicago", CHI: "Chicago", Texas: "Houston", TX: "Houston" };
const quote = (s: string) => (/\s/.test(s.trim()) ? `"${s.trim()}"` : s.trim());

/**
 * A LinkedIn people search. `company` and `school` are LinkedIn's own Company / School filters (the "All filters →
 * Keywords" fields): Company matches where someone works NOW, so a Baird alum now at J.P. Morgan doesn't come up for
 * Baird (owner, 2026-11-28: the old Google search did exactly that). The URL always starts with ?keywords= (the
 * extension only opens people-search URLs).
 */
export function peopleSearchUrl(keywords: string, page = 1, f: { company?: string; school?: string } = {}): string {
  const q = [`keywords=${encodeURIComponent(keywords)}`];
  if (f.company) q.push(`company=${encodeURIComponent(f.company)}`);
  if (f.school) q.push(`school=${encodeURIComponent(f.school)}`);
  if (page > 1) q.push(`page=${page}`);
  return `https://www.linkedin.com/search/results/people/?${q.join("&")}`;
}

export interface PeopleQuery {
  hookId: string;
  label: string;
  keywords: string;
  url: string;
}

/** One search per hook that's on, in your order: `"Goldman Sachs" investment banking "San Francisco" UCLA`. */
export function peopleQueries(bank: string, office: { office: string; team: string }, hooks: SearchHook[]): PeopleQuery[] {
  const city = OFFICE_CITY[office.office] ?? office.office;
  return hooks
    .filter((h) => h.on)
    .map((h) => {
      const school = h.keywords && hookField(h) === "school" ? h.keywords.trim() : "";
      const keywords = ["investment banking", city ? quote(city) : "", h.keywords && !school ? quote(h.keywords) : ""].filter(Boolean).join(" ");
      const shown = [`company: ${bank.trim()}`, school && `school: ${school}`, keywords].filter(Boolean).join(" · ");
      return { hookId: h.id, label: h.label, keywords: shown, url: peopleSearchUrl(keywords, 1, { company: bank.trim(), school }) };
    });
}

/* ---------------- who qualifies ---------------- */

export type Seniority = "intern" | "analyst" | "associate" | "vp" | "senior";
export const SENIORITY_LABEL: Record<Seniority, string> = { intern: "Interns", analyst: "Analysts", associate: "Associates", vp: "VPs", senior: "Directors and up" };

/** The level a title reads as. Undefined = can't tell (kept for you to review, never added on its own). */
export function seniorityOf(title: string): Seniority | undefined {
  const t = title.toLowerCase();
  if (/\b(managing director|head of|partner|chair(man)?|executive director|principal)\b|\bmd\b/.test(t)) return "senior";
  if (/\bdirector\b/.test(t) && !/\bassociate director\b/.test(t)) return "senior";
  if (/\b(vice president|vp|svp)\b/.test(t)) return "vp";
  if (/\bintern\b|summer (analyst|associate)/.test(t)) return "intern";
  if (/\bassociate\b/.test(t)) return "associate";
  if (/\banalyst\b/.test(t)) return "analyst";
  return undefined;
}

/**
 * The company of the first job in a profile's Experience section, and whether it's current ("Present"). LinkedIn
 * shows a single role as "Title / Company · Full-time / Jul 2025 - Present", and several roles at one company as
 * "Company / Full-time · 2 yrs / Title / Jul 2025 - Present". Undefined = couldn't read it (never guessed).
 */
const EMPLOYMENT = /^(.+?)\s*·\s*(full-time|part-time|internship|contract|self-employed|seasonal|apprenticeship|freelance)\b/i;
const DURATION_LINE = /^(full-time|part-time|internship|contract|self-employed|seasonal|apprenticeship|freelance)?\s*·?\s*\d+\s*(yrs?|mos?)\b/i;
const DATE_LINE = /\b(19|20)\d\d\b|present/i;

export function currentEmployerFromProfile(text: string): { company: string; current: boolean } | undefined {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /^experience$/i.test(l));
  if (at < 0) return undefined;
  const block = lines.slice(at + 1, at + 9);
  const dateAt = block.findIndex((l) => DATE_LINE.test(l) && /[-–]/.test(l));
  if (dateAt < 0) return undefined;
  const current = /present/i.test(block[dateAt]);
  const head = block.slice(0, dateAt);
  for (const l of head) {
    const m = l.match(EMPLOYMENT);
    if (m) return { company: m[1].trim(), current };
  }
  // Grouped roles: the company is the line right above "Full-time · 2 yrs".
  const d = head.findIndex((l) => DURATION_LINE.test(l));
  if (d > 0) return { company: head[d - 1], current };
  // "Title / Company / dates": the second line.
  if (head.length >= 2) return { company: head[1].split(" · ")[0], current };
  return undefined;
}

/** Does this profile say they work at `bank` now? ok = undefined when the profile couldn't be read. */
export function worksAtNow(profileText: string, bank: string): { ok: boolean | undefined; company?: string } {
  const e = currentEmployerFromProfile(profileText);
  if (!e) return { ok: undefined };
  const want = canonBank(bank);
  const got = canonBank(e.company);
  return { ok: e.current && !!got && (got === want || got.includes(want) || want.includes(got)), company: e.company };
}

/* ---------------- LinkedIn result cards ---------------- */

/** What the extension sends per card: the profile slug and the card's text lines, as shown. Untrusted. */
export interface RawCard {
  slug: string;
  lines: string[];
}
export interface PeopleCard {
  slug: string;
  name: string;
  headline: string;
  location: string;
  summary: string;
}

const DEGREE = /^(?:[•·]\s*)?(1st|2nd|3rd\+?)(?:\s+degree connection)?$/i;
const BUTTON = /^(connect|message|follow|following|pending|view profile|send inmail|save|more|invite|open to work)$/i;
const MUTUAL = /mutual connections?$|\bfollowers?$/i;
const LOCATION = /,|\barea\b|united states|metropolitan|\bgreater\b|\bcounty\b/i;

export function parsePeopleCard(raw: RawCard): PeopleCard {
  const lines = (raw.lines ?? []).map((l) => String(l ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 20);
  const name = (lines[0] ?? "").replace(/\s*[•·]?\s*(1st|2nd|3rd\+?)\s*$/i, "").slice(0, 120);
  const rest = lines.slice(1).filter((l) => !DEGREE.test(l) && !BUTTON.test(l) && !MUTUAL.test(l));
  const headline = (rest[0] ?? "").slice(0, 300);
  const hasLoc = !!rest[1] && rest[1].length < 90 && LOCATION.test(rest[1]) && !/\s(at|@)\s/i.test(rest[1]);
  const location = hasLoc ? rest[1] : "";
  const summary = rest.slice(hasLoc ? 2 : 1).join(" ").replace(/^(current|past|summary):\s*/i, "").slice(0, 1200);
  return { slug: String(raw.slug ?? "").replace(/[^A-Za-z0-9_%-]/g, "").slice(0, 120), name, headline, location, summary };
}

/** The firm after " at " / " @ " in a headline or sentence, up to a separator. */
function employerIn(text: string): string | undefined {
  const m = text.match(/\s(?:at|@)\s+(.+)/i);
  return m?.[1].split(/\s[|•·]\s|\s-\s|,|\.\s| since /i)[0].trim() || undefined;
}

const SENIOR = /\b(managing director|head of|partner|chair(man)?|vice chair)\b|\bMD\b/i;

/** Is this card someone at `bank` now, in `office` (SF / NY / LA / Chicago / Texas; undefined = any), VP or below? */
export function cardToCandidate(card: PeopleCard, bank: string, office?: string): Prospect {
  const want = canonBank(bank);
  const employer = employerIn(card.headline) ?? employerIn(card.summary.split(/\.\s/)[0] ?? "");
  const atBank = employer ? canonBank(employer) === want || canonBank(employer).includes(want) : new RegExp(`\\b${bank.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(card.headline);
  const region: Region | undefined = card.location ? detectRegion(card.location) : undefined;
  const title = currentTitle(card.headline) ?? currentTitle(card.summary);
  const school = card.summary.match(/you both went to ([^.]+)/i)?.[1]?.trim() ?? card.summary.match(/\bfrom ((?:the )?(?:University|College)[^.;]+|[A-Z]{2,6}\b)/)?.[1]?.trim();
  const reasons: string[] = [];
  let verdict: Prospect["verdict"] = "match";
  if (!atBank) {
    verdict = "no";
    reasons.push(employer ? `Works at ${employer} now, not ${bank}` : `${bank} isn't their current firm`);
  } else if (SENIOR.test(card.headline)) {
    verdict = "maybe";
    reasons.push(`${title ?? "Senior"}: your rule is VPs and below`);
  } else if (office && region && !locationMatches(office, { region, location: card.location })) {
    verdict = "maybe";
    reasons.push(`Works in the ${region === "Other" ? card.location : region} office, not ${office}`);
  } else if (office && !region) {
    verdict = "maybe";
    reasons.push("Office not shown");
  }
  if (school) reasons.push(`School: ${school}`);
  return {
    id: `li:${card.slug}`,
    name: card.name,
    bank,
    title: card.headline,
    snippet: card.summary,
    linkedin: `https://www.linkedin.com/in/${card.slug}/`,
    source: "linkedin",
    verdict,
    position: title,
    school,
    location: card.location || undefined,
    region,
    reasons: reasons.join(" · ") || undefined,
  };
}
