/**
 * Today = a dashboard of the 7 stages (owner, 2026-12-19: "it should be a dashboard of the most relevant metrics (of
 * the 7 big stages)"; docs/product/seven-stages.md). One card per stage: a headline number, two more, and the one next
 * thing to do there, with a link to the tool that does it. Every number comes from the same rules the stage's own
 * pages use (lib/queues.ts, todoList, the Process board's columns), so the dashboard never disagrees with a page.
 * Pure; `npm run check:queues` covers it.
 */
import { askHref } from "./applyAsks";
import type { Contact, InfoSession } from "./types";
import type { JobApplication } from "./apply";
import type { TodoItem } from "./todoList";
import { queueCounts, splitQueues } from "./queues";
import { pendingSend } from "./followups";

const DAY = 86_400_000;

export interface StageStat {
  n: number;
  label: string;
  /** Something late or needing you now: the number turns red. */
  urgent?: boolean;
}
export interface StageCard {
  /** 0 = Overview (where every firm stands), 1–6 = the steps on the bar's Process menu (navData.tsx#STAGES). */
  stage: number;
  /** The headline number, then up to two more. */
  stats: StageStat[];
  /** The one next thing, as a sentence, and where it's done. */
  next?: { text: string; href: string };
}

export interface DashboardInput {
  items: TodoItem[];
  contacts: Contact[];
  jobs: JobApplication[];
  /** New postings Coverage reviewed as worth applying to. */
  jobsToReview: number;
  /** Each firm's Process step id (watching, networking, applied, first, superday, offer, closed). */
  steps: string[];
  /** Your top firms (canonBank keys) and which of them have opened. */
  top: { key: string; name: string; open: boolean }[];
  infoSessions: InfoSession[];
  now: number;
  settings?: Parameters<typeof queueCounts>[3];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const first = (name: string) => name.split(" ")[0];
const isDue = (i: TodoItem, now: number) => Date.parse(i.due) <= now;
const INTERVIEW = new Set(["first", "superday", "offer"]);

export function stageCards(x: DashboardInput): StageCard[] {
  const { items, contacts, jobs, now } = x;
  const q = splitQueues(items, contacts, now);
  const counts = queueCounts(items, contacts, now, x.settings);
  const dueToday = q.today.filter((i) => isDue(i, now));
  const kind = (...k: TodoItem["kind"][]) => dueToday.filter((i) => k.includes(i.kind));

  // 1. Openings
  const inProcess = x.steps.filter((s) => INTERVIEW.has(s)).length;
  const applied = x.steps.filter((s) => s === "applied").length;
  const networking = x.steps.filter((s) => s === "networking").length;
  const opened = x.top.filter((t) => t.open);
  const notOpen = x.top.filter((t) => !t.open);
  const s1: StageCard = {
    stage: 0,
    stats: [
      { n: inProcess, label: inProcess === 1 ? "firm in interviews" : "firms in interviews" },
      { n: applied, label: "applied" },
      { n: networking, label: "networking" },
    ],
    next: x.top.length
      ? { text: `${opened.length} of your top ${x.top.length} have opened${notOpen.length ? `; watch ${notOpen.slice(0, 2).map((t) => t.name).join(", ")}` : ""}`, href: "/process" }
      : { text: "Pick your top firms to watch", href: "/settings?tab=profile#top-banks" },
  };

  // 2. Outreach
  const needEmail = contacts.filter((c) => c.status === "new" && !c.email).length;
  const sentWeek = contacts.filter((c) => c.sentAt && now - Date.parse(c.sentAt) < 7 * DAY).length;
  const s2: StageCard = {
    stage: 1,
    stats: [
      { n: counts.firstEmailsReady, label: "first emails ready" },
      { n: needEmail, label: "need an email address" },
      { n: sentWeek, label: "emailed this week" },
    ],
    next: counts.firstEmailsReady
      ? { text: `Draft ${plural(counts.firstEmailsReady, "first email")}`, href: "/outreach" }
      : needEmail
        ? { text: `Find ${plural(needEmail, "email address", "email addresses")}`, href: "/outreach" }
        : { text: "Find people at firms with open seats", href: "/find" },
  };

  // 3. Inbox
  const replies = kind("reply");
  const thanks = kind("thank");
  const checks = kind("check_in", "quiet");
  const overdue = dueToday.filter((i) => now - Date.parse(i.due) > DAY).length;
  const top3 = [...replies, ...thanks, ...checks][0];
  const s3: StageCard = {
    stage: 3,
    stats: [
      { n: replies.length, label: replies.length === 1 ? "reply owed" : "replies owed", urgent: overdue > 0 && replies.length > 0 },
      { n: thanks.length, label: thanks.length === 1 ? "thank-you owed" : "thank-yous owed", urgent: thanks.length > 0 },
      { n: checks.length, label: "check-ins due" },
    ],
    next: top3?.c ? { text: `${top3.kind === "reply" ? "Reply to" : top3.kind === "thank" ? "Thank" : "Check in with"} ${top3.c.name}${top3.c.bank ? ` (${top3.c.bank})` : ""}`, href: "/owed" } : undefined,
  };

  // 4. Follow-ups
  const waiting = contacts.filter((c) => (c.status === "sent" || c.status === "followed_up") && !c.repliedAt && !pendingSend(c, now)).length;
  const s4: StageCard = {
    stage: 2,
    stats: [
      { n: counts.followUpsDue, label: counts.followUpsDue === 1 ? "follow-up due" : "follow-ups due", urgent: counts.followUpsDue > 0 },
      { n: counts.scheduled, label: "scheduled to send" },
      { n: waiting, label: "waiting on a reply" },
    ],
    next: counts.followUpsDue
      ? { text: `Draft & schedule ${plural(counts.followUpsDue, "follow-up")}`, href: "/followups" }
      : counts.followUpsSoon
        ? { text: `${plural(counts.followUpsSoon, "follow-up")} can be drafted ahead`, href: "/followups" }
        : undefined,
  };

  // 5. Updates
  const chats = q.today.filter((i) => i.kind === "chat");
  const reminders = kind("reminder");
  const referral = kind("referral");
  const s5: StageCard = {
    stage: 4,
    stats: [
      { n: chats.length, label: chats.length === 1 ? "chat to confirm" : "chats to confirm" },
      { n: reminders.length, label: reminders.length === 1 ? "reminder due" : "reminders due", urgent: reminders.length > 0 },
      { n: referral.length, label: "referral steps" },
    ],
    next: chats[0]?.c ? { text: `Did you talk with ${first(chats[0].c.name)}? Confirm it`, href: "/owed" } : reminders[0] ? { text: reminders[0].title, href: "/owed" } : undefined,
  };

  // 6. Apply
  const asks = kind("ask");
  const open = jobs.filter((j) => (j.status === "saved" || j.status === "applying") && !j.addedBy);
  const soon = open.filter((j) => j.deadline && Date.parse(j.deadline) - now < 7 * DAY && Date.parse(j.deadline) >= now - DAY);
  const submitted = jobs.filter((j) => ["submitted", "confirmed", "interview", "offer"].includes(j.status)).length;
  const s6: StageCard = {
    stage: 5,
    stats: [
      { n: open.length, label: "to apply to", urgent: soon.length > 0 },
      asks.length ? { n: asks.length, label: asks.length === 1 ? "application email to send" : "application emails to send", urgent: true } : { n: soon.length, label: "due this week", urgent: soon.length > 0 },
      { n: submitted, label: "submitted" },
    ],
    next: soon[0]
      ? { text: `Apply to ${soon[0].company} by ${new Date(soon[0].deadline!).toLocaleDateString("en-US", { month: "numeric", day: "numeric" })}`, href: "/applications" }
      : asks[0]?.c
        ? { text: `${asks[0].title} (${asks[0].c.bank})`, href: askHref(asks[0].askKey!) }
      : x.jobsToReview
        ? { text: `Review ${plural(x.jobsToReview, "new posting")}`, href: "/applications?find=1" }
        : undefined,
  };

  // 7. Prep
  const calls = contacts.filter((c) => c.call && Date.parse(c.call.at) >= now && Date.parse(c.call.at) - now < 7 * DAY).sort((a, b) => Date.parse(a.call!.at) - Date.parse(b.call!.at));
  const toLog = contacts.filter((c) => {
    if (!c.call) return false;
    const at = Date.parse(c.call.at);
    return at < now && now - at < 7 * DAY && !(c.chats ?? []).some((h) => Date.parse(h.at) >= at - DAY);
  });
  const sessions = x.infoSessions.filter((s) => Date.parse(s.start) >= now && Date.parse(s.start) - now < 7 * DAY).length;
  const nextCall = calls[0];
  const s7: StageCard = {
    stage: 6,
    stats: [
      { n: calls.length, label: calls.length === 1 ? "call this week" : "calls this week" },
      { n: toLog.length, label: toLog.length === 1 ? "chat to log" : "chats to log", urgent: toLog.length > 0 },
      { n: sessions, label: sessions === 1 ? "info session" : "info sessions" },
    ],
    next: toLog[0]
      ? { text: `Log how it went with ${first(toLog[0].name)}`, href: `/log?log=${encodeURIComponent(toLog[0].id)}&kind=coffee_chat` }
      : nextCall
        ? { text: `Prep for ${nextCall.name}, ${new Date(nextCall.call!.at).toLocaleDateString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}`, href: `/prep?id=${encodeURIComponent(nextCall.id)}` }
        : undefined,
  };

  // Order = the bar (owner, 2026-12-21): Overview (was Openings) first, then the 6 steps with Follow-ups before Inbox.
  return [s1, s2, s4, s3, s5, s6, s7];
}
