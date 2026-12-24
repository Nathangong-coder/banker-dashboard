"use client";

import { canonBank } from "./banks";
import { bankTypeOf } from "./bankTypes";
import { addDays } from "./util";
import { lastEmailOf } from "./followups";
import { labelHits, openSummary } from "./opens";
import { HOT_AFTER_DAYS, isHot, pickWording, type WordingPick } from "./reapproach";
import { tierIndex } from "./segments";
import { isQuietDay, learnTiming, suggester, touchesOf, type Timing, type Touch } from "./sendTiming";
import { planSends, windowOf, type SendWindow, type TimingPlan } from "./sendWindow";
import { useStore } from "./store";
import { followUpTemplate } from "./template";
import { latestByContact } from "./trackingView";
import type { Contact } from "./types";

/**
 * Suggested follow-up times and wording from your own data (lib/sendTiming.ts, lib/reapproach.ts), read from the store:
 * one place for the Schedule dialog, both automatic schedulers, the drafts and the Re-approach page.
 */
type State = ReturnType<typeof useStore.getState>;

export interface TouchIndex {
  byContact: Map<string, Touch[]>;
  byBank: Map<string, Touch[]>;
  timing: Timing;
  typeOf: (c: Contact) => { bankKey: string; type: ReturnType<typeof bankTypeOf> };
}

let last: { inputs: unknown[]; out: TouchIndex } | undefined;
/** Every cold email you sent, by person and bank, and what worked. Same data (to the hour) = the same answer back. */
export function touchIndex(s: Pick<State, "contacts" | "targets" | "coverage" | "tracking">, now = Date.now()): TouchIndex {
  const hour = Math.floor(now / 3_600_000);
  const inputs = [s.contacts, s.targets, s.coverage.added, s.coverage.tierOf, s.coverage.firmKind, s.tracking.messages, s.tracking.mx, hour];
  if (last?.inputs.every((x, i) => Object.is(x, inputs[i]))) return last.out;
  const tiers = tierIndex(s.targets, s.coverage.added);
  const known = new Map<string, ReturnType<TouchIndex["typeOf"]>>();
  const typeOf = (c: Contact) => {
    const name = c.bank || "";
    let hit = known.get(name);
    if (!hit) {
      const key = canonBank(name);
      known.set(name, (hit = { bankKey: key, type: bankTypeOf({ key, tier: tiers.get(key) }, s.coverage) }));
    }
    return hit;
  };
  const tracked = new Map<string, State["tracking"]["messages"]>();
  for (const m of s.tracking.messages) if (m.contactId && m.sentAt) tracked.set(m.contactId, [...(tracked.get(m.contactId) ?? []), m]);
  const byContact = new Map<string, Touch[]>();
  const byBank = new Map<string, Touch[]>();
  for (const c of s.contacts) {
    const { bankKey, type } = typeOf(c);
    const ts = touchesOf(c, { bankKey, type, now, tracked: tracked.get(c.id), mx: s.tracking.mx });
    if (!ts.length) continue;
    byContact.set(c.id, ts);
    const b = byBank.get(bankKey);
    if (b) b.push(...ts);
    else byBank.set(bankKey, [...ts]);
  }
  const out = { byContact, byBank, timing: learnTiming([...byContact.values()].flat()), typeOf };
  last = { inputs, out };
  return out;
}

/** The person opens of the last email you sent them (none when that one wasn't tracked, or they wrote back). */
export function latestOpens(c: Contact, tracking: State["tracking"]): { at: string }[] {
  if (c.repliedAt) return [];
  const m = latestByContact(tracking.messages).get(c.id);
  const sent = lastEmailOf(c);
  if (!m?.sentAt || (sent && Date.parse(sent) > Date.parse(m.sentAt) + 120_000)) return [];
  return labelHits(m, tracking.mx).filter((l) => l.label === "person").map((l) => l.hit);
}

const on = (s: Pick<State, "settings">) => !s.settings.timing?.off;

/** Someone who keeps opening your last email may be followed up from day 4 instead of day 6. */
export function soonerWhenHot(c: Contact, earliest: Date | undefined, s: State = useStore.getState()): Date | undefined {
  if (!earliest || !on(s) || !isHot(latestOpens(c, s.tracking))) return earliest;
  const sent = lastEmailOf(c);
  const from = sent ? addDays(sent, HOT_AFTER_DAYS) : undefined;
  return from && from < earliest ? from : earliest;
}

/** Your send window, plus Monday, Friday and 1–3 PM when you chose to test those too. */
function wideWindow(s: State): { window: SendWindow; hours?: Set<number> } {
  const w = windowOf(s.settings);
  if (!s.settings.timing?.wide) return { window: w };
  const hours = new Set<number>([13, 14]);
  for (let h = w.start; h < w.end; h++) hours.add(h);
  return { window: { ...w, start: Math.min(w.start, 13), end: Math.max(w.end, 15), days: [...new Set([...w.days, 1, 5])].sort() }, hours };
}

/** Suggested times for one batch; undefined when you turned them off. */
export function timingPlan(s: State = useStore.getState()): TimingPlan<Contact> | undefined {
  if (!on(s)) return undefined;
  const ix = touchIndex(s);
  const { window, hours } = wideWindow(s);
  return {
    window,
    prefer: suggester({ timing: ix.timing, touches: ix.byContact, byBank: ix.byBank, typeOf: ix.typeOf, hours }),
    skip: (_c, y, m, d) => isQuietDay(y, m, d),
  };
}

/**
 * The automatic schedulers' times (Coverage's queue and the Gmail list): follow-ups at their suggested times, first
 * emails at a random time in your window as always (that even spread is what the times are learned from).
 */
export function planWithTiming(people: Contact[], o: { isFollowUp: (c: Contact) => boolean; taken: Date[]; notBefore: (c: Contact) => Date | undefined; why?: Map<string, string>; minGapDays: number }): Map<string, Date> {
  const s = useStore.getState();
  const plan = timingPlan(s);
  const base = { notBefore: o.notBefore, why: o.why, minGapDays: o.minGapDays };
  if (!plan) return planSends(people, windowOf(s.settings), { ...base, taken: o.taken });
  const firsts = planSends(people.filter((c) => !o.isFollowUp(c)), windowOf(s.settings), { ...base, taken: o.taken });
  const later = planSends(people.filter(o.isFollowUp), plan.window, { ...base, taken: [...o.taken, ...firsts.values()], prefer: plan.prefer, skip: plan.skip });
  return new Map([...firsts, ...later]);
}

/** The follow-up wording this person gets (same answer in the preview and the draft). */
export function followUpFor(c: Contact, s: Pick<State, "templates" | "settings" | "tracking"> = useStore.getState()): WordingPick {
  const opened = s.settings.timing?.wording ? s.tracking.messages.some((m) => m.contactId === c.id && m.sentAt && openSummary(m, s.tracking.mx).opens > 0) : false;
  return pickWording(c, followUpTemplate(c, s.templates), s.templates, { on: !!s.settings.timing?.wording, opened });
}
