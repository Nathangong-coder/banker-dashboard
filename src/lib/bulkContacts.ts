import { canonBank } from "./banks";
import type { Desk } from "./bankDesks";
import { teamMatches } from "./desks";
import { looseSameName } from "./duplicates";
import { DEFAULT_TEAMS, isPlace, normLocation, normTeam, splitLocationTeam } from "./locationTeam";
import { officeOf } from "./offices";
import { bankDomains, bankForDomain, domainOf, personalDomain } from "./offSheet";
import { detectRegion } from "./region";
import type { Contact, Region } from "./types";
import { personName } from "./util";
import { checkEmail, checkName } from "./validate";

/**
 * Add many people at one bank at once from a pasted list (owner, 2026-12-04: "bulk-create contacts based on their
 * emails (I can also type their names)… under the bank desks, making it easier to assign desks"). Pure: the bank
 * page's "Add people" box (components/BulkAddPeople.tsx) parses the paste here, shows a review table, then adds each
 * row through actions.ts#addManualContact. `npm run check:bulkcontacts` covers it.
 *
 * One line = one person (or a Gmail To: line with several): "jane.doe@jpmorgan.com", "Jane Doe <jane.doe@…>",
 * "\"Doe, Jane\" <…>", "Jane Doe, jane.doe@…, Analyst, SF Tech", "Jane Doe" (an email can be found later), tab-separated
 * cells pasted from Excel. Office / team words on the line pick the row's desk.
 */

export interface BulkEntry {
  /** Stable while the paste doesn't change: the line's text + how many times it appeared before. */
  key: string;
  /** 1-based line of the paste. */
  line: number;
  raw: string;
  name: string;
  /** typed = from the text; email = guessed from the address (check it); "" = none, type it. */
  nameFrom: "typed" | "email" | "";
  email: string;
  title: string;
  /** Office / team written on the line ("SF", "Tech"), normalized to desk words. */
  office?: string;
  team?: string;
}

export interface BulkRow extends BulkEntry {
  /** Blocks the row: a bad email address or name. */
  error?: string;
  /** Worth a look, doesn't block: an address that isn't this bank's. */
  warning?: string;
  /** Already in your contacts (or listed twice in the paste): unticked by default. */
  dup?: { id?: string; name: string; reason: string };
}

// The mailbox may have an apostrophe (o'brien@…); quotes around the whole address are trimmed below.
const EMAIL_TOKEN = /(?:mailto:)?[^\s<>(),;:"\[\]]+@[^\s<>(),;:"'\[\]]*/i;
const TITLE =
  /\b(analyst|associate|senior associate|vice president|vp|svp|avp|director|executive director|managing director|md|principal|partner|intern|banker|head|chair(?:man|woman)?|ceo|cfo|coo|founder|recruiter|manager|officer|executive|president|summer analyst)\b/i;
const HEADER_WORD = /^(name|full name|first name|last name|email|e-mail|email address|title|position|role|office|location|team|group|desk|notes?)$/i;
const ROLE_LOCAL = /^(no-?reply|do-?not-?reply|notifications?|info|hello|support|careers|recruiting|campus|hr|admin|team|contact|jobs|talent|events?|ib|ibd|office)$/i;
const TEAM_WORDS = new Map(DEFAULT_TEAMS.map((t) => [t.toLowerCase(), t]));

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/**
 * A name read from the address, only when the mailbox spells both names out: first.last / first_last / first-last
 * (a middle initial is dropped). "jdoe", "janedoe" or "j.doe" can't be split for sure, so they give "" (type it).
 */
export function nameFromEmail(email: string): string {
  const local = email.trim().toLowerCase().split("@")[0] ?? "";
  if (!local || ROLE_LOCAL.test(local)) return "";
  const pieces = local.split(/[._-]+/).map((p) => p.replace(/[^a-z]/g, "")).filter(Boolean);
  if (pieces.length < 2) return "";
  const first = pieces[0];
  const last = pieces[pieces.length - 1];
  if (first.length < 2 || last.length < 2) return "";
  const middle = pieces.slice(1, -1).filter((p) => p.length >= 2);
  return [first, ...middle, last].map(cap).join(" ");
}

/** Office words as a desk office ("San Francisco" → SF, "Houston" → Texas, "Chicago" → CHI). */
export function officeWord(v: string): string | undefined {
  const t = v.trim();
  if (!t || !isPlace(t)) return undefined;
  const o = officeOf(t);
  if (o === "TX") return "Texas";
  if (o) return o;
  if (/^(chi|chicago)$/i.test(t)) return "CHI";
  return normLocation(t);
}

const teamWord = (v: string) => {
  const n = normTeam(v);
  return TEAM_WORDS.get(n.toLowerCase()) ?? (/^technology$/i.test(v.trim()) ? "Tech" : undefined);
};

/** Is this piece of a line an office / team ("SF", "Tech", "NY Generalist", "SF/Tech")? */
function deskPiece(piece: string): { office?: string; team?: string } | null {
  const office = officeWord(piece);
  if (office) return { office };
  const team = teamWord(piece);
  if (team) return { team };
  const split = splitLocationTeam(piece);
  const o = split.location ? officeWord(split.location) : undefined;
  const tm = split.team ? teamWord(split.team) : undefined;
  if ((o || !split.location) && (tm || !split.team) && (o || tm)) return { office: o, team: tm };
  return null;
}

/** One person's text → entry (without key / line). */
function parseOne(text: string): Omit<BulkEntry, "key" | "line" | "raw"> | null {
  const m = text.match(EMAIL_TOKEN);
  const email = m ? m[0].replace(/^mailto:/i, "").replace(/^'+/, "").replace(/[.>]+$/, "").trim() : "";
  const rest = (m ? text.replace(m[0], " ") : text).replace(/[<>"“”]/g, " ").replace(/\(\s*\)/g, " ");
  const pieces = rest
    .split(/\t|,|;|\||\s[-–—]\s/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => /\p{L}/u.test(p));
  if (!email && pieces.length && pieces.every((p) => HEADER_WORD.test(p))) return null; // a header row
  // The first piece is the name ("Austin Lee", "Chase") unless the line starts with the address.
  const nameFirst = !m || !!text.slice(0, m.index).replace(/[\s<>"“”,;|]/g, "");
  const names: string[] = [];
  const titles: string[] = [];
  let office: string | undefined;
  let team: string | undefined;
  pieces.forEach((p, i) => {
    const free = i > 0 || !nameFirst;
    const desk = free ? deskPiece(p) : null;
    if (desk) {
      office ??= desk.office;
      team ??= desk.team;
    } else if (free && TITLE.test(p)) titles.push(p);
    else if (!/\d/.test(p) && !/https?:|www\./i.test(p)) names.push(p);
  });
  // "Doe, Jane" (Gmail / Outlook's Last, First): two one-word pieces are one name.
  let name = names.length === 2 && names.every((n) => !n.includes(" ")) ? personName(`${names[0]}, ${names[1]}`) : (names[0] ?? "");
  name = personName(name);
  let nameFrom: BulkEntry["nameFrom"] = name ? "typed" : "";
  if (!name && email) {
    name = nameFromEmail(email);
    nameFrom = name ? "email" : "";
  }
  if (!name && !email) return null;
  return { name, nameFrom, email, title: titles.join(", "), office, team };
}

/** The paste → one entry per person (blank lines, list markers and a header row skipped; ≤ 300). */
export function parseBulk(text: string): BulkEntry[] {
  const out: BulkEntry[] = [];
  const seen = new Map<string, number>();
  text.split(/\r?\n/).forEach((line, i) => {
    const clean = line.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, "").trim();
    if (!clean || clean.startsWith("#")) return;
    // A To: line with several people: split right after each address.
    const many = (clean.match(new RegExp(EMAIL_TOKEN.source, "gi")) ?? []).length > 1;
    const parts = many ? clean.replace(/(@[^\s<>(),;:"']+>?)\s*[,;]\s*/g, "$1\n").split("\n") : [clean];
    for (const part of parts) {
      if (out.length >= 300) return;
      const e = parseOne(part);
      if (!e) continue;
      const raw = part.trim();
      const n = seen.get(raw) ?? 0;
      seen.set(raw, n + 1);
      out.push({ ...e, key: `${raw}#${n}`, line: i + 1, raw });
    }
  });
  return out;
}

/**
 * Is the address this bank's? Undefined = yes (a domain your contacts there use, a built-in one, or one that reads as
 * the bank's name); else why to look at it.
 */
export function domainWarning(email: string, bank: string, contacts: Contact[]): string | undefined {
  const d = domainOf(email);
  if (!d) return undefined;
  if (personalDomain(d)) return "A personal or school address, not a work one.";
  const map = bankDomains(contacts);
  const hit = bankForDomain(d, map, [bank]);
  const key = canonBank(bank);
  if (hit && canonBank(hit) === key) return undefined;
  if (hit) return `@${d} looks like ${hit}'s, not ${bank}'s.`;
  const known = Object.entries(map)
    .filter(([, b]) => canonBank(b) === key)
    .map(([x]) => `@${x}`);
  return known.length ? `${bank} addresses are ${known.slice(0, 2).join(" / ")}, not @${d}.` : `@${d} isn't an address Coverage knows for ${bank}.`;
}

const addressesOf = (c: Contact) => [c.email, ...(c.aliases ?? [])].filter(Boolean).map((e) => e.trim().toLowerCase());

/** Someone already in your contacts: the same address anywhere, or a name that fits at this bank. */
export function existingMatch(e: Pick<BulkEntry, "name" | "email">, bank: string, contacts: Contact[]): BulkRow["dup"] {
  const email = e.email.trim().toLowerCase();
  if (email) {
    const c = contacts.find((x) => addressesOf(x).includes(email));
    if (c) return { id: c.id, name: c.name, reason: `Already in your contacts${canonBank(c.bank) === canonBank(bank) ? "" : ` (at ${c.bank})`}` };
  }
  if (!e.name.trim()) return undefined;
  const key = canonBank(bank);
  const c = contacts.find((x) => x.bank && canonBank(x.bank) === key && looseSameName(e.name, x.name));
  if (!c) return undefined;
  return c.email && email && c.email.toLowerCase() !== email
    ? { id: c.id, name: c.name, reason: `Maybe ${c.name}, already here with ${c.email}` }
    : { id: c.id, name: c.name, reason: `${c.name} is already here` };
}

/** Entries → rows to review: errors, the domain check, duplicates (in your contacts, then within the paste). */
export function reviewRows(entries: BulkEntry[], bank: string, contacts: Contact[]): BulkRow[] {
  const rows: BulkRow[] = [];
  for (const e of entries) {
    const error = (e.email ? checkEmail(e.email) : undefined) ?? (e.name ? checkName(e.name) : undefined);
    const row: BulkRow = { ...e, error };
    if (e.email && !error) row.warning = domainWarning(e.email, bank, contacts);
    row.dup = existingMatch(e, bank, contacts);
    if (!row.dup) {
      const twin = rows.find((r) => (e.email && r.email.toLowerCase() === e.email.toLowerCase()) || (!e.email && !r.email && e.name && r.name.toLowerCase() === e.name.toLowerCase()));
      if (twin) row.dup = { name: twin.name || twin.email, reason: `Listed twice (line ${twin.line})` };
    }
    rows.push(row);
  }
  return rows;
}

/** Ticked by default: a good row that isn't someone you have. */
export const includeByDefault = (r: BulkRow) => !r.error && !r.dup;
/** What still stops a ticked row: no name (type it) or an error. */
export const blocker = (r: Pick<BulkRow, "name" | "error">) => r.error ?? (r.name.trim() ? undefined : "Type their name.");

/**
 * The row's desk: the office / team written on the line matched against the bank's desks (an office you don't target
 * yet becomes its own desk), else `fallback` (the box's "Desk for all").
 */
export function pickDesk(e: Pick<BulkEntry, "office" | "team">, options: Desk[], fallback: Desk | null): Desk | null {
  const fits = (d: Desk) => !e.team || d.team === e.team || teamMatches(d.team, e.team);
  if (e.office) {
    const here = options.filter((d) => d.office === e.office);
    return here.find(fits) ?? { office: e.office, team: e.team ?? here[0]?.team ?? (fallback?.office === e.office ? fallback.team : "") };
  }
  if (e.team) return (fallback && fits(fallback) ? fallback : options.find(fits)) ?? (fallback ? { office: fallback.office, team: e.team } : null);
  return fallback;
}

/** Where a desk's office puts a contact: their Location text and region (Texas = "Texas", region Other). */
export function deskPlace(office: string): { location: string; region: Region } {
  const o = office.trim();
  if (!o) return { location: "", region: "Other" };
  if (/^(sf|la|ny)$/i.test(o)) return { location: o.toUpperCase(), region: o.toUpperCase() as Region };
  if (/^(chi|chicago)$/i.test(o)) return { location: "Chicago", region: "CHI" };
  if (/^(texas|tx)$/i.test(o)) return { location: "Texas", region: "Other" };
  return { location: normLocation(o), region: detectRegion(o) };
}
