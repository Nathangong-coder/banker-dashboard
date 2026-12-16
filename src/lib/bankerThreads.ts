import { AUTO_REPLY, CALENDAR, type MailMsg } from "./replyTracking";
import type { Contact } from "./types";

/**
 * Conversations (owner, 2026-12-16: "ongoing threads is completely inaccurate - i don't know what conversations it's
 * taking. it should have like 200 conversations of all my emails with any banker"). The old page read each tracked
 * person's saved snapshot (`contact.mail`, refreshed for a few people at a time), so most threads never showed. Now
 * the server searches Gmail for every thread with an address at a bank domain in the last year (api/server/threads,
 * newest 200), and these rules turn them into rows: who it's with, which bank, who wrote last. Pure.
 */
export interface BankerThread {
  id: string;
  subject: string;
  /** The newest message's snippet. */
  snippet: string;
  firstAt: string;
  lastAt: string;
  count: number;
  /** Messages they wrote (not auto-replies or calendar responses) / you wrote. */
  inCount: number;
  outCount: number;
  lastDir: "in" | "out";
  /** Bankers on the thread (never you), first seen first. */
  people: { name: string; email: string }[];
}

const lc = (s: string) => s.trim().toLowerCase();
const domainOf = (e: string) => lc(e).split("@")[1] ?? "";
const onBank = (email: string, banks: Set<string>) => {
  const d = domainOf(email);
  return !!d && (banks.has(d) || [...banks].some((b) => d.endsWith(`.${b}`)));
};
const ymd = (iso: string) => iso.slice(0, 10).replace(/-/g, "/");

/** Gmail searches for every thread with someone at these domains since `since` (YYYY-MM-DD), 20 domains each. */
export function threadQueries(domains: string[], since: string, chunk = 20): string[] {
  const out: string[] = [];
  for (let i = 0; i < domains.length; i += chunk) {
    const part = domains.slice(i, i + chunk).flatMap((d) => [`from:${d}`, `to:${d}`, `cc:${d}`]);
    out.push(`{${part.join(" ")}} after:${ymd(since)} -in:chats`);
  }
  return out;
}

/** One Gmail thread → a banker conversation, or null when nobody at a bank wrote or was written to. */
export function threadFromMessages(msgs: MailMsg[], me: string[], banks: Set<string>): BankerThread | null {
  const mine = new Set(me.map(lc));
  const sorted = [...msgs].filter((m) => !m.labels.includes("DRAFT") && !m.labels.includes("SCHEDULED")).sort((a, b) => a.at - b.at);
  const real = sorted.filter((m) => !CALENDAR.test(m.subject));
  if (!real.length) return null;
  const out = (m: MailMsg) => m.labels.includes("SENT") || mine.has(lc(m.from.email));
  const people = new Map<string, string>();
  for (const m of real) {
    for (const a of [m.from, ...m.to, ...m.cc]) {
      const e = lc(a.email);
      if (!mine.has(e) && onBank(e, banks) && !people.has(e)) people.set(e, a.name);
    }
  }
  if (!people.size) return null;
  const theirs = real.filter((m) => !out(m) && onBank(m.from.email, banks) && !AUTO_REPLY.test(m.subject));
  const yours = real.filter(out);
  const counted = [...theirs, ...yours].sort((a, b) => a.at - b.at);
  const last = counted[counted.length - 1] ?? real[real.length - 1];
  return {
    id: real[0].threadId,
    subject: real[0].subject.replace(/^(re|fwd?):\s*/i, ""),
    snippet: last.snippet,
    firstAt: new Date(real[0].at).toISOString(),
    lastAt: new Date(last.at).toISOString(),
    count: counted.length || real.length,
    inCount: theirs.length,
    outCount: yours.length,
    lastDir: out(last) ? "out" : "in",
    people: [...people].map(([email, name]) => ({ email, name })),
  };
}

export type ThreadGroup = "yours" | "waiting" | "cold";
export interface ThreadRow {
  t: BankerThread;
  group: ThreadGroup;
  /** The tracked person it's with (by address or alias), else the first banker on it. */
  contact?: Contact;
  name: string;
  bank: string;
}

/**
 * Rows, in order: Your move (they wrote last and you haven't answered or said it's done: oldest first), Waiting on
 * them (you wrote last after they'd written: newest first), No reply yet (only you wrote: newest first).
 * `done` = thread id → when you said it needs no reply.
 */
export function conversationRows(threads: BankerThread[], contacts: Contact[], domainBank: Record<string, string>, done: Record<string, string>): ThreadRow[] {
  const byAddr = new Map<string, Contact>();
  for (const c of contacts) for (const e of [c.email, ...(c.aliases ?? [])]) if (e) byAddr.set(lc(e), c);
  const bankOf = (email: string) => {
    const d = domainOf(email);
    const key = Object.keys(domainBank).find((k) => d === k || d.endsWith(`.${k}`));
    return key ? domainBank[key] : d.split(".").slice(-2, -1)[0] ?? d;
  };
  const rows = threads.map((t): ThreadRow => {
    const contact = t.people.map((p) => byAddr.get(p.email)).find(Boolean);
    const first = t.people[0];
    const settled = [done[t.id], contact?.handledAt, contact?.resolved?.at].filter((x): x is string => !!x).sort().pop();
    const group: ThreadGroup = t.inCount === 0 ? "cold" : t.lastDir === "in" && !(settled && settled >= t.lastAt) ? "yours" : "waiting";
    return { t, group, contact, name: contact?.name ?? (first.name || first.email), bank: contact?.bank || bankOf(first.email) };
  });
  const order: Record<ThreadGroup, number> = { yours: 0, waiting: 1, cold: 2 };
  return rows.sort((a, b) => order[a.group] - order[b.group] || (a.group === "yours" ? a.t.lastAt.localeCompare(b.t.lastAt) : b.t.lastAt.localeCompare(a.t.lastAt)));
}
