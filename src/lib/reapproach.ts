import type { BankType } from "./bankTypes";
import type { TimingGroup, Touch } from "./sendTiming";
import { DAY_NAMES, hourLabel, steady, typeWord } from "./sendTiming";
import { NEW_WORDING_ID } from "./template";
import type { Contact, Template } from "./types";
import { wilson } from "./experiments";

/**
 * What to change at a bank that isn't answering (owner, 2026-12-24: re-approach "Plan 2 with timing"; "see what the
 * open rate is and see if the content itself needs tweaking"). Pure; `npm run check:timing`.
 *
 * Opens decide the next move, always against similar banks (Outlook blocks images, so "not opened" alone proves
 * nothing, but one bank far below its peers does say something):
 * - sooner: someone keeps opening it → follow up now, with something specific.
 * - content: they read it and don't answer → different wording, smaller ask.
 * - timing: they open far less than at similar banks → another time, and another subject for the next new person.
 * - people: everyone had all their emails, or several people stayed silent → someone new, on another team.
 * - wait: too early to change anything.
 * People who ignored every email are never emailed again: only new people.
 */
export type Move = "sooner" | "content" | "timing" | "people" | "wait";
export const MOVE_ORDER: Move[] = ["sooner", "content", "timing", "people", "wait"];

/** This many opens of the latest email, on 2+ days, without a reply = they keep coming back to it. */
export const HOT_OPENS = 3;
/** Someone who keeps opening it may get the next follow-up this many days after the last email (else 6–8). */
export const HOT_AFTER_DAYS = 4;
/** Tracked emails needed here / at similar banks before open rates are compared. */
const MIN_TRACKED = 3;
const MIN_SIMILAR = 10;
/** People emailed with no answer at all before "try someone new" beats another follow-up. */
export const MANY_PEOPLE = 3;
const DAY = 86_400_000;

export interface SilentPerson {
  c: Contact;
  touches: Touch[];
  /** Opens of their latest email (0 = none seen or not tracked). */
  opens: number;
  /** Opened any of their emails; undefined = none was tracked. */
  opened?: boolean;
  hot: boolean;
  /** No follow-up left (or moved on): not emailed again. */
  finished: boolean;
  lastAt: string;
}
export interface SilentBank {
  key: string;
  bank: string;
  type: BankType;
  people: SilentPerson[];
  emails: number;
  /** Settled emails with the open image, and how many were opened. */
  tracked: number;
  opened: number;
  similar: { tracked: number; opened: number; label: string };
  move: Move;
  /** One plain sentence: what we see. */
  why: string;
  /** "Tue 9–10 AM ×2": the times already tried here. */
  tried: string[];
  teams: string[];
  /** People already found there who were never emailed, another team first. */
  fresh: Contact[];
  lastAt: string;
}

/** Someone who opened their latest email again and again, on more than one day. */
export function isHot(latestOpens: { at: string }[]): boolean {
  return latestOpens.length >= HOT_OPENS && new Set(latestOpens.map((o) => o.at.slice(0, 10))).size >= 2;
}

const pct = (k: number, n: number) => `${Math.round((k / n) * 100)}%`;
const names = (list: SilentPerson[]) => list.slice(0, 2).map((p) => p.c.firstName || p.c.name).join(" and ") + (list.length > 2 ? ` +${list.length - 2} more` : "");

export function silentBanks(o: {
  /** Every bank's people (all contacts there, new ones too). */
  banks: { key: string; bank: string; type: BankType; contacts: Contact[] }[];
  touches: Map<string, Touch[]>;
  /** Contact ids with a reply, chat, call or referral: their bank isn't silent. */
  engaged: (c: Contact) => boolean;
  /** Follow-ups all used, moved on, declined, left. */
  finished: (c: Contact) => boolean;
  /** Person opens of their latest tracked email. */
  opensOf: (c: Contact) => { at: string }[];
  /** May be emailed for the first time (not VP+ without a tie, not removed). */
  canEmail: (c: Contact) => boolean;
  teamOf: (c: Contact) => string;
  now?: number;
}): SilentBank[] {
  const now = o.now ?? Date.now();
  const openTotals = o.banks.map((b) => {
    const ts = b.contacts.flatMap((c) => o.touches.get(c.id) ?? []).filter((t) => t.opened !== undefined);
    return { key: b.key, type: b.type, tracked: ts.length, opened: ts.filter((t) => t.opened).length };
  });
  const sum = (list: typeof openTotals) => ({ tracked: list.reduce((n, x) => n + x.tracked, 0), opened: list.reduce((n, x) => n + x.opened, 0) });
  const out: SilentBank[] = [];
  for (const b of o.banks) {
    if (b.contacts.some((c) => o.engaged(c))) continue;
    const people: SilentPerson[] = [];
    for (const c of b.contacts) {
      const touches = o.touches.get(c.id) ?? [];
      if (!touches.length) continue;
      const opens = o.opensOf(c);
      const finished = o.finished(c);
      const seen = touches.filter((t) => t.opened !== undefined);
      people.push({ c, touches, opens: opens.length, opened: seen.length ? seen.some((t) => t.opened) : undefined, hot: !finished && isHot(opens), finished, lastAt: touches[touches.length - 1].at });
    }
    const emails = people.reduce((n, p) => n + p.touches.length, 0);
    if (!emails) continue;
    people.sort((x, y) => Number(y.hot) - Number(x.hot) || Number(x.finished) - Number(y.finished) || y.lastAt.localeCompare(x.lastAt));
    const { tracked, opened } = openTotals.find((x) => x.key === b.key)!;
    const same = sum(openTotals.filter((x) => x.key !== b.key && x.type === b.type));
    const rest = sum(openTotals.filter((x) => x.key !== b.key));
    const similar = same.tracked >= MIN_SIMILAR ? { ...same, label: `${typeWord(b.type)} banks` } : { ...rest, label: "other banks" };
    const lastAt = people.map((p) => p.lastAt).sort().pop()!;
    const active = people.filter((p) => !p.finished);
    const hot = people.filter((p) => p.hot && now - Date.parse(p.lastAt) >= 2 * DAY);
    const settled = people.some((p) => p.touches.some((t) => t.settled));

    const low = tracked >= MIN_TRACKED && similar.tracked >= MIN_SIMILAR && opened / tracked <= similar.opened / similar.tracked / 2;
    const read = tracked >= 2 && opened >= 2 && opened / tracked >= 0.5;
    const many = `${people.length} ${people.length === 1 ? "person" : "people"}, ${emails} email${emails === 1 ? "" : "s"}, no answer`;
    const rates = tracked ? `${opened} of ${tracked} opened` : "opens not tracked";
    let move: Move;
    let why: string;
    if (hot.length) {
      move = "sooner";
      why = `${names(hot)} opened the last email ${hot[0].opens} times without answering`;
    } else if (!active.length) {
      move = "people";
      why = `${many}, and everyone has had every follow-up${read ? `. They do read it (${rates}): change the wording for the next person` : low ? `. Few opened it (${rates}): use another subject for the next person` : ""}`;
    } else if (read) {
      move = "content";
      why = `They read it (${rates}) but nobody answered`;
    } else if (low) {
      move = "timing";
      why = `Only ${rates}, against ${pct(similar.opened, similar.tracked)} at ${similar.label}`;
    } else if (people.length >= MANY_PEOPLE && emails >= 2 * people.length) {
      move = "people";
      why = many;
    } else {
      move = "wait";
      why = settled ? `${many} yet` : "Sent in the last few days";
    }

    const slots = new Map<string, number>();
    for (const t of people.flatMap((p) => p.touches)) {
      const k = `${DAY_NAMES[t.wd]}${t.hour === undefined ? "" : ` ${hourLabel(t.hour)}`}`;
      slots.set(k, (slots.get(k) ?? 0) + 1);
    }
    const teams = [...new Set(people.map((p) => o.teamOf(p.c)).filter(Boolean))];
    const fresh = b.contacts
      .filter((c) => !(o.touches.get(c.id) ?? []).length && o.canEmail(c))
      .sort((x, y) => Number(teams.includes(o.teamOf(x))) - Number(teams.includes(o.teamOf(y))) || Number(!x.email) - Number(!y.email));
    out.push({ key: b.key, bank: b.bank, type: b.type, people, emails, tracked, opened, similar, move, why, tried: [...slots].sort((x, y) => y[1] - x[1]).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)), teams, fresh, lastAt });
  }
  return out.sort((a, b) => MOVE_ORDER.indexOf(a.move) - MOVE_ORDER.indexOf(b.move) || b.emails - a.emails || a.bank.localeCompare(b.bank));
}

/* ---------------- follow-up wording ---------------- */

export interface WordingPick {
  template: Template | undefined;
  wording: "current" | "new";
  /** Picked by the 50/50 split (counts in the comparison), not because they opened and didn't answer. */
  test: boolean;
}

/**
 * Which follow-up wording this person gets. Off = your follow-up, as always. On: half your current one, half the new one
 * (by person, so the preview and the draft agree), and always the new one for someone who opened and didn't answer.
 */
export function pickWording(c: Pick<Contact, "id" | "followUps">, current: Template | undefined, templates: Template[], o: { on: boolean; opened?: boolean }): WordingPick {
  const fresh = templates.find((t) => t.id === `${NEW_WORDING_ID}${c.followUps + 1}`);
  if (!o.on || !fresh) return { template: current, wording: "current", test: false };
  if (o.opened) return { template: fresh, wording: "new", test: false };
  return steady(`${c.id}|wording|${c.followUps}`) < 0.5 ? { template: fresh, wording: "new", test: true } : { template: current, wording: "current", test: true };
}

export interface WordingArm {
  sent: number;
  replied: number;
  tracked: number;
  opened: number;
}
/** Replies per wording, over the follow-ups the 50/50 split picked. */
export function wordingResults(contacts: Pick<Contact, "id" | "followUpWording">[], touches: Map<string, Touch[]>): Record<"current" | "new", WordingArm> {
  const arm = (): WordingArm => ({ sent: 0, replied: 0, tracked: 0, opened: 0 });
  const out = { current: arm(), new: arm() };
  for (const c of contacts)
    for (const w of c.followUpWording ?? []) {
      const t = (touches.get(c.id) ?? []).find((x) => x.step === w.step && x.settled);
      if (!t || !w.test) continue;
      const a = out[w.wording];
      a.sent++;
      if (t.replied) a.replied++;
      if (t.opened !== undefined) a.tracked++;
      if (t.opened) a.opened++;
    }
  return out;
}

/** "4–18%": the range a rate could really be, for small samples. */
export function rangeText(k: number, n: number) {
  if (!n) return "";
  const { lo, hi } = wilson(k, n);
  return `${Math.round(lo * 100)}–${Math.round(hi * 100)}%`;
}

export const groupRate = (g: Pick<TimingGroup, "sent" | "replied">) => (g.sent ? pct(g.replied, g.sent) : "—");
