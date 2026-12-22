/**
 * What a calendar event is (owner, 2026-12-22: "see if these real events marked as chat / not chat are good or not").
 * Pure; shared by the Calendar page / chat counts (lib/calendarDay.ts) and the 9 PM text (api/server/tick).
 *
 * Before this, any title with "call", "chat", "meet", "intro"… anywhere counted, and any contact on the guest list made
 * it a chat. On the owner's real calendar (1,214 events) that found every banker chat, but also a 65-guest kickoff
 * credited to each banker on it, three first-round interviews, "Call for eye doctor" and 17 club meetings.
 *
 * Kinds: chat (1:1 or a few people, with a banker) · interview (thank-you owed, never counted as a chat) · info / group
 * (session, panel, fireside, big guest list) · other (friends, clubs, errands). `why` is shown on the Calendar page.
 */
import { firmsNamed } from "./appliedWatch";
import { bookKey, canonBank, STARTER_TARGETS } from "./banks";
import { matchEvent, type MatchPerson } from "./calendarMatch";
import { isInfoSessionTitle } from "./infoSessions";
import { bankForDomain, domainOf, personalDomain } from "./offSheet";
import { BANK_DOMAINS } from "./util";

export type MeetingKind = "chat" | "interview" | "info" | "group" | "other";

export interface MeetingEvent {
  id?: string;
  title: string;
  allDay?: boolean;
  /** The other guests' addresses. */
  attendees: string[];
}
export interface MeetingPerson extends MatchPerson {
  bank?: string;
  aliases?: string[];
}
export interface Meeting<P extends MeetingPerson = MeetingPerson> {
  kind: MeetingKind;
  why: string;
  /** Your contacts in it (every one on the guest list, or the one the title names). */
  people: P[];
  /** The bank it's with, when no contact is on it. */
  firm?: string;
  /** Interviews: a person at a firm interviewed you, so someone is owed a thank-you (not a HireVue, not a club). */
  thank?: boolean;
}

/** More other guests than this = a group event, whatever the title says. */
export const GROUP_GUESTS = 5;

const GROUP = /\b(?:fireside|q ?(?:&|and|\/) ?a|panel|spotlight|webinar|workshop|conference|hackathon|open house|kick-?off|orientation|career (?:fair|connect|night|event)|insights? (?:day|series|session|program)|discovery (?:day|series)|virtual (?:session|event)|ask (?:the|an?) (?:analysts?|bankers?|associates?)|meet the (?:team|firm|bankers)|general meeting|speaker (?:event|series)|superday reps|mixer|social)\b/i;
/** Group wording that a banker on a short guest list overrides ("Evercore Coffee Chats" with one analyst on it is a chat). */
const SOFT_GROUP = /\b(?:coffee chats|(?:\d+(?:st|nd|rd|th)|first|weekly) (?:general )?meeting|code (?:&|and) coffee|intro to|volunteer|reception|networking (?:event|night))\b/i;
/** Practising for one isn't one. */
const PRACTICE = /\bmocks?\b|\binterview (?:prep|practi[cs]e|help|tips|questions|training)\b|\b(?:prep|practi[cs]e|study|ready) for\b/i;
const INTERVIEW = /\binterviews?\b|\bsuper ?days?\b|\bhire ?vues?\b|\b(?:first|second|third|final|1st|2nd|3rd)[- ]rounds?\b/i;
const ROUND = /\bsuper ?days?\b|\b(?:first|second|third|final|1st|2nd|3rd)[- ]rounds?\b/i;
/** You talk to a camera: nobody to thank. */
const ONE_WAY = /\bhire ?vues?\b|\bon[- ]demand\b|\b(?:recorded|one[- ]way) (?:video )?interview\b|\b(?:online )?assessment\b/i;
/** Weaker wording: enough with a full name or a banker's address ("Email Sam Roe" isn't a meeting at all). */
const MEET = /\b(?:call|zoom|teams|meet(?:ing)?|intro)\b/i;
/** Wording that says two people are talking (enough for a first name; "meeting" and "zoom" aren't). */
const TALK = /\bcoffee\b|\bchats?\b|<>|<->|\S \bx\b \S|\b(?:phone |intro(?:ductory)? |networking )?call (?:w\/|with\b)|\b(?:phone|intro(?:ductory)?|networking) call\b|\bcatch(?:ing)?[- ]?up\b|\bconnect with\b/i;

export interface MeetingContext<P extends MeetingPerson> {
  people: P[];
  /** Banks you track (names); the built-in target list is always known too. */
  banks?: string[];
  myFirstName?: string;
}

/** Builds the classifier once for a list of events. */
export function meetingReader<P extends MeetingPerson>(ctx: MeetingContext<P>) {
  const names = [...new Set([...(ctx.banks ?? []), ...ctx.people.map((p) => p.bank ?? ""), ...STARTER_TARGETS.map((t) => t.name)].filter(Boolean))];
  const byKey = new Map(names.map((n) => [bookKey(canonBank(n)), n]));
  const domains: Record<string, string> = {};
  for (const [bank, d] of Object.entries(BANK_DOMAINS)) domains[d] = bank.replace(/\b\w/g, (ch) => ch.toUpperCase());
  for (const p of ctx.people) {
    const d = p.email ? domainOf(p.email) : "";
    if (d && p.bank && !personalDomain(d)) domains[d] = p.bank;
  }
  const firmIn = (text: string) => {
    const hits = firmsNamed(text, byKey);
    return hits.length === 1 ? hits[0] : undefined;
  };

  return (e: MeetingEvent): Meeting<P> => {
    const title = e.title.trim();
    const answer = (kind: MeetingKind, why: string, people: P[] = [], more: Partial<Meeting<P>> = {}): Meeting<P> => ({ kind, why, people, ...more });
    if (e.allDay) return answer("other", "All-day event");
    if (isInfoSessionTitle(title)) return answer("info", "Info session");
    const guests = [...new Set(e.attendees.map((a) => a.toLowerCase()))];
    if (guests.length > GROUP_GUESTS) return answer("group", `${guests.length === 8 ? "8 or more" : guests.length} other guests: a group event`);
    if (GROUP.test(title)) return answer("group", "Group event by its title");

    const on = new Set(guests);
    const tracked = ctx.people.filter((p) => !(e.id && p.notEvents?.includes(e.id)) && [p.email, ...(p.aliases ?? [])].some((a) => a && on.has(a.toLowerCase())));
    const bankOf = guests.map((g) => (personalDomain(domainOf(g)) ? null : bankForDomain(domainOf(g), domains, names))).find(Boolean) ?? undefined;
    const personalOnly = guests.length > 0 && !tracked.length && guests.every((g) => personalDomain(domainOf(g)));
    // By name: the whole title may name them, a first name alone needs wording that says it's the two of you.
    const byName = () => {
      const p = matchEvent({ id: e.id, summary: title, description: "", attendees: guests }, ctx.people, { firstName: ctx.myFirstName });
      if (!p) return undefined;
      const whole = ` ${title.toLowerCase().replace(/[^\p{L}]+/gu, " ")} `.includes(` ${p.name.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim()} `);
      return TALK.test(title) || (whole && (MEET.test(title) || INTERVIEW.test(title))) ? p : undefined;
    };

    if (INTERVIEW.test(title) && !PRACTICE.test(title)) {
      const named = tracked.length || personalOnly ? undefined : byName();
      const people = tracked.length ? tracked : named ? [named] : [];
      const firm = people[0]?.bank ?? bankOf ?? firmIn(title);
      const thank = !ONE_WAY.test(title) && !personalOnly && (people.length > 0 || !!firm || (ROUND.test(title) && /\b20\d\d\b/.test(title)));
      return answer("interview", ONE_WAY.test(title) ? "A recorded interview" : thank ? "An interview, not a coffee chat" : "An interview that isn't with one of your firms", people, { firm, thank });
    }
    if (tracked.length) return answer("chat", "Someone you track is on the invite", tracked);
    if (personalOnly) return answer("other", "Only personal or school addresses on the invite");
    if (SOFT_GROUP.test(title) && !bankOf) return answer("group", "Group event by its title");
    if (guests.length) {
      const p = byName();
      if (p) return answer("chat", "The title names someone you track", [p]);
      if (!bankOf) return answer("other", "Nobody at one of your banks is on the invite");
      return TALK.test(title) || MEET.test(title) ? answer("chat", `Someone at ${bankOf} is on the invite`, [], { firm: bankOf }) : answer("other", "Someone at a bank is on the invite, but the title doesn't read like a chat");
    }
    if (PRACTICE.test(title)) return answer("other", "Practice, not a chat");
    const p = byName();
    if (p) return answer("chat", "The title names someone you track", [p]);
    const firm = TALK.test(title) ? firmIn(title) : undefined;
    return firm ? answer("chat", `The title names ${firm}`, [], { firm }) : answer("other", "No guests, and the title names nobody you track");
  };
}

/** Worth showing under "Left out" on the Calendar page (it could be mistaken for a chat); lectures and errands aren't. */
export const chatLike = (title: string) => TALK.test(title) || MEET.test(title) || INTERVIEW.test(title);
