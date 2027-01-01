import type { Application } from "./banks";
import { canonBank } from "./banks";
import type { JobApplication } from "./apply";
import { buildRecords, type AppStage } from "./appRecords";
import { talkedTo } from "./bankWork";
import { chatRecords } from "./chatEvidence";
import { lastExchange } from "./mailLedger";
import { isRecruiter } from "./recruiters";
import { isRoleMailbox, referralEvidence } from "./rolodex";
import type { Contact } from "./types";
import { dateFormat } from "./util";

/**
 * Application emails (owner, 2027-01-01: "a new type of reminder… when I applied to a firm and need a referral from a
 * person, for example … one of the 5 bankers from BofA"). One reminder per FIRM, not per person: you applied, you know
 * people there, and none of them has heard about it from you. It suggests the best one to ask and lists the others.
 * It goes quiet by itself once an email of yours to any of them after that day says you applied (your Gmail
 * conversation, lib/mailLedger.ts), or you say so. No answer for a week = one more nudge, to the next person.
 * Derived from what Coverage already has; only your decisions are stored (`coverage.asks`). Pure: `npm run check:asks`.
 */
const DAY = 86_400_000;
/** No answer this long → try someone else there… */
export const NEXT_AFTER_DAYS = 7;
/** …but only while the first ask is this fresh (asks from weeks ago stay quiet). */
const NEXT_UNTIL_DAYS = 21;
/** Applications older than this aren't worth a referral any more. */
const MAX_AGE_DAYS = 90;

/** What you decided about a firm (`coverage.asks[bankKey]`, a `cm:` sync doc each). */
export interface AskDecision {
  /** "Not needed here": no reminder for this firm. */
  skip?: string;
  /** The Gmail draft written from the page, until the email is seen going out. */
  drafted?: { contactId: string; at: string; draftId: string };
  /** You said you asked them (a call, LinkedIn, or wording Coverage didn't recognise). */
  asked?: { contactId: string; at: string }[];
}
export type Asks = Record<string, AskDecision>;

export interface AskPerson {
  c: Contact;
  /** "introduced you to someone", "you talked", "wrote back". */
  why: string;
  /** When you told them you applied. */
  told?: string;
  /** They wrote back after that. */
  answered?: boolean;
  /** Your newest email to them since you applied, when it doesn't say you applied. */
  emailedSince?: string;
}

/** ask = nobody told yet; next = no answer, ask someone else; waiting = told, no answer yet; done = answered or not needed; nobody = you don't know anyone there. */
export type AskState = "ask" | "next" | "waiting" | "done" | "nobody";

export interface AskRow {
  key: string;
  firm: string;
  summer?: number;
  appliedAt?: string;
  state: AskState;
  /** Who to ask now (ask / next). */
  pick?: AskPerson;
  people: AskPerson[];
  /** Why, in a few words, for the lists. */
  why: string;
  skipped?: boolean;
  draft?: { contactId: string; at: string };
}

export interface AskInput {
  contacts: Contact[];
  jobs: JobApplication[];
  targets: { name: string; applied?: Application[] }[];
  board?: Record<string, string>;
  asks?: Asks;
  targetSummer: number;
}

/** Your email says you applied, or asks about a referral. ("I plan to apply" before the day you applied never counts: dates.) */
const SAYS_APPLIED = /\b(?:i(?:'ve|’ve| have)?(?: just| also| recently| now| officially)* (?:applied|submitted)|have (?:just |also |recently |now |officially )?(?:applied|submitted)|my application|submitted (?:my|an) application|applied (?:to|for|through|online)|refer(?:ral|ring me| me)\b)/i;

const shortDate = dateFormat("en-US", { month: "short", day: "numeric" });
const WAITING_STAGE = new Set<AppStage>(["submitted", "confirmed", "assessment"]);

/** When an email of yours since `from` told them. `emailedSince` = you wrote, but nothing in it says so. */
export function toldAt(c: Contact, from: number, asked?: string): Pick<AskPerson, "told" | "emailedSince"> {
  const outs = (c.mail?.messages ?? []).filter((m) => m.dir === "out" && Date.parse(m.at) >= from);
  const told = outs.find((m) => SAYS_APPLIED.test(`${m.subject}\n${c.mail?.lastOut?.id === m.id ? c.mail.lastOut.text : m.snippet}`))?.at;
  const first = [told, asked].filter((x): x is string => !!x).sort()[0];
  if (first) return { told: first };
  const last = [outs.at(-1)?.at, c.lastEmailedAt, c.lastTouchAt].filter((x): x is string => !!x && Date.parse(x) >= from).sort().pop();
  return last ? { emailedSince: last } : {};
}

/** Someone it makes sense to ask: you've talked or they wrote back, a real person, still there, who hasn't said no. Your own filing on the Rolodex decides who is HR. */
function canAsk(c: Contact) {
  if (!talkedTo(c) && !c.referral) return false;
  if (c.outcome && ["left", "declined", "bounced"].includes(c.outcome.kind)) return false;
  return !c.mail?.otherPerson && !isRoleMailbox(c) && (c.rolodexAs ? c.rolodexAs !== "hr" : !isRecruiter(c));
}

/** A chat or call that counts, not just emails. */
export const talkedInPerson = (c: Contact, now = Date.now()) => chatRecords(c, now).some((r) => r.state === "confirmed" || r.state === "likely") || (!!c.call && Date.parse(c.call.at) <= now);

function candidates(people: Contact[], now: number): { c: Contact; why: string }[] {
  return people
    .filter(canAsk)
    .map((c) => {
      const chats = chatRecords(c, now).filter((r) => r.state === "confirmed" || r.state === "likely").length;
      const talked = chats > 0 || (!!c.call && Date.parse(c.call.at) <= now);
      const helped = !!c.referral || c.rolodex === "referred" || !!referralEvidence(c);
      const why = c.referral ? "introduced you to someone" : helped ? "passed you along" : talked ? (chats > 1 ? `you talked ${chats} times` : "you talked") : "wrote back";
      const last = [c.lastHeardAt, c.repliedAt, c.call && Date.parse(c.call.at) <= now ? c.call.at : undefined].filter(Boolean).sort().pop() ?? "";
      return { c, why, rank: (helped ? 4 : 0) + (talked ? 2 : 0) + (c.email ? 1 : 0), chats, last };
    })
    .sort((a, b) => b.rank - a.rank || b.chats - a.chats || b.last.localeCompare(a.last))
    .map(({ c, why }) => ({ c, why }));
}

export function applyAsks(x: AskInput, now = Date.now()): AskRow[] {
  const recs = buildRecords({
    jobs: x.jobs,
    sheetApps: x.targets.filter((t) => t.applied?.length).map((t) => ({ firm: t.name, apps: t.applied! })),
    board: x.board ?? {},
    bankNames: Object.fromEntries(x.targets.map((t) => [canonBank(t.name), t.name])),
    targetSummer: x.targetSummer,
  }).filter((r) => r.kind === "sa" && r.summer === x.targetSummer && WAITING_STAGE.has(r.stage) && !(r.submittedAt && now - Date.parse(r.submittedAt) > MAX_AGE_DAYS * DAY));
  if (!recs.length) return [];
  const keys = new Set(recs.map((r) => r.bankKey));
  const byBank = new Map<string, Contact[]>();
  for (const c of x.contacts) {
    const k = canonBank(c.bank);
    if (keys.has(k)) byBank.set(k, [...(byBank.get(k) ?? []), c]);
  }
  const out = recs.map((r): AskRow => {
    const d = x.asks?.[r.bankKey];
    // A day of slack: the firm's confirmation can arrive after you've already written.
    const from = r.submittedAt ? Date.parse(r.submittedAt) - DAY : 0;
    const people: AskPerson[] = candidates(byBank.get(r.bankKey) ?? [], now).map(({ c, why }) => {
      const t = toldAt(c, from, d?.asked?.find((a) => a.contactId === c.id)?.at);
      const heard = lastExchange(c).heard;
      return { c, why, ...t, ...(t.told && heard && heard > t.told ? { answered: true } : {}) };
    });
    const bank = byBank.get(r.bankKey)?.[0]?.bank;
    const base = { key: r.bankKey, firm: bank || r.firm, summer: r.summer, appliedAt: r.submittedAt, people };
    const applied = r.submittedAt ? `You applied ${shortDate(r.submittedAt)}` : "You applied";
    if (d?.skip) return { ...base, state: "done", skipped: true, why: "Not needed here" };
    const answered = people.find((p) => p.answered);
    if (answered) return { ...base, state: "done", why: `${answered.c.name} wrote back` };
    if (!people.length) return { ...base, state: "nobody", why: `${applied}. Nobody you've talked to there yet` };
    const told = people.filter((p) => p.told).sort((a, b) => b.told!.localeCompare(a.told!));
    const left = people.filter((p) => !p.told);
    const draft = d?.drafted && left.some((p) => p.c.id === d.drafted!.contactId) ? { contactId: d.drafted.contactId, at: d.drafted.at } : undefined;
    const pick = left.find((p) => p.c.id === draft?.contactId) ?? left[0];
    if (!told.length) return { ...base, state: "ask", pick, draft, why: draft ? `${applied}. Your draft is in Gmail: send it` : `${applied}. Nobody there knows yet` };
    const since = (now - Date.parse(told[0].told!)) / DAY;
    if (pick && since >= NEXT_AFTER_DAYS && since <= NEXT_UNTIL_DAYS) return { ...base, state: "next", pick, draft, why: `No answer from ${told[0].c.name} since ${shortDate(told[0].told!)}` };
    return { ...base, state: "waiting", why: `${told[0].c.name} told ${shortDate(told[0].told!)}` };
  });
  // Newest application first inside each state.
  const order: AskState[] = ["ask", "next", "waiting", "nobody", "done"];
  return out.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (b.appliedAt ?? "").localeCompare(a.appliedAt ?? "") || a.firm.localeCompare(b.firm));
}

/** The ones to nudge about. */
export const asksDue = (rows: AskRow[]) => rows.filter((r): r is AskRow & { pick: AskPerson } => (r.state === "ask" || r.state === "next") && !!r.pick);

export const askHref = (key: string, contactId?: string) => `/application-emails?firm=${encodeURIComponent(key)}${contactId ? `&id=${encodeURIComponent(contactId)}` : ""}`;

/** "or one of 4 others" for a line in a text. */
export const othersNote = (r: AskRow) => {
  const n = r.people.filter((p) => !p.told && p.c.id !== r.pick?.c.id).length;
  return n ? `, or ${n === 1 ? "1 other" : `one of ${n} others`}` : "";
};
