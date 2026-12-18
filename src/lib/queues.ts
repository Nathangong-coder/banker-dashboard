/**
 * One job per page (owner, 2026-12-18: "each page should only have 1 real job"; council of test users: the mess was
 * one job spread over several pages that disagreed about the same person). Every to-do lands in exactly ONE queue:
 *   - today: people already talking to you (replies, thank-yous, check-ins, chats to confirm, referral steps,
 *     reminders) → the Today page (/todo)
 *   - send: cold emails to get out (follow-ups due / ready to draft) → Send emails (/outreach)
 * and anything already on its way is only on Scheduled (/outgoing). Pages read their list from here, never their own
 * rules, so a person can't show a different next step on two pages. Pure; `npm run check:queues`.
 */
import type { Contact } from "./types";
import { pendingSend } from "./followups";
import type { TodoItem } from "./todoList";

export type Queue = "today" | "send";

/** The queue a to-do belongs to. */
export const queueOf = (i: Pick<TodoItem, "kind">): Queue => (i.kind === "follow_up" ? "send" : "today");

export interface Queues {
  today: TodoItem[];
  send: TodoItem[];
  /** People with an email on its way (Coverage's queue, Gmail's Scheduled folder, or waiting to be scheduled). */
  scheduled: Contact[];
}

/** Split the to-dos into queues; a person with an email on its way is in no queue (they're on Scheduled). */
export function splitQueues(items: TodoItem[], contacts: Contact[], now = Date.now()): Queues {
  const scheduled = contacts.filter((c) => !!pendingSend(c, now));
  const onWay = new Set(scheduled.map((c) => c.id));
  const today: TodoItem[] = [];
  const send: TodoItem[] = [];
  for (const i of items) {
    if (queueOf(i) === "send" && i.c && onWay.has(i.c.id)) continue;
    (queueOf(i) === "send" ? send : today).push(i);
  }
  return { today, send, scheduled };
}
