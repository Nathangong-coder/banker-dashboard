import type { Contact } from "./types";
import { replyState } from "./engagement";
import { chatCount } from "./chatEvidence";
import { wasSent } from "./experiments";

/**
 * Analytics (owner, 2026-11-29; TODO G): the outreach funnel, counted the honest way
 * (a reply that went quiet is not an engaged reply: lib/engagement.ts). Pure. Rates per group: lib/emailInsights.ts.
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
