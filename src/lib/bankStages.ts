/**
 * The steps, per bank (owner, 2026-12-21: "all the 7-step process is integrated together, per bank. that's what
 * salesforce/hubspot do in their classic view … all 7 steps show up per bank and the vertical will just be slightly
 * adjusted"; the same day the steps became 6 in the bar's order, Openings moving to the Overview menu). For one firm:
 * each step's state (done / needs you now / in progress / not started / not used for this kind of firm), a one-line
 * headline and the checklist of what to do there, with links to the tool that does it. Built only from rules other
 * pages already use (todoList items, pendingSend, the Process column, the desk tally), so a bank's steps never
 * disagree with a step's own page. Pure; `npm run check:bankstages` covers it.
 */
import type { Contact } from "./types";
import type { TodoItem } from "./todoList";
import type { BankType } from "./bankTypes";
import { pendingSend } from "./followups";

export type StepState = "done" | "now" | "active" | "todo" | "na";

export interface StepItem {
  key: string;
  text: string;
  /** The person it's about (links to their page). */
  who?: { id: string; name: string };
  href: string;
  urgent?: boolean;
}

export interface BankStep {
  stage: number;
  /** The step's title ("Cold outreach", or the vertical's word: "Roles (if posted)"). */
  label: string;
  /** A short word for the compact stepper ("Outreach"). */
  short: string;
  /** What this stage means at this kind of firm (tooltip / header line). */
  note: string;
  state: StepState;
  /** One line: "2 of 4 emailed", "Reply owed to Maya". */
  headline: string;
  items: StepItem[];
  /** The tool that does this stage's work. */
  href: string;
}

export interface BankStagesInput {
  key: string;
  name: string;
  type: BankType;
  /** Process column id: watching, networking, applied, first, superday, offer, closed. */
  column: string;
  /** When the firm's program opened (coverage.opened), if known. */
  openedAt?: string;
  app?: "applied" | "open" | "closed";
  /** The bank's people (every desk). */
  contacts: Contact[];
  /** todoList items about people at this bank. */
  items: TodoItem[];
  /** Desk tally: emailed (ever), outstanding (waiting on a reply), live, capacity (cap × desks). */
  tally: { emailed: number; outstanding: number; live: number; capacity: number };
  health: { replies: number; chats: number; referrals: number };
  now: number;
}

/** The 6 steps in the bar's order (owner, 2026-12-21: Follow-ups before Replies; Openings became the Overview menu). */
const BASE = ["Cold outreach", "Follow-ups", "Replies", "Status updates", "Applications", "Interview prep"] as const;
/** For the compact stepper on each bank's row. */
const SHORT = ["Outreach", "Follow-ups", "Replies", "Updates", "Apply", "Prep"] as const;
const NOTES = [
  "Find people and send first emails",
  "Nudge people who haven't replied",
  "Answer everyone who's talking to you",
  "Keep the firm's status right",
  "Apply to the program",
  "Get ready for calls and interviews",
];
const HREF = ["/outreach", "/followups", "/owed", "/corrections", "/applications", "/prep"];

/** How a kind of firm ("vertical") changes the steps: a label or a note; VC doesn't post programs to apply to. */
interface VerticalTweak {
  label?: Partial<Record<number, string>>;
  note?: Partial<Record<number, string>>;
  /** Steps this kind of firm usually skips (still shown, greyed, unless there's work in them). */
  skip?: number[];
}
const VERTICALS: Partial<Record<BankType, VerticalTweak>> = {
  "Private Equity": { note: { 5: "On-cycle moves fast through headhunters; off-cycle opens any time", 6: "Paper LBO, modeling test and deal talk" } },
  "Venture Capital": {
    label: { 5: "Roles (if posted)" },
    note: { 5: "VC rarely posts a program; most roles come through people", 6: "Your thesis, a company you'd back, their portfolio" },
    skip: [5],
  },
  "Hedge Fund": { note: { 6: "A stock pitch and markets questions" } },
  "Asset Management": { note: { 6: "A stock pitch and why this firm's style" } },
  "Quant Trading": { note: { 1: "Fewer cold emails; referrals still help", 6: "Math, probability and trading games" } },
};

const INTERVIEW = new Set(["first", "superday", "offer"]);
const PAST_APPLY = new Set(["applied", "first", "superday", "offer"]);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

const itemOf = (i: TodoItem, href: string): StepItem => ({
  key: i.key,
  text: i.title,
  who: i.c ? { id: i.c.id, name: i.c.name } : undefined,
  href: i.c && i.kind !== "reminder" ? `/person?id=${encodeURIComponent(i.c.id)}` : href,
  urgent: !i.soon,
});

export function bankStages(x: BankStagesInput): BankStep[] {
  const v = VERTICALS[x.type] ?? {};
  const step = (stage: number, state: StepState, headline: string, items: StepItem[] = []): BankStep => ({
    stage,
    label: v.label?.[stage] ?? BASE[stage - 1],
    short: SHORT[stage - 1],
    note: v.note?.[stage] ?? NOTES[stage - 1],
    state: v.skip?.includes(stage) && !items.length && state !== "done" ? "na" : state,
    headline,
    items,
    href: HREF[stage - 1],
  });
  const kinds = (...k: TodoItem["kind"][]) => x.items.filter((i) => k.includes(i.kind));
  const closed = x.column === "closed";

  // 1. Cold outreach
  const ready = x.contacts.filter((c) => c.status === "new" && c.email && !c.draft && !pendingSend(c, x.now));
  const noEmail = x.contacts.filter((c) => c.status === "new" && !c.email);
  const drafted = x.contacts.filter((c) => c.status === "drafted" && !pendingSend(c, x.now));
  const full = x.health.referrals > 0 || (x.tally.capacity > 0 && x.tally.outstanding + x.tally.live >= x.tally.capacity);
  const room = Math.max(0, x.tally.capacity - x.tally.outstanding - x.tally.live);
  const outreachItems: StepItem[] = [
    ...drafted.map((c) => ({ key: `d:${c.id}`, text: `Schedule your draft to ${c.name}`, who: { id: c.id, name: c.name }, href: "/drafts", urgent: true })),
    ...(full ? [] : ready.slice(0, room || 2).map((c) => ({ key: `r:${c.id}`, text: `Email ${c.name}`, who: { id: c.id, name: c.name }, href: `/outreach` }))),
    ...(full ? [] : noEmail.slice(0, 3).map((c) => ({ key: `e:${c.id}`, text: `Find ${c.name}'s email`, who: { id: c.id, name: c.name }, href: `/person?id=${encodeURIComponent(c.id)}` }))),
  ];
  if (!full && !x.contacts.length) outreachItems.push({ key: "find", text: `Find people at ${x.name}`, href: `/find?banks=${encodeURIComponent(x.name)}` });
  const outreachHead = x.health.referrals
    ? "You have a referral here"
    : x.tally.capacity
      ? `${x.tally.outstanding + x.tally.live} of ${x.tally.capacity} seats filled · ${plural(x.tally.emailed, "person", "people")} emailed`
      : `${plural(x.tally.emailed, "person", "people")} emailed`;
  const s2 = step(1, full ? "done" : drafted.length || (ready.length && room) ? "now" : x.tally.emailed ? "active" : "todo", outreachHead, outreachItems);

  // 3. Replies
  const owed = kinds("reply", "thank", "check_in", "quiet");
  const s3 = owed.length
    ? step(
        3,
        "now",
        `${plural(owed.length, "person", "people")} to answer`,
        owed.map((i) => itemOf(i, "/owed")),
      )
    : step(
        3,
        x.health.replies || x.health.chats ? "done" : "todo",
        x.health.replies || x.health.chats ? `Nothing owed · ${plural(x.health.replies, "reply", "replies")}, ${plural(x.health.chats, "chat")}` : "Nobody has written back yet",
      );

  // 2. Follow-ups
  const fus = kinds("follow_up");
  const due = fus.filter((i) => !i.soon);
  const scheduled = x.contacts.filter((c) => pendingSend(c, x.now));
  const s4 = due.length
    ? step(
        2,
        "now",
        `${plural(due.length, "follow-up")} due`,
        fus.map((i) => itemOf(i, "/followups")),
      )
    : fus.length
      ? step(
          2,
          "active",
          `${plural(fus.length, "follow-up")} to draft ahead`,
          fus.map((i) => itemOf(i, "/followups")),
        )
      : x.tally.outstanding || scheduled.length
        ? step(2, "active", [x.tally.outstanding && `${x.tally.outstanding} waiting on a reply`, scheduled.length && `${scheduled.length} scheduled`].filter(Boolean).join(" · "))
        : step(2, x.tally.emailed ? "done" : "todo", x.tally.emailed ? "Nothing to follow up" : "Nothing sent yet");

  // 4. Status updates
  const checks = kinds("chat", "reminder", "referral");
  const s5 = checks.length
    ? step(
        4,
        "now",
        `${plural(checks.length, "thing")} to check`,
        checks.map((i) => itemOf(i, "/owed")),
      )
    : step(4, x.tally.emailed || x.app ? "done" : "todo", x.tally.emailed || x.app ? "Up to date" : "Nothing to update yet");

  // 5. Applications
  const s6 =
    x.app === "applied" || PAST_APPLY.has(x.column)
      ? step(5, "done", INTERVIEW.has(x.column) ? "Applied · interviewing" : "Applied")
      : x.app === "closed" || closed
        ? step(5, "done", "Closed this cycle")
        : x.app === "open"
          ? step(5, "now", x.openedAt ? `Opened ${md(x.openedAt)}: on your list to apply` : "On your list to apply", [{ key: "apply", text: `Apply to ${x.name}`, href: "/applications", urgent: true }])
          : x.openedAt
            ? step(5, "now", `Opened ${md(x.openedAt)}: not applied yet`, [{ key: "apply", text: `Apply to ${x.name}`, href: "/applications", urgent: true }])
            : step(5, "todo", x.column === "networking" ? "Not open yet: network before it does" : "Not open yet");

  // 6. Interview prep
  const upcoming = x.contacts.filter((c) => c.call && Date.parse(c.call.at) >= x.now).sort((a, b) => Date.parse(a.call!.at) - Date.parse(b.call!.at));
  const toLog = x.contacts.filter(
    (c) => c.call && Date.parse(c.call.at) < x.now && x.now - Date.parse(c.call.at) < 7 * 86_400_000 && !(c.chats ?? []).some((h) => Date.parse(h.at) >= Date.parse(c.call!.at) - 86_400_000),
  );
  const prepItems: StepItem[] = [
    ...(INTERVIEW.has(x.column) && x.column !== "offer" ? [{ key: "interview", text: `Prepare for the ${x.column === "first" ? "first round" : "superday"}`, href: "/prep", urgent: true }] : []),
    ...upcoming.map((c) => ({ key: `p:${c.id}`, text: `Prep for your call with ${c.name} (${md(c.call!.at)})`, who: { id: c.id, name: c.name }, href: `/prep?id=${encodeURIComponent(c.id)}`, urgent: true })),
    ...toLog.map((c) => ({ key: `l:${c.id}`, text: `Log how it went with ${c.name}`, who: { id: c.id, name: c.name }, href: `/log?log=${encodeURIComponent(c.id)}&kind=coffee_chat` })),
  ];
  const s7 = prepItems.length ? step(6, "now", `${plural(prepItems.length, "thing")} to get ready for`, prepItems) : step(6, x.health.chats ? "done" : "todo", x.health.chats ? `${plural(x.health.chats, "chat")} done` : "No calls yet");

  return [s2, s4, s3, s5, s6, s7];
}

/** The step to open first: the first that needs you, else the first not finished. */
export function focusStep(steps: BankStep[]): number {
  return (steps.find((s) => s.state === "now") ?? steps.find((s) => s.state === "active" || s.state === "todo") ?? steps[steps.length - 1]).stage;
}

/** The single next thing at this bank (the right panel's "Next action"). */
export function nextAction(steps: BankStep[]): (StepItem & { stage: number }) | undefined {
  for (const s of steps) {
    if (s.state !== "now") continue;
    const it = s.items.find((i) => i.urgent) ?? s.items[0];
    if (it) return { ...it, stage: s.stage };
  }
  return undefined;
}

export interface ActivityItem {
  at: string;
  text: string;
  who?: { id: string; name: string };
}

/** What happened at this bank lately, newest first: emails out, replies, chats, calls booked. */
export function bankActivity(contacts: Contact[], now: number, max = 6): ActivityItem[] {
  const out: ActivityItem[] = [];
  for (const c of contacts) {
    const who = { id: c.id, name: c.name };
    if (c.sentAt) out.push({ at: c.sentAt, text: `Emailed ${c.name}`, who });
    const last = c.lastEmailedAt ?? c.lastTouchAt;
    if (last && c.followUps > 0 && last !== c.sentAt) out.push({ at: last, text: `Followed up with ${c.name}`, who });
    const heard = c.lastHeardAt ?? c.repliedAt;
    if (heard) out.push({ at: heard, text: `${c.name} wrote back`, who });
    for (const h of c.chats ?? []) out.push({ at: h.at, text: `Chat with ${c.name}`, who });
    if (c.call) out.push({ at: c.call.at, text: `${Date.parse(c.call.at) > now ? "Call booked" : "Call"} with ${c.name}`, who });
    if (c.referral?.at) out.push({ at: c.referral.at, text: `${c.name} referred you`, who });
  }
  return out
    .filter((a) => Number.isFinite(Date.parse(a.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .filter((a, i, all) => all.findIndex((b) => b.text === a.text && b.at.slice(0, 10) === a.at.slice(0, 10)) === i)
    .slice(0, max);
}
