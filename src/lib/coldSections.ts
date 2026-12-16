import { canonBank } from "./banks";
import { gotReply, liveKind } from "./bankWork";
import { coldPersonOf, type ColdPerson } from "./followupsOverview";
import { teamOf } from "./locationTeam";
import { tasteRank, type Taste } from "./taste";
import type { Contact } from "./types";

/**
 * Cold outreach by firm and office, in sections (owner, 2026-12-15: "separate firms / individual teams by sections —
 * first have sections like chatting / warm, gone cold, 20+ cold emails"). Pure; `check:pageviews`.
 *
 * One row per firm × office (the office you'd recruit into: SF / NY / LA…, "" when unknown). A row goes in the first
 * section that fits:
 * - talking: someone there replied in the last week, has a call / chat, or referred you (bankWork#liveKind).
 * - noReplies: MANY_EMAILS or more emailed there and nobody ever replied: time to change approach, not to send more.
 * - waiting: someone emailed (or queued) there hasn't answered yet.
 * - quiet: nobody waiting or talking (everyone moved on, or replied long ago): find someone new.
 */
export type ColdSectionId = "talking" | "waiting" | "noReplies" | "quiet" | "process";
export const MANY_EMAILS = 8;

export interface ColdGroup {
  key: string;
  bankKey: string;
  bank: string;
  /** "SF", "NY"…, "" = office unknown. */
  office: string;
  teams: string[];
  emailed: number;
  waiting: number;
  replied: number;
  talking: number;
  /** Follow-ups due now (the queue below). */
  due: number;
  lastAt: string;
  people: ColdPerson[];
}
export interface ColdSection {
  id: ColdSectionId;
  title: string;
  hint: string;
  groups: ColdGroup[];
}

export const COLD_SECTIONS: Record<ColdSectionId, { title: string; hint: string }> = {
  talking: { title: "Talking", hint: "Someone here replied this week, has a call, or referred you" },
  waiting: { title: "Waiting on replies", hint: "Emailed, no answer yet: follow-ups go out on schedule" },
  noReplies: { title: `${MANY_EMAILS}+ emails, no replies`, hint: "Lots sent and nobody answered: try a different team, connection or template" },
  quiet: { title: "Gone quiet", hint: "Nobody waiting or talking anymore: find someone new" },
  process: { title: "In a process", hint: "Interviewing, offer or closed (Process tracker): no cold outreach needed" },
};
const ORDER: ColdSectionId[] = ["talking", "waiting", "noReplies", "quiet", "process"];

const officeOf = (c: Contact) => (c.region && c.region !== "Other" ? c.region : (c.location ?? "").trim());

export function coldSections(contacts: Contact[], now = Date.now(), opts: { taste?: Taste | null; isDue?: (c: Contact) => boolean; inProcess?: (bankKey: string) => boolean } = {}): ColdSection[] {
  const groups = new Map<string, ColdGroup>();
  for (const c of contacts) {
    const p = coldPersonOf(c, now);
    if (!p) continue;
    const bankKey = canonBank(c.bank || "Unknown") || "unknown";
    const office = officeOf(c);
    const key = `${bankKey}|${office}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, bankKey, bank: c.bank || "Unknown", office, teams: [], emailed: 0, waiting: 0, replied: 0, talking: 0, due: 0, lastAt: "", people: [] }));
    g.people.push(p);
    g.emailed++;
    const k = liveKind(c, now);
    if (k === "live" || k === "referral") g.talking++;
    else if (k === "awaiting") g.waiting++;
    if (gotReply(c) || c.lastHeardAt) g.replied++;
    if (opts.isDue?.(c)) g.due++;
    if (p.at > g.lastAt) g.lastAt = p.at;
    const t = teamOf(c);
    if (t && !g.teams.includes(t)) g.teams.push(t);
  }
  const sectionOf = (g: ColdGroup): ColdSectionId => (opts.inProcess?.(g.bankKey) ? "process" : g.talking ? "talking" : !g.replied && g.emailed >= MANY_EMAILS ? "noReplies" : g.waiting ? "waiting" : "quiet");
  const by = new Map<ColdSectionId, ColdGroup[]>();
  for (const g of groups.values()) {
    g.people.sort((a, b) => b.at.localeCompare(a.at));
    const id = sectionOf(g);
    by.set(id, [...(by.get(id) ?? []), g]);
  }
  return ORDER.filter((id) => by.has(id)).map((id) => ({
    id,
    ...COLD_SECTIONS[id],
    // Your top 10 first, then the rows with follow-ups due, then the most recent.
    groups: by.get(id)!.sort((a, b) => tasteRank(opts.taste, a.bankKey) - tasteRank(opts.taste, b.bankKey) || b.due - a.due || b.lastAt.localeCompare(a.lastAt)),
  }));
}
