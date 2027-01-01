import { dayLabel, followUpKey, nextAction } from "./followups";
import { reminderRows, todoFor, warmAlertsVersion, type Reminder } from "./thinkAbout";
import { chatsToCheck } from "./chatEvidence";
import { thankBy, unnamedThanks, verifyRows, type Meetings } from "./meetings";
import { referralRows } from "./referralRows";
import { asksDue, type AskRow } from "./applyAsks";
import type { BankMeta, Contact, Settings } from "./types";
import { canonBank } from "./banks";
import { tasteRank, type Taste } from "./taste";

/**
 * The master to-do list (owner, 2026-11-24: "a new section that just has the to-do list, master set of things"): every
 * nudge in one place, cold and warm, grouped by when it's due (docs/DESIGN.md L-3). Nudges show once they're due (not
 * days ahead: less noise); dated reminders and referral steps show up to a week ahead. Each item that's a nudge carries
 * the key that dismisses it (`contact.dismissed`), so "this is wrong" takes it off everywhere: here, the lists and the
 * 9 PM text.
 */
export type TodoItemKind = "reply" | "thank" | "check_in" | "quiet" | "follow_up" | "reminder" | "chat" | "referral" | "ask";

export interface TodoItem {
  key: string;
  kind: TodoItemKind;
  c?: Contact;
  /** "Reply to Jane Park", "Follow-up #2 to …". */
  title: string;
  /** One line of why. */
  why: string;
  due: string;
  /** Dismissing a nudge stores this on the contact. */
  dismissKey?: string;
  /** For reminders / chats to confirm: what the row's buttons act on. */
  reminderId?: string;
  chatDay?: string;
  /** A meeting to verify, or an interview whose interviewer isn't in your tracker (coverage.meetings id). */
  meetingId?: string;
  /** An application email (lib/applyAsks.ts): the firm's bank key. */
  askKey?: string;
  /** A thank-you for an interview: due at that time, not just that day. */
  timed?: true;
  /** A follow-up not due yet (day 5–6: draft ahead). */
  soon?: boolean;
  /** Reminders: where it came from ("You added it", "Maya Okafor's email 12/15") and the sentence it was read from. */
  source?: string;
  quote?: string;
}

const LABEL: Record<"reply" | "thank" | "check_in" | "quiet", string> = { reply: "Reply to", thank: "Thank", check_in: "Check in with", quiet: "Nudge" };

/**
 * One person's nudges, worked out once per version of the person (every list and header badge asks, after every change
 * to anyone; 2,000 people took a quarter of a second each time). Good for a minute: nothing here is finer than that.
 */
type Person = { minute: number; fu: Settings["followUp"]; bank?: BankMeta; alerts: number; items: TodoItem[] };
const perPerson = new WeakMap<Contact, Person>();
function personItems(c: Contact, bank: BankMeta | undefined, fu: Settings["followUp"], now: number): TodoItem[] {
  const minute = Math.floor(now / 60_000);
  const known = perPerson.get(c);
  if (known && known.minute === minute && known.fu === fu && known.bank === bank && known.alerts === warmAlertsVersion()) return known.items;
  const out: TodoItem[] = [];
  const t = todoFor(c, now);
  // An interview's thank-you shows as soon as the interview has started, with the time it's due by.
  if (t && !t.hidden && Date.parse(t.interview ? t.at : t.due) <= now) out.push({ key: `w:${c.id}:${t.key}`, kind: t.kind, c, title: `${LABEL[t.kind]} ${c.name}`, why: t.why, due: t.due, dismissKey: t.key, timed: t.interview });
  const a = nextAction(c, fu, bank, new Date(now));
  if (a.kind === "follow_up" && a.due && !a.unknownDate && (a.isDue || a.stage)) {
    const k = followUpKey(c, new Date(now));
    // Day 5 = ready to draft, day 6 = due tomorrow (owner, 2026-12-15), listed under This week until due.
    const why = a.isDue ? "No reply since your last email" : a.stage === "warn" ? "No reply yet · due tomorrow" : `No reply yet · ready to draft, due ${dayLabel(a.due)}`;
    out.push({ key: `f:${c.id}`, kind: "follow_up", c, title: `${a.label} to ${c.name}`, why, due: a.due.toISOString(), dismissKey: k, soon: !a.isDue });
  }
  for (const r of chatsToCheck(c, now)) out.push({ key: `c:${c.id}:${r.day}`, kind: "chat", c, title: `Did you talk with ${c.name}?`, why: r.why, due: r.at, chatDay: r.day });
  perPerson.set(c, { minute, fu, bank, alerts: warmAlertsVersion(), items: out });
  return out;
}

export function todoItems(contacts: Contact[], banks: Record<string, BankMeta | undefined>, fu: Settings["followUp"], reminders: Record<string, Reminder> | undefined, now = Date.now(), taste?: Taste | null, meetings?: Meetings, asks?: AskRow[]): TodoItem[] {
  const week = now + 7 * 86_400_000;
  const due = asksDue(asks ?? []);
  // The application email is the check-in: no second nudge for the person it's for.
  const asked = new Set(due.map((r) => r.pick.c.id));
  const out: TodoItem[] = contacts.flatMap((c) => personItems(c, banks[`${c.bank}|${c.region}`], fu, now)).filter((i) => !(i.c && asked.has(i.c.id) && (i.kind === "check_in" || i.kind === "quiet")));
  const nine = new Date(now).setHours(9, 0, 0, 0);
  for (const r of due) out.push({ key: `ask:${r.key}`, kind: "ask", c: r.pick.c, title: `Ask ${r.pick.c.name} for a referral`, why: r.why, due: new Date(nine).toISOString(), askKey: r.key });
  const byId = new Map(contacts.map((c) => [c.id, c]));
  if (meetings) {
    // One question per meeting (lib/meetings.ts#verifyRows covers the per-person ones above too).
    for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === "chat") out.splice(i, 1);
    for (const r of verifyRows(meetings, contacts, now)) out.push({ key: `v:${r.key}`, kind: "chat", c: byId.get(r.contactIds[0]), title: `${r.who}: ${r.question.toLowerCase()}`, why: r.why, due: Date.parse(r.at) > now ? new Date(now).toISOString() : r.at, meetingId: r.id });
    for (const r of unnamedThanks(meetings, contacts, now)) out.push({ key: `iv:${r.id}`, kind: "thank", title: `Thank your interviewer at ${r.firm}`, why: `Interview${r.round ? ` (${r.round.toLowerCase()})` : ""}: nobody you track is on the invite`, due: thankBy(r), meetingId: r.id, timed: true });
  }
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  for (const r of reminderRows(contacts, reminders)) {
    if (r.done || r.due > day(week)) continue;
    const c = r.contactId ? byId.get(r.contactId) : undefined;
    // "their email 12/15" → "Maya's email 12/15"; "your chat notes 11/3" → "Your chat notes 11/3".
    const first = c?.name.split(" ")[0];
    const source = !r.found ? "You added it" : first && r.from.startsWith("their ") ? `${first}'s ${r.from.slice(6)}` : r.from.charAt(0).toUpperCase() + r.from.slice(1);
    // "Reach out next week" → "Reach out to Maya next week": a found reminder names who it's about.
    const title = r.found && first ? r.note.replace(/^(Reach out|Follow up|Check in)\b/i, (m) => `${m} ${/^check in/i.test(m) ? "with" : "to"} ${first}`) : r.note;
    out.push({ key: `r:${r.id}`, kind: "reminder", c, title, why: r.bank ?? "Reminder", due: `${r.due}T09:00:00`, reminderId: r.id, source, quote: r.quote });
  }
  for (const r of referralRows(contacts, now)) {
    if (!r.due || Date.parse(r.due) > week) continue;
    out.push({ key: `ref:${r.referrer.id}:${r.name}`, kind: "referral", c: r.person ?? r.referrer, title: r.next, why: `Referred by ${r.referrer.name}`, due: r.due });
  }
  // Overdue / Today / This week / Later, your top 10 first inside each (recruiting taste), then by due date.
  const GROUPS: TodoGroup[] = ["overdue", "today", "week", "later"];
  const rank = (i: TodoItem) => (i.c?.bank ? tasteRank(taste, canonBank(i.c.bank)) : 99);
  return out
    .map((i) => ({ i, g: GROUPS.indexOf(todoGroup(i.due, now)), r: rank(i) }))
    .sort((a, b) => a.g - b.g || a.r - b.r || (a.i.due < b.i.due ? -1 : a.i.due > b.i.due ? 1 : 0))
    .map((x) => x.i);
}

export type TodoGroup = "overdue" | "today" | "week" | "later";

/** Overdue (before today) / Today / This week / Later, by your local day. */
export function todoGroup(due: string, now = Date.now()): TodoGroup {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const t = Date.parse(due);
  if (t < start) return "overdue";
  if (t < start + 86_400_000) return "today";
  if (t < start + 7 * 86_400_000) return "week";
  return "later";
}

export { followUpKey };

/**
 * The To-do page as a dashboard (owner, 2026-12-16: "a dashboard of cold & warm outreach to-do processes… more
 * organized so it's more direct & comprehensive"): cold outreach (follow-ups due, then ones to draft ahead), warm
 * outreach (replies you owe, thank-yous, check-ins / nudges) and everything else (reminders, chats to confirm,
 * referral steps). Each list keeps todoItems' order (overdue first, your top 10 first).
 */
export function todoBoard(items: TodoItem[]) {
  const of = (...k: TodoItemKind[]) => items.filter((i) => k.includes(i.kind));
  const follow = of("follow_up");
  const board = {
    cold: { due: follow.filter((i) => !i.soon), soon: follow.filter((i) => i.soon) },
    warm: { reply: of("reply"), thank: of("thank"), checkIn: of("check_in", "quiet") },
    other: { reminders: of("reminder"), chats: of("chat"), referrals: of("referral", "ask") },
  };
  return {
    ...board,
    counts: {
      cold: follow.length,
      warm: board.warm.reply.length + board.warm.thank.length + board.warm.checkIn.length,
      other: board.other.reminders.length + board.other.chats.length + board.other.referrals.length,
    },
  };
}

