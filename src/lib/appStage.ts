/**
 * Application news in an email, by fixed rules (owner, 2026-12-22: "work on application email / smart scanning… make
 * sure it can still send those push notifications"): an interview, a test or recorded interview to do (with its
 * deadline), an offer, a no, or "you finished the test". The server has no AI key, so it reads with these; the
 * dashboard's own scan (lib/appEmails.ts#kindOf) uses them when it has none either. Pure. `npm run check:stages`.
 *
 * Tuned on the owner's inbox (148 emails, kept out of the repo). When in doubt it says nothing: the dashboard's scan
 * still files the email. Never news: a newsletter about interviews, a student's mock, a feedback survey, a reminder of
 * how to prepare, or a firm that isn't on your list.
 */
import { firmOnList, flat, roleIn, shortRole, type AppliedBank } from "./appliedWatch";
import { canonBank, bookKey } from "./banks";
import { personalDomain } from "./offSheet";
import { programKind, summerOf } from "./programs";

export type StageKind = "interview" | "assessment" | "offer" | "rejection" | "done";

export interface StageNews {
  key: string;
  kind: StageKind;
  role?: string;
  summer?: number;
  /** "First round", "Second round", "Superday". */
  round?: string;
  /** Interview day and time as the email says it ("Thursday (12/17) at 2pm ET"). Missing = they're asking for your times. */
  when?: string;
  /** Test: the deadline (ISO), and how they said it ("72 hours"). */
  due?: string;
  dueText?: string;
}

/** Companies that run the tests: whatever they send about an interview is one you record alone. */
const VENDOR = /(?:^|\.)(?:hirevue|modernhire|criteriacorp|shl|alex|cappfinity|cappassessments|pymetrics|codility|hackerrank|codesignal|talogy|aon|harver|plum)\.(?:com|io|ai|net)$/i;

/** Sentences that only say what could happen ("if you are not selected…", "this is not an offer of employment"). */
const MAYBE = /\b(?:if|should you|may|might|unless|whether|failure to|in the event)\b/i;

const REJECT = [
  /\bregret (?:to (?:inform|let|tell|advise)|that)\b/i,
  /\b(?:not|unable to|won't|cannot) (?:to )?(?:be )?(?:able to )?(?:proceed|progress|mov|advanc)(?:e|ing)?\b(?! (?:your|the) assessment)/i,
  /\b(?:other|another) (?:candidates?|applicants?)\b/i,
  /\bunable to (?:invite|offer|accommodate|consider)\b/i,
  /\bnot (?:been )?(?:selected|successful|shortlisted)\b/i,
  /\bno longer (?:under consideration|being considered|considering)\b/i,
  /\bunfortunately\b.{0,120}\b(?:application|candidacy|position|role|program|spot|offer|time)\b/i,
];
/** "Due to the volume of applications we are unable to reply to everyone" isn't a no. */
const NOT_A_NO = /\bunable to (?:respond|reply|provide|contact|give|answer|return)\b|\bonly (?:those|candidates|applicants)\b|\b(?:late|incomplete) applications?\b/i;

const OFFER = /\b(?:pleased|delighted|happy|excited|thrilled) to (?:offer you|extend (?:you )?an offer|make you an offer)\b|\b(?:extend|extending) (?:to )?(?:you )?(?:an|our|a formal|a verbal) offer\b|\boffer of (?:employment|internship)\b|\byour offer letter\b/i;
/** "Pleased to offer you an interview / a place at our event", "this is not an offer of employment". */
const OFFER_OF_OTHER = /\b(?:not|cannot|never|before|without)\b[^.!?]{0,60}\boffer\b|\boffer you (?:an?|the)(?: \S+){0,4} (?:interview|superday|opportunity|chance|place|spot|slot|seat|time|call|discount)\b/i;

const RECORDED = /\bon[- ]demand\b|\b(?:pre-?)?recorded (?:video )?(?:interview|responses?)\b|\bhire ?vues?\b|\bvirtual recruiter\b|\b(?:complete|submit|take)\b[^.!?]{0,40}\bvideo (?:interview|assessment)\b/i;
const TEST = /\b(?:online|aptitude|cognitive|numerical|skills|situational|behaviou?ral|insight|first stage|candidate|psychometric)\b[^.!?]{0,30}\bassessments?\b|\bassessments? invitation\b|\b(?:complete|start|take|finish)\b[^.!?]{0,60}\b(?:assessments?|aptitude test|game-based)\b|\bnext steps for\b/i;
/** They want it done, by you. */
const TO_DO = /\b(?:complete|required|invit(?:e|ed|ing|ation)|deadline|expires?|must|click|start your|submit)\b/i;

const MEET_YOU = /\b(?:invit(?:e|ed|ing)|like to|schedul(?:e|ed|ing)|selected|advanc(?:e|ed|ing)|confirm(?:ed|ing|ation)?|moved?|pleased|excited)\b[^.!?]{0,110}\b(?:interviews?|super ?days?|meet with (?:another|the|our|other))\b/i;
const SUBJECT_INTERVIEW = /\b(?:first|second|third|final|1st|2nd|3rd)[- ]rounds?\b|\bsuper ?day\b(?! reps)|\binterview (?:confirmation|invitation|invite|request|schedul\w+)\b|\binvitation to interview\b|\bconfirmed:.*\binterview\b/i;

/** The test is behind you: stops the "due tomorrow" reminder. */
const DONE = /\b(?:interview|assessments?|responses?|cover letter|test)\b[^.!?]{0,40}\b(?:has been|have been|was|were|is)\b[^.!?]{0,20}\b(?:submitted|completed?|received)\b|\bassessments? completed\b|\bthank you (?:again )?for (?:taking the time to )?(?:complet|submitt|record)(?:e|ing) (?:the|your|our)\b[^.!?]{0,40}\b(?:interview|assessments?)\b/i;
/** About tests and interviews in general, or an event: not news on your application. */
const GENERAL_SUBJECT = /\bmocks?\b|\bsurvey\b|\bfeedback\b|\bsupport hub\b|\btips\b|\bquestions?\b|\bprep(?:are|aring|aration)?\b(?! program)|\bwebinar\b|\bworkshop\b|\binfo(?:rmation)? session\b|\bnewsletter\b|\brecruiting update\b|\bnew (?:summer|applications?)\b|\bthanks? (?:you )?for the interview\b|^(?:automatic reply|out of office|invitation: )/i;

const ROUND: [RegExp, string][] = [
  [/\bsuper ?days?\b/i, "Superday"],
  [/\bfinal[- ]rounds?\b/i, "Final round"],
  [/\b(?:third|3rd)[- ]rounds?\b/i, "Third round"],
  [/\b(?:second|2nd)[- ]rounds?\b/i, "Second round"],
  [/\b(?:first|1st)[- ]rounds?\b/i, "First round"],
];
export const roundIn = (s: string) => ROUND.find(([re]) => re.test(s))?.[1];

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const DAY = "(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?";
const DATE = `(?:${MONTH}\\.? \\d{1,2}(?: ?(?:st|nd|rd|th))?(?:,? 20\\d\\d)?|\\(?\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\)?)`;
const CLOCK = "\\d{1,2}(?::\\d{2})? ?[AaPp]\\.?[Mm]\\.?";
const ZONE = "(?: ?\\(?(?:[ECMP][SD]?T|(?:Eastern|Central|Mountain|Pacific)(?: (?:Standard |Daylight )?Time)?(?: - US & Canada| \\(US & Canada\\))?)\\b\\)?)?";
const WHEN = [new RegExp(`\\b(?:${DAY},? )?${DATE},?(?: (?:at|from|@|-|–))? ${CLOCK}(?: ?[-–] ?${CLOCK})?${ZONE}`, "g"), new RegExp(`\\b${CLOCK}(?: ?[-–] ?${CLOCK})?${ZONE} on (?:${DAY},? )?${DATE}`, "g")];
const SET = /\bconfirm|\bscheduled\b|\binvite for\b|\bis set\b|\bsee you\b|\blooking forward to (?:speaking|talking|meeting)\b/i;
const PICK = /\b(?:preferred|choose|select|pick|which)\b[^.!?]{0,40}\b(?:times?|slots?)\b|\b(?:slots?|times?) below\b|\b(?:your|full) availability\b/i;

/** The one time the email sets, or nothing when it offers several or asks for yours. */
function whenIn(text: string): string | undefined {
  if (!SET.test(text) || PICK.test(text)) return undefined;
  const found = new Set(WHEN.flatMap((re) => [...text.matchAll(re)].map((m) => m[0].replace(/\s+/g, " ").replace(/(\d) (st|nd|rd|th)\b/, "$1$2").trim())));
  // The same time said twice in two ways ("Thursday (12/17) at 2pm ET … 2:00 PM"): the longest wording.
  return found.size && found.size <= 2 ? [...found].sort((a, b) => b.length - a.length)[0].replace(/(\d)\.$|\.$/, "$1").slice(0, 80) : undefined;
}

const HOUR = 3_600_000;
/** The deadline: "within 72 hours", "you have 5 calendar days", "until 12/8/2026 7:38 PM Central Time". */
function dueIn(text: string, sent: number): { due?: string; dueText?: string } {
  const abs = text.match(new RegExp(`\\b(?:until|by|before|no later than|expires? (?:on|at)?|deadline(?: is|:)?|due(?: on| by)?)[ :]+(?:${DAY},? )?(${DATE})(?:,?(?: at)? (${CLOCK})(${ZONE}))?`, "i"));
  if (abs) {
    const d = abs[1].replace(/[()]/g, "").replace(/(\d) ?(?:st|nd|rd|th)\b/, "$1");
    const year = new Date(sent).getUTCFullYear();
    const withYear = /\b20\d\d\b/.test(d) ? d : /^\d+\/\d+$/.test(d) ? `${d}/${year}` : /^\d/.test(d) ? d : `${d}, ${year}`;
    // End of that day in the US unless they give a time (Pacific when they name no zone).
    const off = /\bE[SD]?T|Eastern/i.test(abs[3] ?? "") ? 5 : /\bC[SD]?T|Central/i.test(abs[3] ?? "") ? 6 : /\bM[SD]?T|Mountain/i.test(abs[3] ?? "") ? 7 : 8;
    let t = Date.parse(`${withYear} ${(abs[2] ?? "11:59 PM").replace(/\./g, "").replace(/(\d)([ap]m)/i, "$1 $2")} UTC`) + off * HOUR;
    if (t < sent - 200 * 24 * HOUR) t += 365 * 24 * HOUR;
    // The day before the email, or months out: not this test's deadline.
    if (t > sent && t < sent + 60 * 24 * HOUR) return { due: new Date(t).toISOString(), dueText: `${abs[1]}${abs[2] ? ` ${abs[2]}${abs[3] ?? ""}` : ""}`.replace(/\s+/g, " ").trim() };
  }
  const rel = text.match(/\b(?:within|have|in|next|expires? (?:in|after)|you have)(?: the)?(?: next)? (\d{1,3}|one|two|three|four|five|seven|ten|fourteen)(?: \((\d{1,3})\))? (?:calendar |business |working )?(hours?|days?|weeks?)\b/i);
  if (!rel) return {};
  const word: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, ten: 10, fourteen: 14 };
  const n = Number(rel[2] ?? rel[1]) || word[rel[1].toLowerCase()] || 0;
  const ms = n * (/^hour/i.test(rel[3]) ? HOUR : /^day/i.test(rel[3]) ? 24 * HOUR : 7 * 24 * HOUR);
  return ms > 0 && ms <= 45 * 24 * HOUR ? { due: new Date(sent + ms).toISOString(), dueText: `${n} ${rel[3].toLowerCase()}` } : {};
}

const isNo = (sentence: string) => REJECT.some((re) => re.test(sentence)) && !MAYBE.test(sentence) && !NOT_A_NO.test(sentence);

/** What the email says, whoever it's from. `vendor` = sent by a testing company. */
export function stageOf(subject: string, text: string, vendor = false): StageKind | null {
  const s = flat(subject);
  if (GENERAL_SUBJECT.test(s)) return DONE.test(s) ? "done" : null;
  const t = flat(text).slice(0, 3500);
  const sentences = t.split(/(?<=[.!?])\s+/);
  const says = (re: RegExp, not?: RegExp) => sentences.some((x) => re.test(x) && !MAYBE.test(x) && !(not && not.test(x)));
  if (sentences.some(isNo)) return "rejection";
  if (says(OFFER, OFFER_OF_OTHER) && !/\bnot an offer\b/i.test(s)) return "offer";
  if (DONE.test(s) || (says(DONE) && !says(/\b(?:invite you to|to complete|please complete)\b/i))) return "done";
  const recorded = RECORDED.test(s) || says(RECORDED);
  if ((vendor || recorded || TEST.test(s) || says(TEST)) && (TO_DO.test(s) || TO_DO.test(t))) return "assessment";
  if (vendor) return null;
  if (SUBJECT_INTERVIEW.test(s) || says(MEET_YOU)) return "interview";
  return null;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Senders that write for many firms: the firm is in their display name, subject or text. */
const PLATFORM = /(?:^|\.)(?:myworkday|myworkdayjobs|greenhouse|greenhouse-mail|lever|icims|taleo|tal|successfactors|oraclecloud|avature|eightfold|smartrecruiters|ashbyhq|jobvite|brassring|yello|recsolu|paylocity|calendly|goodtime|ocs)\.(?:com|net|io|co|ai)$/i;

/** The firm on your list it's about. A sender at some other company never counts, whatever firms the email names (newsletters, prep courses). */
function firmFor(from: string, subject: string, text: string, banks: AppliedBank[]): string | undefined {
  const host = (from.match(/@([a-z0-9.-]+)/i)?.[1] ?? "").toLowerCase();
  if (!host) return undefined;
  if (VENDOR.test(host) || PLATFORM.test(host)) return firmOnList(from, subject, text, banks);
  if (personalDomain(host)) return undefined;
  // "pat@solomonpartners.com", "kim@bdocap.com" (BDO Capital Advisors): the address, never the display name.
  const direct = firmOnList(from.match(/[^\s<]+@[^\s>]+/)?.[0] ?? "", "", "", banks);
  if (direct) return direct;
  const word = squash(host.split(".").slice(-2, -1)[0] ?? "");
  const near = banks.filter((b) => {
    const full = squash(b.name);
    const canon = squash(canonBank(b.name));
    return (word.length >= 5 && full.startsWith(word)) || (canon.length >= 5 && word.startsWith(canon));
  });
  return new Set(near.map((b) => bookKey(b.key))).size === 1 ? near[0].key : undefined;
}

/** The application news in one email, or null. `text` = their own words (quoted history removed). */
export function readStage(e: { from: string; subject: string; text: string; at: string | number }, banks: AppliedBank[]): StageNews | null {
  const subject = flat(e.subject);
  const host = (e.from.match(/@([a-z0-9.-]+)/i)?.[1] ?? "").toLowerCase();
  const text = flat(e.text).slice(0, 3500);
  const reply = /^(?:re|aw)\s*:/i.test(subject) && !/no-?reply/i.test(e.from);
  let kind = stageOf(subject, e.text, VENDOR.test(host));
  if (!kind) return null;
  const when = kind === "interview" ? whenIn(text) : undefined;
  // A reply in the scheduling thread carries the same subject: news only when it sets the time, or changes the outcome.
  if (reply && (kind === "assessment" || (kind === "interview" && !when))) kind = null;
  if (!kind) return null;
  const key = firmFor(e.from, subject, text, banks);
  if (!key) return null;
  // A no often goes on to name what to apply for next ("we encourage you to apply for our 2028 Summer Analyst roles").
  const parts = text.split(/(?<=[.!?])\s+/);
  const no = kind === "rejection" ? parts.findIndex(isNo) : -1;
  // A program only the subject names ("… | Sophomore Summit Update") matters: a no there isn't a no to the Summer Analyst seat.
  const role = roleIn(subject, no >= 0 ? parts.slice(0, no + 1).join(" ") : text) ?? (/\b(?:insights?|sophomores?|summit|diversity|freshm[ae]n|leadership)\b/i.test(subject) && programKind({ role: subject }) === "insight" ? subject : undefined);
  // "Class of 2029" is a graduation year, not the summer.
  const summer = summerOf({ role: (role ?? subject).replace(/\bclass of 20\d\d\b/gi, " ") });
  const round = kind === "interview" ? (roundIn(subject) ?? roundIn(text)) : undefined;
  return {
    key,
    kind,
    ...(role ? { role: shortRole(role) } : {}),
    ...(summer ? { summer } : {}),
    ...(round ? { round } : {}),
    ...(when ? { when } : {}),
    ...(kind === "assessment" ? dueIn(text, typeof e.at === "number" ? e.at : Date.parse(e.at)) : {}),
  };
}
