import { timelineOf } from "./emailTimeline";
import type { BankType } from "./bankTypes";
import { openSummary, type TrackedMessage } from "./opens";
import { recipientTz, zonedDate } from "./sendWindow";
import type { Contact } from "./types";

/**
 * When to send each follow-up (owner, 2026-12-24: "suggest for 1st and 2nd follow-ups … different times/days to explore
 * and probe what works best … using your own data at other banks of that caliber"). Pure; `npm run check:timing`.
 *
 * 1. `touchesOf`: every cold email you sent someone before they wrote back, with the weekday and hour it landed there.
 * 2. `learnTiming`: how each weekday and each hour did, per bank type, against what those emails should have got (a
 *    first email gets more replies than a second follow-up). Small samples are pulled toward "no difference", a bank
 *    type toward everyone: one bank never has enough emails to show a best time by itself.
 * 3. `suggester`: a day + hour per person. Most go at the best time so far for that bank type, some test the times tried
 *    least. Never the slot that person already ignored when another is open; slots others at the bank ignored rank lower.
 */

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** No reply yet only counts as "no reply" after this (most replies come within a day). */
export const SETTLE_DAYS = 3;
/** Share of follow-ups that test a time tried least instead of the best one so far. */
export const EXPLORE_SHARE = 0.3;
/** Until a bank type has this many settled emails there's no "best time so far": every follow-up tests. */
export const MIN_TO_LEARN = 30;
/** Suggested sends per zone in one hour: at 3+ minutes apart and never on :00 / :05, an hour of random minutes can fill up from about 10. */
export const PER_HOUR = 8;
/** A weekday or hour needs this many before it can be called the best. */
export const MIN_PER_SLOT = 12;
/** …and this many answers: one reply out of 21 says nothing about the hour. */
export const MIN_ANSWERS = 3;

export interface Touch {
  contactId: string;
  bankKey: string;
  type: BankType;
  /** 0 = first email, 1 = first follow-up… */
  step: number;
  at: string;
  /** Weekday where they are (0 = Sunday). */
  wd: number;
  /** Hour where they are; undefined when only the date is known (typed into the spreadsheet). */
  hour?: number;
  /** They wrote back after this one, before the next. */
  replied: boolean;
  /** undefined = not tracked. false is only a hint: Outlook blocks the image. */
  opened?: boolean;
  opens: number;
  /** Old enough that no reply means no reply. */
  settled: boolean;
}

/* ---------------- 1. what was sent ---------------- */

const partsCache = new Map<string, Intl.DateTimeFormat>();
/** Weekday and hour of an instant where they are. */
export function slotAt(ms: number, tz: string): { wd: number; hour: number } {
  let f = partsCache.get(tz);
  if (!f) partsCache.set(tz, (f = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hourCycle: "h23" })));
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { wd: DAY_NAMES.indexOf(p.weekday), hour: Number(p.hour) % 24 };
}

/** A date typed without a time is saved as midnight here: its hour says nothing. */
const dateOnly = (d: Date) => d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;

type Mx = Record<string, "google" | "other">;

/** People whose emails say nothing about cold timing: met before, referred, bounced, or someone else's address. */
const notCold = (c: Contact) => !!c.metAt?.length || !!c.referredBy || c.outcome?.kind === "bounced" || !!c.mail?.otherPerson;

export function touchesOf(c: Contact, o: { bankKey: string; type: BankType; now?: number; tracked?: TrackedMessage[]; mx?: Mx }): Touch[] {
  if (notCold(c)) return [];
  const now = o.now ?? Date.now();
  const outs = (c.mail?.messages ?? []).filter((m) => m.dir === "out").map((m) => Date.parse(m.at));
  const near = (t: number, slack: number) => outs.some((x) => Math.abs(x - t) < slack);
  // Dates Gmail's conversation doesn't have (not read yet, or typed into the sheet): added unless it's the same email.
  for (const iso of [c.sentAt, ...(c.followUpLog ?? []).map((f) => f.at), c.lastTouchAt]) {
    const t = iso ? Date.parse(iso) : NaN;
    if (!Number.isNaN(t) && !near(t, dateOnly(new Date(t)) ? 36 * HOUR_MS : 12 * HOUR_MS)) outs.push(t);
  }
  // Read from Gmail: only what really was cold, without holiday notes, thank-yous and people who wrote first (lib/emailTimeline.ts).
  const items = c.emailTags?.replies ? timelineOf(c, now) : undefined;
  const coldOnes = items?.filter((x) => x.kind === "first" || x.kind === "followup");
  if (items && !coldOnes!.length) return [];
  const warmAt = items?.filter((x) => x.kind !== "first" && x.kind !== "followup").map((x) => Date.parse(x.m.at));
  const ends = Math.min(...(warmAt?.length ? warmAt : [Infinity]));
  const sent = outs.filter((t) => t <= now && t < ends - 60_000).sort((a, b) => a - b);
  if (!sent.length) return [];
  const heard = [...(c.mail?.messages ?? []).filter((m) => m.dir === "in").map((m) => Date.parse(m.at)), c.repliedAt ? Date.parse(c.repliedAt) : NaN].filter((t) => t >= sent[0]).sort((a, b) => a - b)[0];
  // An answer to something else you sent later isn't an answer to a cold email.
  const won = !coldOnes || coldOnes.some((x) => x.answeredAt);
  const cold = heard === undefined ? sent : sent.filter((t) => t <= heard);
  const tz = recipientTz(c);
  return cold.map((t, i) => {
    const s = slotAt(t, tz);
    // The tracked copy of this email: sent within a day of it, the nearest one.
    const m = (o.tracked ?? [])
      .filter((x) => x.sentAt && Math.abs(Date.parse(x.sentAt) - t) < DAY_MS / 2)
      .sort((a, b) => Math.abs(Date.parse(a.sentAt!) - t) - Math.abs(Date.parse(b.sentAt!) - t))[0];
    const opens = m ? openSummary(m, o.mx ?? {}).opens : 0;
    const settled = now - t >= SETTLE_DAYS * DAY_MS;
    return {
      contactId: c.id,
      bankKey: o.bankKey,
      type: o.type,
      step: i,
      at: new Date(t).toISOString(),
      wd: s.wd,
      hour: dateOnly(new Date(t)) ? undefined : s.hour,
      replied: won && heard !== undefined && i === cold.length - 1,
      opened: m && (opens > 0 || settled) ? opens > 0 : undefined,
      opens,
      settled: settled || (won && heard !== undefined && i === cold.length - 1),
    };
  });
}

/* ---------------- 2. what worked ---------------- */

export interface Cell {
  sent: number;
  replied: number;
  tracked: number;
  opened: number;
  /** 1 = like the rest, 1.5 = half again as good, already pulled toward 1 for small samples. */
  index: number;
}
export interface TimingGroup {
  sent: number;
  replied: number;
  day: Cell[];
  hour: Cell[];
}
export interface Timing {
  all: TimingGroup;
  byType: Map<BankType, TimingGroup>;
}

/** Pretend replies / opens at the average rate added to every cell: the smaller the sample, the more they weigh. */
const PRIOR_REPLIES = 3;
const PRIOR_OPENS = 6;

type Raw = { sent: number; replied: number; expected: number; tracked: number; opened: number; expOpen: number };
const raw = (): Raw => ({ sent: 0, replied: 0, expected: 0, tracked: 0, opened: 0, expOpen: 0 });

export function learnTiming(touches: Touch[]): Timing {
  const done = touches.filter((t) => t.settled);
  // What an email of this step gets on average, so a slot full of second follow-ups isn't called a bad time.
  const rate = (list: Touch[], hit: (t: Touch) => boolean) => (list.length ? list.filter(hit).length / list.length : 0);
  const overall = rate(done, (t) => t.replied);
  const opens = done.filter((t) => t.opened !== undefined);
  const overallOpen = rate(opens, (t) => !!t.opened);
  const base = (step: number, list: Touch[], all: number, hit: (t: Touch) => boolean) => {
    const mine = list.filter((t) => Math.min(t.step, 2) === step);
    return (mine.filter(hit).length + all * 20) / (mine.length + 20);
  };
  const reply = [0, 1, 2].map((s) => base(s, done, overall, (t) => t.replied));
  const open = [0, 1, 2].map((s) => base(s, opens, overallOpen, (t) => !!t.opened));

  const collect = (list: Touch[]) => {
    const day = Array.from({ length: 7 }, raw);
    const hour = Array.from({ length: 24 }, raw);
    for (const t of list)
      for (const r of [day[t.wd], t.hour === undefined ? undefined : hour[t.hour]]) {
        if (!r) continue;
        const k = Math.min(t.step, 2);
        r.sent++;
        r.expected += reply[k];
        if (t.replied) r.replied++;
        if (t.opened === undefined) continue;
        r.tracked++;
        r.expOpen += open[k];
        if (t.opened) r.opened++;
      }
    return { day, hour };
  };
  const cell = (r: Raw, parent = 1): Cell => {
    const replies = (r.replied + PRIOR_REPLIES * parent) / (r.expected + PRIOR_REPLIES);
    // Opens come in faster than replies, but an open isn't an answer: they count half as much.
    const read = (r.opened + PRIOR_OPENS) / (r.expOpen + PRIOR_OPENS);
    return { sent: r.sent, replied: r.replied, tracked: r.tracked, opened: r.opened, index: replies * Math.sqrt(read) };
  };
  const group = (list: Touch[], parent?: TimingGroup): TimingGroup => {
    const c = collect(list);
    return {
      sent: list.length,
      replied: list.filter((t) => t.replied).length,
      day: c.day.map((r, i) => cell(r, parent?.day[i].index)),
      hour: c.hour.map((r, i) => cell(r, parent?.hour[i].index)),
    };
  };
  const all = group(done);
  const types = [...new Set(done.map((t) => t.type))];
  return { all, byType: new Map(types.map((ty) => [ty, group(done.filter((t) => t.type === ty), all)])) };
}

const EMPTY: TimingGroup = { sent: 0, replied: 0, day: Array.from({ length: 7 }, () => cell0()), hour: Array.from({ length: 24 }, () => cell0()) };
function cell0(): Cell {
  return { sent: 0, replied: 0, tracked: 0, opened: 0, index: 1 };
}

/** The best weekday and hour so far among the ones tried enough; undefined = not enough sent yet to say. */
export function bestSoFar(g: TimingGroup | undefined): { day?: number; hour?: number } {
  if (!g || g.sent < MIN_TO_LEARN) return {};
  const top = (cells: Cell[]) => {
    const ok = cells.map((c, i) => ({ c, i })).filter((x) => x.c.sent >= MIN_PER_SLOT && x.c.replied >= MIN_ANSWERS);
    // One option alone can't be "the best".
    return ok.length > 1 || cells.filter((c) => c.sent >= MIN_PER_SLOT).length > 1 ? ok.sort((a, b) => b.c.index - a.c.index)[0]?.i : undefined;
  };
  return { day: top(g.day), hour: top(g.hour) };
}

/* ---------------- days nobody reads cold email ---------------- */

const nth = (y: number, m: number, wd: number, n: number) => 1 + ((wd - new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 7) % 7) + (n - 1) * 7;
const lastMon = (y: number, m: number) => {
  const end = new Date(Date.UTC(y, m, 0));
  return end.getUTCDate() - ((end.getUTCDay() + 6) % 7);
};
/** US bank holidays, Thanksgiving Wednesday to Friday, and December 23 to January 3 (most of a bank is away). */
export function isQuietDay(y: number, m: number, d: number): boolean {
  if ((m === 12 && d >= 23) || (m === 1 && d <= 3)) return true;
  if ((m === 6 && d === 19) || (m === 7 && d === 4) || (m === 11 && d === 11)) return true;
  if ((m === 1 && d === nth(y, 1, 1, 3)) || (m === 2 && d === nth(y, 2, 1, 3)) || (m === 5 && d === lastMon(y, 5)) || (m === 9 && d === nth(y, 9, 1, 1)) || (m === 10 && d === nth(y, 10, 1, 2))) return true;
  const thanks = nth(y, 11, 4, 4);
  return m === 11 && d >= thanks - 1 && d <= thanks + 1;
}

/* ---------------- 3. the suggestion ---------------- */

/** An allowed stretch on one day (sendWindow.ts#planSends). */
export interface OpenDay {
  from: number;
  close: number;
}
export interface Suggestion {
  /** Which of the open days. */
  i: number;
  from: number;
  close: number;
  why: string;
}

const h12 = (h: number) => ((h + 11) % 12) + 1;
/** "9–10 AM", "11 AM–12 PM". */
export function hourLabel(h: number) {
  const end = (h + 1) % 24;
  const half = (x: number) => (x < 12 ? "AM" : "PM");
  return half(h) === half(end) ? `${h12(h)}–${h12(end)} ${half(h)}` : `${h12(h)} ${half(h)}–${h12(end)} ${half(end)}`;
}

/** 0..1, the same every time for the same person and step, so a preview never reshuffles. */
export function steady(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

const TYPE_WORD: Partial<Record<BankType, string>> = {
  "Bulge Bracket": "bulge bracket",
  "Elite Boutique": "elite boutique",
  "Middle Market": "middle-market",
  "Investment Bank": "other",
  "Other firms": "other",
};
export const typeWord = (t: BankType) => TYPE_WORD[t] ?? t.toLowerCase();

/**
 * One suggester per batch: it remembers what it handed out, so ten people at one bank don't all get the same hour.
 * `hours` limits the hours it may use (their local time); undefined = whatever the open days allow.
 */
export function suggester(o: { timing: Timing; touches: Map<string, Touch[]>; byBank: Map<string, Touch[]>; typeOf: (c: Contact) => { bankKey: string; type: BankType }; hours?: Set<number> }) {
  const given = new Map<string, number>();
  const room = (from: number, tz: string) => (given.get(`${tz}|${Math.floor(from / HOUR_MS)}`) ?? 0) < PER_HOUR;
  return (c: Contact, days: OpenDay[], held = false): Suggestion | undefined => {
    const { bankKey, type } = o.typeOf(c);
    const tz = recipientTz(c);
    const mine = o.touches.get(c.id) ?? [];
    const others = (o.byBank.get(bankKey) ?? []).filter((t) => t.contactId !== c.id && !t.replied && t.settled);
    const g = o.timing.byType.get(type) ?? EMPTY;
    const enough = g.sent >= MIN_TO_LEARN;
    const options: { i: number; from: number; close: number; wd: number; hour: number; score: number; tried: number; own: number; bank: number }[] = [];
    days.forEach((d, i) => {
      for (let t = d.from; t < d.close; ) {
        const next = Math.min(d.close, (Math.floor(t / HOUR_MS) + 1) * HOUR_MS);
        // Under 10 minutes of an hour left isn't a slot worth naming.
        if (next - t >= 10 * 60_000) {
          const s = slotAt(t, tz);
          if (!o.hours || o.hours.has(s.hour)) {
            const own = mine.filter((x) => x.wd === s.wd && x.hour === s.hour).length;
            const bank = others.filter((x) => x.wd === s.wd && x.hour === s.hour).length;
            const near = mine.filter((x) => x.wd === s.wd || x.hour === s.hour).length - own;
            const batch = given.get(`${bankKey}|${s.wd}|${s.hour}`) ?? 0;
            const wear = 0.8 ** Math.min(near, 3) * (1 / (1 + 0.3 * bank)) * (1 / (1 + 0.5 * batch));
            options.push({ i, from: t, close: next, ...s, own, bank, score: g.day[s.wd].index * g.hour[s.hour].index * wear, tried: g.day[s.wd].sent + g.hour[s.hour].sent + (given.get(`${type}|${s.wd}|${s.hour}`) ?? 0) * 4 + bank * 10 + near * 5 + batch * 20 });
          }
        }
        t = next;
      }
    });
    if (!options.length) return undefined;
    // Never the slot they already ignored while another is open; an hour that's full for this batch goes to the next
    // best one (all full = any of them; the planner finds a minute that day).
    const unused = options.filter((x) => !x.own);
    const allowed = unused.length ? unused : options;
    const open = allowed.filter((x) => room(x.from, tz));
    const pool = open.length ? open : allowed;
    const key = `${c.id}|${mine.length}`;
    // Ties break by person, not by "earliest", so an even test spreads by itself.
    const spread = (x: { wd: number; hour: number }) => steady(`${key}|${x.wd}|${x.hour}`);
    // Every hour full: the emptiest one, not the best one again.
    const load = (x: { from: number }) => (open.length ? 0 : (given.get(`${tz}|${Math.floor(x.from / HOUR_MS)}`) ?? 0));
    const best = [...pool].sort((a, b) => load(a) - load(b) || b.score - a.score || spread(a) - spread(b))[0];
    const least = [...pool].sort((a, b) => load(a) - load(b) || a.tried - b.tried || spread(a) - spread(b))[0];
    const test = !enough || steady(key) < EXPLORE_SHARE;
    const pick = test ? least : best;
    for (const k of [`${tz}|${Math.floor(pick.from / HOUR_MS)}`, `${bankKey}|${pick.wd}|${pick.hour}`, `${type}|${pick.wd}|${pick.hour}`]) given.set(k, (given.get(k) ?? 0) + 1);
    return { i: pick.i, from: pick.from, close: pick.close, why: whyText({ pick, test, enough, g, all: o.timing.all, type, mine, others: o.byBank.get(bankKey) ?? [], held }) };
  };
}

const slotLabel = (t: { wd: number; hour?: number }) => `${DAY_NAMES[t.wd]}${t.hour === undefined ? "" : ` ${hourLabel(t.hour)}`}`;

function whyText(o: { pick: { wd: number; hour: number }; test: boolean; enough: boolean; g: TimingGroup; all: TimingGroup; type: BankType; mine: Touch[]; others: Touch[]; held: boolean }) {
  const { pick, g } = o;
  const bits: string[] = [];
  const tried = [...new Set(o.mine.filter((t) => t.wd !== pick.wd || t.hour !== pick.hour).map(slotLabel))];
  if (tried.length) bits.push(`${tried.slice(-2).join(" and ")} got no answer`);
  const word = typeWord(o.type);
  if (o.test) bits.push(o.enough ? `testing ${slotLabel(pick)}, tried least at ${word} banks` : `testing ${slotLabel(pick)} (too few emails to know the best time yet)`);
  else {
    // The strongest thing there is to say: this kind of bank first, then every bank; an hour or a day with 3+ answers.
    const facts = [
      { c: g.hour[pick.hour], at: hourLabel(pick.hour), who: `${word} banks`, of: g },
      { c: g.day[pick.wd], at: DAY_NAMES[pick.wd], who: `${word} banks`, of: g },
      { c: o.all.hour[pick.hour], at: hourLabel(pick.hour), who: "all banks", of: o.all },
      { c: o.all.day[pick.wd], at: DAY_NAMES[pick.wd], who: "all banks", of: o.all },
    ].filter((f) => f.c.sent >= MIN_PER_SLOT && f.c.replied >= MIN_ANSWERS && f.c.index > 1.1 && f.c.replied / f.c.sent > f.of.replied / f.of.sent);
    const f = facts[0];
    bits.push(f ? `${f.at}: ${f.c.replied} of ${f.c.sent} answered at ${f.who} (${f.of.replied} of ${f.of.sent} at any time)` : `best open time for ${word} banks so far`);
  }
  if (o.held) bits.push("after the holiday");
  const s = bits.join("; ");
  return s[0].toUpperCase() + s.slice(1);
}

/** The first Tuesday to Thursday that isn't a quiet day, from `now` on: when a new push at a silent bank should start. */
export function nextGoodStart(now: Date): Date | undefined {
  const y = now.getFullYear();
  if (!isQuietDay(y, now.getMonth() + 1, now.getDate())) return undefined;
  for (let i = 1; i < 21; i++) {
    const d = new Date(y, now.getMonth(), now.getDate() + i);
    if (d.getDay() >= 2 && d.getDay() <= 4 && !isQuietDay(d.getFullYear(), d.getMonth() + 1, d.getDate())) return zonedDate(d.getFullYear(), d.getMonth() + 1, d.getDate(), 9, 0, "America/New_York");
  }
  return undefined;
}
