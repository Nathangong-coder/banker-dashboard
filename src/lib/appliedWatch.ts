/**
 * "You applied" texts with Coverage closed (owner, 2026-12-22): the hourly server run reads new application
 * confirmations in Gmail and sends the text the dashboard sends when it's open (lib/appliedRun.ts): the firm, the role
 * and who you've talked to there. Pure: the server side is lib/server/applied.ts. `npm run check:applied`.
 *
 * The server has no AI key, so this is fixed rules, stricter than the dashboard's scan (lib/appEmails.ts): a text only
 * for a plain "we received your application" from a firm on your list. A rejection opens with the same "Thank you for
 * applying" (often under the same subject), so anything that reads like a no, a next step or an event is left for the
 * dashboard, which reads every application email anyway.
 */
import { peopleToTell, whyTell } from "./applied";
import type { JobApplication } from "./apply";
import { bookKey, canonBank } from "./banks";
import type { CoverageRow, CoverageSettings } from "./coverage";
import { columnFor, columnsOf } from "./processTracker";
import { programKind, summerOf, type ProgramKind } from "./programs";
import type { Contact } from "./types";
import { BANK_DOMAINS } from "./util";

/** A firm on your list, as the dashboard pushes it. */
export interface AppliedBank {
  key: string;
  name: string;
  /** The dashboard already has your Summer Analyst application here (or you're past it): no text. */
  applied?: boolean;
  people?: { id: string; name: string; why: string }[];
}
export interface AppliedWatch {
  /** Text me; false = only used so an opening alert doesn't say you haven't applied. */
  text: boolean;
  /** Text me application news too: interview, test to do, offer, no (lib/stageWatch.ts). */
  news?: boolean;
  banks: AppliedBank[];
}
export const MAX_APPLIED_BANKS = 300;

export interface Confirmation {
  key: string;
  role?: string;
  summer?: number;
  kind: ProgramKind;
}

export const flat = (s: string) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[|*\u200b-\u200f\u034f\ufeff]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** They have your application. ("Thank you again for applying" is a later update, so it doesn't count by itself.) */
const RECEIVED = [
  /\bthank(?:s| you)(?: so| very)?(?: much)? for (?:applying|(?:your|the) (?:recent )?application|submitting (?:your|an) application|completing your application|(?:taking the time|your time) to apply)\b/i,
  /\breceived your (?:[\w'-]+ ){0,8}application\b/i,
  /\bapplication\b[^.!?]{0,140}\b(?:has been|was|is) (?:successfully )?(?:received|submitted)\b/i,
  /\back?nowledge receipt of your application\b/i,
];
/** A no, a next step, an unfinished application, a survey: never "you applied". */
const NOT_NEW = [
  /\bunfortunately\b(?!,? (?:due to|because of|given) (?:the )?(?:high |large |overwhelming )?(?:volume|number))/i,
  /\bregret (?:to|that)\b/i,
  /\bnot (?:to )?(?:be )?(?:proceed|progress|mov|advanc)(?:e|ing)?\b/i,
  /\b(?:other|another) (?:candidates?|applicants?)\b/i,
  /\bafter (?:a )?(?:careful|thorough|reviewing|thoughtful)\b/i,
  /\bunable to (?:invite|offer|move|proceed|progress|advance|consider)\b/i,
  /\b(?:positions?|roles?)\b[^.]{0,40}\b(?:is|are|has been|have been) (?:now )?(?:full|filled|closed)\b/i,
  /\bno longer (?:under consideration|being considered|considering)\b/i,
  /\bincomplete\b|\b(?:finish|complete|submit) your application\b/i,
  /\b(?:invite you|invited you|invited) to\b|\bnext stage\b|\bbeen (?:progressed|advanced|selected)\b/i,
  /\bfor completing (?:the|your|our)\b(?! application)/i,
  /\bdeadline has passed\b|\bwithdr(?:aw|ew|awn)\b/i,
];
const NOT_NEW_SUBJECT = /\b(?:invit\w+|interview|superday|assessment|hirevue|survey|feedback|reminder|webinar|event|deadline|offer|webcast|incomplete)\b/i;

/** Sender words that aren't a firm. */
const SENDER_NOISE = /\b(?:workday|careers?|recruiting|recruitment|recruiter|campus|early|talent|acquisition|human resources|hr|hcm|team|no-?reply|do-?not-?reply|donotreply|autoreply|notifications?|internal|hiring|icims|via)\b/gi;
const ATS_HOST = /(?:^|\.)(?:myworkday|myworkdayjobs|greenhouse|greenhouse-mail|lever|icims|taleo|tal|successfactors|oraclecloud|avature|eightfold|smartrecruiters|ashbyhq|jobvite|brassring|yello|recsolu|hirevue|modernhire|criteriacorp|shl|alex|calendly|paylocity)\.(?:com|net|io|co|ai)$/i;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Short names that are also ordinary words or initials: only trusted in the sender. */
const RISKY = /^(?:ms|gs|db|hl|fintech|technology|key|lincoln|allen|union|summit|bank|the|chase|insight)$/i;

/** Firms on your list named in a text, longest names first ("TD Cowen" before "TD"). */
export function firmsNamed(text: string, byKey: Map<string, string>, trusted = false): string[] {
  const words = flat(text).replace(/'s\b/g, "").split(/[\s/]+/).slice(0, 220);
  const out = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    if (!/^[("]?[A-Z0-9]/.test(words[i])) continue;
    for (let n = Math.min(5, words.length - i); n >= 1; n--) {
      const part = words.slice(i, i + n);
      // A name doesn't run across a sentence or a comma ("Jefferies. Best").
      if (part.slice(0, -1).some((w) => /[.,:;!?)]$/.test(w) && !/^(?:[A-Z]\.)+$/.test(w))) continue;
      const name = part.join(" ").replace(/^[("]+|[).,:;!?"]+$/g, "");
      // "Technology and", "The Key": filler around an ordinary word doesn't make it a firm.
      if (!trusted && RISKY.test(name.replace(/\b(?:the|and|of|for|in|at|our|group)\b|&/gi, " ").trim())) continue;
      const key = canonBank(name);
      const hit = byKey.get(n > 1 ? bookKey(key) : key);
      if (!hit) continue;
      out.add(hit);
      i += n - 1;
      break;
    }
  }
  return [...out];
}

/** Which firm on your list sent this: the sender first, then the subject, then the body when it names exactly one. */
export function firmOnList(from: string, subject: string, text: string, banks: AppliedBank[]): string | undefined {
  const byKey = new Map(banks.map((b) => [bookKey(b.key), b.key]));
  const squashed = new Map(banks.flatMap((b) => [b.name, b.key].map((n): [string, string] => [squash(n), b.key])));
  const address = from.match(/([a-z0-9._+-]+)@([a-z0-9.-]+)/i);
  const local = (address?.[1] ?? "").toLowerCase();
  const host = (address?.[2] ?? "").toLowerCase();
  const display = /@/.test(from.replace(/<[^>]*>/, "")) ? "" : from.replace(/<[^>]*>/, "").replace(/"/g, "");
  const named = firmsNamed(display.replace(SENDER_NOISE, " "), byKey, true);
  if (named.length === 1) return named[0];
  // "citi@myworkday.com", "noreply@moelis-careers.tal.net", "barclays@barclays.com".
  const ats = ATS_HOST.test(host);
  const labels = ats ? [...(host.split(".").length > 2 ? [host.split(".")[0]] : []), local] : [host.split(".").slice(-2, -1)[0] ?? ""];
  const domain = Object.entries(BANK_DOMAINS).find(([, d]) => host === d || host.endsWith(`.${d}`));
  if (domain && byKey.has(bookKey(canonBank(domain[0])))) return byKey.get(bookKey(canonBank(domain[0])));
  for (const label of labels)
    for (const part of [label, ...label.split(/[-+._]/)]) {
      const word = part.replace(/(?:workday|careers?|recruiting)$/, "");
      if (word.length < 2) continue;
      const hit = squashed.get(squash(word)) ?? byKey.get(canonBank(word));
      if (hit) return hit;
    }
  const inSubject = firmsNamed(subject, byKey);
  if (inSubject.length === 1) return inSubject[0];
  const inText = firmsNamed(text.slice(0, 1500), byKey);
  return inText.length === 1 ? inText[0] : undefined;
}

const ROLE_WORD = /\b(?:analyst|associate|intern(?:ship)?s?|program(?:me)?|fellowship|insights?|day)\b/i;
const trimRole = (s: string) =>
  s
    .replace(/^(?:(?:the|our|a|an|role|position|job|for|of|posting)\s+)+/i, "")
    // Requisition numbers ("R243265", "R-588587", "JR_006390", "2028-26101238"), never a year on its own.
    .replace(/^(?:(?:JR|REQ|R)[-_ ]?\d{3,}|\d{5,})\s*[-:]?\s*(?=\S)/i, "")
    .replace(/\b(20\d\d)-\d{5,}$/, "$1")
    // The sentence going on ("… 2028 San Francisco that requires an online assessment", "… and are delighted to").
    .replace(/,? (?:that|which|and (?:are|we|were|have)|with interest in)\b.*$/i, "")
    .replace(/(?:\s*\((?:evergreen|open)\))+$/i, "")
    .replace(/\s*\(?\b[A-Z]?-?\d{5,}(?:_V\d+)?\)?$/, "")
    .replace(/[\s\-–—:,.]+$/, "")
    .trim();

/** Cut at a word, for the text. */
export const shortRole = (s: string, max = 110) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, "")}…`);

/** The role the email names, if it says one ("2028 Investment Banking Summer Analyst Program - New York"). */
export function roleIn(subject: string, text: string): string | undefined {
  const t = flat(text).slice(0, 1500);
  const s = flat(subject);
  const tries = [
    s.match(/\bapplication(?: for|:)\s+(.{8,160})$/i)?.[1],
    s.match(/\bapplication to (?:the )?(20\d\d .{8,160})$/i)?.[1],
    t.match(/\b(?:following (?:position|role)|[Jj]ob [Pp]osting) ?: (?:[A-Z][\w.'-]+ [A-Z][\w.'-]+ - )?(.{8,140}?)(?= (?:We|This|Thank|Please|You) |$)/)?.[1],
    t.match(
      /\b(?:applying (?:to|for)|to apply (?:to|for)|(?:your )?application (?:to|for)|your interest in|interest in joining|completed)\s+(.{8,170}?)(?= (?:position|opportunity|application|role)\b| at [A-Z]| with [A-Z]|[.!?] [A-Z]|[.!?]$|$)/i,
    )?.[1],
  ];
  // The same phrase again further on ("Thank you for your interest in Wells Fargo. … apply for the 2028 …").
  for (const m of t.matchAll(/\b(?:apply for|application for|applying (?:to|for)) (?:a position for )?(.{8,170}?)(?= (?:position|opportunity|role)\b| at [A-Z]| with [A-Z]|[.!?] [A-Z]|[.!?]$|$)/gi)) tries.push(m[1]);
  for (const raw of tries) {
    const role = raw && trimRole(raw);
    if (role && role.length >= 8 && ROLE_WORD.test(role)) return role;
  }
  return undefined;
}

/** A new application confirmed by a firm on your list, or null (someone else's, a rejection, a next step, an insight program). */
export function readConfirmation(e: { from: string; subject: string; text: string }, banks: AppliedBank[]): Confirmation | null {
  const subject = flat(e.subject);
  // A person's reply in a thread; application systems sometimes write "Re:" themselves.
  if (/^(?:re|fwd?|aw)\s*:/i.test(subject) && !/no-?reply/i.test(e.from)) return null;
  const text = flat(e.text).slice(0, 2500);
  if (!RECEIVED.some((re) => re.test(subject) || re.test(text))) return null;
  if (NOT_NEW_SUBJECT.test(subject) || NOT_NEW.some((re) => re.test(text) || re.test(subject))) return null;
  const key = firmOnList(e.from, subject, text, banks);
  if (!key) return null;
  const role = roleIn(subject, text);
  const kind = programKind({ role });
  if (kind === "insight") return null;
  return { key, ...(role ? { role: shortRole(role) } : {}), summer: summerOf({ role }), kind };
}

/** What the server keeps per confirmed application. */
export interface SeenApplication extends Confirmation {
  /** When the email arrived (ISO). */
  at: string;
  /** Texted (by the server or the dashboard), or the dashboard already had it. */
  told?: boolean;
}

/** Banks an opening alert shouldn't call "not applied": confirmed lately, before the dashboard could say so. */
export function appliedKeys(apps: SeenApplication[], summer: number, now = Date.now()): Set<string> {
  return new Set(apps.filter((x) => now - Date.parse(x.at) < 14 * 86_400_000 && (x.summer === undefined || x.summer === summer)).map((x) => bookKey(x.key)));
}

/** Firms you've applied to that aren't in your coverage list: watched too, so an interview there is still a text. */
function extraFirms(jobs: JobApplication[], have: Set<string>): AppliedBank[] {
  const out = new Map<string, AppliedBank>();
  for (const j of jobs) {
    const key = canonBank(j.company);
    if (key.length > 2 && !have.has(key) && !out.has(key) && !["saved", "applying"].includes(j.status)) out.set(key, { key, name: j.company.slice(0, 200), applied: true });
  }
  return [...out.values()];
}

/** The firms the server watches for: every firm in your coverage that isn't hidden, with who to tell at each. */
export function appliedWatch(a: { rows: CoverageRow[]; coverage: CoverageSettings; contacts: Contact[]; jobs: JobApplication[]; summer: number; text: boolean; news?: boolean }): AppliedWatch {
  const cols = columnsOf(a.coverage).map((c) => c.id);
  const appliedAt = cols.indexOf("applied");
  const byBank = new Map<string, Contact[]>();
  for (const c of a.contacts) {
    const k = canonBank(c.bank);
    byBank.set(k, [...(byBank.get(k) ?? []), c]);
  }
  const banks = a.rows
    .filter((r) => r.bucket !== "hidden")
    .map((r): AppliedBank => {
      const people = peopleToTell(r.key, byBank.get(r.key) ?? []).map((c) => ({ id: c.id.slice(0, 200), name: c.name.slice(0, 200), why: whyTell(c) }));
      const at = cols.indexOf(columnFor(r, a.coverage, a.jobs, { cycle: a.summer, target: a.summer }).id);
      return { key: r.key, name: r.name, ...(appliedAt >= 0 && at >= appliedAt ? { applied: true } : {}), ...(people.length ? { people } : {}) };
    })
    // Over the limit, firms where you know someone stay.
    .sort((x, y) => Number(!!y.people) - Number(!!x.people));
  // Firms you applied to outside your coverage list come first: few, and an interview there matters as much.
  const extra = extraFirms(a.jobs, new Set(banks.map((b) => b.key)));
  return { text: a.text, news: a.news ?? false, banks: [...extra, ...banks].slice(0, MAX_APPLIED_BANKS) };
}
