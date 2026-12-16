import { personalDomain } from "./offSheet";
import { BANK_DOMAINS } from "./util";

/**
 * Which Gmail drafts the server adds the tracking image to (owner, 2026-12-13; lib/server/draftSweep.ts): drafts to
 * a banker (someone you track, or an address at a bank's domain) that nobody has touched for 10 minutes, so a draft
 * open in Gmail is never saved over. At most 25 per run. Pure.
 */

export const SWEEP_QUIET_MS = 10 * 60_000;
export const SWEEP_MAX = 25;
/** Drafts last saved longer ago are left alone (owner, 2026-12-16): re-saving re-dates them in Gmail, so October
 *  drafts to people you'd moved on from showed up as written "yesterday". Edit one and it gets the image then. */
export const SWEEP_MAX_AGE_MS = 3 * 86_400_000;

export interface DraftMeta {
  id: string;
  messageId: string;
  threadId: string;
  to: string[];
  cc: string[];
  subject: string;
  /** ms since 1970: when the draft's message was last saved. */
  internalDate: number;
}

export interface Bankers {
  emails: Set<string>;
  domains: Set<string>;
}

const ADDR = /[^\s<>,;"]+@[^\s<>,;"]+\.[^\s<>,;"]+/g;
/** "Ann Lee <ann@gs.com>, b@gs.com" → ["ann@gs.com", "b@gs.com"] (lower-cased). */
export const addressesIn = (header: string) => (header.match(ADDR) ?? []).map((e) => e.toLowerCase());
const domainOf = (e: string) => e.split("@")[1]?.toLowerCase() ?? "";

/** Bankers' addresses and work domains, from the people the dashboard pushed (`people`, `track`) and the bank list. */
export function bankerAddresses(people: { email?: string }[] = [], track: { emails: string[] }[] = []): Bankers {
  const emails = new Set<string>();
  for (const p of people) if (p.email) emails.add(p.email.toLowerCase());
  for (const t of track) for (const e of t.emails) emails.add(e.toLowerCase());
  const domains = new Set<string>(Object.values(BANK_DOMAINS).map((d) => d.toLowerCase()));
  for (const e of emails) {
    const d = domainOf(e);
    if (d && !personalDomain(d)) domains.add(d);
  }
  return { emails, domains };
}

const isBanker = (addr: string, who: Bankers) => {
  if (who.emails.has(addr)) return true;
  const d = domainOf(addr);
  if (!d || personalDomain(d)) return false;
  for (const bank of who.domains) if (d === bank || d.endsWith("." + bank)) return true;
  return false;
};

/**
 * Drafts to add the image to now: quiet ≥ 10 min, a banker in To or Cc, nobody in `skip` (E5's no-tracking group),
 * newest first, ≤ 25.
 */
export function pickSweepDrafts(drafts: DraftMeta[], who: Bankers, now: number, skip: Set<string> = new Set()): DraftMeta[] {
  return drafts
    .filter((d) => now - d.internalDate >= SWEEP_QUIET_MS && now - d.internalDate <= SWEEP_MAX_AGE_MS)
    .filter((d) => ![...d.to, ...d.cc].flatMap(addressesIn).some((a) => skip.has(a)))
    .filter((d) => [...d.to, ...d.cc].flatMap(addressesIn).some((a) => isBanker(a, who)))
    .sort((a, b) => b.internalDate - a.internalDate)
    .slice(0, SWEEP_MAX);
}
