import type { Contact } from "./types";
import { lastExchange } from "./mailLedger";
import { chatCount } from "./chatEvidence";
import { DAY } from "./util";

/**
 * "Reply rate is inflated" (owner, TODO 000.1): someone who answered once and then never again counted the same as
 * someone you had a call with. A reply is now one of:
 *  - engaged: a chat / call (counted from evidence), a referral, or they wrote last (the ball is with you), or you
 *    wrote after their reply less than QUIET_AFTER_DAYS ago (still waiting, not quiet yet);
 *  - quiet: you wrote after their last reply QUIET_AFTER_DAYS+ ago and heard nothing since, with no chat or referral.
 * Pure. Used by the firm score (Bank coverage → Analytics), the lab's results and segments.
 */
export type ReplyState = "none" | "engaged" | "quiet";

export const QUIET_AFTER_DAYS = 7;
const REPLIED = new Set(["replied", "call_scheduled", "done"]);

export const repliedOnce = (c: Pick<Contact, "repliedAt" | "status">) => !!c.repliedAt || REPLIED.has(c.status);

export function replyState(c: Contact, now = Date.now()): ReplyState {
  if (!repliedOnce(c)) return "none";
  if (c.referral || c.status === "call_scheduled" || c.status === "done" || c.call || c.interviews?.length || chatCount(c, now) > 0) return "engaged";
  const { heard, you } = lastExchange(c);
  const theirs = heard ?? c.repliedAt;
  // They wrote last (or we can't tell the order): engaged.
  if (!you || !theirs || theirs >= you) return "engaged";
  return now - Date.parse(you) >= QUIET_AFTER_DAYS * DAY ? "quiet" : "engaged";
}

export const isEngaged = (c: Contact, now = Date.now()) => replyState(c, now) === "engaged";
