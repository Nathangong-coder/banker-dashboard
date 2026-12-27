/**
 * Does "Fellow Bruin" beat "Fellow UC student"? (owner, 2026-12-27: "these hooks aren't one-for-one since you can only do
 * it for what they have"). Ties go to different people, so their raw rates can't be compared. Two fair comparisons instead:
 *
 * 1. Each tie against what the SAME KIND of people did when nothing was shared (`expectedOf`): a small logistic model with
 *    shrinkage, learned only from the emails that named no tie, on bank type, title, tailored or not, and which follow-up.
 *    Few emails = it stays near the plain average; a kind of bank never seen adds nothing.
 * 2. The same school, different hook (`audienceOf`): UCLA alumni who got "fellow bruin" against UCLA alumni who didn't.
 *
 * Plus who has each tie and isn't emailed yet (`waitingByTie`). Pure; covered by `npm run check:tags`.
 */
import type { Contact, Settings } from "./types";
import type { EmailRow, EmailTag } from "./emailTags";
import type { Group, Key } from "./emailInsights";
import { affinityOf, rulesOf, seniorSkipReason, type Affinity, type OutreachRules, type SchoolGroup } from "./outreach";
import { seniorityOf } from "./peopleSearch";
import { wasSent } from "./experiments";
import { fitLogit } from "./logit";

export const NO_TIE = "no tie named";
/** Emails with nothing shared needed before a line is drawn. */
export const BASE_EMAILS = 8;
const SURE = 30;

/* ---------------- 1. what similar people did ---------------- */

type Yes = (r: EmailRow) => boolean | undefined;
const kindsOf = (r: EmailRow, tiers: (c: Contact) => string): string[] => {
  const tags = r.first ?? r.tags;
  return [`bank:${tiers(r.contact)}`, `level:${seniorityOf(r.contact.position ?? "") ?? "?"}`, `tailored:${tags.some((t) => /^tailored/.test(t))}`, `step:${r.step}`];
};

/** How strongly a kind of person is pulled to the average: about this many emails' worth of doubt. */
const PULL = 2;

/** Learned from emails that named no tie; gives the chance for anyone. Undefined with fewer than BASE_EMAILS. */
export function learnPlain(rows: EmailRow[], yes: Yes, tiers: (c: Contact) => string): { of: number; chance: (r: EmailRow) => number } | undefined {
  const list = rows.flatMap((r) => {
    const y = (r.first ?? r.tags).includes("tie-none") ? yes(r) : undefined;
    return y === undefined ? [] : [{ yes: y, traits: kindsOf(r, tiers) }];
  });
  if (list.length < BASE_EMAILS) return undefined;
  const fit = fitLogit(list, () => PULL);
  return { of: fit.of, chance: (r) => fit.chance(kindsOf(r, tiers)) };
}

/** Adds the line to each tie: what these same people would have done with nothing shared. */
export function withExpected(groups: Group[], rows: EmailRow[], yes: { opened: Yes; replied: Yes }, tiers: (c: Contact) => string): Group[] {
  const models = { opened: learnPlain(rows, yes.opened, tiers), replied: learnPlain(rows, yes.replied, tiers) };
  const mean = (g: Group, what: "opened" | "replied") => {
    const m = models[what];
    const mine = m ? g.rows.filter((r) => yes[what](r) !== undefined) : [];
    return m && mine.length ? mine.reduce((a, r) => a + m.chance(r), 0) / mine.length : undefined;
  };
  return groups.map((g) => (g.key === "tie-none" ? g : { ...g, expected: { opened: mean(g, "opened"), replied: mean(g, "replied"), of: Math.min(models.opened?.of ?? 0, models.replied?.of ?? 0) || (models.replied?.of ?? 0) } }));
}

const p100 = (v: number) => `${Math.round(v * 100)}%`;
/** One sentence: which tie beats a plain email by most, never surer than the numbers. */
export function tieNote(groups: Group[], what: "opened" | "replied"): string {
  const word = what === "opened" ? "Opens" : "Replies";
  const ties = groups.filter((g) => g.key !== "tie-none");
  if (!ties.length) return `${word}: no email here names something you share.`;
  const lined = ties.flatMap((g) => (g.expected?.[what] === undefined ? [] : [{ g, e: g.expected[what]!, d: g[what].rate - g.expected[what]! }]));
  if (!lined.length) return `${word}: nothing to compare with yet. It needs ${BASE_EMAILS} emails with no tie named.`;
  const big = lined.filter((x) => x.g[what].of >= 8).sort((a, b) => b.d - a.d);
  if (!big.length) return `${word}: too few emails per tie to tell.`;
  const { g, e, d } = big[0];
  const r = g[what];
  const n0 = g.expected!.of;
  const se = Math.sqrt((r.rate * (1 - r.rate)) / r.of + (e * (1 - e)) / Math.max(1, n0));
  const sure = r.of >= SURE && n0 >= SURE && Math.abs(d) > 1.96 * se;
  const luck = sure ? "That is unlikely to be luck." : "It could still be luck.";
  if (Math.round(d * 100) <= 0) return `${word}: naming a tie hasn't helped so far. The closest is ${g.label}: ${p100(r.rate)}, against ${p100(e)} for similar people with no tie named.`;
  return `${word}: ${g.label} helped most: ${p100(r.rate)}, against ${p100(e)} for similar people with no tie named. ${luck}`;
}

/* ---------------- 2. the same school, another hook ---------------- */

const SCHOOLS: SchoolGroup[] = ["grad", "school", "city", "system", "state"];
const schoolLabel = (g: SchoolGroup, r: OutreachRules, s: Settings) => (g === "school" ? `${s.profile.school || "Your school"} alumni` : g === "grad" ? `${r.grad.name || "Grad school"} alumni` : `Other ${r[g].label} schools`);
export function audienceHelp(s: Settings): string {
  const r = rulesOf(s);
  const wider = r.system.label.trim() || r.state.label.trim() || r.city.label.trim();
  return `The fairest test there is: people from the same school, split by the hook they got. Someone from ${s.profile.school || "your school"} could get “fellow ${s.profile.schoolNickname || "alum"}”${wider ? `, “fellow ${wider} student”` : ""} or a plain email, and here those sit side by side. Schools come from your tracker, their LinkedIn, or the email itself.`;
}

/** Which school they went to (closest to yours), and the hook they got. */
export function audienceOf(r: EmailRow, tie: string[], tags: EmailTag[], s: Settings): Key | undefined {
  if (!tie.length) return undefined;
  const rules = rulesOf(s);
  const known = affinityOf(r.contact, rules).school;
  // An email that says "fellow Bruin" knows more than an empty School cell.
  const g = SCHOOLS.find((x) => x === known || tie.includes(`tie-${x}`));
  const list = tags.filter((t) => t.category === "connection");
  const i = list.findIndex((t) => tie.includes(t.id));
  if (i < 0) return undefined;
  const a = g ? SCHOOLS.indexOf(g) : SCHOOLS.length;
  return { key: `${g ?? "none"}>${list[i].id}`, label: list[i].id === "tie-none" ? NO_TIE : list[i].label, under: g ? schoolLabel(g, rules, s) : "Other or unknown school", order: a * 100 + i };
}

/* ---------------- 3. who is left ---------------- */

const TIE_OF: Record<Affinity, string> = { volunteer: "tie-volunteer", sports: "tie-sport", hometown: "tie-hometown", heritage: "tie-heritage", grad: "tie-grad", school: "tie-school", city: "tie-city", system: "tie-system", state: "tie-state", standard: "tie-none" };

/** People in the tracker with each tie you haven't emailed yet (not the ones held back for their title). */
export function waitingByTie(contacts: Contact[], s: Settings): Map<string, Contact[]> {
  const rules = rulesOf(s);
  const out = new Map<string, Contact[]>();
  for (const c of contacts) {
    if (wasSent(c) || (c.status !== "new" && c.status !== "drafted") || c.outcome || c.metAt?.length || c.referredBy || seniorSkipReason(c, rules)) continue;
    const id = TIE_OF[affinityOf(c, rules).kind];
    out.set(id, [...(out.get(id) ?? []), c]);
  }
  return out;
}
