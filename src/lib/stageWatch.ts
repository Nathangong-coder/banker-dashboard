/**
 * Texts about application news (owner, 2026-12-22): interview, a test to do, an offer, a no. The reading is
 * lib/appStage.ts, the server side lib/server/stages.ts. Pure. `npm run check:stages`.
 *
 * One text per piece of news: the same interview round or test mentioned again (a calendar invite, a reminder, a reply)
 * says nothing new unless it sets or moves the time. A test with a deadline gets one more text the day before, unless
 * the "you finished it" email came first.
 */
import type { AppliedBank } from "./appliedWatch";
import type { StageNews } from "./appStage";
import { matchJob, statusAfter, type AppEmailKind } from "./appEmails";
import type { JobApplication } from "./apply";
import { canonBank } from "./banks";

/** What the server keeps per email: no email text beyond the role, time and deadline. */
export interface SeenStage extends StageNews {
  /** The Gmail message id. */
  id: string;
  at: string;
  /** Texted, or not worth a text. */
  told?: boolean;
  /** The "due tomorrow" text went out (or isn't needed). */
  nudged?: boolean;
}

const DAY = 86_400_000;
/** News older than this isn't texted any more. */
export const STAGE_NEWS_DAYS = 3;
/** The same round / test again within this long is the same news. */
const SAME_DAYS = { interview: 10, assessment: 7, offer: 14, rejection: 14, done: 14 } as const;

/** The round an email is about: its own, else the one the firm's last interview email named ("Confirmed for Thursday"). */
const roundOf = (x: SeenStage, all: SeenStage[]) => x.round ?? all.filter((y) => y.key === x.key && y.kind === "interview" && y.round && y.at < x.at).sort((a, b) => b.at.localeCompare(a.at))[0]?.round;
const sameThing = (a: SeenStage, b: SeenStage, all: SeenStage[]) => {
  const [ra, rb] = a.kind === "interview" ? [roundOf(a, all), roundOf(b, all)] : [];
  return a.key === b.key && a.kind === b.kind && (!ra || !rb || ra === rb) && (a.kind !== "rejection" || !a.role || !b.role || a.role === b.role);
};

/** Does this email say something the earlier ones didn't? */
export function isNews(x: SeenStage, all: SeenStage[]): boolean {
  if (x.kind === "done") return false;
  const before = all.filter((y) => y !== x && y.at <= x.at && Date.parse(x.at) - Date.parse(y.at) < SAME_DAYS[x.kind] * DAY && sameThing(x, y, all));
  if (!before.length) return true;
  if (x.kind === "interview") return !!x.when && !before.some((y) => y.when === x.when);
  // The next step of the same process ("text form" then "video interview"): its own, later deadline.
  return x.kind === "assessment" && !!x.due && before.every((y) => y.due && Date.parse(x.due!) - Date.parse(y.due) > DAY);
}

/** Tests due within a day and not finished: the second text. */
export function dueSoon(all: SeenStage[], now = Date.now()): SeenStage[] {
  return all.filter((x) => {
    if (x.kind !== "assessment" || !x.due || x.nudged) return false;
    const left = Date.parse(x.due) - now;
    // The first text only just went out, or was itself this close to the deadline.
    if (left <= 0 || left > 26 * 3_600_000 || Date.parse(x.due) - Date.parse(x.at) < 30 * 3_600_000 || now - Date.parse(x.at) < 12 * 3_600_000) return false;
    return !all.some((y) => y.key === x.key && y.kind === "done" && y.at > x.at) && !all.some((y) => y !== x && y.key === x.key && y.kind === "assessment" && y.nudged && Math.abs(Date.parse(y.at) - Date.parse(x.at)) < 7 * DAY);
  });
}

const dayIn = (iso: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)).replace(/, (?=\d{1,2}:)/, " ").replace(":00", "");

export interface StageItem {
  x: SeenStage;
  bank: Pick<AppliedBank, "name" | "people">;
  /** The "due tomorrow" text. */
  again?: boolean;
}

/** One piece of news, as it's texted. */
export function stageText({ x, bank, again }: StageItem, origin: string, tz: string): string {
  const role = x.role ? `\n${x.role}` : "";
  const people = (bank.people ?? []).slice(0, 3);
  const tell = (verb: string) => (people.length ? `\n${verb}:\n${people.map((p) => `• ${p.name} (${p.why}): ${origin}/person?id=${encodeURIComponent(p.id)}`).join("\n")}` : "");
  if (x.kind === "offer") return `🎉 *Offer: ${bank.name}*${role}\nRead the email for the terms and the date to answer by.${tell("Tell")}`;
  if (x.kind === "rejection") return `*${bank.name}: not moving forward*${role}`;
  if (x.kind === "assessment") {
    const due = x.due ? `Due ${dayIn(x.due, tz)} your time (they said ${x.dueText}).` : "No deadline in the email: check it.";
    return `📝 *${again ? "Due soon" : "Test to do"}: ${bank.name}*${role}\n${due}`;
  }
  const round = x.round ? ` (${x.round.toLowerCase()})` : "";
  return x.when ? `📅 *Interview set: ${bank.name}*${round}${role}\n${x.when}${tell("Ask for advice")}` : `📅 *Interview: ${bank.name}*${round}${role}\nThey want to schedule it: answer the email with your times.${tell("Ask for advice")}`;
}

/** Offers and interviews first, a no last. */
const ORDER = { offer: 0, interview: 1, assessment: 2, rejection: 3, done: 4 } as const;

/** The news of one run as messages of ≤ `max` characters, a firm never split. */
export function stageTexts(items: StageItem[], origin: string, tz: string, max = 1400): { title: string; text: string; items: StageItem[] }[] {
  const out: { title: string; text: string; items: StageItem[] }[] = [];
  for (const it of [...items].sort((a, b) => ORDER[a.x.kind] - ORDER[b.x.kind])) {
    const text = stageText(it, origin, tz).slice(0, max);
    const last = out[out.length - 1];
    if (last && last.text.length + text.length + 2 <= max) {
      last.text += `\n\n${text}`;
      last.items.push(it);
    } else out.push({ title: "", text, items: [it] });
  }
  return out.map((m) => ({ ...m, title: m.items.length === 1 ? m.text.split("\n")[0].replace(/[*]/g, "").replace(/^\P{L}+/u, "").slice(0, 120) : `Application news: ${[...new Set(m.items.map((i) => i.bank.name))].join(", ")}`.slice(0, 120) }));
}

const LABEL = { interview: "Interview", assessment: "Online test", offer: "Offer", rejection: "Not moving forward" } as const;

/**
 * News the server read → your tracked jobs (the status only moves forward, as with the dashboard's own scan). An email
 * already on a job is skipped. A no for another program (an insight day) never ends the Summer Analyst application.
 */
export function applyStages(jobs: JobApplication[], stages: (SeenStage & { firm: string })[], makeId: () => string, now = new Date().toISOString()): JobApplication[] {
  let out = jobs;
  const have = new Set(jobs.flatMap((j) => (j.emails ?? []).map((e) => e.id)));
  for (const x of [...stages].sort((a, b) => a.at.localeCompare(b.at))) {
    if (x.kind === "done" || have.has(x.id)) continue;
    const kind: AppEmailKind = x.kind;
    const note = { id: x.id, kind, at: x.at, subject: `${x.round ?? LABEL[x.kind]}${x.when ? `: ${x.when}` : ""}` };
    // A no that names no program, at a firm where you have several applications: which one ended is a guess.
    if (x.kind === "rejection" && !x.role && out.filter((j) => canonBank(j.company) === canonBank(x.firm)).length > 1) continue;
    const job = matchJob({ id: x.id, kind, company: x.firm, role: x.role ?? "", summer: x.summer }, out);
    if (job) {
      out = out.map((j) => (j.id === job.id ? { ...j, status: statusAfter(j.status, kind), addedBy: undefined, summer: j.summer ?? x.summer, emails: [...(j.emails ?? []), note].slice(-20) } : j));
    } else if (x.kind !== "rejection") {
      // An application you never tracked: they're interviewing you, so it exists.
      out = [{ id: makeId(), company: x.firm, role: x.role ?? "Application", url: "", status: statusAfter("submitted", kind), submittedAt: x.at, summer: x.summer, emails: [note], appliedNoticeAt: now, createdAt: now } as JobApplication, ...out];
    } else continue;
    have.add(x.id);
  }
  return out;
}

/** To-dos for the news that needs you: do the test (due that day), answer about the interview. Finished tests are ticked off. */
export function stageTodos(stages: (SeenStage & { firm: string })[], tz: string, now = Date.now()) {
  const day = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
  const out: { id: string; due: string; note: string; bank: string; createdAt: string; done?: string }[] = [];
  for (const x of stages) {
    const at = Date.parse(x.at);
    if (now - at > 14 * DAY || !isNews(x, stages)) continue;
    const base = { id: `stage:${x.id}`, bank: x.firm, createdAt: x.at };
    if (x.kind === "assessment") {
      const done = stages.find((y) => y.kind === "done" && y.key === x.key && y.at > x.at);
      out.push({ ...base, due: day(x.due ? Date.parse(x.due) : at + DAY), note: `Do ${x.firm}'s online test${x.dueText ? ` (they said ${x.dueText})` : ""}`, ...(done ? { done: done.at } : {}) });
    } else if (x.kind === "interview" && !x.when) {
      const set = stages.find((y) => y.kind === "interview" && y.key === x.key && y.when && y.at > x.at);
      out.push({ ...base, due: day(at), note: `Answer ${x.firm} about the ${(x.round ?? "").toLowerCase()} interview`.replace("  ", " "), ...(set ? { done: set.at } : {}) });
    }
  }
  return out;
}
