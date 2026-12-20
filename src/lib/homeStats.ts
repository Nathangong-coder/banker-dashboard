import type { Contact } from "./types";
import { chatRecords } from "./chatEvidence";

/**
 * Numbers behind the Home dashboard's charts (owner, 2026-12-20: "the homepage should look more like Process and
 * have pie charts and more graphs… a responsive, data-based dashboard"). Pure: no store, no dates other than `now`.
 */

const DAY_MS = 86_400_000;
const localDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const time = (iso?: string) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : undefined;
};

/** Monday 00:00 (local) of the week `t` falls in. */
export function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** One day per kind per person: the dates we know of each email you sent, each reply, each chat. */
export function activityOf(c: Contact, now: number): { out: number[]; replies: number[]; chats: number[] } {
  const outs = new Map<string, number>();
  const add = (m: Map<string, number>, t?: number) => {
    if (t === undefined || t > now) return;
    const k = localDay(t);
    if (!m.has(k)) m.set(k, t);
  };
  for (const m of c.mail?.messages ?? []) if (m.dir === "out") add(outs, time(m.at));
  add(outs, time(c.sentAt));
  for (const f of c.followUpLog ?? []) add(outs, time(f.at));
  if ((c.followUps ?? 0) > 0) add(outs, time(c.lastEmailedAt ?? c.lastTouchAt));

  const ins = new Map<string, number>();
  for (const m of c.mail?.messages ?? []) if (m.dir === "in") add(ins, time(m.at));
  if (!ins.size) add(ins, time(c.repliedAt));

  const chats = new Map<string, number>();
  for (const r of chatRecords(c, now)) if (r.state === "confirmed" || r.state === "likely") add(chats, time(r.at));

  const sort = (m: Map<string, number>) => [...m.values()].sort((a, b) => a - b);
  return { out: sort(outs), replies: sort(ins), chats: sort(chats) };
}

export interface WeekRow {
  /** Monday, ms. */
  start: number;
  first: number;
  followUps: number;
  replies: number;
  chats: number;
}

/** The last `n` weeks (oldest first): first emails, follow-ups, replies and chats started in each. */
export function weeklyActivity(contacts: Contact[], now: number, n = 12): WeekRow[] {
  const thisWeek = weekStart(now);
  const weeks: WeekRow[] = [];
  for (let i = n - 1; i >= 0; i--) weeks.push({ start: weekStart(thisWeek - i * 7 * DAY_MS + DAY_MS), first: 0, followUps: 0, replies: 0, chats: 0 });
  const at = (t: number) => weeks.findIndex((w, i) => t >= w.start && (i === weeks.length - 1 || t < weeks[i + 1].start));
  for (const c of contacts) {
    const a = activityOf(c, now);
    a.out.forEach((t, i) => {
      const w = weeks[at(t)];
      if (w) w[i === 0 ? "first" : "followUps"]++;
    });
    for (const t of a.replies) {
      const w = weeks[at(t)];
      if (w) w.replies++;
    }
    for (const t of a.chats) {
      const w = weeks[at(t)];
      if (w) w.chats++;
    }
  }
  return weeks;
}

/** Where each person stands, one bucket each (the "People" pie). Order = the funnel, so colors follow it. */
export const PERSON_STAGES = ["Not emailed", "Waiting on a reply", "Replied", "Talked", "Referred you", "Moved on"] as const;
export type PersonStage = (typeof PERSON_STAGES)[number];

const REPLIED = new Set(["replied", "call_scheduled", "done"]);

export function personStage(c: Contact, now: number): PersonStage {
  if (c.referral) return "Referred you";
  const talked = c.chats?.length || (c.call && new Date(c.call.at).getTime() <= now) || chatRecords(c, now).some((r) => r.state === "confirmed" || r.state === "likely");
  if (talked) return "Talked";
  if (c.repliedAt || REPLIED.has(c.status)) return "Replied";
  if (c.status === "ignored") return "Moved on";
  if (c.sentAt || c.status === "sent" || c.status === "followed_up") return "Waiting on a reply";
  return "Not emailed";
}

/** How a bank is going, in the Process tracker's color words (bankHealth score → bucket). */
export const HEALTH_BUCKETS = [
  { key: "none", label: "Not started", score: null },
  { key: "bad", label: "Going badly", score: 8 },
  { key: "emailed", label: "Emailed, no chat yet", score: 30 },
  { key: "chats", label: "Chats", score: 66 },
  { key: "referral", label: "Referral", score: 96 },
] as const;
export type HealthBucket = (typeof HEALTH_BUCKETS)[number]["key"];

export function healthBucket(score: number | null, referrals: number): HealthBucket {
  if (score === null) return "none";
  if (referrals > 0 || score >= 88) return "referral";
  if (score < 30) return "bad";
  if (score <= 38) return "emailed";
  return "chats";
}
