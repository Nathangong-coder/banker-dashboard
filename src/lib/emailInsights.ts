/**
 * Analytics → Replies & opens (owner, 2026-12-27: "separated by section but very similar: time comparison, hook
 * comparison, who you're sending it to, tailored v1 vs template"; "% opened and % replied should look similar").
 *
 * Every comparison has the same shape: a section asks one question, a lens splits the emails into groups (each email in
 * ONE group, so a stacked bar of them adds up), and every group has the same two numbers, opened and replied. Pure; covered
 * by `npm run check:tags`. The help texts live here too, next to the rules they explain.
 */
import type { Settings, Template } from "./types";
import { GROUPS, TOO_NEW_DAYS, aboutYou, tagHelp, tagList, withTag, type EmailRow, type EmailTag, type RowKind } from "./emailTags";
import { twoProportionP, wilson } from "./experiments";
import { DAYS, TIME_BUCKETS, dimensionOf, localTime, segmentOf } from "./segments";
import { openSummary, type TrackedMessage } from "./opens";
import { seniorityOf } from "./peopleSearch";
import { NO_TIE, audienceHelp, audienceOf, tieNote } from "./tieCompare";
import { QUIET_AFTER_DAYS } from "./engagement";

/** Groups with fewer emails than this are shown pale: too few to tell. */
export const MIN_EMAILS = 8;
/** Both sides need this many before a lead is called real. */
export const SURE_EMAILS = 30;

/* ---------------- the two numbers ---------------- */

/** "contactId:step" → did a person open that tracked email (step 0 = first email). Untracked emails aren't in it. */
export function emailOpens(messages: TrackedMessage[], mx: Parameters<typeof openSummary>[1]): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const m of messages) {
    if (!m.contactId || !m.sentAt || (m.kind !== "first" && m.kind !== "follow-up")) continue;
    const key = `${m.contactId}:${m.kind === "first" ? 0 : (m.step ?? 1)}`;
    out.set(key, (out.get(key) ?? false) || openSummary(m, mx).opens > 0);
  }
  return out;
}

export interface Rate {
  /** Emails it is out of, and how many did it. */
  of: number;
  n: number;
  rate: number;
  /** The likely range (95%). */
  lo: number;
  hi: number;
}
const rateOf = (n: number, of: number): Rate => ({ n, of, rate: of ? n / of : 0, ...wilson(n, of) });

export interface Numbers {
  sent: number;
  /** Sent under TOO_NEW_DAYS ago, no answer yet: in neither number. */
  waiting: number;
  /** Replied, then nothing after you wrote back. Part of `replied`. */
  quiet: number;
  replied: Rate;
  /** Only tracked emails; one they answered was opened, whatever the tracking image says. */
  opened: Rate;
  /** Drafts written, not sent yet. */
  upcoming: number;
}
/** Per email: did they open / answer it (undefined = it isn't counted: too new, not sent, or not tracked). */
export function outcomes(opens: Map<string, boolean>) {
  const counts = (r: EmailRow) => r.outcome !== "upcoming" && r.outcome !== "waiting";
  return {
    replied: (r: EmailRow) => (counts(r) ? answered(r) : undefined),
    opened: (r: EmailRow) => (counts(r) && opens.has(`${r.contact.id}:${r.step}`) ? answered(r) || !!opens.get(`${r.contact.id}:${r.step}`) : undefined),
  };
}
const answered = (r: EmailRow) => r.outcome === "engaged" || r.outcome === "quiet";

export function numbersOf(rows: EmailRow[], opens: Map<string, boolean>): Numbers {
  const sent = rows.filter((r) => r.outcome !== "upcoming");
  const old = sent.filter((r) => r.outcome !== "waiting");
  const tracked = old.filter((r) => opens.has(`${r.contact.id}:${r.step}`));
  return {
    sent: sent.length,
    waiting: sent.length - old.length,
    quiet: old.filter((r) => r.outcome === "quiet").length,
    replied: rateOf(old.filter(answered).length, old.length),
    opened: rateOf(tracked.filter((r) => answered(r) || opens.get(`${r.contact.id}:${r.step}`)).length, tracked.length),
    upcoming: rows.length - sent.length,
  };
}

/* ---------------- groups ---------------- */

export interface Key {
  key: string;
  label: string;
  help?: string;
  /** A heading this group sits under (rows with the same one are next to each other). */
  under?: string;
  /** Position when the lens has its own order (times, days, the tag list); else biggest first. */
  order?: number;
}
export interface Group extends Key, Numbers {
  rows: EmailRow[];
  /** What similar people did when nothing was shared (lib/tieCompare.ts), for the ties. */
  expected?: { opened?: number; replied?: number; of: number };
}
export interface Lens {
  id: string;
  label: string;
  /** What is being compared, for the help. */
  help: string;
  of: (r: EmailRow) => Key | undefined;
  /** Its groups have a natural order (hours, days, how long you waited): one hue, light to dark. */
  ordered?: boolean;
  /** Compare each tie with similar people who got no tie, and count who is left to email. */
  ties?: boolean;
  /** Its own sentences instead of "most opens / most replies". */
  notes?: (groups: Group[]) => string[];
}
export interface Section {
  id: string;
  title: string;
  lenses: Lens[];
}

/** The groups of a lens, and how many sent emails it couldn't place. */
export function groupsOf(lens: Lens, rows: EmailRow[], opens: Map<string, boolean>): { groups: Group[]; left: number } {
  const m = new Map<string, { k: Key; rows: EmailRow[] }>();
  let left = 0;
  for (const r of rows) {
    if (r.outcome === "upcoming") continue;
    const k = lens.of(r);
    if (!k) {
      left++;
      continue;
    }
    const g = m.get(k.key) ?? { k, rows: [] };
    g.rows.push(r);
    m.set(k.key, g);
  }
  const groups = [...m.values()].map((g): Group => ({ ...g.k, ...numbersOf(g.rows, opens), rows: g.rows }));
  return { groups: groups.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || b.sent - a.sent || a.label.localeCompare(b.label)), left };
}

const p100 = (r: Rate) => `${Math.round(r.rate * 100)}%`;

/** One plain sentence on what the opens or the replies say, never surer than the numbers are. */
export function takeaway(groups: Group[], what: "opened" | "replied"): string {
  const word = what === "opened" ? "opens" : "replies";
  const big = groups.filter((g) => g[what].of >= MIN_EMAILS).sort((a, b) => b[what].rate - a[what].rate);
  if (big.length < 2) return `Most ${word}: too few ${what === "opened" ? "tracked " : ""}emails to tell. Two groups need ${MIN_EMAILS} each.`;
  const [top, low] = [big[0], big[big.length - 1]];
  const [a, b] = [top[what], low[what]];
  if (a.rate === b.rate) return `Most ${word}: no difference so far.`;
  const sure = a.of >= SURE_EMAILS && b.of >= SURE_EMAILS && twoProportionP(a.n, a.of, b.n, b.of) < 0.05;
  return `Most ${word}: ${top.label}, ${p100(a)} against ${p100(b)} for ${low.label}. ${sure ? "That gap is unlikely to be luck." : "It could still be luck."}`;
}

/* ---------------- the sections ---------------- */

export interface InsightCtx {
  settings: Settings;
  templates: Template[];
  tiers: Map<string, string>;
}

/** A date typed without a time is saved as midnight: its hour says nothing. */
const noTime = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() + d.getMinutes() + d.getSeconds() + d.getMilliseconds() === 0;
};
const LEVEL: Record<string, string> = { intern: "Intern", analyst: "Analyst", associate: "Associate", vp: "VP", senior: "Director and above" };

const TAILORED_TAG = /^tailored/;
export function sections(kind: RowKind, ctx: InsightCtx): Section[] {
  const s = ctx.settings;
  const tags = tagList(s);
  const read = (r: EmailRow) => r.tags.length > 0;
  const pick = (list: EmailTag[], none?: string, tagsOf = (r: EmailRow) => r.tags) => (r: EmailRow): Key | undefined => {
    const i = list.findIndex((t) => tagsOf(r).includes(t.id));
    if (i >= 0) return { key: list[i].id, label: list[i].label, help: tagHelp(list[i].id, s), order: i };
    return none && read(r) ? { key: "none", label: none, order: 99 } : undefined;
  };
  const ids = (...x: string[]) => tags.filter((t) => x.includes(t.id));
  const of = (c: EmailTag["category"]) => tags.filter((t) => t.category === c);
  const dim = (d: "font" | "template") => (r: EmailRow): Key | undefined => dimensionOf(r.contact, d, { settings: s, templates: ctx.templates });
  const seg = (x: "tier" | "team" | "region") => (r: EmailRow): Key => {
    const v = segmentOf(r.contact, x, ctx.tiers);
    return { key: v, label: v };
  };
  const mine = of("yours");
  const tie = (r: EmailRow) => r.first ?? r.tags;

  const level: Lens = {
    id: "level",
    label: "Title",
    ordered: true,
    help: "Their title in your tracker.",
    of: (r) => {
      const l = seniorityOf(r.contact.position ?? "");
      return l ? { key: l, label: LEVEL[l], order: Object.keys(LEVEL).indexOf(l) } : undefined;
    },
  };
  const who: Section = {
    id: "who",
    title: "What you have in common",
    lenses: [
      {
        id: "tie",
        label: "Fellow …",
        help: "Each tie on its own. You can only name a tie someone really has, so comparing them head to head isn't fair: they go to different people. The number after “vs” (the upright line in the other two charts) fixes that. It is how similar people (same kind of bank, title and tailored or not) reacted when no tie was named. Above it = naming the tie helped.",
        of: pick(of("connection").map((t) => (t.id === "tie-none" ? { ...t, label: NO_TIE } : t)), undefined, tie),
        ties: true,
        notes: (g) => [tieNote(g, "opened"), tieNote(g, "replied")],
      },
      {
        id: "audience",
        label: "Same school, other hook",
        help: audienceHelp(s),
        of: (r) => audienceOf(r, tie(r), tags, s),
        notes: audienceNotes,
      },
      {
        id: "connection",
        label: "Broad groups",
        help: "The strongest thing you and they share, as your first email says it. Same uni counts before other uni, then background, then nothing.",
        of: (r) => {
          const i = GROUPS.findIndex((g) => withTag([{ ...r, tags: tie(r) }], `group:${g}`, tags).length);
          return i < 0 ? undefined : { key: `group:${GROUPS[i]}`, label: GROUPS[i], order: i, help: GROUP_HELP[i] };
        },
      },
    ],
  };
  const where: Section = {
    id: "where",
    title: "Their job",
    lenses: [
      { id: "tier", label: "Bank type", help: "Bulge bracket, elite boutique and so on, from your bank list.", of: seg("tier") },
      level,
      { id: "team", label: "Team", help: "The team in your tracker, or read from their title.", of: seg("team") },
      { id: "region", label: "Office", help: "The office in your tracker.", of: seg("region") },
    ],
  };
  const hour: Lens = {
    id: "hour",
    label: "Time of day",
    ordered: true,
    help: "When it landed, on their clock (New York emails in Eastern time). Emails whose time isn't known are left out.",
    of: (r) => {
      if (!r.at || noTime(r.at)) return undefined;
      const h = localTime(r.at, r.contact.region).hour;
      const i = TIME_BUCKETS.findIndex((b) => h >= b.from && h < b.to);
      return { key: TIME_BUCKETS[i].id, label: TIME_BUCKETS[i].label, order: i };
    },
  };
  const day: Lens = {
    id: "day",
    label: "Day of the week",
    ordered: true,
    help: "The day it landed, where they are.",
    of: (r) => {
      if (!r.at) return undefined;
      const d = localTime(r.at, r.contact.region).day;
      return { key: d, label: DAY_LABEL[d] ?? d, order: DAYS.indexOf(d) };
    },
  };

  if (kind === "followup")
    return [
      {
        id: "version",
        title: "Which follow-up",
        lenses: [
          { id: "step", label: "First or second", help: "Whether the first or second follow-up got the answer. A reply counts for the follow-up it came after.", of: (r) => ({ key: `s${r.step}`, label: `Follow-up #${r.step}`, order: r.step }) },
          { id: "wording", label: "Wording", help: "Which follow-up text it was.", of: pick(ids("followup-usual", "followup-new", "followup-other")) },
          { id: "extra", label: "Extra line", help: "A sentence added for that person.", of: pick(ids("chat-mention", "applied-line"), "no extra line") },
          ...(mine.length ? [{ id: "own", label: "Your tags", help: "Tags you named yourself.", of: pick(mine, "none of them") }] : []),
        ],
      },
      {
        id: "when",
        title: "When you send",
        lenses: [
          {
            id: "gap",
            label: "Days waited",
            ordered: true,
            help: "Days between this follow-up and the email before it.",
            of: (r) => {
              if (r.gap === undefined) return undefined;
              const b = GAPS.findIndex((x) => r.gap! <= x.to);
              return { key: `g${b}`, label: GAPS[b].label, order: b };
            },
          },
          hour,
          day,
        ],
      },
      who,
      where,
    ];
  return [
    {
      id: "version",
      title: "Tailored or template",
      lenses: [
        { id: "approach", label: "Version", help: "Whether the email has a line about that one person (tailored) or your standard wording (template), and which version of it.", of: pick(of("approach")) },
        { id: "template", label: "Template used", help: "The template Coverage used. Only known for emails written in Coverage.", of: dim("template") },
        ...(mine.length ? [{ id: "own", label: "Your tags", help: "Tags you named yourself.", of: pick(mine, "none of them") }] : []),
      ],
    },
    {
      id: "hook",
      title: "The hook",
      lenses: [
        {
          id: "about",
          label: "What it's about",
          help: "What the main sentence leans on: their own career, something you two share, both, or neither.",
          of: (r) => {
            if (!read(r)) return undefined;
            const i = (r.tags.some((t) => TAILORED_TAG.test(t)) ? 0 : 2) + (r.tags.includes("tie-none") ? 1 : 0);
            return { key: `h${i}`, order: i, ...HOOK_KIND[i] };
          },
        },
        { id: "you", label: "Line about you", help: "The sentence about your own experience. Each hook you write in Settings → Email → Writing shows up here by its name.", of: pick(tags.filter((t) => aboutYou(s).includes(t.id)), "no line about you") },
        { id: "extra", label: "Extra line", help: "A sentence beyond the usual ones.", of: pick(ids("chat-mention", "journey"), "neither") },
        { id: "ask", label: "The ask", help: "How you asked for the call.", of: pick(of("ask"), "another ask") },
        { id: "opener", label: "Opener", help: "The first sentence.", of: pick(of("opener"), "another opener") },
        { id: "font", label: "Font", help: "The font it was sent in. Known only when Coverage made the email or the font was tagged in the Email lab.", of: dim("font") },
      ],
    },
    who,
    { id: "when", title: "When you send", lenses: [hour, day] },
    where,
  ];
}

const HOOK_KIND = [
  { label: "their career and a tie", help: "“Your path from … to … stood out to me, and seeing how you also went to …”" },
  { label: "their career only", help: "“Your path from … to … stood out to me, and I wanted to reach out to learn more.”" },
  { label: "a tie only", help: "“Seeing how you also went to …”, with nothing about their career." },
  { label: "neither", help: "“I'm interested in learning more about … at …”: it could go to anyone at that bank." },
];

/** Same people, different hook: one line per school where two hooks have enough emails, else why there is nothing to say yet. */
function audienceNotes(groups: Group[]): string[] {
  const out: string[] = [];
  const names = [...new Set(groups.map((g) => g.under ?? ""))];
  for (const u of names) {
    const mine = groups.filter((g) => g.under === u);
    if (mine.filter((g) => g.replied.of >= MIN_EMAILS).length > 1) out.push(`${u}: ${takeaway(mine, "replied").replace(/^Most/, "most")}`);
  }
  if (out.length) return out;
  const one = names.filter((u) => groups.filter((g) => g.under === u).length === 1 && u !== "Other or unknown school");
  return [one.length === names.filter((u) => u !== "Other or unknown school").length ? "Everyone from the same school got the same hook so far, so there is nothing to compare." : `Too few to tell: a school needs two hooks with ${MIN_EMAILS} emails each.`];
}

const DAY_LABEL: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const GAPS = [
  { to: 5, label: "5 days or fewer" },
  { to: 8, label: "6 to 8 days" },
  { to: 14, label: "9 to 14 days" },
  { to: Infinity, label: "15 days or more" },
];
const GROUP_HELP = ["You went to the same school (fellow bruin, Anderson).", "Another school you have something in common with: the same city, system or state.", "A hometown, heritage, sport, volunteering or major you share.", "The email names nothing you share."];

/* ---------------- over time ---------------- */

export interface Week {
  week: string;
  /** Emails sent that week, each in one of these. */
  replied: number;
  opened: number;
  /** Tracked and not opened, or not tracked: no sign of them yet. */
  silent: number;
}
const monday = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The Mondays of the last `weeks` weeks, oldest first; from your first email on if that was later (8 weeks at least). */
function weekKeys(rows: EmailRow[], weeks: number, now: number) {
  const first = Math.min(now, ...rows.filter((r) => r.at && r.outcome !== "upcoming").map((r) => Date.parse(r.at!)));
  weeks = Math.min(weeks, Math.max(8, Math.round((monday(now).getTime() - monday(first).getTime()) / (7 * 86_400_000)) + 1));
  return Array.from({ length: weeks }, (_, i) => {
    const d = monday(now);
    d.setDate(d.getDate() - 7 * (weeks - 1 - i));
    return dayKey(d);
  });
}

/** What has become of one sent email: every email is exactly one of these, tracked or not. */
export type Fate = "replied" | "opened" | "silent";
export const fateOf = (r: EmailRow, opens: Map<string, boolean>): Fate => (answered(r) ? "replied" : opens.get(`${r.contact.id}:${r.step}`) ? "opened" : "silent");
export function fates(rows: EmailRow[], opens: Map<string, boolean>): Record<Fate, number> {
  const out = { replied: 0, opened: 0, silent: 0 };
  for (const r of rows) if (r.outcome !== "upcoming") out[fateOf(r, opens)]++;
  return out;
}

/** The last `weeks` weeks (Monday), oldest first: what became of the emails sent in each. */
export function weeksOf(rows: EmailRow[], opens: Map<string, boolean>, weeks = 12, now = Date.now()): Week[] {
  const by = new Map<string, EmailRow[]>(weekKeys(rows, weeks, now).map((w) => [w, []]));
  for (const r of rows) if (r.at) by.get(dayKey(monday(Date.parse(r.at))))?.push(r);
  return [...by].map(([week, list]) => ({ week, ...fates(list, opens) }));
}

export type Measure = "sent" | "opened" | "replied";
/** Per group, how many emails of each week were sent / opened / answered (an answered email was opened). */
export function weeklyGroups(groups: { key: string; rows: EmailRow[] }[], opens: Map<string, boolean>, what: Measure, weeks = 12, now = Date.now()): { weeks: string[]; values: Map<string, number[]> } {
  const keys = weekKeys(groups.flatMap((g) => g.rows), weeks, now);
  const at = new Map(keys.map((k, i) => [k, i]));
  const values = new Map<string, number[]>();
  for (const g of groups) {
    const v = keys.map(() => 0);
    for (const r of g.rows) {
      const i = r.at && r.outcome !== "upcoming" ? at.get(dayKey(monday(Date.parse(r.at)))) : undefined;
      if (i === undefined) continue;
      const f = fateOf(r, opens);
      if (what === "sent" || f === "replied" || (what === "opened" && f === "opened")) v[i]++;
    }
    values.set(g.key, v);
  }
  return { weeks: keys, values };
}

/* ---------------- help ---------------- */

/** "How to read this page", in the order someone new would ask. */
export const HELP: { id: string; q: string; a: string[] }[] = [
  {
    id: "chart",
    q: "How do I read the charts?",
    a: [
      "Every row is a group of emails, with the share they opened and the share they answered on the right. Press a row to see the emails behind it. The three buttons at the top show the same emails three ways.",
      "What came of them: one bar per group, longer when you sent more. Green is answered, blue is opened with no answer, gray is nothing seen yet (not opened, or not tracked).",
      "Week by week: a column per week, one color per group. Pick whether it counts emails sent, opened or answered.",
      "How sure it is: blue is opened, green is answered. The soft band around each dot is where the real number probably is, and it gets shorter as you send more.",
    ],
  },
  { id: "replied", q: "What counts as replied?", a: ["They wrote back at least once, or you had a call. Out-of-office messages and bounces don't count.", `“Then went quiet” is part of it: they answered, you wrote back, and nothing came for ${QUIET_AFTER_DAYS} days.`, "A reply counts for the first email and for the follow-up it came after."] },
  { id: "opened", q: "What counts as opened?", a: ["A person loaded the hidden image in the email, or answered it. Security scanners don't count.", "Only emails sent while open tracking was on are in this number, so it is usually out of fewer emails than replied.", "The real share is probably higher: Outlook often blocks images, and those opens can't be seen."] },
  { id: "which", q: "Which emails are counted?", a: ["Cold emails to bankers in your tracker: first emails, or follow-ups if you switch to them.", `An email sent less than ${TOO_NEW_DAYS} days ago with no answer waits: it isn't counted for or against you yet.`, "Left out: bounced emails, thank-yous, people you met or were introduced to first, and test contacts with a personal address."] },
  { id: "line", q: "What is “vs” (or the upright line) in “Fellow …”?", a: ["A fair point to compare with. You can only name a tie someone really has, and people with that tie may work at easier or harder banks than everyone else.", "So Coverage looks at the emails where you named nothing you share, learns how each kind of bank, title and tailored or template email did there, and works out what these same people would have done. That is the number after “vs”.", "It is an estimate. With few emails it sits close to your overall rate, and the sentence above says when the gap could still be luck."] },
  { id: "few", q: "Why are some numbers pale?", a: [`They have fewer than ${MIN_EMAILS} emails. One reply more or less would change the percentage a lot, so don't read anything into it yet.`] },
  { id: "luck", q: "What does “it could still be luck” mean?", a: [`With small numbers, one group can be ahead by chance. Coverage only says a gap is unlikely to be luck when both groups have ${SURE_EMAILS} emails and the difference would show up by chance less than 1 time in 20.`] },
  { id: "tags", q: "How does Coverage know what an email says?", a: ["It reads the words of each email, the ones you already sent in Gmail and the drafts here, and matches them to the wordings listed below. Only the result is kept, and nothing changes in Gmail.", "If you change your wording, give it a name under “Name a new wording” and old emails keep their old group."] },
];

