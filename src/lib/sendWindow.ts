import type { Contact, Settings } from "./types";

/**
 * When automatic / suggested sends go out: a window of hours (default 9–11 AM) in the recipient's time zone (NY → Eastern,
 * Chicago / Texas → Central, everyone else → Pacific) or yours, on weekdays only by default. A batch is spread through the
 * window a few minutes apart, so 15 follow-ups don't all leave at 9:00 sharp.
 *
 * Replaces the old fixed rule (NY 5 PM PT, else 7 PM PT; docs/outreach-rules.md A5): the owner asked for 9–11 AM on 2026-10-06.
 */
export interface SendWindow {
  /** Hour the window opens, 0–23. */
  start: number;
  /** Hour it closes (exclusive), 1–24. */
  end: number;
  basis: "recipient" | "mine";
  /** Days sends may go out, 0 = Sunday (in the zone of `basis`). The owner's default: Tuesday–Thursday. */
  days: number[];
}

export const DEFAULT_SEND_WINDOW: SendWindow = { start: 9, end: 11, basis: "recipient", days: [2, 3, 4] };

/** The saved window, or the default. Older saves had `weekdaysOnly` instead of `days`: they get Tuesday–Thursday. */
export const windowOf = (s: Pick<Settings, "sendWindow">): SendWindow => {
  const saved = (s.sendWindow ?? {}) as Partial<SendWindow> & { weekdaysOnly?: boolean };
  const days = Array.isArray(saved.days) && saved.days.length ? saved.days : DEFAULT_SEND_WINDOW.days;
  return { start: saved.start ?? DEFAULT_SEND_WINDOW.start, end: saved.end ?? DEFAULT_SEND_WINDOW.end, basis: saved.basis ?? DEFAULT_SEND_WINDOW.basis, days };
};

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Tue–Thu", "Mon, Wed, Fri", "every day". */
export function daysLabel(days: number[]) {
  const d = [...new Set(days)].sort();
  if (d.length === 7) return "every day";
  const run = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  return run ? `${WD[d[0]]}–${WD[d[d.length - 1]]}` : d.map((x) => WD[x]).join(", ");
}

const myTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";

/** The recipient's time zone from their office. */
export function recipientTz(c: Pick<Contact, "region" | "location">) {
  if (c.region === "NY") return "America/New_York";
  if (c.region === "CHI" || /\b(tx|texas|houston|dallas|austin)\b/i.test(c.location ?? "")) return "America/Chicago";
  return "America/Los_Angeles";
}

const tzOf = (c: Pick<Contact, "region" | "location">, w: SendWindow, mine = myTz()) => (w.basis === "recipient" ? recipientTz(c) : mine);

/** y-m-d and weekday of an instant in a zone. */
function partsIn(at: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), wd: p.weekday as string, h: Number(p.hour), min: Number(p.minute) };
}

/** The calendar day of an instant in a zone, as a sortable number (20261022). */
const dayNum = (at: Date, tz: string) => {
  const p = partsIn(at, tz);
  return p.y * 10_000 + p.m * 100 + p.d;
};

/**
 * Follow-up spacing is in calendar days, in the recipient's zone: "7 days after Thursday 10/15" = any time on Thursday
 * 10/22. It used to be to the minute, so a first email sent at 10:42 AM couldn't take a 9:30 slot a week later, and the
 * end of a 9–11 AM batch (or anything first sent after 11) slid past Thursday to the next allowed day (Tue 10/27).
 */
export function tooSoon(at: Date, notBefore: Date | undefined, c: Pick<Contact, "region" | "location">, w: SendWindow) {
  if (!notBefore) return false;
  const tz = tzOf(c, w);
  return dayNum(at, tz) < dayNum(notBefore, tz);
}

/** Past the follow-up range: more than 2 × FOLLOW_UP_SPREAD days after the earliest allowed day (8+ days for a 7-day setting). */
export function pastRange(at: Date, notBefore: Date, c: Pick<Contact, "region" | "location">, w: SendWindow) {
  const tz = tzOf(c, w);
  return daysBetween(dayNum(notBefore, tz), dayNum(at, tz)) > 2 * FOLLOW_UP_SPREAD;
}

/** The instant that reads y-m-d h:min on a wall clock in `tz` (DST-safe: corrects by the zone's offset twice). */
export function zonedDate(y: number, m: number, d: number, h: number, min: number, tz: string) {
  const want = Date.UTC(y, m - 1, d, h, min);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const p = partsIn(new Date(t), tz);
    const seen = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    t += want - seen;
  }
  return new Date(t);
}

/**
 * Follow-ups go out 6, 7 or 8 days after your last email (`firstAfterDays` ± this, at least 6), and first emails on one
 * of the next few send days, picked at random: replies can then be compared by gap and by weekday (owner, 2026-10-20).
 */
export const FOLLOW_UP_SPREAD = 1;
/** First emails: a random one of this many next allowed send days (Tue / Wed / Thu by default). */
const FIRST_EMAIL_DAYS = 3;
/** Sends to one zone on one day are at least this far apart, so two never leave in the same minute. */
const MIN_APART_MIN = 3;

const MINUTE = 60_000;
const DAY_MS = 86_400_000;
const daysBetween = (a: number, b: number) => {
  const utc = (n: number) => Date.UTC(Math.floor(n / 10_000), (Math.floor(n / 100) % 100) - 1, n % 100);
  return Math.round((utc(b) - utc(a)) / DAY_MS);
};

/**
 * Send times for a batch (owner, 2026-10-20): no per-day cap and no fixed grid. Each person gets a random day (a
 * follow-up: any allowed day from `notBefore` to 2 days after it, i.e. 6-8 days after your last email; a first email:
 * one of the next FIRST_EMAIL_DAYS allowed days) and a random minute in the window that isn't a round :00 / :05 / :10…
 * (round times look scheduled) and is MIN_APART_MIN from other sends in that zone that day. `taken` = times already
 * queued for other people. `notBefore` = followups.ts#earliestSend. `why` gets a short reason per person.
 * `random` (0..1) makes it testable; passing `jitter` (the old option) means "deterministic": earliest day, earliest minute.
 */
export function planSends<C extends Pick<Contact, "id" | "region" | "location">>(
  people: C[],
  w: SendWindow,
  opts: {
    now?: Date;
    taken?: Date[];
    jitter?: () => number;
    random?: () => number;
    notBefore?: (c: C) => Date | undefined;
    why?: Map<string, string>;
    /** How many days after `notBefore` a follow-up may land (default 2: 6, 7 or 8 days after the last email). */
    spreadDays?: number;
    /** The gap `notBefore` stands for (default 6), for the `why` text only. */
    minGapDays?: number;
    /**
     * Suggested times (lib/sendTiming.ts): picks one of the open days and an hour in it. An overdue follow-up may take
     * any of the next 3 send days, not just the first. Nothing back = the random pick as always.
     */
    prefer?: (c: C, days: { from: number; close: number }[], held: boolean) => { i: number; from: number; close: number; why: string } | undefined;
    /** Days to leave out for this person (holidays). */
    skip?: (c: C, y: number, m: number, d: number) => boolean;
  } = {},
) {
  const now = opts.now ?? new Date();
  const rand = opts.random ?? (opts.jitter ? () => 0 : Math.random);
  const spread = opts.spreadDays ?? 2 * FOLLOW_UP_SPREAD;
  const mine = myTz();
  const used = new Map<string, number[]>();
  const keyFor = (tz: string, n: number) => `${tz}|${n}`;
  const mark = (t: number) => {
    for (const tz of new Set(["America/New_York", "America/Chicago", "America/Los_Angeles", mine])) {
      const k = keyFor(tz, dayNum(new Date(t), tz));
      used.set(k, [...(used.get(k) ?? []), t]);
    }
  };
  for (const t of opts.taken ?? []) mark(t.getTime());
  const out = new Map<string, Date>();
  const earliest = now.getTime() + 10 * MINUTE;
  for (const c of people) {
    const tz = tzOf(c, w, mine);
    const notBefore = opts.notBefore?.(c)?.getTime() ?? 0;
    const nbDay = notBefore ? dayNum(new Date(notBefore), tz) : 0;
    const first = partsIn(new Date(Math.max(now.getTime(), notBefore)), tz);
    // Allowed days with the window still open, from the first possible one on.
    const days: { n: number; wd: string; from: number; close: number }[] = [];
    let held = false;
    for (let add = 0; add < 40 && days.length < 12; add++) {
      const day = partsIn(zonedDate(first.y, first.m, first.d + add, 12, 0, tz), tz);
      const n = day.y * 10_000 + day.m * 100 + day.d;
      if (!w.days.includes(WD.indexOf(day.wd)) || n < nbDay) continue;
      if (opts.skip?.(c, day.y, day.m, day.d)) {
        if (!days.length) held = true;
        continue;
      }
      const from = Math.max(zonedDate(day.y, day.m, day.d, w.start, 0, tz).getTime(), earliest);
      const close = zonedDate(day.y, day.m, day.d, w.end, 0, tz).getTime();
      if (from < close - MINUTE) days.push({ n, wd: day.wd, from, close });
    }
    if (!days.length) continue;
    // With suggested times a day takes about one send per 6 minutes of its window; a big overdue batch then runs on
    // into the following send days instead of piling up on the first ones.
    const roomy = opts.prefer ? days.filter((d) => (used.get(keyFor(tz, d.n)) ?? []).length < Math.max(4, (d.close - d.from) / MINUTE / 6)) : days;
    const open = roomy.length ? roomy : days;
    const inRange = notBefore ? open.filter((d) => daysBetween(nbDay, d.n) <= spread) : open.slice(0, FIRST_EMAIL_DAYS);
    const pool = inRange.length ? inRange : open.slice(0, opts.prefer ? FIRST_EMAIL_DAYS : 1);
    const wish = opts.prefer?.(c, pool, held);
    const day = wish ? pool[wish.i] : pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
    const spots = used.get(keyFor(tz, day.n)) ?? [];
    const ok = (t: number) => t < day.close && new Date(t).getUTCMinutes() % 5 !== 0 && spots.every((s) => Math.abs(s - t) >= MIN_APART_MIN * MINUTE);
    // A random minute, else the first free one from a random point (wrapping), so a busy day still fits.
    const freeIn = (from: number, close: number) => {
      const minutes = Math.floor((close - from) / MINUTE);
      const base = Math.ceil(from / MINUTE) * MINUTE;
      const startAt = Math.floor(rand() * minutes);
      for (let i = 0; i < minutes; i++) {
        const t = base + ((startAt + i) % minutes) * MINUTE;
        if (ok(t)) return t;
      }
      return undefined;
    };
    // The suggested hour is full: any free minute that day. Every minute taken (hundreds of sends in one zone and
    // day): any non-round minute will do.
    const at = (wish && freeIn(wish.from, wish.close)) ?? freeIn(day.from, day.close) ?? Math.ceil(day.from / MINUTE) * MINUTE + MINUTE;
    out.set(c.id, new Date(at));
    mark(at);
    if (wish) opts.why?.set(c.id, wish.why);
    else if (notBefore) {
      const gap = (opts.minGapDays ?? 6) + daysBetween(nbDay, day.n);
      opts.why?.set(c.id, `${day.wd}, ${gap} days after your last email${inRange.length ? "" : " (first send day after the 6-8 day range)"}`);
    } else if (pool.length > 1) opts.why?.set(c.id, `${day.wd} (picked at random from your next ${pool.length} send days)`);
  }
  return out;
}

/** "Tue 9:06 AM ET", plus your own time when it differs. */
export function sendLabelFor(at: Date, c: Pick<Contact, "region" | "location">, w: SendWindow) {
  const tz = tzOf(c, w);
  const fmt = (zone: string) => at.toLocaleString("en-US", { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  const theirs = fmt(tz);
  const mine = myTz();
  return tz === mine ? theirs : `${theirs} (${at.toLocaleTimeString("en-US", { timeZone: mine, hour: "numeric", minute: "2-digit" })} your time)`;
}

/** The window in words: "9–11 AM their time, weekdays". */
export function windowLabel(w: SendWindow) {
  const h = (x: number) => `${x % 12 || 12}${x < 12 || x === 24 ? " AM" : " PM"}`;
  const range = `${h(w.start).replace(/ (AM|PM)$/, (m) => (h(w.end).endsWith(m.trim()) ? "" : m))}–${h(w.end)}`;
  return `${range} ${w.basis === "recipient" ? "their time" : "your time"}, ${daysLabel(w.days)}`;
}

/** One person's next slot (for labels); the real batch plan comes from `planSends`. */
export function nextSendSlot(c: Pick<Contact, "id" | "region" | "location">, w: SendWindow, now = new Date()) {
  const at = planSends([c], w, { now, jitter: () => 0 }).get(c.id) ?? new Date(now.getTime() + 86_400_000);
  return { at, label: sendLabelFor(at, c, w) };
}

/* ---------------- batch scheduling with overrides ---------------- */

export interface BatchOptions {
  /** keep = each email's current day; date = everyone on this date (today included); auto = the next allowed day in your window. */
  day: { mode: "keep" | "date" | "auto"; date?: string };
  /**
   * keep = each email's current time of day; spread = from `start` to `end`, `gap` minutes apart; exact = everyone at
   * `at` (+gap each); asap = starting 10 minutes from now, `gap` minutes apart (the day is today); suggested = a day and
   * hour per person from what worked before (lib/sendTiming.ts; needs `timing`).
   */
  time: { mode: "keep" | "spread" | "exact" | "asap" | "suggested"; start?: number; end?: number; at?: number };
  basis: "recipient" | "mine";
  /** Minutes between sends in the same zone on the same day (0 = all at once). */
  gap: number;
  /** Spread / ASAP: a random minute inside each gap, never on a round :00 / :05 (round times look scheduled). */
  randomize?: boolean;
  /** Next allowed day: any day of the week, not just your send days (owner, 2026-12-03: "schedule on the same day"). */
  anyDay?: boolean;
}

export interface BatchPlan {
  at: Date;
  /** Their zone (or yours) for display. */
  tz: string;
  /** Something to check (outside your days, too soon after the last email, past the window): shown, never blocking. */
  warn?: string;
  /** A time that had already passed and was moved to the next free minute today. */
  note?: string;
}

/** What `planSends` needs to suggest times (lib/timingRun.ts). `window` may be wider than your send window. */
export interface TimingPlan<C> {
  window: SendWindow;
  prefer: NonNullable<NonNullable<Parameters<typeof planSends<C & Pick<Contact, "id" | "region" | "location">>>[2]>["prefer"]>;
  skip: (c: C, y: number, m: number, d: number) => boolean;
}

/** Sends never leave sooner than this after you press Schedule (Gmail and the extension need a moment). */
export const ASAP_LEAD_MIN = 10;

/** "2026-12-03" for an instant in a zone (your own zone by default). */
export function isoDayIn(at: Date, tz = myTz()) {
  const p = partsIn(at, tz);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Not a multiple of 5 minutes (round times look scheduled). */
const offRound = (t: number) => (new Date(t).getUTCMinutes() % 5 === 0 ? t + MINUTE : t);

const ymdOf = (d: Date, tz: string) => {
  const p = partsIn(d, tz);
  return { y: p.y, m: p.m, d: p.d, wd: WD.indexOf(p.wd), h: p.h, min: p.min };
};

/**
 * New send times for a batch, with you overriding the day and/or time. Unlike `planSends`, a day you pick is never moved:
 * if the spread runs past `end`, the extra sends keep going later that day (and say so) instead of rolling to another day.
 * `current` = each person's queued time, for "keep".
 */
export function planBatch<C extends Pick<Contact, "id" | "region" | "location">>(
  people: C[],
  opts: BatchOptions,
  w: SendWindow,
  current: Map<string, Date>,
  now = new Date(),
  notBefore?: (c: C) => Date | undefined,
  random: () => number = Math.random,
  timing?: TimingPlan<C>,
  taken: Date[] = [],
): Map<string, BatchPlan> {
  const mine = myTz();
  if (opts.time.mode === "suggested" && timing) {
    const why = new Map<string, string>();
    const w1: SendWindow = { ...timing.window, basis: opts.basis };
    const at = planSends(people, w1, { now, notBefore, random, why, taken, prefer: timing.prefer, skip: timing.skip });
    return new Map(people.map((c) => [c.id, { at: at.get(c.id) ?? new Date(now.getTime() + DAY_MS), tz: opts.basis === "recipient" ? recipientTz(c) : mine, note: why.get(c.id) }]));
  }
  const out = new Map<string, BatchPlan>();
  const win: SendWindow = { ...w, basis: opts.basis, days: opts.anyDay ? [0, 1, 2, 3, 4, 5, 6] : w.days };
  const autoPlan = opts.day.mode === "auto" ? planSends(people, win, { now, jitter: () => 0, notBefore }) : new Map<string, Date>();
  const counts = new Map<string, number>();
  const gapMs = Math.max(0, opts.gap) * MINUTE;
  // A random minute inside each gap, off the round ones (randomize), else exactly on the step.
  const wobble = (t: number) => (opts.randomize ? offRound(t + Math.floor(random() * Math.max(1, opts.gap)) * MINUTE) : t);
  // Moved / ASAP times, per zone: never two in the same minute.
  const soonest = now.getTime() + ASAP_LEAD_MIN * MINUTE;
  const nextFree = new Map<string, number>();
  const asapSlot = (tz: string) => {
    const t = Math.max(nextFree.get(tz) ?? 0, Math.ceil(soonest / MINUTE) * MINUTE);
    nextFree.set(tz, t + Math.max(gapMs, MINUTE));
    return wobble(t);
  };
  for (const c of people) {
    const tz = opts.basis === "recipient" ? recipientTz(c) : mine;
    const cur = current.get(c.id);
    let warn: string | undefined;
    let note: string | undefined;
    if (opts.time.mode === "asap") {
      const at = new Date(asapSlot(tz));
      const nb = notBefore?.(c);
      if (nb && dayNum(at, tz) < dayNum(nb, tz)) warn = tooSoonText(at, nb, tz);
      out.set(c.id, { at, tz, warn });
      continue;
    }
    // The day.
    let day: { y: number; m: number; d: number };
    if (opts.day.mode === "date" && opts.day.date) {
      const [y, m, d] = opts.day.date.split("-").map(Number);
      day = { y, m, d };
    } else if (opts.day.mode === "keep" && cur) day = ymdOf(cur, tz);
    else day = ymdOf(autoPlan.get(c.id) ?? planSends([c], win, { now, jitter: () => 0, notBefore }).get(c.id) ?? now, tz);
    // The time.
    const key = `${tz}|${day.y}-${day.m}-${day.d}`;
    const i = counts.get(key) ?? 0;
    counts.set(key, i + 1);
    let minutes: number;
    if (opts.time.mode === "keep" && cur) {
      const t = ymdOf(cur, tz);
      minutes = t.h * 60 + t.min;
    } else if (opts.time.mode === "exact" && opts.time.at !== undefined) {
      minutes = opts.time.at + i * opts.gap;
    } else {
      const start = opts.time.start ?? w.start * 60;
      const end = opts.time.end ?? w.end * 60;
      minutes = start + i * opts.gap;
      if (minutes >= end) warn = `past ${Math.floor(end / 60) % 12 || 12}${end % 60 ? `:${String(end % 60).padStart(2, "0")}` : ""}${end < 720 ? " AM" : " PM"} (too many for the window at this spacing)`;
    }
    let at = zonedDate(day.y, day.m, day.d, Math.floor(minutes / 60), minutes % 60, tz);
    if (opts.time.mode !== "keep" && opts.time.mode !== "exact") at = new Date(wobble(at.getTime()));
    // Already passed: today moves to the next free minute; an earlier day can't be used.
    if (at.getTime() < now.getTime() + 5 * MINUTE) {
      if (dayNum(at, tz) >= dayNum(now, tz)) {
        const was = at.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
        at = new Date(asapSlot(tz));
        note = `${was} had passed: moved to the next free minute`;
        warn = undefined;
      } else warn = "that day has already passed";
    }
    const wd = ymdOf(at, tz).wd;
    if (!warn && opts.day.mode !== "auto" && !w.days.includes(wd)) warn = `${WD[wd]} is outside your usual days (${daysLabel(w.days)})`;
    const nb = notBefore?.(c);
    if (!warn && nb && dayNum(at, tz) < dayNum(nb, tz)) warn = tooSoonText(at, nb, tz);
    out.set(c.id, { at, tz, warn, note });
  }
  return out;
}

function tooSoonText(at: Date, nb: Date, tz: string) {
  const early = Math.max(1, daysBetween(dayNum(at, tz), dayNum(nb, tz)));
  return `too soon: ${early} day${early > 1 ? "s" : ""} before the follow-up spacing allows (due ${nb.toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "numeric", day: "numeric" })})`;
}
