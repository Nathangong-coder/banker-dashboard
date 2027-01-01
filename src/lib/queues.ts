/**
 * One job per page (owner, 2026-12-18: "each page should only have 1 real job"; council of test users: the mess was
 * one job spread over several pages that disagreed about the same person). Every to-do lands in exactly ONE queue:
 *   - today: people already talking to you (replies, thank-yous, check-ins, chats to confirm, referral steps,
 *     reminders) → the Today page (/todo)
 *   - send: cold emails to get out (follow-ups due / ready to draft) → Send emails (/outreach)
 * and anything already on its way is only on Scheduled (/outgoing). Pages read their list from here, never their own
 * rules, so a person can't show a different next step on two pages. Pure; `npm run check:queues`.
 */
import type { Contact, Settings } from "./types";
import { pendingSend } from "./followups";
import { emailUsable, rulesOf } from "./outreach";
import { vpPlusWarning } from "./seniority";
import { todoGroup, type TodoItem, type TodoItemKind } from "./todoList";

export type Queue = "today" | "send";

/** The queue a to-do belongs to. */
export const queueOf = (i: Pick<TodoItem, "kind">): Queue => (i.kind === "follow_up" ? "send" : "today");

/**
 * Emails you'd write to this person: once one is on its way to them, these wait (they're on Scheduled). Reminders,
 * chats to confirm and referral steps aren't emails, so they stay on Today.
 */
const EMAIL_KINDS = new Set<TodoItemKind>(["follow_up", "reply", "thank", "check_in", "quiet", "ask"]);

export interface Queues {
  today: TodoItem[];
  send: TodoItem[];
  /** People with an email on its way (Coverage's queue, Gmail's Scheduled folder, or waiting to be scheduled). */
  scheduled: Contact[];
}

/** Split the to-dos into queues; an email to-do for someone with an email on its way is in no queue (they're on Scheduled). */
export function splitQueues(items: TodoItem[], contacts: Contact[], now = Date.now()): Queues {
  const scheduled = contacts.filter((c) => !!pendingSend(c, now));
  const onWay = new Set(scheduled.map((c) => c.id));
  const today: TodoItem[] = [];
  const send: TodoItem[] = [];
  for (const i of items) {
    if (i.c && onWay.has(i.c.id) && EMAIL_KINDS.has(i.kind)) continue;
    (queueOf(i) === "send" ? send : today).push(i);
  }
  return { today, send, scheduled };
}

/** VP and above with no shared tie (your rule, outreachRun.ts#seniorBlocked, without the store). */
export const tooSenior = (c: Contact, settings?: Pick<Settings, "outreach">) => {
  const w = vpPlusWarning(c, rulesOf(settings));
  return !!w && !w.tie;
};

/**
 * First emails you could write now: never emailed (status new), an address you can use, no draft (a draft you
 * deleted in Gmail = no, lib/deletedDraft.ts), nothing on its way, and not VP+ without a tie. The same test as the
 * Outreach board's "ready" (outreachBoard.ts), across every bank.
 */
export function firstEmailsReady(contacts: Contact[], now = Date.now(), settings?: Pick<Settings, "outreach">) {
  return contacts.filter((c) => c.status === "new" && !c.sentAt && !!c.email && emailUsable(c) && !c.draft && !c.deletedDraft && !pendingSend(c, now) && !tooSenior(c, settings));
}

export interface QueueCounts {
  /** Today's queue due by the end of today (overdue included). */
  today: number;
  /** Today's queue, everything listed (through this week). */
  todayWeek: number;
  /** Follow-ups due now. */
  followUpsDue: number;
  /** Follow-ups to draft ahead (day 5–6). */
  followUpsSoon: number;
  firstEmailsReady: number;
  /** People with an email on its way. */
  scheduled: number;
}

/** The counts each page's link shows (screen readers read them: R5), from the same split the pages list. */
export function queueCounts(items: TodoItem[], contacts: Contact[], now = Date.now(), settings?: Pick<Settings, "outreach">): QueueCounts {
  const q = splitQueues(items, contacts, now);
  return {
    today: q.today.filter((i) => ["overdue", "today"].includes(todoGroup(i.due, now))).length,
    todayWeek: q.today.length,
    followUpsDue: q.send.filter((i) => !i.soon).length,
    followUpsSoon: q.send.filter((i) => i.soon).length,
    firstEmailsReady: firstEmailsReady(contacts, now, settings).length,
    scheduled: q.scheduled.length,
  };
}
