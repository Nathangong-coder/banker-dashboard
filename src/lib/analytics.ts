import type { Contact } from "./types";
import { replyState } from "./engagement";
import { chatCount } from "./chatEvidence";
import { wasSent } from "./experiments";

/**
 * Analytics (owner, 2026-11-29; TODO G): the outreach funnel and reply rates by any grouping, counted the honest way
 * (a reply that went quiet is not an engaged reply: lib/engagement.ts). Pure; the page passes the grouping.
 */
export interface Funnel {
  emailed: number;
  replied: number;
  engaged: number;
  quiet: number;
  chatted: number;
  referred: number;
}

export function funnel(contacts: Contact[], now = Date.now()): Funnel {
  const f: Funnel = { emailed: 0, replied: 0, engaged: 0, quiet: 0, chatted: 0, referred: 0 };
  for (const c of contacts) {
    if (!wasSent(c)) continue;
    f.emailed++;
    const s = replyState(c, now);
    if (s !== "none") f.replied++;
    if (s === "engaged") f.engaged++;
    if (s === "quiet") f.quiet++;
    if (chatCount(c, now) > 0 || c.status === "done") f.chatted++;
    if (c.referral) f.referred++;
  }
  return f;
}

export interface RateRow {
  key: string;
  label: string;
  sent: number;
  engaged: number;
  quiet: number;
  /** First emails with open tracking, and how many a person opened. */
  tracked: number;
  opened: number;
}

/** Engaged-reply rate per group. Contacts with no group (keyOf → undefined) are left out. */
export function rateBy(contacts: Contact[], keyOf: (c: Contact) => { key: string; label: string } | undefined, opens?: Map<string, boolean>, now = Date.now()): RateRow[] {
  const m = new Map<string, RateRow>();
  for (const c of contacts) {
    if (!wasSent(c)) continue;
    const g = keyOf(c);
    if (!g) continue;
    const r = m.get(g.key) ?? { key: g.key, label: g.label, sent: 0, engaged: 0, quiet: 0, tracked: 0, opened: 0 };
    r.sent++;
    const s = replyState(c, now);
    if (s === "engaged") r.engaged++;
    if (s === "quiet") r.quiet++;
    const o = opens?.get(c.id);
    if (o !== undefined) {
      r.tracked++;
      if (o) r.opened++;
    }
    m.set(g.key, r);
  }
  return [...m.values()].sort((a, b) => b.sent - a.sent);
}

/** Emails sent and engaged replies per week (Monday), the last `weeks` weeks, oldest first. */
export function weekly(contacts: Contact[], weeks = 12, now = new Date()): { week: string; sent: number; replies: number }[] {
  const monday = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  };
  const start = monday(new Date(now.getTime() - (weeks - 1) * 7 * 86_400_000));
  const rows = Array.from({ length: weeks }, (_, i) => ({ week: new Date(start.getTime() + i * 7 * 86_400_000).toISOString().slice(0, 10), sent: 0, replies: 0 }));
  const idx = (iso?: string) => {
    if (!iso) return -1;
    const i = Math.floor((monday(new Date(iso)).getTime() - start.getTime()) / (7 * 86_400_000));
    return i >= 0 && i < weeks ? i : -1;
  };
  for (const c of contacts) {
    const s = idx(c.sentAt);
    if (s >= 0) rows[s].sent++;
    const r = idx(c.repliedAt);
    if (r >= 0 && replyState(c, now.getTime()) === "engaged") rows[r].replies++;
  }
  return rows;
}

/** Rows with fewer sends than this are shown, but marked "too few to tell". */
export const MIN_SAMPLE = 8;
