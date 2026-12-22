/**
 * Opening alerts (owner, 2026-12-01: "insta-text: banks that OPENED that you haven't applied to"): which banks opened
 * their Summer Analyst application for your summer, from two sources the server reads while Coverage is closed:
 *   - Adventis' recruiting-update emails (parseDigest), when Gmail read access is on;
 *   - the banks' own career boards (postingFromBoard).
 * Pure: the server side is lib/server/openings.ts, the dashboard's list lib/openingsWatch.ts. `npm run check:openings`.
 *
 * Rules: only your summer, only Summer Analyst programs (not insight programs), only the roles you recruit for (your
 * sectors), only your offices at that bank; each bank is texted once per summer, never at night.
 */
import type { OpenedAt } from "./applied";
import { nextOpened, postedDay } from "./applied";
import { canonBank } from "./banks";
import { isTargetRole } from "./jobFinder";
import { programKind } from "./programs";
import { abroad } from "./region";
import type { SectorId } from "./sectors";

/** One Summer Analyst posting somebody listed. */
export interface Posting {
  /** canonBank(firm). */
  key: string;
  firm: string;
  title: string;
  summer: number;
  /** Office codes / names (officesIn); UNKNOWN when the source doesn't say ("Multiple Cities"). */
  offices: string[];
}

export const UNKNOWN = "?";

const PLACES: [string, RegExp][] = [
  ["NY", /\b(NYC|NY|New York)\b/],
  ["SF", /\b(SF|San Francisco|Menlo Park|Palo Alto|Burlingame|Bay Area|Silicon Valley|San Mateo|Redwood City)\b/],
  ["LA", /\b(LA|Los Angeles|Century City|Santa Monica|Beverly Hills)\b/],
  ["TX", /\b(TX|Texas|Houston|Dallas|Austin)\b/],
  ["CHI", /\b(CHI|Chicago)\b/],
];
const codesIn = (text: string) => PLACES.filter(([, re]) => re.test(text)).map(([code]) => code);

/** The offices a place text names: codes for the usual ones, the text itself for anywhere else ("boston"). */
export function officesIn(place: string | undefined): string[] {
  const t = (place ?? "").trim();
  if (!t || /\b(multiple|various|several|nationwide|remote)\b|^\d+ (locations|cities)$/i.test(t)) return [UNKNOWN];
  const codes = codesIn(t);
  return codes.length ? codes : [t.toLowerCase().replace(/\s+/g, " ").slice(0, 40)];
}

/** Your office name as officesIn writes it ("Texas" → TX, "Chicago" → CHI, "Boston" → "boston"). */
export const officeCode = (office: string) => codesIn(office)[0] ?? office.trim().toLowerCase();

/** Is an opening at `at` one for you? Unknown places count; no offices set = anywhere in the US. */
export function officeFits(at: string, mine: string[]): boolean {
  if (at === UNKNOWN) return true;
  if (!mine.length) return !abroad(at);
  return mine.some((m) => m === at || (m.length > 3 && at.includes(m)));
}

const IB_ROLE = /investment bank|\bm&a\b|\bmergers\b|\bg?cib\b|leveraged finance|restructuring|private capital advisory/;
const NOT_IB =
  /valuation|transaction (advisory|opinion)|fund opinion|due diligence|dispute|corporate bank|commercial bank|transaction bank|private bank|retail bank|consumer bank|sales|trading|global markets|equity research|\bresearch\b|wealth|asset management|investment management|private equity|venture|public finance|\brisk\b|credit summer|real estate (capital|summer)|operations|technology (summer|intern)|compliance|audit/;
/** Titles that name the whole division ("Corporate, Investment Banking and Markets … Global Markets"): not a role. */
const DIVISION = /corporate,?( and| &)? investment bank(ing)?,?( and| &) markets|\(cib&m\)/g;

/** The role is one you recruit for. Stricter than Find jobs (lib/jobFinder.ts): a wrong text is worse than a wrong row. */
export function isOpeningRole(title: string, sectors: SectorId[] = ["ib"]): boolean {
  const t = title.toLowerCase().replace(DIVISION, " ");
  return sectors.some((id) => {
    if (id !== "ib") return isTargetRole(title, "", [id]);
    if (IB_ROLE.test(t)) return true;
    if (NOT_IB.test(t)) return false;
    return isTargetRole(title, "", ["ib"]) || /\bsummer (financial )?(analyst|associate)\b/.test(t);
  });
}

/** Summers a text names: "2028 …", "Summer 2028", "Class of 2029" (graduating 2029 = Summer 2028). */
export function summersIn(text: string): number[] {
  const out = new Set<number>();
  const rest = text.replace(/class of (20\d{2})/gi, (_, y: string) => (out.add(Number(y) - 1), " "));
  for (const m of rest.matchAll(/\b(20[23]\d)\b/g)) out.add(Number(m[1]));
  return [...out];
}

/** Firm names Adventis and boards write that canonBank keeps apart from the bank on your list. */
const SAME_FIRM: Record<string, string> = {
  citibank: "citi",
  // canonBank drops "Financial" and "Partners": Financial Technology Partners = FT Partners.
  technology: "ft",
  "financial technology": "ft",
  "sumitomo mitsui banking corporation": "smbc",
  "sumitomo mitsui": "smbc",
};
/** A bank's key in the opening book (your list's key or a name's canonBank). */
export const bookKey = (key: string) => SAME_FIRM[key] ?? key;

const clean = (s: string) => s.replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim();

/** "2028 Investment Banking Summer Analyst, Technology (SF)" / "… – Chicago; NYC" → the title and the place. */
function splitPlace(raw: string): { title: string; place?: string } {
  const t = clean(raw).replace(/[.;,]$/, "");
  const paren = t.match(/^(.*?)\s*\(([^()]+)\)$/);
  // "(4 Months)" / "(Restructuring)" at the end isn't a place.
  if (paren && !/\bmonths?\b|class of/i.test(paren[2])) return { title: paren[1], place: paren[2] };
  const dash = t.match(/^(.*)\s[–—-]\s([^–—]+)$/);
  if (dash) return { title: dash[1], place: dash[2] };
  return { title: t };
}

const SA_WORDS = /summer (financial )?(analyst|associate|intern)|internship/i;

/**
 * The Summer Analyst postings an Adventis recruiting update lists (plain-text body), for every firm and summer.
 * Three layouts seen since October 2026, all bullet lists:
 *   1. "**Class of 2029**" → "* **Stout** posted a 2028 Investment Banking Summer Analyst application – Chicago", or
 *      "* **Barclays** posted the following 2028 applications:" with a bullet per posting (their indentation is unreliable);
 *   2. "* **Ducera Partners (3):** Investment Banking Summer Analyst positions in Los Angeles, New York…";
 *   3. "Six firms have posted their Houston-only Investment Banking Summer Analyst positions:" with "* Barclays".
 * Only bullets count, so articles, student stories and "Barclays is expected to open on…" never do.
 */
export function parseDigest(body: string): Posting[] {
  const out: Posting[] = [];
  let summer: number | undefined;
  /** The bold firm the following plain bullets belong to. */
  let firm = "";
  /** Layout 3: the sentence above a list of bare firm names. */
  let lead = "";
  let expected = false;
  const add = (name: string, raw: string, place: string | undefined, fallback?: number) => {
    const title = clean(raw).slice(0, 200);
    const years = summersIn(title);
    const s = years.length === 1 ? years[0] : years.length ? undefined : fallback;
    const key = bookKey(canonBank(name));
    if (!key || !s || !SA_WORDS.test(title)) return;
    out.push({ key, firm: clean(name), title, summer: s, offices: officesIn(place) });
  };
  for (const line of body.split(/\r?\n/)) {
    const bullet = line.match(/^\s*[*•-]\s+(.*\S)\s*$/)?.[1];
    if (!bullet) {
      const t = clean(line.replace(/^#+\s*/, ""));
      if (!t) continue;
      firm = "";
      if (/that.s a wrap/i.test(t)) break;
      const s = summersIn(t);
      if (s.length === 1) summer = s[0];
      expected = /what.s next|\bexpected\b|coming soon|may be next/i.test(t);
      lead = SA_WORDS.test(t) && /\b(posted|opened|open)\b/i.test(t) && t.endsWith(":") ? t : "";
      continue;
    }
    if (expected) continue;
    const bold = bullet.match(/^\*\*(.+?)\*\*:?\s*(.*)$/);
    if (!bold) {
      if (firm) {
        const { title, place } = splitPlace(bullet);
        add(firm, title, place, summer);
      } else if (lead && bullet.length <= 60) add(bullet, lead.replace(/:$/, ""), codesIn(lead).join(" "), summer);
      continue;
    }
    firm = "";
    const name = bold[1].replace(/\s*\(\d+\)/, "").replace(/:\s*$/, "").trim();
    const rest = bold[2].trim();
    if (/^(have )?(posted|opened|added)\b.*\bapplications?:$/i.test(rest)) {
      firm = name;
      const s = summersIn(rest);
      if (s.length === 1) summer = s[0];
      continue;
    }
    const one = rest.match(/^(?:have |has )?(?:posted|opened|added)\s+(?:an?|its|the)\s+(.*)$/i);
    if (one && /\bapplication\b/i.test(one[1]) && !/\.\s+\S/.test(one[1])) {
      const { title, place } = splitPlace(one[1].replace(/\s+application\b/i, " ").replace(/\s+/g, " "));
      add(name, title, place, summer);
    } else if (SA_WORDS.test(rest)) {
      // Layout 2: only the first sentence is about what's new ("The firm previously opened…" isn't).
      const first = rest.split(/\.\s+(?=[A-Z(])/)[0].replace(/,?\s+following (its|their|earlier)\b.*$/i, "");
      add(name, first, codesIn(first).join(" ") || first.match(/\bin ([A-Z][\w. ]+)$/)?.[1], summer);
    }
  }
  return out;
}

/** A career-board posting as a Posting, when its title names the summer. */
export function postingFromBoard(key: string, firm: string, j: { title: string; location?: string }): Posting | undefined {
  const s = summersIn(j.title);
  if (s.length !== 1 || !/\b(analyst|associate|intern(ship)?)\b/i.test(j.title)) return undefined;
  const fromTitle = codesIn(j.title);
  const named = officesIn(j.location);
  // "2 Locations" and in-house names ("Madison Ave Corp") say nothing: the title's city, else unknown.
  const known = named[0] !== UNKNOWN && (codesIn(j.location ?? "").length > 0 || !!abroad(j.location) || /,\s*[A-Z]{2}\b|United States|USA|U\.S\.|,/.test(j.location ?? ""));
  return { key: bookKey(key), firm, title: j.title, summer: s[0], offices: known ? named : fromTitle.length ? fromTitle : [UNKNOWN] };
}

/** An opening for you: your summer, a Summer Analyst program (not insight), a role you recruit for. */
export const wanted = (p: Posting, summer: number, sectors: SectorId[]) => p.summer === summer && programKind({ role: p.title }) === "sa" && isOpeningRole(p.title, sectors);

/** When and where it was seen: `by` = open at least since then ("Posted 30+ Days Ago"). */
export interface Opening extends Pick<OpenedAt, "at" | "by"> {
  title: string;
  source: "adventis" | "board";
  url?: string;
}

/** A board's "Posted 3 Days Ago" as a day; "30+ Days Ago" = open by 30 days before `today` ("YYYY-MM-DD"). */
export function boardDay(posted: string | undefined, today: string): Pick<Opening, "at" | "by"> {
  const noon = `${today}T12:00:00Z`;
  const day = postedDay(posted, noon);
  if (day) return day > today ? { at: today } : { at: day };
  if (/\+/.test(posted ?? "")) return { at: new Date(Date.parse(noon) - 30 * 86_400_000).toISOString().slice(0, 10), by: true };
  return { at: today, by: true };
}

/** What the server remembers per account: openings by "<summer>|<bank key>" → office → the earliest one seen. */
export type OpeningBook = Record<string, { firm: string; at: Record<string, Opening> }>;

/** Adds a posting; true when it changed something (a new office, or an earlier date). */
export function record(book: OpeningBook, p: Posting, o: Omit<Opening, "title">): boolean {
  const id = `${p.summer}|${p.key}`;
  const e = (book[id] ??= { firm: p.firm, at: {} });
  let changed = false;
  for (const office of p.offices) {
    const cur = e.at[office];
    const next = nextOpened(cur && { ...cur, source: "posting" }, { at: o.at, by: o.by, source: "posting" });
    if (cur && !next) {
      // The same opening seen on the bank's own board: keep its link for the text.
      if (!cur.url && o.url) changed = !!(e.at[office] = { ...cur, url: o.url });
      continue;
    }
    e.at[office] = { title: p.title, ...o, url: o.url ?? cur?.url };
    changed = true;
  }
  return changed;
}

/** A bank on your list, as the dashboard pushes it (lib/openingsWatch.ts). */
export interface WatchedBank {
  key: string;
  name: string;
  /** Applied, interviewing or closed: its date is still kept, but no text. */
  applied?: boolean;
  /** Your offices at this bank, when they differ from the usual ones. */
  offices?: string[];
  /** First names of who you've talked to there, referrers first ("Kevin (referred you)"). */
  people?: string[];
}

/** The earliest opening at your offices for a bank, and every office it's open at. */
export function openingFor(book: OpeningBook, summer: number, b: WatchedBank, offices: string[]): (Opening & { offices: string[] }) | undefined {
  const e = book[`${summer}|${bookKey(b.key)}`];
  if (!e) return undefined;
  const fit = Object.entries(e.at).filter(([office]) => officeFits(office, b.offices ?? offices));
  if (!fit.length) return undefined;
  const [, first] = fit.reduce((a, x) => (x[1].at < a[1].at ? x : a));
  return { ...first, url: first.url ?? fit.find(([, o]) => o.url)?.[1].url, offices: fit.map(([office]) => office).filter((o) => o !== UNKNOWN) };
}

/** Opened this recently = "just opened"; older ones go in one "already open" line (the first run finds many). */
export const FRESH_DAYS = 4;
/** Texts go out 8 AM – 10 PM your time; a night-time opening waits for the morning. */
export const quietHour = (hour: number) => hour < 8 || hour >= 22;

const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const officeName = (o: string) => (o === "TX" || o.length <= 3 ? o : o.replace(/\b\w/g, (c) => c.toUpperCase()));
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export interface AlertRow {
  bank: WatchedBank;
  o: Opening & { offices: string[] };
}

/**
 * One text for everything new: a block per bank that just opened, then one line of banks already open. Stays under
 * `max` characters (CallMeBot cuts at 1,500); what doesn't fit is counted with a link.
 */
export function openingsText(rows: AlertRow[], args: { summer: number; today: string; app: string; max?: number }): { title: string; text: string } {
  const max = args.max ?? 1400;
  const cutoff = new Date(Date.parse(`${args.today}T12:00:00Z`) - FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
  const fresh = rows.filter((r) => !r.o.by && r.o.at >= cutoff);
  const older = rows.filter((r) => !fresh.includes(r)).sort((a, b) => b.o.at.localeCompare(a.o.at));
  const all = `${args.app}/process?view=bank`;
  const parts: string[] = [];
  const size = () => parts.join("\n\n").length;
  let left = 0;
  for (const { bank, o } of fresh) {
    const where = o.offices.length ? ` (${o.offices.map(officeName).join(", ")})` : "";
    const people = bank.people?.length ? ` You've talked to ${list(bank.people)}.` : "";
    const block = `🔔 *${bank.name} opened its Summer ${args.summer} SA*${where}, ${md(o.at)}: you haven't applied.${people}\n${o.url ?? `${args.app}/bank?key=${encodeURIComponent(bank.key)}`}`;
    if (size() + block.length > max - 160) left++;
    else parts.push(block);
  }
  if (older.length) {
    const head = `📂 *Already open for Summer ${args.summer}, not applied yet:* `;
    const names: string[] = [];
    for (const { bank, o } of older) {
      const n = `${bank.name} (${o.by ? "by " : ""}${md(o.at)})`;
      if (size() + head.length + names.join(", ").length + n.length > max - 120) left++;
      else names.push(n);
    }
    if (names.length) parts.push(head + names.join(", "));
  }
  if (left || older.length) parts.push(`${left ? `+${left} more: ` : ""}${all}`);
  const title = fresh.length ? `Coverage: ${fresh.slice(0, 3).map((r) => r.bank.name).join(", ")}${fresh.length > 3 ? ` +${fresh.length - 3}` : ""} opened` : `Coverage: ${older.length} ${older.length === 1 ? "bank is" : "banks are"} already open`;
  return { title, text: parts.join("\n\n") };
}
