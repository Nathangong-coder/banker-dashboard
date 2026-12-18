import type { OutreachRules } from "./outreach";
import type { Prospect, Region, Settings } from "./types";
import { canonBank } from "./banks";
import { abroad, detectRegion, usStateIn } from "./region";
import { currentTitle } from "./titles";
import { locationMatches } from "./desks";
import { fieldFor, sectorById, sectorOfFirm, type SectorId } from "./sectors";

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
      const keywords = [fieldFor(bank), city ? quote(city) : "", h.keywords && !school ? quote(h.keywords) : ""].filter(Boolean).join(" ");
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
  // "Hong Kong SAR" / "Singapore" have no comma: a known place counts too.
  const hasLoc = !!rest[1] && rest[1].length < 90 && (LOCATION.test(rest[1]) || !!abroad(rest[1])) && !/\s(at|@)\s/i.test(rest[1]);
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

/* ---------------- search v2: keywords only, per bank, location last (owner, 2026-12-03) ---------------- */

/*
 * Why (owner, 2026-12-03: "it should always have pages of results"): every search used LinkedIn's Company + School
 * fields and a city in quotes, per office. Company is flaky, a quoted city drops anyone whose location is their
 * college (or blank), and one page per search. Now each bank gets plain keyword searches the way you'd type them
 * ("tech investment banking Moelis"), read several pages deep; the office is decided at the end from where they work
 * (their card, then their profile's current job), and a city is only ever one more keyword, late in the list. When a
 * bank's searches turn up nobody who works there, the search is reworded: by your AI model when there's a key
 * (`keywordPrompt`), else by fixed rewordings (`rewordSearches`).
 */

const TEAM_WORD: Record<string, string> = {
  Tech: "tech",
  TMT: "TMT",
  Healthcare: "healthcare",
  Consumer: "consumer",
  Industrials: "industrials",
  FIG: "FIG",
  Energy: "energy",
  "Real Estate": "real estate",
  RX: "restructuring",
  Sponsors: "financial sponsors",
  LevFin: "leveraged finance",
};

/** The name people put on LinkedIn: "Moelis & Company" → "Moelis", "Wells Fargo Securities" → "Wells Fargo", "Stifel / KBW" → "Stifel". */
export function searchName(bank: string): string {
  const b = bank.split(/\s\/\s|\s\|\s/)[0];
  const short = b
    .replace(/\s*(&|and)\s*(co\.?|company)\b\.?/i, "")
    .replace(/,?\s*\b(inc|llc|l\.?p\.?|ltd|plc|group|holdings|securities|capital markets)\b\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return short || bank.trim();
}

export interface PlannedSearch {
  keywords: string;
  hookId: string;
  label: string;
  /** How many result pages to read (fewer when it's a long shot). */
  pages: number;
  url: string;
}

const planned = (keywords: string, hookId: string, label: string, pages: number): PlannedSearch => {
  const k = keywords.replace(/\s+/g, " ").trim();
  return { keywords: k, hookId, label, pages, url: peopleSearchUrl(k) };
};

/**
 * A bank's searches, best first: one per team you want there ("tech investment banking Moelis"; Generalist / M&A =
 * "investment banking Moelis"), one per level you picked, one per search hook that's on (your school…), then each
 * office's city as a plain keyword. No Company / School filters, no quotes.
 */
export function bankSearchPlan(bank: string, offices: { office: string; team: string }[], hooks: SearchHook[], levels: Seniority[] = ["analyst", "associate"], sector?: SectorId): PlannedSearch[] {
  const name = searchName(bank);
  const out: PlannedSearch[] = [];
  // The firm's own field (owner, 2026-12-17: only search for what they're recruiting for): "private equity Blackstone",
  // "quantitative trader Jane Street"; a bank (or a firm nothing knows) keeps "investment banking".
  const sec = sectorById(sector ?? sectorOfFirm(bank) ?? "ib");
  const field = sec.field;
  // Each office's own search first (owner, 2026-12-04): a bank-wide search reads mostly other offices (Houlihan Lokey:
  // NY, LA, Chicago, London) before the city search ever ran. "tech investment banking Houlihan Lokey San Francisco".
  for (const o of offices) {
    const city = OFFICE_CITY[o.office] ?? o.office;
    const w = TEAM_WORD[o.team] ?? "";
    if (city) out.push(planned(`${w ? `${w} ` : ""}${field} ${name} ${city}`, `city:${o.office}`, `${o.office}${w ? ` ${o.team}` : ""}`, 3));
  }
  const teams = [...new Set(offices.map((o) => o.team))];
  for (const t of teams.length ? teams : ["Generalist"]) {
    const w = TEAM_WORD[t] ?? "";
    out.push(planned(`${w} ${field} ${name}`, `team:${t}`, w ? `${t} team` : sec.label, 3));
  }
  const levelWord: Partial<Record<Seniority, string>> = sec.levels;
  for (const l of levels) if (levelWord[l]) out.push(planned(`${levelWord[l]} ${name}`, `level:${l}`, SENIORITY_LABEL[l], 2));
  for (const h of hooks) if (h.on && h.keywords.trim()) out.push(planned(`${name} ${field} ${h.keywords.trim()}`, h.id, h.label, 2));
  for (const o of offices) {
    const city = OFFICE_CITY[o.office] ?? o.office;
    if (city) out.push(planned(`${name} ${field} ${city}`, `city2:${o.office}`, `${o.office} (any team)`, 2));
  }
  const seen = new Set<string>();
  return out.filter((s) => !seen.has(s.keywords.toLowerCase()) && !!seen.add(s.keywords.toLowerCase()));
}

/** Without an AI key: fixed rewordings of a bank's search that weren't tried yet (`tried` = keywords already run). */
export function rewordSearches(bank: string, offices: { office: string; team: string }[], tried: string[], sector?: SectorId): PlannedSearch[] {
  const name = searchName(bank);
  const sec = sector ?? sectorOfFirm(bank) ?? "ib";
  const full = bank.split(/\s\/\s|\s\|\s/)[0].trim();
  const done = new Set(tried.map((t) => t.toLowerCase().replace(/\s+/g, " ").trim()));
  const teams = [...new Set(offices.map((o) => TEAM_WORD[o.team]).filter(Boolean))];
  const lv = sectorById(sec).levels;
  const options =
    sec === "ib"
      ? [`${name} M&A analyst`, `${name} IBD`, `${full} investment banking`, `${name} banking analyst`, ...teams.map((w) => `${name} ${w} banker`), `${name} associate M&A`, `${name} summer analyst`]
      : [`${name} ${lv.analyst}`, `${name} ${lv.associate}`, `${full} ${sectorById(sec).field}`, `${name} investment team`, `${name} analyst`, `${name} associate`, `${name} ${lv.intern}`];
  return options.filter((k) => !done.has(k.toLowerCase())).slice(0, 4).map((k) => planned(k, "reword", "Reworded", 2));
}

/** One search's outcome, for deciding to reword and for the AI's prompt. */
export interface SearchOutcome {
  keywords: string;
  page: number;
  cards: number;
  /** Cards whose current job reads as this bank. */
  atBank: number;
}

/** A page that turned up people but nobody at this bank, or nobody at all = a bad search (don't read more pages of it). */
export const badPage = (o: Pick<SearchOutcome, "cards" | "atBank">) => o.atBank === 0;

/**
 * The question for your AI model when a bank's searches find nobody who works there (owner, 2026-12-03: "we are
 * searching for X bankers on LinkedIn but can't find any. this is our keyword setup. what would you use instead?").
 */
export function keywordPrompt(i: { bank: string; offices: { office: string; team: string }[]; levels: Seniority[]; hooks: string[]; tried: SearchOutcome[] }): string {
  const want = i.offices.map((o) => `${o.team} in ${OFFICE_CITY[o.office] ?? o.office}`).join("; ") || "any team, any US office";
  const tried = i.tried.map((t) => `- "${t.keywords}" (page ${t.page}): ${t.cards} people shown, ${t.atBank} of them work at ${i.bank} now`).join("\n");
  return [
    `We are searching LinkedIn's people search for people in ${fieldFor(i.bank)} who work at ${i.bank} now, to network with as a college student.`,
    `Who we want: ${i.levels.map((l) => SENIORITY_LABEL[l].toLowerCase()).join(", ") || "analysts and associates"}; ${want}.`,
    i.hooks.length ? `Bonus if they share one of these with the student (optional, never required): ${i.hooks.join(", ")}.` : "",
    `LinkedIn's search box takes plain keywords (no quotes needed); it matches names, headlines, current and past companies, schools and locations. We don't use its Company filter (unreliable), and location is only checked afterwards (many bankers list their college town or nothing).`,
    `This is our keyword setup so far, and it isn't finding people who work there:`,
    tried || "- (nothing run yet)",
    `What would you type instead? Think about how people at ${i.bank} actually write their headline (the short or old name of the firm, a group name, "IBD", "M&A", a product group, a merged firm's name, an office nickname).`,
    `Give up to 5 new keyword searches, 2 to 6 words each, each different from the ones above.`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Which of your offices this location is (SF / NY / LA / Chicago / Texas). `ours` = one of the offices you're
 * searching; region only = an office of the bank you're not after; nothing = can't tell (a college town counts as
 * can't tell only when it doesn't read as one of the offices).
 */
export interface Whereabouts {
  /** One of the offices you're after. */
  office?: string;
  region?: Region;
  /** Outside the US ("London, England, United Kingdom"). */
  abroad?: string;
  /** A US place none of your offices covers ("Charlotte, North Carolina, United States"). */
  elsewhere?: string;
}

/**
 * Which of your offices a LinkedIn location is (owner, 2026-12-04: London / Hong Kong / Charlotte bankers ended up
 * "for you to check" because anything that wasn't SF / NY / LA / Chicago read as "unknown"). Unknown now means only
 * that: no place ("United States", blank, "Greater Minneapolis-St. Paul Area").
 */
export function officeForLocation(location: string | undefined, offices: { office: string }[]): Whereabouts {
  const place = location?.trim();
  if (!place) return {};
  const away = abroad(place);
  if (away) return { abroad: away };
  const region = detectRegion(place);
  const hit = offices.find((o) => locationMatches(o.office, { region, location: place }));
  if (hit) return { office: hit.office, region };
  if (region !== "Other") return { region };
  return usStateIn(place) ? { elsewhere: place } : {};
}

/** Why someone's location rules them out, or undefined (an office you're after, or not known). */
export function locationSkip(w: Whereabouts, place: string | undefined): string | undefined {
  if (w.abroad) return `Works in ${w.abroad} (outside the US)`;
  if (w.elsewhere) return `Works in ${w.elsewhere} (not an office you're after)`;
  if (w.region && !w.office) return `Works in the ${w.region} office${place ? ` (${place})` : ""} (not one you're after)`;
  return undefined;
}

const PLACE_LINE = /^[\p{L}\p{M} .'’()-]+(,\s*[\p{L}\p{M} .'’()-]+){0,3}$/u;
const isPlace = (l: string) => {
  const t = l.replace(/\s*·\s*(on-site|hybrid|remote)\s*$/i, "").trim();
  if (!t || t.length > 80 || !PLACE_LINE.test(t) || /^(present|full-time|part-time|internship|contract)$/i.test(t)) return undefined;
  return /,|\barea\b|metropolitan|united states|\bgreater\b/i.test(t) || abroad(t) || usStateIn(t) ? t : undefined;
};

/** Where their current job is, from the profile's Experience ("San Francisco, California, United States · On-site"). */
export function currentJobLocation(text: string): string | undefined {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /^experience$/i.test(l));
  if (at < 0) return undefined;
  const block = lines.slice(at + 1, at + 14);
  const dateAt = block.findIndex((l) => DATE_LINE.test(l) && /[-–]/.test(l));
  if (dateAt < 0) return undefined;
  // "Aug 2025 - Present · 1 yr" / "Present" / "New York, United States": the place right under the dates (anywhere,
  // abroad too, so it can rule them out). Grouped roles put it under the company, above the first role.
  for (const l of block.slice(dateAt + 1, dateAt + 4)) {
    const place = isPlace(l);
    if (place) return place;
    if (!/^present$/i.test(l)) break;
  }
  for (const l of block.slice(0, dateAt)) {
    const place = isPlace(l);
    if (place) return place;
  }
  return undefined;
}

/** The location on a profile's top card (the line before "Contact info"): where they say they live. */
export function profileLocation(text: string): string | undefined {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 15);
  const c = lines.findIndex((l) => /^contact info$/i.test(l) || /·\s*contact info$/i.test(l));
  if (c < 0) return undefined;
  for (const l of lines.slice(Math.max(0, c - 2), c + 1).reverse()) {
    const place = isPlace(l.replace(/\s*·?\s*contact info$/i, ""));
    if (place) return place;
  }
  return undefined;
}
