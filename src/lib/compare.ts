/**
 * The Comparison page (owner, 2026-12-27: "how do your response rates compare to others? what might be the reasons why?…
 * same people, same subject but bad cuz diff time, or maybe you just go to different schools"; "fellow X to be like same
 * uni… compare across school alumni, diff hook same person").
 *
 * 1. `compare`: your rate, everyone else's, and the gap split into reasons that add up. A model learned from the OTHER
 *    students' emails (lib/logit.ts) says what each trait is worth; a reason is worth (how much more of it you do) × that.
 *    What the model can't place is "everything else". (The split is a linear Blinder-Oaxaca, scaled to the model's total.)
 * 2. `bySchool`: "fellow bruin" and "fellow wolverine" have different alumni at different banks, so their rates can't be
 *    compared. What naming the school ADDS over a plain email to those same people can.
 * 3. `sameBanker`: two students wrote to one banker and their emails differ in one thing. Who got the answer?
 *
 * Sharing is opt-in (lib/server/pool.ts). `toShared` is the whole of what one email shares: no names, addresses, bank names
 * or text. `report` runs on the server and is all another student's browser ever gets: totals, and never a group under
 * MIN_STUDENTS students. Until enough share, the page shows lib/compareExample.ts. Pure; `npm run check:compare`.
 */
import type { EmailRow } from "./emailTags";
import { seniorityOf } from "./peopleSearch";
import { DAYS, TIME_BUCKETS, localTime, segmentOf } from "./segments";
import { REGIONS, type Contact, type Settings } from "./types";
import { fitLogit, type Fit } from "./logit";
import { SCHOOLS, fellowOf, schoolName, schoolOf } from "./schools";

/** Fewer students than this in a group and it isn't shown: it could be about one person. */
export const MIN_STUDENTS = 5;
/** Students needed before their rates are drawn one by one: with fewer, a column of one could be a classmate. */
export const MIN_CROWD = 20;
/** Emails a student needs before their own rate goes on the chart. */
export const MIN_OWN = 10;

export type Tie = "same" | "other" | "background" | "none";
export interface SharedEmail {
  /** A random id for the student. */
  student: string;
  school: string;
  /** The banker as a scrambled code, only to see that two students wrote to the same person. */
  banker?: string;
  bank: string;
  level: string;
  office: string;
  tie: Tie;
  wording: "tailored" | "template" | "other";
  hour: string;
  day: string;
  replied: boolean;
  /** Undefined = open tracking was off. */
  opened?: boolean;
}
export type What = "replied" | "opened";

/* ---------------- what one email shares ---------------- */

const LEVELS: Record<string, string> = { intern: "Intern", analyst: "Analyst", associate: "Associate", vp: "VP", senior: "Director and above" };
export const UNKNOWN = "Not known";

const OTHER_FIRM = "Other firm";
/** Every value a shared email may have. The server refuses anything else, so nothing someone typed can reach the others. */
export const ALLOWED = {
  school: [...SCHOOLS.map((x) => x.id), "other"],
  bank: ["Bulge bracket", "Elite boutique", "Middle market", "Boutique / other bank", "Private equity", "Venture Capital", "Hedge Fund", "Asset Management", "Quant Trading", OTHER_FIRM],
  level: [...Object.values(LEVELS), UNKNOWN],
  office: REGIONS.map((r) => r.label),
  tie: ["same", "other", "background", "none"],
  wording: ["tailored", "template", "other"],
  hour: [...TIME_BUCKETS.map((b) => b.label), UNKNOWN],
  day: [...DAYS, UNKNOWN],
};

type Yes = Record<What, (r: EmailRow) => boolean | undefined>;
/** Your first emails in the shared form. `yes` = lib/emailInsights.ts#outcomes; one too new to count isn't shared. */
export const toShared = (rows: EmailRow[], yes: Yes, s: Settings, tiers: Map<string, string>, student = "you"): SharedEmail[] => withBanker(rows, yes, s, tiers, student).map((x) => x.email);

/** The same, each with the address it went to: the server turns that into the scrambled code and drops it. */
export function withBanker(rows: EmailRow[], yes: Yes, s: Settings, tiers: Map<string, string>, student = "you"): { to: string; email: SharedEmail }[] {
  const school = schoolOf(s.profile.school || "");
  const connection: [Tie, RegExp][] = [["same", /^tie-(?:school|grad)$/], ["other", /^tie-(?:city|system|state)$/], ["none", /^tie-none$/], ["background", /^tie-/]];
  return rows.flatMap((r): { to: string; email: SharedEmail }[] => {
    const replied = yes.replied(r);
    if (r.kind !== "first" || replied === undefined || !r.tags.length) return [];
    const at = r.at && new Date(r.at).getHours() + new Date(r.at).getMinutes() > 0 ? localTime(r.at, r.contact.region) : undefined;
    const bank = segmentOf(r.contact as Contact, "tier", tiers);
    return [
      { to: r.contact.email.trim().toLowerCase(), email: {
        student,
        school,
        bank: ALLOWED.bank.includes(bank) ? bank : OTHER_FIRM,
        level: LEVELS[seniorityOf(r.contact.position ?? "") ?? ""] ?? UNKNOWN,
        office: segmentOf(r.contact as Contact, "region", tiers),
        tie: connection.find(([, re]) => r.tags.some((t) => re.test(t)))?.[0] ?? "none",
        wording: r.tags.some((t) => /^tailored/.test(t)) ? "tailored" : r.tags.includes("template") ? "template" : "other",
        hour: at ? TIME_BUCKETS.find((b) => at.hour >= b.from && at.hour < b.to)!.label : UNKNOWN,
        day: at ? at.day : UNKNOWN,
        replied,
        ...(yes.opened(r) === undefined ? {} : { opened: yes.opened(r) }),
      } },
    ];
  });
}

/* ---------------- traits ---------------- */

type Dim = "bank" | "level" | "office" | "tie" | "wording" | "hour" | "day" | "school" | "fellow";
/** "fellow" = how far this school's name carries when it's named; "-" when it isn't. */
const valueOf = (e: SharedEmail, d: Dim) => (d === "fellow" ? (e.tie === "same" ? e.school : "-") : e[d]);
const TIE_LABEL: Record<Tie, string> = { same: "Same uni", other: "Other uni", background: "Background", none: "Nothing named" };
const DAY_NAME: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const WORDING: Record<string, string> = { tailored: "Tailored", template: "Template", other: "Other wording" };
const labelOf = (d: Dim, v: string) => (v === UNKNOWN ? v : d === "tie" ? TIE_LABEL[v as Tie] : d === "wording" ? WORDING[v] : d === "day" ? DAY_NAME[v] : d === "school" ? schoolName(v) : d === "fellow" ? (v === "-" ? "Not named" : fellowOf(v)) : v);

interface Factor {
  id: "who" | "tie" | "wording" | "when" | "school";
  title: string;
  /** In a sentence: "… helps you most". */
  noun: string;
  /** Yours to change. */
  yours: boolean;
  dims: { id: Dim; label: string }[];
}
export const FACTORS: Factor[] = [
  { id: "who", title: "Who you email", noun: "who you email", yours: true, dims: [{ id: "bank", label: "Bank type" }, { id: "level", label: "Title" }, { id: "office", label: "Office" }] },
  { id: "tie", title: "What you share with them", noun: "what you share with them", yours: true, dims: [{ id: "tie", label: "Named in the email" }] },
  { id: "wording", title: "Tailored or template", noun: "how often you tailor", yours: true, dims: [{ id: "wording", label: "Wording" }] },
  { id: "when", title: "When you send", noun: "when you send", yours: true, dims: [{ id: "hour", label: "Time, on their clock" }, { id: "day", label: "Day" }] },
  { id: "school", title: "The school you go to", noun: "your school", yours: false, dims: [{ id: "school", label: "School" }, { id: "fellow", label: "Its name in the email" }] },
];
/** Fewer emails than this and a row says so instead of drawing a bar. */
export const FEW = 8;
const traits = (e: SharedEmail, dims: Dim[]) => dims.map((d) => `${d}:${valueOf(e, d)}`);
/** A school is a handful of students, not hundreds of separate emails: it needs far more emails to move. */
const pull = (t: string) => (/^(?:school|fellow):/.test(t) ? 12 : 2);

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const students = (list: SharedEmail[]) => new Set(list.map((e) => e.student)).size;
export interface Share {
  n: number;
  of: number;
  rate: number;
}
const counted = (list: SharedEmail[], what: What) => list.filter((e) => e[what] !== undefined);
const share = (list: SharedEmail[], what: What): Share => {
  const l = counted(list, what);
  const n = l.filter((e) => e[what]).length;
  return { n, of: l.length, rate: l.length ? n / l.length : 0 };
};
/** The likely error of "actual minus expected", student by student (one student's emails go up and down together). */
function errorOf(list: SharedEmail[], what: What, expect: (e: SharedEmail) => number) {
  const by = new Map<string, number>();
  for (const e of list) by.set(e.student, (by.get(e.student) ?? 0) + (e[what] ? 1 : 0) - expect(e));
  const m = mean([...by.values()]);
  const k = by.size;
  return k > 1 ? Math.sqrt(([...by.values()].reduce((a, v) => a + (v - m) ** 2, 0) * k) / (k - 1)) / list.length : Infinity;
}

/* ---------------- 1. you and everyone else ---------------- */

export interface Part {
  dim: string;
  label: string;
  /** Share of your emails / everyone else's that are like this. */
  yours: number;
  theirs: number;
  /** How everyone else's emails like this did; undefined = too few students. */
  rate?: number;
  /** What this one line adds to or takes from your rate. */
  points: number;
}
export interface Reason {
  id: Factor["id"] | "rest";
  title: string;
  yours: boolean;
  /** Share of 1: 0.02 = two points. */
  points: number;
  /** The one line that explains most of it. */
  top?: Part;
  parts: Part[];
}
export interface Comparison {
  you: Share;
  others: Share;
  students: number;
  /** What an average other student would get with your emails. */
  fair: number;
  reasons: Reason[];
  /** The leftover is bigger than chance alone would make it. */
  restSure: boolean;
  /** So is the whole gap. */
  gapSure: boolean;
  /** Enough other students go to your school to say what it does. */
  schoolKnown: boolean;
  /** The one change to how you write or send that others' emails say would add most. */
  tryNext?: { dim: string; label: string; now: number; points: number };
}

export function compare(mine: SharedEmail[], pool: SharedEmail[], what: What): Comparison | undefined {
  const you = counted(mine, what);
  const all = counted(pool, what);
  if (!you.length || students(all) < MIN_STUDENTS) return undefined;
  // A school with too few other students says nothing: its students count as "other schools".
  const bySchool = new Map<string, Set<string>>();
  for (const e of all) bySchool.set(e.school, (bySchool.get(e.school) ?? new Set()).add(e.student));
  const known = (e: SharedEmail) => ((bySchool.get(e.school)?.size ?? 0) < MIN_STUDENTS ? { ...e, school: "other" } : e);
  const [a, b] = [you.map(known), all.map(known)];
  // Only your own school on the other side: then your school can't be a reason.
  const factors = FACTORS.filter((f) => f.id !== "school" || b.some((e) => e.school !== a[0].school));
  const dims = factors.flatMap((f) => f.dims.map((d) => d.id));
  const fit = fitLogit(b.map((e) => ({ yes: !!e[what], traits: traits(e, dims) })), pull);
  const chance = (e: SharedEmail) => fit.chance(traits(e, dims));
  const pa = a.map(chance);
  const [ry, ro] = [share(you, what), share(all, what)];
  const fair = mean(pa);
  // What one unit of weight is worth in points, around these rates.
  const slope = (mean(pa.map((p) => p * (1 - p))) + mean(b.map((e) => chance(e)).map((p) => p * (1 - p)))) / 2;

  const mix = (list: SharedEmail[], d: Dim) => {
    const m = new Map<string, number>();
    for (const e of list) m.set(valueOf(e, d), (m.get(valueOf(e, d)) ?? 0) + 1 / list.length);
    return m;
  };
  let next: Comparison["tryNext"];
  /** Your rate if every email were like this, everything else kept. */
  const ifAll = (d: Dim, v: string) => mean(a.map((e) => chance({ ...e, [d]: v }))) - fair;
  const reasons = factors.map((f): Reason => {
    const parts = f.dims.flatMap((d) => {
      const [x, y] = [mix(a, d.id), mix(b, d.id)];
      const w = (v: string) => fit.weight(`${d.id}:${v}`);
      // Worth compared with what everyone else does on average, so each line makes sense by itself.
      const avg = [...y].reduce((s, [v, n]) => s + n * w(v), 0);
      const list = [...new Set([...y.keys(), ...x.keys()])].map((v) => {
        const like = b.filter((e) => valueOf(e, d.id) === v);
        const many = students(like) >= MIN_STUDENTS;
        if ((d.id === "hour" || d.id === "day" || (d.id === "wording" && v !== "other")) && v !== UNKNOWN && many && like.length >= 100) {
          const points = ifAll(d.id, v);
          if (points >= 0.005 && points > (next?.points ?? 0)) next = { dim: d.id, label: labelOf(d.id, v), now: x.get(v) ?? 0, points };
        }
        return { dim: d.label, label: labelOf(d.id, v), yours: x.get(v) ?? 0, theirs: y.get(v) ?? 0, ...(many ? { rate: share(like, what).rate } : {}), points: slope * (w(v) - avg) * ((x.get(v) ?? 0) - (y.get(v) ?? 0)) };
      });
      // What fewer than MIN_STUDENTS others do is pooled into one line without a result.
      const few = list.filter((p) => p.theirs > 0 && p.rate === undefined);
      if (few.length) {
        const add = (k: "yours" | "theirs" | "points") => few.reduce((s, p) => s + p[k], 0);
        list.splice(0, list.length, ...list.filter((p) => !few.includes(p)), { dim: d.label, label: `Done by fewer than ${MIN_STUDENTS} others`, yours: add("yours"), theirs: add("theirs"), points: add("points") });
      }
      return list.sort((p, q) => q.yours + q.theirs - p.yours - p.theirs);
    });
    return { id: f.id, title: f.title, yours: f.yours, points: parts.reduce((s, p) => s + p.points, 0), parts };
  });
  // The straight-line parts miss the model's own total by a little: spread that by size, so the reasons add up exactly.
  const off = fair - ro.rate - reasons.reduce((s, r) => s + r.points, 0);
  const size = reasons.reduce((s, r) => s + Math.abs(r.points), 0);
  for (const r of reasons) {
    if (size > 0) r.points += (off * Math.abs(r.points)) / size;
    // What you do more of reads better than what you do less of, when it says about as much.
    const same = r.parts.filter((p) => Math.sign(p.points) === Math.sign(r.points)).sort((p, q) => Math.abs(q.points) - Math.abs(p.points));
    r.top = same.find((p) => p.yours > p.theirs && Math.abs(p.points) >= 0.5 * Math.abs(same[0].points)) ?? same[0];
  }
  const rest = ry.rate - ro.rate - reasons.reduce((s, r) => s + r.points, 0);
  const se = Math.sqrt(pa.reduce((s, p) => s + p * (1 - p), 0)) / pa.length;
  return { you: ry, others: ro, students: students(all), fair, reasons: [...reasons, { id: "rest", title: "Everything else", yours: false, points: rest, parts: [] }], restSure: Math.abs(rest) > 1.96 * se, gapSure: Math.abs(ry.rate - ro.rate) > 1.96 * Math.sqrt((ro.rate * (1 - ro.rate)) / ry.of), schoolKnown: a[0].school !== "other", tryNext: next };
}

/** How many students are at each reply rate (in steps of `step`), and how many you are ahead of. */
export function standing(mine: SharedEmail[], pool: SharedEmail[], what: What, step = 0.05): { bins: { from: number; others: number; you: boolean }[]; ahead: number; of: number } | undefined {
  const by = new Map<string, SharedEmail[]>();
  for (const e of counted(pool, what)) by.set(e.student, [...(by.get(e.student) ?? []), e]);
  const rates = [...by.values()].filter((l) => l.length >= MIN_OWN).map((l) => share(l, what).rate);
  const me = share(mine, what);
  if (rates.length < MIN_CROWD || me.of < MIN_OWN) return undefined;
  const at = (r: number) => Math.min(Math.floor(r / step + 1e-9), Math.round(1 / step) - 1);
  const all = [...rates, me.rate].map(at);
  const lo = Math.max(0, Math.min(...all) - 1);
  const bins = Array.from({ length: Math.max(...all) - lo + 2 }, (_, i) => ({ from: (lo + i) * step, others: rates.filter((r) => at(r) === lo + i).length, you: at(me.rate) === lo + i })).filter((b) => b.from < 1 - 1e-9);
  return { bins, ahead: rates.filter((r) => r < me.rate).length, of: rates.length };
}

/* ---------------- 2. "Fellow …", school by school ---------------- */

export interface Lift {
  key: string;
  label: string;
  sub?: string;
  you?: boolean;
  students: number;
  /** Share of these students' emails that could name it. */
  used: number;
  got: Share;
  /** What a plain email to the same people gets. */
  plain: number;
  /** got − plain. */
  adds: number;
  /** The likely error of `adds`. */
  error: number;
  sure: boolean;
}

/** What emails that name nothing do, by who, wording, time and school: the plain line for everyone. */
function plainFit(all: SharedEmail[], what: What): Fit | undefined {
  const none = counted(all, what).filter((e) => e.tie === "none");
  return none.length < 30 ? undefined : fitLogit(none.map((e) => ({ yes: !!e[what], traits: traits(e, PLAIN) })), pull);
}
const PLAIN: Dim[] = ["bank", "level", "office", "wording", "hour", "day", "school"];
function liftOf(list: SharedEmail[], what: What, fit: Fit): Pick<Lift, "got" | "plain" | "adds" | "error" | "sure" | "students"> {
  const l = counted(list, what);
  const chance = (e: SharedEmail) => fit.chance(traits(e, PLAIN));
  const got = share(l, what);
  const plain = mean(l.map(chance));
  const adds = got.rate - plain;
  const error = errorOf(l, what, chance);
  return { got, plain, adds, error, sure: got.of >= 30 && students(l) >= MIN_STUDENTS && Math.abs(adds) > 1.96 * error, students: students(l) };
}

/** Naming your own school, for every school with enough students (yours is always in the list). Biggest gain first. */
export function bySchool(mine: SharedEmail[], pool: SharedEmail[], what: What): Lift[] {
  const all = [...mine, ...pool];
  const fit = plainFit(all, what);
  if (!fit) return [];
  const my = mine[0]?.school;
  const rows = [...new Set(all.map((e) => e.school))].flatMap((id): Lift[] => {
    const theirs = counted(all, what).filter((e) => e.school === id);
    const named = theirs.filter((e) => e.tie === "same");
    if (id === "other" || !named.length || students(theirs) < MIN_STUDENTS) return [];
    return [{ key: id, label: fellowOf(id), sub: schoolName(id), you: id === my, used: named.length / theirs.length, ...liftOf(named, what, fit), students: students(theirs) }];
  });
  return rows.sort((a, b) => b.adds - a.adds);
}

/** What naming a school usually adds, what yours adds, and whether schools really differ or it's only noise. */
export function schoolNote(rows: Lift[]): string {
  if (!rows.length) return "Too few emails name a school to compare.";
  // The middle school, so one far-off school doesn't make all the others look unusual.
  const sorted = rows.map((r) => r.adds).sort((a, b) => a - b);
  const mid = (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
  const own = rows.find((r) => r.you);
  // Strict enough that one school out of ten doesn't stand out by chance.
  const apart = rows.filter((r) => r.got.of >= 30 && Math.abs(r.adds - mid) > Math.max(0.02, 2.8 * r.error));
  const first = `Naming the school usually adds ${pts(mid).replace("+", "")}${own ? `, ${pts(own.adds).replace("+", "")} for ${own.label}` : ""}.`;
  if (!apart.length) return `${first} The gaps between schools are small enough to be luck.`;
  return `${first} ${apart.map((r) => `${r.sub} (${pts(r.adds)})`).join(" and ")} really ${apart.length === 1 ? "stands" : "stand"} apart; the other gaps could be luck.`;
}

/** Every kind of tie: yours against everyone else's. */
export function byTie(mine: SharedEmail[], pool: SharedEmail[], what: What): { tie: Tie; label: string; you?: Lift; others?: Lift }[] {
  const fit = plainFit([...mine, ...pool], what);
  if (!fit) return [];
  const one = (list: SharedEmail[], tie: Tie, who: string, min: number): Lift | undefined => {
    const l = counted(list, what);
    const named = l.filter((e) => e.tie === tie);
    return named.length && students(named) >= min ? { key: `${tie}:${who}`, label: who, used: named.length / l.length, ...liftOf(named, what, fit) } : undefined;
  };
  return (["same", "other", "background"] as const).map((tie) => ({ tie, label: TIE_LABEL[tie], you: one(mine, tie, "You", 1), others: one(pool, tie, "Everyone else", MIN_STUDENTS) })).filter((x) => x.you || x.others);
}

/* ---------------- 3. the same banker, two emails ---------------- */

export interface Duel {
  id: string;
  title: string;
  a: string;
  b: string;
  /** "… wins". */
  wins: [string, string];
  /** Bankers who got one of each. */
  pairs: number;
  onlyA: number;
  onlyB: number;
  both: number;
  neither: number;
  /** Students behind the smaller side. */
  students: number;
  /** Chance the difference is luck. */
  p: number;
}
const MORNING = new Set(TIME_BUCKETS.filter((t) => t.to <= 12).map((t) => t.label));
const same = (x: SharedEmail, y: SharedEmail, ...d: Dim[]) => d.every((k) => valueOf(x, k) === valueOf(y, k));

/** Two-sided sign test on the bankers who answered only one of the two. */
function luck(a: number, b: number) {
  const n = a + b;
  let c = 1;
  let tail = 0;
  for (let i = 0; i <= Math.min(a, b); i++) {
    tail += c;
    c = (c * (n - i)) / (i + 1);
  }
  return n ? Math.min(1, (2 * tail) / 2 ** n) : 1;
}

export function sameBanker(mine: SharedEmail[], pool: SharedEmail[], what: What): Duel[] {
  const all = counted([...mine, ...pool], what);
  const by = new Map<string, SharedEmail[]>();
  for (const e of all) if (e.banker) by.set(e.banker, [...(by.get(e.banker) ?? []), e]);
  const my = mine[0]?.school;
  const tests: { id: string; title: string; a: string; b: string; wins: [string, string]; is: (a: SharedEmail, b: SharedEmail) => boolean }[] = [
    { id: "tie", title: "One went to their school, one didn't", a: "Named their school", b: "Named nothing", wins: ["Naming the school", "Naming nothing"], is: (a, b) => a.tie === "same" && b.tie === "none" && same(a, b, "wording") },
    { id: "wording", title: "Same tie, different wording", a: "Tailored", b: "Template", wins: ["Tailoring", "The template"], is: (a, b) => a.wording === "tailored" && b.wording === "template" && a.tie === b.tie },
    { id: "hour", title: "Same tie and wording, different time", a: "Before noon", b: "After noon", wins: ["Before noon", "After noon"], is: (a, b) => a.hour !== UNKNOWN && b.hour !== UNKNOWN && MORNING.has(a.hour) && !MORNING.has(b.hour) && a.tie === b.tie && same(a, b, "wording") },
    { id: "school", title: "Same email, different school", a: my ? schoolName(my) : "Your school", b: "Another school", wins: [my ? schoolName(my) : "Your school", "The other school"], is: (a, b) => !!my && a.school === my && b.school !== my && a.tie === "none" && b.tie === "none" && same(a, b, "wording") },
  ];
  return tests.map((t) => {
    const d = { onlyA: 0, onlyB: 0, both: 0, neither: 0 };
    let pairs = 0;
    const [sa, sb] = [new Set<string>(), new Set<string>()];
    for (const list of by.values()) {
      // One pair per banker, so a popular one doesn't count ten times.
      const hit = list.flatMap((a) => list.filter((b) => a.student !== b.student && t.is(a, b)).map((b) => [a, b] as const))[0];
      if (!hit) continue;
      pairs++;
      sa.add(hit[0].student);
      sb.add(hit[1].student);
      const [a, b] = [!!hit[0][what], !!hit[1][what]];
      d[a && b ? "both" : a ? "onlyA" : b ? "onlyB" : "neither"]++;
    }
    return { id: t.id, title: t.title, a: t.a, b: t.b, wins: t.wins, pairs, ...d, students: Math.min(sa.size, sb.size), p: luck(d.onlyA, d.onlyB) };
  });
}

/* ---------------- everything the page needs ---------------- */

export type Against = "all" | "school" | "others";
export interface Report {
  /** Other students in it. */
  students: number;
  gap: Record<Against, Record<What, { c: Comparison; s?: ReturnType<typeof standing> } | undefined>>;
  schools: Record<What, Lift[]>;
  ties: Record<What, ReturnType<typeof byTie>>;
  duels: Record<What, Duel[]>;
}
/** Bankers needed before a pair of emails is compared. */
const MIN_PAIRS = 10;

/** The students at schools not shown must number none or MIN_STUDENTS too: else the shown ones subtract to them. Drops the smallest. */
function safeSchools(rows: Lift[], pool: SharedEmail[]): Lift[] {
  for (const out = [...rows]; ; ) {
    const left = students(pool.filter((e) => !out.some((r) => r.key === e.school)));
    if (!out.length || !left || left >= MIN_STUDENTS) return out;
    const small = out.reduce((a, b) => (b.students! < a.students! ? b : a));
    out.splice(out.indexOf(small), 1);
  }
}

/** Whole percents only: exact counts could be subtracted from each other until one small group is left. */
const whole = (v: number) => Math.round(v * 100) / 100;
const coarse = (p: Part): Part => ({ ...p, theirs: whole(p.theirs), ...(p.rate === undefined ? {} : { rate: whole(p.rate) }) });

/** All of it, from your emails and the others'. Undefined with nothing of yours, or fewer than MIN_STUDENTS others. */
export function report(mine: SharedEmail[], pool: SharedEmail[]): Report | undefined {
  if (!mine.length || students(pool) < MIN_STUDENTS) return undefined;
  const both = <T>(f: (w: What) => T): Record<What, T> => ({ replied: f("replied"), opened: f("opened") });
  const my = mine[0].school;
  // "Everyone" is shown, so splitting by school needs MIN_STUDENTS on BOTH sides: with one classmate, everyone minus
  // the other schools would give that person's numbers away.
  const split = (on: (e: SharedEmail) => boolean) => my !== "other" && [true, false].every((x) => students(pool.filter((e) => on(e) === x)) >= MIN_STUDENTS);
  const byMine = split((e) => e.school === my);
  const hidden = { replied: undefined, opened: undefined };
  const gap = (some: SharedEmail[]) => both((w) => {
    const c = compare(mine, some, w);
    if (!c) return undefined;
    const reasons = c.reasons.map((r) => {
      const parts = r.parts.map(coarse);
      return { ...r, parts, top: r.top && parts[r.parts.indexOf(r.top)] };
    });
    return { c: { ...c, others: { n: 0, of: 0, rate: whole(c.others.rate) }, reasons }, s: standing(mine, some, w) };
  });
  return {
    students: students(pool),
    gap: { all: gap(pool), school: byMine ? gap(pool.filter((e) => e.school === my)) : hidden, others: byMine ? gap(pool.filter((e) => e.school !== my)) : hidden },
    schools: both((w) => safeSchools(bySchool(mine, pool, w), pool)),
    ties: both((w) => byTie(mine, pool, w)),
    duels: both((w) => sameBanker(mine, pool, w).filter((d) => d.pairs >= MIN_PAIRS && d.students >= MIN_STUDENTS)),
  };
}

/* ---------------- words ---------------- */

export const pts = (v: number) => {
  const n = Math.round(Math.abs(v) * 100);
  return n ? `${v > 0 ? "+" : "−"}${n} ${n === 1 ? "point" : "points"}` : "no change";
};
const p100 = (v: number) => `${Math.round(v * 100)}%`;
const verb = (w: What) => (w === "replied" ? "replies" : "opens");

/** One sentence per reason, from the line that explains most of it. */
export function saysWhy(r: Reason, c: Comparison, what: What): string {
  if (r.id === "rest") return c.restSure ? "Not explained by anything above: your profile, your resume, or how you write." : "Not explained by anything above, and small enough to be luck.";
  if (r.id === "school" && !c.schoolKnown) return `Fewer than ${MIN_STUDENTS} other students from your school share their numbers, so it can't be told apart yet.`;
  if (Math.abs(r.points) < 0.005 || !r.top) return "About the same as everyone else.";
  if (r.id === "school") return `Other students at your school get ${r.points > 0 ? "more" : "fewer"} ${verb(what)} than the rest with the same kind of email to the same kind of people.`;
  const t = r.top;
  const how = t.rate === undefined ? "" : ` (${p100(t.rate)} ${what === "replied" ? "answered" : "opened"})`;
  return `${t.label}: ${p100(t.yours)} of your emails, ${p100(t.theirs)} of theirs${how}.`;
}

export function headline(c: Comparison, what: What): string {
  const gap = Math.round(c.you.rate * 100) - Math.round(c.others.rate * 100);
  const known = c.reasons.filter((r) => r.id !== "rest" && Math.abs(r.points) >= 0.005);
  const noun = (r: Reason) => FACTORS.find((f) => f.id === r.id)!.noun;
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  const up = [...known].sort((a, b) => b.points - a.points)[0];
  const down = [...known].sort((a, b) => a.points - b.points)[0];
  const helps = up?.points > 0 ? `${cap(noun(up))} helps you most (${pts(up.points)})` : "";
  const hurts = down?.points < 0 ? `${noun(down)} costs you most (${pts(down.points)})` : "";
  const why = helps && hurts ? ` ${helps}, and ${hurts}.` : helps ? ` ${helps}.` : hurts ? ` ${cap(hurts)}.` : "";
  return `${gap === 0 ? `You get about as many ${verb(what)} as everyone else.` : `You get ${gap > 0 ? "more" : "fewer"} ${verb(what)} than everyone else: ${p100(c.you.rate)} against ${p100(c.others.rate)}.`}${why}${gap !== 0 && !c.gapSure ? ` With ${c.you.of} emails, the gap itself could still be luck.` : ""}`;
}

export const HOUR_ORDER = TIME_BUCKETS.map((t) => t.label);
export const DAY_ORDER = DAYS.map((d) => DAY_NAME[d]);
