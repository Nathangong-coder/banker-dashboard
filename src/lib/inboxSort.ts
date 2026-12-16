import type { Contact } from "./types";
import { rolodex } from "./rolodex";
import { todoFor } from "./thinkAbout";

/**
 * Inbox cleanup (owner, 2026-12-16: "automatically clean/sort my inbox… archive past convos and leave space for only
 * things that are important/interesting either short-term or from the past"). Each inbox thread gets keep / archive
 * and a reason; the page lists them and nothing is archived until you click (archive = Gmail's own Archive: the
 * thread leaves the inbox, nothing is deleted, Undo puts it back). Pure; `npm run check:inbox`.
 */

export interface InboxThread {
  id: string;
  /** The newest message's sender. */
  from: string;
  fromName: string;
  subject: string;
  snippet: string;
  /** The newest message's date. */
  at: string;
  labels: string[];
  count: number;
}

export type InboxGroup = "starred" | "people" | "owed" | "process" | "new" | "week" | "applied" | "promo" | "notification" | "finished" | "old";

export interface InboxVerdict {
  thread: InboxThread;
  keep: boolean;
  group: InboxGroup;
  reason: string;
  /** The tracked person this thread is with, if any. */
  contactId?: string;
}

export const GROUP_TITLE: Record<InboxGroup, string> = {
  starred: "Starred",
  people: "People you've talked with or who referred you",
  owed: "Replies you owe",
  process: "Interviews and next steps",
  new: "New and unread",
  week: "This week",
  applied: "Application received emails",
  promo: "Promotions and social",
  notification: "Notifications",
  finished: "Finished outreach threads",
  old: "Older than a week",
};
const KEEP_ORDER: InboxGroup[] = ["owed", "process", "people", "starred", "new", "week"];
const ARCHIVE_ORDER: InboxGroup[] = ["promo", "notification", "applied", "finished", "old"];

const DAY = 86_400_000;
/** Interview / next-step words: kept while recent. */
const NEXT_STEP = /\b(interview|superday|super day|hirevue|assessment|first round|second round|final round|next steps?|offer|invitation to|schedule (a|your) (call|time)|availability)\b/i;
const APPLIED = /(thank(s| you) for (applying|your application|your interest)|application (has been )?(received|submitted)|we('ve| have) received your application|your application (to|for))/i;
const NOTIFY_FROM = /(no-?reply|do-?not-?reply|notifications?|notify|alerts?|updates?|mailer|newsletter|digest|news|info|marketing|hello|team)@|@(linkedin|e\.linkedin|facebookmail|twitter|x|instagram|slack|notion|github|google|accounts\.google|calendar-notification)\./i;

export function sortInbox(threads: InboxThread[], contacts: Contact[], now = Date.now()): InboxVerdict[] {
  const byEmail = new Map<string, Contact>();
  for (const c of contacts) for (const e of [c.email, ...(c.aliases ?? [])]) if (e) byEmail.set(e.trim().toLowerCase(), c);
  const ties = new Map(rolodex(contacts, now).map((e) => [e.c.id, e.tie]));
  const out: InboxVerdict[] = [];
  for (const t of threads) {
    const age = now - Date.parse(t.at);
    const c = byEmail.get(t.from.trim().toLowerCase());
    const v = (keep: boolean, group: InboxGroup, reason: string): InboxVerdict => ({ thread: t, keep, group, reason, contactId: c?.id });
    const text = `${t.subject} ${t.snippet}`;
    if (t.labels.includes("STARRED")) out.push(v(true, "starred", "You starred it"));
    else if (c && todoFor(c, now)?.kind === "reply") out.push(v(true, "owed", `${c.name} wrote last: a reply is owed`));
    else if (c && (ties.get(c.id) === "referred" || ties.get(c.id) === "talked")) out.push(v(true, "people", `${c.name} ${ties.get(c.id) === "referred" ? "referred you" : "talked with you"}`));
    else if (NEXT_STEP.test(text) && !APPLIED.test(text) && age <= 45 * DAY) out.push(v(true, "process", "An interview or next step from the last 45 days"));
    else if (APPLIED.test(text)) out.push(v(false, "applied", "Application confirmation: Coverage already tracks it"));
    else if (t.labels.some((l) => l === "CATEGORY_PROMOTIONS" || l === "CATEGORY_SOCIAL" || l === "CATEGORY_FORUMS")) out.push(v(false, "promo", "Gmail filed it under Promotions / Social"));
    else if (NOTIFY_FROM.test(t.from) || t.labels.includes("CATEGORY_UPDATES")) out.push(v(false, "notification", `An automatic email from ${t.fromName || t.from}`));
    else if (t.labels.includes("UNREAD") && age <= 3 * DAY) out.push(v(true, "new", "Unread, from the last 3 days"));
    else if (age <= 7 * DAY) out.push(v(true, "week", "From this week"));
    else if (c) out.push(v(false, "finished", `Outreach to ${c.name}: nothing owed`));
    else out.push(v(false, "old", `Last message ${Math.round(age / DAY)} days ago, nothing owed`));
  }
  const rank = (x: InboxVerdict) => (x.keep ? KEEP_ORDER.indexOf(x.group) : 100 + ARCHIVE_ORDER.indexOf(x.group));
  return out.sort((a, b) => rank(a) - rank(b) || b.thread.at.localeCompare(a.thread.at));
}
