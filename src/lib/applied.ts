/**
 * You applied → tell the people you talked to there; when each bank's Summer Analyst application opened (owner,
 * 2026-12-01: "auto-update banks when I apply… write down when they opened on the bank (good for knowing if I still
 * have a chance)… a text that instantly sends when you apply to SA so you remember to follow up with anyone you
 * talked to there"). Pure: the browser side is lib/appliedRun.ts; `npm run check:jobs` covers it.
 */
import type { JobApplication } from "./apply";
import type { FoundJob } from "./jobFinder";
import type { Contact } from "./types";
import { STARTER_TARGETS, canonBank, type TargetBank } from "./banks";
import { SECTOR_TARGETS } from "./sectors";
import { programKind } from "./programs";
import { talkedTo } from "./bankWork";

/** Statuses that mean you applied. */
export const APPLIED_STATUSES = new Set(["submitted", "confirmed", "interview", "offer"]);
/** Only applications this recent get the text (older ones were before this existed, or you already know). */
export const NOTICE_DAYS = 3;
const DAY = 86_400_000;

/**
 * When a bank's SA application opened. `by` = only an upper bound ("open by Nov 30": the day you applied); a
 * posting's date or your own date is the real one. Yours is never overwritten.
 */
export interface OpenedAt {
  /** "YYYY-MM-DD" (local). */
  at: string;
  source: "applied" | "posting" | "manual";
  by?: boolean;
  /** The posting / program it came from. */
  note?: string;
}

const ymd = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Applications that should get the text now: you applied in the last few days, not an insight program, not yet texted. */
export function newlyApplied(jobs: JobApplication[], now = Date.now()): JobApplication[] {
  return jobs.filter(
    (j) =>
      j.addedBy !== "ai" &&
      APPLIED_STATUSES.has(j.status) &&
      !j.appliedNoticeAt &&
      !!j.submittedAt &&
      now - Date.parse(j.submittedAt) <= NOTICE_DAYS * DAY &&
      programKind(j) !== "insight" &&
      !!canonBank(j.company),
  );
}

/** How far back an application you made with Coverage closed still moves its bank on the Process board. */
const LATE_DAYS = 45;
/** Applied too long ago for a text, and never noticed (Coverage was closed for days): the bank still moves to Applied. */
export function lateApplied(jobs: JobApplication[], now = Date.now()): JobApplication[] {
  return jobs.filter((j) => {
    const age = j.submittedAt ? now - Date.parse(j.submittedAt) : NaN;
    return j.addedBy !== "ai" && APPLIED_STATUSES.has(j.status) && !j.appliedNoticeAt && age > NOTICE_DAYS * DAY && age <= LATE_DAYS * DAY && programKind(j) !== "insight" && !!canonBank(j.company);
  });
}

/** Banks you applied to that aren't on your list yet, so they get a card on the Process board. Only firms on the built-in lists: an email's guess at a firm's name never makes a bank. */
export function banksToAdd(jobs: JobApplication[], have: Iterable<string>): TargetBank[] {
  const known = new Set(have);
  const out: TargetBank[] = [];
  for (const j of jobs) {
    const key = canonBank(j.company);
    const t = known.has(key) ? undefined : [...STARTER_TARGETS, ...SECTOR_TARGETS].find((x) => canonBank(x.name) === key);
    if (!t) continue;
    known.add(key);
    out.push({ name: t.name, tier: t.tier, source: "manual" });
  }
  return out;
}

/** Who to tell at that firm: anyone you've talked to (reply, call, chat) or who referred you. Referrers first, then the latest. */
export function peopleToTell(bankKey: string, contacts: Contact[]): Contact[] {
  const last = (c: Contact) => [c.lastHeardAt, c.call?.at, ...(c.chats ?? []).map((x) => x.at)].filter(Boolean).sort().pop() ?? "";
  return contacts
    .filter((c) => canonBank(c.bank) === bankKey && (talkedTo(c) || !!c.referral))
    .sort((a, b) => Number(!!b.referral) - Number(!!a.referral) || last(b).localeCompare(last(a)))
    .slice(0, 8);
}

export interface AppliedGroup {
  key: string;
  firm: string;
  jobs: JobApplication[];
  people: Contact[];
}

/** One group per firm. */
export function appliedGroups(jobs: JobApplication[], contacts: Contact[]): AppliedGroup[] {
  const by = new Map<string, AppliedGroup>();
  for (const j of jobs) {
    const key = canonBank(j.company);
    const g = by.get(key) ?? { key, firm: j.company, jobs: [], people: peopleToTell(key, contacts) };
    g.jobs.push(j);
    by.set(key, g);
  }
  return [...by.values()];
}

/** Why someone is on the "tell them" list. */
export const whyTell = (c: Contact) => (c.referral ? "referred you" : c.chats?.length || c.chatEvidence?.length || c.call ? "you talked" : "replied");

/** One firm in the text. `day` = "YYYY-MM-DD", your day you applied. */
export interface AppliedBlock {
  /** canonBank key, for the link. */
  key?: string;
  firm: string;
  roles: string[];
  day: string;
  people: { id: string; name: string; why: string }[];
}

function block(b: AppliedBlock, origin: string): string {
  const roles = [...new Set(b.roles.filter((r) => r && r !== "Application"))].slice(0, 3).join("; ");
  const head = `✅ *Applied: ${b.firm}*${roles ? ` (${roles})` : ""}, ${Number(b.day.slice(5, 7))}/${Number(b.day.slice(8, 10))}`;
  if (!b.people.length) return `${head}\nNobody you've talked to there yet.`;
  // One of them is enough (owner, 2027-01-01: "one of the 5 bankers from BofA"): each link opens that email, ready to edit.
  const firm = b.key ? `firm=${encodeURIComponent(b.key)}&` : "";
  return [head, b.people.length > 1 ? `Tell one of them and ask for a referral:` : `Tell them and ask for a referral:`, ...b.people.map((c) => `• ${c.name} (${c.why}): ${origin}/application-emails?${firm}id=${encodeURIComponent(c.id)}`)].join("\n");
}

/** The text: what you applied to, then who to tell (each with a link to their page). */
export function appliedText(groups: AppliedGroup[], origin: string): string {
  return groups
    .map((g) =>
      block({ key: g.key, firm: g.firm, roles: g.jobs.map((j) => j.role), day: ymd(Date.parse(g.jobs[0].submittedAt!)), people: g.people.map((c) => ({ id: c.id, name: c.name, why: whyTell(c) })) }, origin),
    )
    .join("\n\n");
}

/** The same text for several firms, cut into messages of ≤ `max` characters (CallMeBot cuts at 1,500), a firm never split. */
export function appliedTexts<B extends AppliedBlock>(blocks: B[], origin: string, max = 1400): { title: string; text: string; blocks: B[] }[] {
  const out: { title: string; text: string; blocks: B[] }[] = [];
  for (const b of blocks) {
    let one: AppliedBlock = b;
    while (block(one, origin).length > max && one.people.length > 1) one = { ...one, people: one.people.slice(0, -1) };
    const text = block(one, origin);
    const last = out[out.length - 1];
    if (last && last.text.length + text.length + 2 <= max) {
      last.text += `\n\n${text}`;
      last.blocks.push(b);
    } else out.push({ title: "", text, blocks: [b] });
  }
  return out.map((m) => ({ ...m, title: `Applied: ${m.blocks.map((b) => b.firm).join(", ")}`.slice(0, 120) }));
}

/** The opened date after a new piece of evidence (earlier wins; your own date is never replaced; a real date beats "by"). */
export function nextOpened(cur: OpenedAt | undefined, next: OpenedAt): OpenedAt | undefined {
  if (cur?.source === "manual") return undefined;
  if (!cur) return next;
  if (cur.by && !next.by) return next.at <= cur.at ? next : undefined;
  if (next.at < cur.at && (!next.by || cur.by)) return next;
  return undefined;
}

/** "Posted 3 Days Ago" / "Posted Today" / "Posted 30+ Days Ago" / an ISO date → the day (relative to when it was found). */
export function postedDay(posted: string | undefined, foundAt: string): string | undefined {
  if (!posted) return undefined;
  const found = Date.parse(foundAt);
  if (Number.isNaN(found)) return undefined;
  const p = posted.toLowerCase();
  if (/\btoday\b|just posted|hours? ago|minutes? ago/.test(p)) return ymd(found);
  if (/\byesterday\b/.test(p)) return ymd(found - DAY);
  if (/\+/.test(p)) return undefined; // "30+ days ago": only a lower bound
  const days = p.match(/(\d{1,3})\s*days?\s*ago/);
  if (days) return ymd(found - Number(days[1]) * DAY);
  const t = Date.parse(posted);
  return Number.isNaN(t) ? undefined : ymd(t);
}

/** Opened dates from what you've applied to and the Summer Analyst postings Find jobs has seen. Bank key → evidence. */
export function openedEvidence(jobs: JobApplication[], found: FoundJob[]): Map<string, OpenedAt> {
  const out = new Map<string, OpenedAt>();
  const add = (key: string, o: OpenedAt) => {
    if (!key) return;
    const n = nextOpened(out.get(key), o);
    if (n) out.set(key, n);
  };
  for (const j of jobs)
    if (j.addedBy !== "ai" && APPLIED_STATUSES.has(j.status) && j.submittedAt && programKind(j) === "sa")
      add(canonBank(j.company), { at: ymd(Date.parse(j.submittedAt)), source: "applied", by: true, note: j.role });
  for (const f of found) {
    if (programKind({ role: f.title, description: f.description }) !== "sa") continue;
    const day = postedDay(f.posted, f.foundAt);
    if (day) add(canonBank(f.company), { at: day, source: "posting", note: f.title });
  }
  return out;
}

/** "Opened Nov 24 · 7 days ago" / "Open by Nov 30 (the day you applied)". */
export function openedLabel(o: OpenedAt, now = Date.now()): string {
  const [y, m, d] = o.at.split("-").map(Number);
  const t = new Date(y, m - 1, d).getTime();
  const day = new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const ago = Math.round((now - t) / DAY);
  if (o.by) return `Open by ${day} (the day you applied)`;
  return `Opened ${day}${ago >= 0 ? ` · ${ago === 0 ? "today" : `${ago} day${ago === 1 ? "" : "s"} ago`}` : ""}`;
}
