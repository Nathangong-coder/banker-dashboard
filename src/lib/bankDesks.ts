import { gotReply, liveKind, wasEmailed, type LiveKind } from "./bankWork";
import { locationMatches, teamMatches } from "./desks";
import { teamOf } from "./locationTeam";
import { emailUsable } from "./outreach";
import { dayLabel as shortDay, lastEmailOf, pendingSend, sendLabel, type NextAction } from "./followups";
import type { Contact } from "./types";

/**
 * A bank's desks (office × team) and how each one is going, counted the same way on the Process board, the bank
 * page's dashboard and `check:flow` (owner, 2026-12-04: "I can't clearly see how many people are outstanding at a
 * bank… Total # emailed, Y/2X outstanding (X teams I target there), and the numbers should change if I narrow to
 * only SF / only Tech"). Pure.
 *
 * - emailed: everyone you've emailed on that desk, ever (replied, moved on, all of them).
 * - outstanding: emailed (or queued), no reply yet, not moved on = `liveKind` "awaiting". The cap per desk is
 *   `followUp.livePerBank` (2), so a bank with X desks shows Y / 2X.
 * - live: you're talking (a chat booked or had, a reply in the last week, a referral). A live person fills the desk.
 */
export interface Desk {
  office: string;
  team: string;
}
export const deskId = (d: Desk) => `${d.office}|${d.team}`;
export const deskLabel = (d: Desk) => `${d.office === "Texas" ? "TX" : d.office} ${d.team}`;

/** Narrow every bank to some offices / teams at once (empty list = all). */
export interface DeskFocus {
  offices?: string[];
  teams?: string[];
}
export const focusOn = (f?: DeskFocus) => !!(f?.offices?.length || f?.teams?.length);

const inFocus = (d: Desk, f?: DeskFocus) =>
  (!f?.offices?.length || f.offices.includes(d.office)) && (!f?.teams?.length || f.teams.some((t) => t === d.team || teamMatches(t, d.team)));

/**
 * The desks you target at a bank: the plan's / your usual desks there (`base`, from bankWork#officesFor), narrowed by
 * your pick for this bank (`coverage.deskPick`, desk ids; may add a desk the plan doesn't have) and then the page's
 * focus. A pick that no longer matches anything falls back to the base. A top-10 bank with teams (recruiting taste)
 * uses those teams × your offices as its base.
 */
export function targetDesks(base: Desk[], pick?: string[], focus?: DeskFocus, taste?: { teams: string[]; offices: string[] }): Desk[] {
  let list = base;
  // One of your top 10 with teams picked (owner, 2026-12-13): those teams in your offices (else the usual offices).
  if (taste?.teams.length) {
    const offices = taste.offices.length ? taste.offices : [...new Set(base.map((d) => d.office))];
    if (offices.length) list = offices.flatMap((office) => taste.teams.map((team) => ({ office, team })));
  }
  if (pick?.length) {
    const picked = pick.map((id) => {
      const [office, team] = id.split("|");
      return { office, team: team ?? "" };
    }).filter((d) => d.office);
    if (picked.length) list = picked;
  }
  return list.filter((d) => inFocus(d, focus));
}

/** Desks you could pick at a bank: the base ones, plus any office where you have people (under their usual team). */
export function deskChoices(base: Desk[], contacts: Contact[], offices: string[]): Desk[] {
  const out = [...base];
  const has = (d: Desk) => out.some((x) => deskId(x) === deskId(d));
  for (const office of offices) {
    const here = contacts.filter((c) => locationMatches(office, c));
    if (!here.length || out.some((d) => d.office === office)) continue;
    const teams = here.map((c) => teamOf(c)).filter(Boolean);
    const team = teams.sort((a, b) => teams.filter((t) => t === b).length - teams.filter((t) => t === a).length)[0] ?? "Generalist";
    const d = { office, team };
    if (!has(d)) out.push(d);
  }
  return out;
}

/**
 * Who belongs to a desk: people at that office. When you target two teams at one office, a person goes to the desk
 * whose team matches theirs (no team = the first desk there).
 */
export function onThisDesk(c: Contact, d: Desk, desks: Desk[]): boolean {
  if (!locationMatches(d.office, c)) return false;
  const same = desks.filter((x) => x.office === d.office);
  if (same.length <= 1) return true;
  const t = teamOf(c);
  const hit = same.find((x) => !!t && (x.team === t || teamMatches(x.team, t)));
  return hit ? deskId(hit) === deskId(d) : deskId(same[0]) === deskId(d);
}

/** A thing to do for one person on a desk: warm (reply / thank-you / check in) or a cold follow-up that's due. */
export type DeskTodoKind = "reply" | "thank" | "check_in" | "follow_up";
export interface DeskTodo {
  c: Contact;
  kind: DeskTodoKind;
  /** "Reply owed", "Follow-up #2 · 24 days late". */
  what: string;
  /** A follow-up not due yet: ready to draft (day 5) or due tomorrow (day 6) (followups.ts#stageDays). */
  soon?: "draft" | "warn";
}
/** The warm item for a person, if any (the hook passes reminders.ts#relationshipItem mapped to these kinds). */
export type WarmOf = (c: Contact) => { kind: Exclude<DeskTodoKind, "follow_up">; what: string } | null;
const TODO_ORDER: DeskTodoKind[] = ["reply", "thank", "follow_up", "check_in"];

export interface DeskStats {
  desk: Desk;
  /** Everything to do here, most pressing first: replies, thank-yous, follow-ups due, check-ins. */
  todo: DeskTodo[];
  emailed: Contact[];
  outstanding: Contact[];
  live: Contact[];
  /** Found, email checked, never emailed, no draft: ready for Draft & schedule. */
  ready: Contact[];
  /** Found but no checked email yet. */
  noEmail: Contact[];
  /** A first email drafted, not sent and not on its way (followups.ts#pendingSend). */
  drafted: Contact[];
  /** An email on its way (Coverage's queue, "To schedule in Gmail", Gmail's Scheduled folder), soonest first. */
  scheduled: Contact[];
  /** A follow-up due now (late ones included). */
  due: Contact[];
  /** Everyone on this desk you haven't passed on (the sections below list each of them once: deskSections). */
  people: Contact[];
  /** Moved on / bounced / left / said no: not shown, only counted. */
  passedOn: Contact[];
  /** Found with a checked email but VP+ with no tie (your rule): not offered for Draft & schedule. */
  held: Contact[];
  cap: number;
  /** Open slots: cap − outstanding, 0 once someone is live there. */
  open: number;
}

const LIVE: LiveKind[] = ["live", "referral"];

export function deskStats(contacts: Contact[], d: Desk, desks: Desk[], cap: number, actionOf: (c: Contact) => NextAction, now = Date.now(), warmOf?: WarmOf, held?: (c: Contact) => boolean): DeskStats {
  return statsOf(contacts.filter((c) => onThisDesk(c, d, desks)), d, cap, actionOf, now, warmOf, held);
}

function statsOf(here: Contact[], d: Desk, cap: number, actionOf: (c: Contact) => NextAction, now: number, warmOf?: WarmOf, held?: (c: Contact) => boolean): DeskStats {
  const kind = new Map(here.map((c) => [c.id, liveKind(c, now)]));
  const live = here.filter((c) => LIVE.includes(kind.get(c.id)!));
  const outstanding = here.filter((c) => kind.get(c.id) === "awaiting");
  const fresh = here.filter((c) => c.status === "new" && !wasEmailed(c) && !c.draft && !c.deletedDraft && !kind.get(c.id));
  const due = here.filter((c) => {
    const a = actionOf(c);
    return a.kind === "follow_up" && a.isDue && !a.unknownDate;
  });
  // A warm item wins over a cold follow-up for the same person (same order as bankWork's "What to do here").
  // Follow-ups show from day 5 (ready to draft) and day 6 (due tomorrow), after the ones due.
  const todo: DeskTodo[] = [];
  for (const c of here) {
    if (c.status === "ignored") continue;
    const w = warmOf?.(c);
    if (w) todo.push({ c, ...w });
    else if (due.includes(c)) {
      const a = actionOf(c);
      todo.push({ c, kind: "follow_up", what: `${a.label}${a.lateDays ? ` · ${a.lateDays} day${a.lateDays === 1 ? "" : "s"} late` : " · due"}` });
    } else {
      const a = actionOf(c);
      if (a.kind === "follow_up" && a.stage && a.due && !a.unknownDate)
        todo.push({ c, kind: "follow_up", soon: a.stage, what: `${a.label} · ${a.stage === "warn" ? "due tomorrow" : `ready to draft, due ${shortDay(a.due)}`}` });
    }
  }
  const soonRank = (t: DeskTodo) => (t.soon === "draft" ? 2 : t.soon === "warn" ? 1 : 0);
  todo.sort((a, b) => TODO_ORDER.indexOf(a.kind) - TODO_ORDER.indexOf(b.kind) || soonRank(a) - soonRank(b));
  return {
    desk: d,
    todo,
    emailed: here.filter(wasEmailed),
    outstanding,
    live,
    ready: fresh.filter((c) => !!c.email && emailUsable(c) && !held?.(c)),
    held: fresh.filter((c) => !!c.email && emailUsable(c) && !!held?.(c)),
    people: here.filter((c) => c.status !== "ignored"),
    passedOn: here.filter((c) => c.status === "ignored"),
    noEmail: fresh.filter((c) => !c.email || !emailUsable(c)),
    // Scheduled from anywhere (the person page, Outreach, Cold outreach) = not offered again here (owner, 2026-12-04).
    drafted: here.filter((c) => c.status === "drafted" && !!c.draft && !c.sentAt && !pendingSend(c, now)),
    scheduled: here
      .filter((c) => c.status !== "ignored" && !!pendingSend(c, now))
      .sort((a, b) => pendingSend(a, now)!.at.localeCompare(pendingSend(b, now)!.at)),
    due,
    cap,
    open: live.length ? 0 : Math.max(0, cap - outstanding.length),
  };
}

export interface BankTally {
  desks: DeskStats[];
  /** People at the bank on none of these desks (no office yet, or an office / team you don't target), not passed on. */
  unplaced: DeskStats;
  emailed: number;
  outstanding: number;
  /** cap × desks: the bottom of "Y / 2X". */
  capacity: number;
  live: number;
  open: number;
  due: number;
  /** Every desk's to-dos due now (DeskStats.todo without the early follow-ups). */
  todo: number;
  /** Follow-ups you can draft ahead (day 5 / 6: DeskTodo.soon). */
  soon: number;
}

export function bankTally(contacts: Contact[], desks: Desk[], cap: number, actionOf: (c: Contact) => NextAction, now = Date.now(), warmOf?: WarmOf, held?: (c: Contact) => boolean): BankTally {
  const stats = desks.map((d) => deskStats(contacts, d, desks, cap, actionOf, now, warmOf, held));
  const off = contacts.filter((c) => !desks.some((d) => onThisDesk(c, d, desks)));
  const unplaced = statsOf(off, { office: "", team: "" }, cap, actionOf, now, warmOf, held);
  // Desk numbers (Y / 2X) count the desks only; to-dos also count people on no desk (they still need doing).
  const sum = (f: (s: DeskStats) => number) => stats.reduce((n, s) => n + f(s), 0);
  const all = (f: (s: DeskStats) => number) => sum(f) + f(unplaced);
  return {
    desks: stats,
    unplaced,
    emailed: sum((s) => s.emailed.length),
    outstanding: sum((s) => s.outstanding.length),
    capacity: cap * desks.length,
    live: sum((s) => s.live.length),
    open: sum((s) => s.open),
    due: all((s) => s.due.length),
    todo: all((s) => s.todo.filter((t) => !t.soon).length),
    soon: all((s) => s.todo.filter((t) => t.soon).length),
  };
}

/* ---- One desk as sections: everyone on it, each person once (owner, 2026-12-15: "only 4 out of the 20 are shown") ---- */

export type DeskSectionId = "todo" | "talking" | "scheduled" | "drafted" | "waiting" | "replied" | "ready" | "held" | "noEmail" | "other";
export interface DeskSection {
  id: DeskSectionId;
  title: string;
  people: { c: Contact; note: string; todo?: DeskTodo }[];
}
export const DESK_SECTION_TITLE: Record<DeskSectionId, string> = {
  todo: "To do",
  talking: "Talking",
  scheduled: "Scheduled",
  drafted: "Drafted, not scheduled",
  waiting: "Waiting on a reply",
  replied: "Replied earlier",
  ready: "Ready to email",
  held: "Too senior to email first",
  noEmail: "Need an email",
  other: "Not emailed",
};
const SECTION_ORDER: DeskSectionId[] = ["todo", "talking", "scheduled", "drafted", "waiting", "replied", "ready", "held", "noEmail", "other"];
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Why a talking person counts as talking: "Referred you", "Chat 12/3", "Replied 12/12". */
function talkingNote(c: Contact): string {
  if (c.referral) return "Referred you";
  const heard = [c.lastHeardAt, c.repliedAt].filter((x): x is string => !!x).sort().pop();
  if (c.call?.at) return join(Date.parse(c.call.at) > Date.now() ? `Call ${md(c.call.at)}` : `Talked ${md(c.call.at)}`, c.position);
  if (heard) return join(`Replied ${md(heard)}`, c.position);
  return join(c.liveMark === "live" ? "Marked as talking" : "Talking", c.position);
}

/**
 * Everyone on a desk (or on no desk: BankTally.unplaced) in the order you'd act on them. A person sits in the first
 * section that fits: to do → talking → scheduled → drafted → waiting → replied earlier → ready → held (VP+) → need an
 * email → not emailed (anything else, e.g. a draft you deleted in Gmail). Passed-on people are only counted
 * (DeskStats.passedOn). Empty sections are left out.
 */
export function deskSections(d: DeskStats, actionOf: (c: Contact) => NextAction, now = Date.now()): DeskSection[] {
  const placed = new Set<string>();
  const out = new Map<DeskSectionId, DeskSection["people"]>();
  const put = (id: DeskSectionId, c: Contact, note: string, todo?: DeskTodo) => {
    if (placed.has(c.id) || c.status === "ignored") return;
    placed.add(c.id);
    out.set(id, [...(out.get(id) ?? []), { c, note, todo }]);
  };
  for (const t of d.todo) put("todo", t.c, t.what, t);
  for (const c of d.live) put("talking", c, talkingNote(c));
  for (const c of d.scheduled) {
    const p = pendingSend(c, now);
    put("scheduled", c, p ? join(c.sentAt ? "Follow-up" : "First email", sendLabel(p.at), p.how === "coverage" ? "Coverage sends it" : p.how === "gmail" ? "in Gmail" : "waiting for Gmail") : c.position);
  }
  for (const c of d.drafted) put("drafted", c, c.position);
  for (const c of d.outstanding) {
    const last = lastEmailOf(c, new Date(now));
    const a = actionOf(c);
    const next = a.kind === "follow_up" && a.due ? `follow-up #${c.followUps + 1} ${shortDay(a.due)}` : a.kind === "move_on" && a.due ? `moves on ${shortDay(a.due)}` : undefined;
    put("waiting", c, join(last ? `${c.followUps ? `Follow-up #${c.followUps} sent` : "Emailed"} ${md(last)}` : "Emailed", next));
  }
  for (const c of d.people) if (gotReply(c)) put("replied", c, join(c.repliedAt || c.lastHeardAt ? `Replied ${md((c.lastHeardAt ?? c.repliedAt)!)}` : "Replied", "nothing owed now"));
  for (const c of d.ready) put("ready", c, c.position);
  for (const c of d.held) put("held", c, join(c.position, "no shared tie"));
  for (const c of d.noEmail) put("noEmail", c, c.position);
  for (const c of d.people) put("other", c, c.deletedDraft ? "You deleted the draft in Gmail" : wasEmailed(c) ? join("Emailed", c.position) : c.position);
  return SECTION_ORDER.filter((id) => out.has(id)).map((id) => ({ id, title: DESK_SECTION_TITLE[id], people: out.get(id)! }));
}
