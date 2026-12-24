/**
 * What the words around a meeting say it was (owner, 2026-12-24: "checking calendar invites with the guy who sent the
 * invite on gmail and seeing what type it was"). Used on calendar descriptions (lib/meetingKind.ts) and on the emails
 * that set the meeting up (`readMeetingMail`). Pure; `npm run check:meetings` covers it.
 *
 * On real events the title alone isn't enough: a first-round call can be titled "Nathan <> Alex", exactly like a coffee
 * chat, and only the email that scheduled it ("Dear Candidate… 20-minute technical coffee chat") tells them apart.
 */
import { isThankYouText } from "./chatEvidence";

/** Practising for one, or talking about interviews in general, isn't one. */
export const PRACTICE = /\bmocks?\b|\binterview(?:s|ing)? (?:prep\w*|practi[cs]e|help|tips|advice|questions?|training|season|process|experience|skills)\b|\b(?:prep\w*|practi[cs]e|study|ready|recruiting) for\b/i;
export const ROUND = /\bsuper ?days?\b|\b(?:first|second|third|final|1st|2nd|3rd)[- ]rounds?\b/i;
/** A short call with HR / a recruiter before the bankers interview you. */
export const SCREEN = /\b(?:phone|hr|recruiter|recruiting|initial|introductory|preliminary) (?:screen(?:er|ing)?|interview)\b|\bscreen(?:ing|er) (?:call|interview|chat)\b|\b(?:hr|recruiter|recruiting team) (?:call|chat|intro)\b|\b(?:call|chat|intro) with (?:hr|our (?:hr|recruit\w+|talent)[^.!?]{0,20}|(?:a|the|your) recruiter)\b/i;

/** "Your interview", "schedule a first-round interview", "technical coffee chat", "Dear Candidate". */
const ABOUT_YOU = /\b(?:your|an?|the|this|schedul\w+|upcoming|virtual|zoom|phone|video|confirmed for)(?: [\w-]+){0,3} interview\b|\binterview (?:with|confirmation|invitation|invite|request|schedul\w+|slots?|times?|details)\b|\btopic: interview\b|\btechnical (?:coffee chat|chat|call|phone call|conversation|discussion)\b|\bdear (?:candidate|applicant)\b/i;
/** Wishing you luck, or telling you about theirs. */
const NOT_YOURS = /\bgood luck\b|\binformational interview\b|\b(?:other|upcoming|any|all|future) interviews\b|\binterviews? (?:elsewhere|at other)\b|\b(?:i|we) (?:had|did|went through)\b|\bif you (?:are|get|have)\b|\bonce you (?:get|have)\b/i;

const sentences = (text: string) => text.replace(/[ \t]+/g, " ").split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const cut = (s: string) => (s.length > 90 ? `${s.slice(0, 88).trimEnd()}…` : s);

export interface Said {
  kind: "interview" | "screen";
  /** The words it was read from. */
  quote: string;
}
/** In an email, "first rounds are in January" is about the season: it has to be about you. */
const TO_YOU = /\b(?:your|you for|invit\w+|schedul\w+|confirm\w*|selected|advanc\w+|pleased|excited to)\b/i;
/**
 * The first sentence that says this is an interview (or a recruiter screen) with you. `email`: a body, where a bare
 * "first round" isn't enough; a title, subject or calendar description is about the meeting itself.
 */
export function saysInterview(text: string, email = false): Said | undefined {
  for (const s of sentences(text)) {
    if (PRACTICE.test(s) || NOT_YOURS.test(s)) continue;
    const screen = SCREEN.exec(s);
    if (screen) return { kind: "screen", quote: cut(screen[0]) };
    const m = (!email || TO_YOU.test(s) ? ROUND.exec(s) : null) ?? ABOUT_YOU.exec(s);
    if (m) return { kind: "interview", quote: cut(m[0]) };
  }
  return undefined;
}

export const ROUNDS: [RegExp, string][] = [
  [/\bsuper ?days?\b/i, "Superday"],
  [/\bfinal[- ]rounds?\b/i, "Final round"],
  [/\b(?:third|3rd)[- ]rounds?\b/i, "Third round"],
  [/\b(?:second|2nd)[- ]rounds?\b/i, "Second round"],
  [/\b(?:first|1st)[- ]rounds?\b/i, "First round"],
];
export const roundOf = (text: string) => ROUNDS.find(([re]) => re.test(text))?.[1];
/** The summer a program is for, when the words name one ("2028 Summer Analyst"). */
export const summerIn = (text: string) => {
  const m = /\b(20[2-4]\d) (?:\w+ ){0,4}?(?:summer|analyst|intern\w*|first|1st|super)|\bsummer (20[2-4]\d)\b/i.exec(text);
  return m ? Number(m[1] ?? m[2]) : undefined;
};

/** Your thank-you after an interview: "Thanks for the interview", "taking the time to interview me". */
export function isInterviewThanks(text: string, subject = "") {
  const re = /\b(?:thanks|thank you)\b[^.!?\n]{0,70}\binterview(?:ing)?\b(?! (?:process|prep|tips|advice|questions|experience|season))|\binterview\b[^.!?\n]{0,20}\bthank(?:s| you)\b/i;
  return [subject, ...sentences(text.slice(0, 1500))].some((s) => re.test(s) && !/\bmock\b|\binformational\b|\badvice\b/i.test(s));
}

/** Their signature or title says they recruit, not bank ("Vice President, Human Resources", "Campus Recruiting"). */
export const HR = /\bhuman resources\b|\btalent (?:acquisition|partner|coordinator)\b|\b(?:campus|university|early career|graduate|student) (?:recruit\w+|relations|programs?|hiring)\b|\brecruit(?:er|ing (?:coordinator|manager|specialist|associate|team|lead))\b/i;

/** A short line of their signature, not a sentence about "our campus recruiting team". */
const signsAsHr = (text: string) => text.split("\n").slice(1).some((l) => l.trim().length <= 80 && !/[.!?]\s*$/.test(l.trim()) && HR.test(l) && !/\b(?:our|the|with|you)\b/i.test(l));

export interface MeetingMsg {
  /** ms. */
  at: number;
  dir: "in" | "out";
  subject: string;
  /** Their / your own words (quoted history cut). */
  text: string;
}
/** What the emails around a meeting say. Only this is kept (never the emails). */
export interface MeetingMail {
  v: number;
  /** Who wrote first in the thread that set it up. */
  started?: "you" | "them";
  /** That thread is about a program ("2028 Summer Analyst"), in their words. */
  role?: string;
  /** They called it an interview / a screen before it happened. */
  says?: Said;
  round?: string;
  summer?: number;
  /** They sign as HR / campus recruiting. */
  hr?: boolean;
  /** What your thank-you called it. */
  thanks?: "interview" | "chat";
}
export const MAIL_V = 1;
const DAY = 86_400_000;
const ROLE = /\b(?:summer|off-?cycle|full[- ]time|investment banking) (?:analyst|associate|intern\w*)\b|\binternship\b/i;

/** One meeting's emails with the people on its invite → what they say about it. */
export function readMeetingMail(threads: MeetingMsg[][], at: number): MeetingMail {
  const out: MeetingMail = { v: MAIL_V };
  const sorted = threads.map((t) => [...t].sort((a, b) => a.at - b.at)).filter((t) => t.length);
  // The thread that set it up: the one written in last before it started (at most 45 days before).
  const before = sorted.map((t) => ({ t, pre: t.filter((m) => m.at <= at) })).filter((x) => x.pre.length && at - x.pre[x.pre.length - 1].at <= 45 * DAY);
  before.sort((a, b) => b.pre[b.pre.length - 1].at - a.pre[a.pre.length - 1].at);
  const main = before[0];
  if (main) {
    const first = main.pre[0];
    out.started = first.dir === "out" ? "you" : "them";
    const theirs = main.pre.filter((m) => m.dir === "in");
    const subject = first.subject;
    if (out.started === "them") {
      const role = ROLE.exec(subject) ?? ROLE.exec(first.text.slice(0, 600));
      if (role) out.role = cut(role[0]);
    }
    // Their words, and the subject when they wrote it.
    const words: [string, boolean][] = [...(out.started === "them" ? [[subject, false] as [string, boolean]] : []), ...theirs.flatMap((m): [string, boolean][] => [[m.subject, false], [m.text.slice(0, 2500), true]])];
    for (const [w, email] of words) {
      const said = saysInterview(w, email);
      if (said && (!out.says || (said.kind === "screen" && out.says.kind !== "screen"))) out.says = said;
      if (said) out.round ??= roundOf(w);
      out.summer ??= summerIn(w);
    }
    if (theirs.some((m) => signsAsHr(m.text))) out.hr = true;
  }
  // Your first email to them after it started, within 3 days.
  const after = sorted.flat().filter((m) => m.dir === "out" && m.at > at && m.at - at <= 3 * DAY).sort((a, b) => a.at - b.at);
  for (const m of after) {
    if (isInterviewThanks(m.text, m.subject)) {
      out.thanks = "interview";
      break;
    }
    if (isThankYouText(m.text)) {
      out.thanks = "chat";
      break;
    }
  }
  for (const k of Object.keys(out) as (keyof MeetingMail)[]) if (out[k] === undefined) delete out[k];
  return out;
}
