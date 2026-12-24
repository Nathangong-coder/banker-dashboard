/**
 * What a calendar event is (owner, 2026-12-22: "see if these real events marked as chat / not chat are good or not").
 * Pure; shared by the Calendar page / chat counts (lib/calendarDay.ts) and the 9 PM text (api/server/tick).
 *
 * Before this, any title with "call", "chat", "meet", "intro"… anywhere counted, and any contact on the guest list made
 * it a chat. On the owner's real calendar (1,214 events) that found every banker chat, but also a 65-guest kickoff
 * credited to each banker on it, three first-round interviews, "Call for eye doctor" and 17 club meetings.
 *
 * Kinds: chat (1:1 or a few people, with a banker) · interview (thank-you owed, never counted as a chat) · screen (a
 * recruiter's / HR's first call: not a chat, eases networking there) · info / group (session, panel, fireside, big guest
 * list) · other (friends, clubs, errands). `why` is shown on the Calendar page.
 *
 * Since 2026-12-24 (owner: a first round read as a chat, and a first round titled "Nathan <> Alex" that only the emails
 * gave away) a meeting with a banker is weighed, not matched: who sent the invite, the title and description, a hiring
 * system on the guest list, and what the emails that set it up say (`mail`, lib/meetingWords.ts). When the signs
 * disagree or are thin, `sure` is false and you're asked (To verify); your answer (`answer`) beats every rule.
 */
import { firmsNamed } from "./appliedWatch";
import { bookKey, canonBank, STARTER_TARGETS } from "./banks";
import { matchEvent, type MatchPerson } from "./calendarMatch";
import { isInfoSessionTitle } from "./infoSessions";
import { bankForDomain, domainOf, personalDomain } from "./offSheet";
import { PRACTICE, ROUND, SCREEN, roundOf, saysInterview, summerIn, type MeetingMail } from "./meetingWords";
import { BANK_DOMAINS } from "./util";

export type MeetingKind = "chat" | "interview" | "screen" | "info" | "group" | "other";
/** What you can say a meeting was. */
export type MeetingAnswer = "chat" | "interview" | "screen" | "no";

export interface MeetingEvent {
  id?: string;
  title: string;
  allDay?: boolean;
  /** The other guests' addresses. */
  attendees: string[];
  /** Who sent the invite. */
  organizer?: { email?: string; self?: boolean };
  /** The description, as plain text. */
  about?: string;
  /** What the emails around it say (lib/meetingWords.ts#readMeetingMail), once read. */
  mail?: MeetingMail;
  /** What you said it was. */
  answer?: MeetingAnswer;
}
export interface MeetingPerson extends MatchPerson {
  bank?: string;
  aliases?: string[];
  /** HR / campus recruiting by their title (lib/recruiters.ts). */
  recruiter?: boolean;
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
  /** False = the signs disagree or are thin: `kind` is the best guess and you're asked. */
  sure: boolean;
  /** What it was read from, strongest first, in plain words. */
  signs: string[];
  /** "First round", "Superday"… when something names it. */
  round?: string;
  /** The program's summer, when something names it. */
  summer?: number;
}

/** More other guests than this = a group event, whatever the title says. */
export const GROUP_GUESTS = 5;

const GROUP = /\b(?:fireside|q ?(?:&|and|\/) ?a|panel|spotlight|webinar|workshop|conference|hackathon|open house|kick-?off|orientation|career (?:fair|connect|night|event)|insights? (?:day|series|session|program)|discovery (?:day|series)|virtual (?:session|event)|ask (?:the|an?) (?:analysts?|bankers?|associates?)|meet the (?:team|firm|bankers)|general meeting|speaker (?:event|series)|superday reps|mixer|social)\b/i;
/** Group wording that a banker on a short guest list overrides ("Evercore Coffee Chats" with one analyst on it is a chat). */
const SOFT_GROUP = /\b(?:coffee chats|(?:\d+(?:st|nd|rd|th)|first|weekly) (?:general )?meeting|code (?:&|and) coffee|intro to|volunteer|reception|networking (?:event|night))\b/i;
const INTERVIEW_WORD = /\binterviews?\b|\bsuper ?days?\b|\bhire ?vues?\b|\b(?:first|second|third|final|1st|2nd|3rd)[- ]rounds?\b/i;
const INTERVIEW = { test: (t: string) => INTERVIEW_WORD.test(t) || SCREEN.test(t) };
/** Hiring systems that put themselves on the invite. (Calendly isn't one: bankers use it for coffee chats.) */
const HIRING_SYSTEM = /(?:^|\.)(?:greenhouse(?:-mail)?\.io|lever\.co|ashbyhq\.com|goodtime\.io|modernloop\.io|myworkday\.com|icims\.com|smartrecruiters\.com|jobvite\.com|yello\.co|recsolu\.com)$/i;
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

/** One sign and how much it says (4 = settles it alone, 1 = a hint). */
type Sign = { w: number; text: string };
const total = (x: Sign[]) => x.reduce((n, s) => n + s.w, 0);

/**
 * Interview or coffee chat, for a meeting with a banker: every sign for each side is added up. Two points clear = sure.
 * Your own thank-you is weak evidence for a chat ("Thanks for the chat!" goes out after interviews too) and strong
 * evidence for an interview.
 */
export function weigh(e: MeetingEvent, hr: boolean) {
  const title = e.title.trim();
  const mail = e.mail;
  const about = (e.about ?? "").slice(0, 1200);
  const forInterview: Sign[] = [];
  const forChat: Sign[] = [];
  const practice = PRACTICE.test(title);
  const inTitle = INTERVIEW.test(title) && !practice;
  if (inTitle) forInterview.push({ w: 4, text: `the title says “${(roundOf(title) ?? SCREEN.exec(title)?.[0] ?? INTERVIEW_WORD.exec(title)?.[0] ?? "interview").toLowerCase()}”` });
  else if (/\btechnical (?:coffee )?(?:chat|call)\b/i.test(title)) forInterview.push({ w: 3, text: "the title says it's technical" });
  const said = saysInterview(about);
  if (said) forInterview.push({ w: inTitle ? 1 : 4, text: `the invite says “${said.quote}”` });
  if (mail?.says) forInterview.push({ w: 4, text: `their email says “${mail.says.quote}”` });
  if (mail?.thanks === "interview") forInterview.push({ w: 3, text: "you thanked them for the interview" });
  if (e.attendees.some((a) => HIRING_SYSTEM.test(domainOf(a))) || HIRING_SYSTEM.test(domainOf(e.organizer?.email ?? ""))) forInterview.push({ w: 3, text: "a hiring system sent the invite" });
  if (mail?.started === "them" && mail.role) forInterview.push({ w: 2, text: `they wrote to you first about the ${mail.role}` });
  if (hr || mail?.hr) forInterview.push({ w: 2, text: "it's with recruiting / HR" });

  if (practice) forChat.push({ w: 4, text: "the title says it's practice" });
  if (e.organizer?.self && e.attendees.length) forChat.push({ w: 4, text: "you sent the invite" });
  if (mail?.started === "you") forChat.push({ w: 3, text: "it came from your own email to them" });
  if (/\bcoffee\b/i.test(title)) forChat.push({ w: 2, text: "the title says coffee chat" });
  else if (TALK.test(title)) forChat.push({ w: 1, text: "the title reads like a chat" });
  if (mail?.thanks === "chat") forChat.push({ w: 1, text: "you thanked them for the chat" });
  const by = (a: Sign, b: Sign) => b.w - a.w;
  forInterview.sort(by);
  forChat.sort(by);
  const i = total(forInterview);
  const c = total(forChat);
  const interview = i >= c && i >= 3;
  return { interview, sure: interview ? i - c >= 2 : i === 0 || c - i >= 2, forInterview, forChat };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
    const answer = (kind: MeetingKind, why: string, people: P[] = [], more: Partial<Meeting<P>> = {}): Meeting<P> => ({ kind, why, people, sure: true, signs: [], ...more });
    const guests = [...new Set(e.attendees.map((a) => a.toLowerCase()))];
    const on = new Set(guests);
    const tracked = ctx.people.filter((p) => !(e.id && p.notEvents?.includes(e.id)) && [p.email, ...(p.aliases ?? [])].some((a) => a && on.has(a.toLowerCase())));
    const system = guests.some((g) => HIRING_SYSTEM.test(domainOf(g))) || HIRING_SYSTEM.test(domainOf(e.organizer?.email ?? ""));
    const bankOf = guests.map((g) => (personalDomain(domainOf(g)) ? null : bankForDomain(domainOf(g), domains, names))).find(Boolean) ?? (system ? firmIn(title) : undefined);
    const personalOnly = guests.length > 0 && !tracked.length && guests.every((g) => personalDomain(domainOf(g)));
    // By name: the whole title may name them, a first name alone needs wording that says it's the two of you.
    const byName = () => {
      const p = matchEvent({ id: e.id, summary: title, description: "", attendees: guests }, ctx.people, { firstName: ctx.myFirstName });
      if (!p) return undefined;
      const whole = ` ${title.toLowerCase().replace(/[^\p{L}]+/gu, " ")} `.includes(` ${p.name.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim()} `);
      return TALK.test(title) || (whole && (MEET.test(title) || INTERVIEW.test(title))) ? p : undefined;
    };
    const extras = () => ({ round: roundOf(title) ?? roundOf(e.about ?? "") ?? e.mail?.round, summer: summerIn(title) ?? summerIn(e.about ?? "") ?? e.mail?.summer });
    const interviewKind = () => (SCREEN.test(title) || e.mail?.says?.kind === "screen" || saysInterview(e.about ?? "")?.kind === "screen" ? ("screen" as const) : ("interview" as const));

    // You said what it was: that's what it is.
    if (e.answer) {
      const people = tracked.length ? tracked : [byName()].filter((p): p is P => !!p);
      const firm = people[0]?.bank ?? bankOf ?? firmIn(title);
      if (e.answer === "no") return answer("other", "You said it isn't one", people, { firm });
      return answer(e.answer, "You said so", people, e.answer === "chat" ? { firm } : { firm, thank: true, ...extras() });
    }

    if (e.allDay) return answer("other", "All-day event");
    if (isInfoSessionTitle(title)) return answer("info", "Info session");
    if (guests.length > GROUP_GUESTS) return answer("group", `${guests.length === 8 ? "8 or more" : guests.length} other guests: a group event`);
    if (GROUP.test(title)) return answer("group", "Group event by its title");

    /** A meeting with these people / this bank: interview or chat, by its signs. */
    const decide = (people: P[], firm: string | undefined, chatWhy: string): Meeting<P> => {
      const hr = people.length > 0 && people.every((p) => p.recruiter);
      const w = weigh(e, hr);
      if (!w.interview) {
        const against = w.forInterview[0]?.text;
        const why = w.sure ? (w.forChat[0] && w.forChat[0].w >= 3 ? cap(w.forChat[0].text) : chatWhy) : `${cap(w.forChat[0]?.text ?? "it's on your calendar")}, but ${against}`;
        return answer("chat", why, people, { firm: people.length ? undefined : firm, sure: w.sure, signs: [...w.forChat, ...w.forInterview].map((x) => x.text) });
      }
      const x = extras();
      // No round named: a recruiter's call is a screen. A banker whose emails make it an interview: that's one. Else ask.
      const kind = x.round ? "interview" : hr || e.mail?.hr ? "screen" : interviewKind();
      const named = !!x.round || interviewKind() === "screen" || (!hr && !e.mail?.hr && !system && (!!e.mail?.says || e.mail?.thanks === "interview"));
      const first = w.forInterview[0].text;
      return answer(kind, w.sure ? cap(first) : `${cap(first)}, but ${w.forChat[0]?.text ?? "nothing else says so"}`, people, { firm, thank: true, sure: w.sure && named, signs: [...w.forInterview, ...w.forChat].map((s) => s.text), ...x });
    };

    if (INTERVIEW.test(title) && !PRACTICE.test(title)) {
      const named = tracked.length || personalOnly ? undefined : byName();
      const people = tracked.length ? tracked : named ? [named] : [];
      const firm = people[0]?.bank ?? bankOf ?? firmIn(title);
      const thank = !ONE_WAY.test(title) && !personalOnly && (people.length > 0 || !!firm || (ROUND.test(title) && /\b20\d\d\b/.test(title)));
      if (!thank) return answer("interview", ONE_WAY.test(title) ? "A recorded interview" : "An interview that isn't with one of your firms", people, { firm, thank });
      return decide(people, firm, "The title names an interview");
    }
    if (tracked.length) return decide(tracked, tracked[0].bank, "Someone you track is on the invite");
    if (personalOnly) return answer("other", "Only personal or school addresses on the invite");
    if (SOFT_GROUP.test(title) && !bankOf) return answer("group", "Group event by its title");
    if (guests.length) {
      const p = byName();
      if (p) return decide([p], p.bank, "The title names someone you track");
      if (!bankOf) return answer("other", "Nobody at one of your banks is on the invite");
      return TALK.test(title) || MEET.test(title) || saysInterview(e.about ?? "") || e.mail?.says || e.mail?.started === "you" || system
        ? decide([], bankOf, `Someone at ${bankOf} is on the invite`)
        : answer("other", "Someone at a bank is on the invite, but the title doesn't read like a chat", [], { firm: bankOf });
    }
    if (PRACTICE.test(title)) return answer("other", "Practice, not a chat");
    const p = byName();
    if (p) return decide([p], p.bank, "The title names someone you track");
    const firm = TALK.test(title) ? firmIn(title) : undefined;
    return firm ? decide([], firm, `The title names ${firm}`) : answer("other", "No guests, and the title names nobody you track");
  };
}

/** Worth showing under "Left out" on the Calendar page (it could be mistaken for a chat); lectures and errands aren't. */
export const chatLike = (title: string) => TALK.test(title) || MEET.test(title) || INTERVIEW.test(title);
