/**
 * Tags on every outreach email (owner, 2026-12-27: "tagged with 'tailored - v1' … along with 'fellow bruin' (under the
 * category 'same uni')"), for Analytics. They live in the dashboard only: nothing is written to Gmail.
 *
 * A tag says what the EMAIL says, read from its own subject and text, never from the settings of the day. So the same
 * rules tag emails already sent (text read from Gmail, `contact.emailTags`) and ones about to go (the draft, read live),
 * and changing your wording later never re-labels old emails.
 *
 * WHEN THE TAILORED WORDING CHANGES: add a line at the top of `TAILORED` ("tailored-v2") with words only the new wording has,
 * keep the old lines, and change the matching examples in check:tags (it fails while the app writes a tailored email no
 * version recognizes). A wording you write yourself in the dashboard gets its own tag in Analytics → "Your own tags".
 * Pure; covered by `npm run check:tags`.
 */
import type { Contact, Settings } from "./types";
import { findMatch, rulesOf } from "./outreach";
import { hooksOf } from "./hooks";
import { replyState } from "./engagement";
import { isThankYouText } from "./chatEvidence";
import { isInterviewThanks } from "./meetingWords";
import { daysAfterMeeting, meetingsOf, timelineOf, type EmailKind } from "./emailTimeline";
import { wasSent } from "./experiments";

/** Raise when a rule below changes, so sent emails are read and tagged again. */
export const TAGGER = 3;

/* ---------------- the tags ---------------- */

export type TagCategory = "approach" | "connection" | "ask" | "opener" | "extra" | "followup" | "yours";
export const CATEGORIES: { id: TagCategory; label: string }[] = [
  { id: "approach", label: "Approach" },
  { id: "connection", label: "Connection" },
  { id: "ask", label: "Ask" },
  { id: "opener", label: "Opener" },
  { id: "extra", label: "Also in the email" },
  { id: "followup", label: "Follow-up wording" },
  { id: "yours", label: "Your own tags" },
];

export interface EmailTag {
  /** Stable: "tailored-v1", "tie-school", "own-<rule id>". */
  id: string;
  label: string;
  category: TagCategory;
  /** Inside Connection: "Same uni" / "Other uni" / … */
  group?: string;
}

/** A tag of your own: a name and words that are in the email ("…" = anything in between). */
export interface TagRule {
  id: string;
  label: string;
  phrase: string;
  category: Extract<TagCategory, "approach" | "yours">;
}

/** Every tailored wording there has been, newest first. The first one that matches is the email's version. */
export const TAILORED: { id: string; label: string; since: string; match: RegExp }[] = [
  { id: "tailored-v1", label: "tailored - v1", since: "2026-10-01", match: /\byour path (?:from\b.{3,220}?\bto\b.{2,140}?|through\b.{3,140}?)\b(?:stood out|made me)\b/i },
  // Off unless you turn it on for one person on Drafts.
  { id: "tailored-question", label: "tailored - question", since: "2026-12-26", match: /\bI (?:saw|noticed) (?:that you|this deal|.{3,80} on your profile)\b[^?]{3,260}\?/i },
  // Lines written by hand about that one person, seen in the owner's own sent mail (checked 2026-12-27).
  { id: "tailored-other", label: "tailored - by hand", since: "2026-10-01", match: /\byour journey from\b.{3,120}?\bto\b|\bshaped your path to\b|\bI noticed (?:that )?you (?:were|are) an?\b|\babout your work (?:in|on)\b.{3,80}?\bat\b/i },
];

const TEMPLATE = /interested in learning more about (?:\w+ ){0,3}investment banking|hear more about your journey|interested in learning more about .{3,60} at |wanted to reach out (?:to you )?(?:specifically )?to learn more|differentiated insights|speak with someone else|most meaningful high school experiences|love to hear about your journey|close relationship between our schools|traditionally targeted by investment banks/i;

const flat = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, words: string) => !!words.trim() && new RegExp(`(?<![A-Za-z])${esc(flat(words))}(?![A-Za-z])`, "i").test(text);
/** Your phrase as a pattern: case, spacing and quote marks don't matter; "…" or "..." stands for anything (up to 200 characters). */
const phraseRe = (phrase: string) => new RegExp(flat(phrase).split(/\s*(?:…|\.{3})\s*/).filter(Boolean).map(esc).join(".{0,200}?"), "i");
export const validRule = (r: Pick<TagRule, "label" | "phrase">) => !!r.label.trim() && flat(r.phrase).replace(/…|\.{3}/g, "").trim().length >= 6;

const lower = (t: string) => t.replace(/\b[A-Z][a-z]+/g, (w) => w.toLowerCase());
const GROUP = { same: "Same uni", other: "Other uni", place: "Background", none: "No tie" } as const;
export const GROUPS: string[] = Object.values(GROUP);

/** Every tag an email can have with your settings, in the order Analytics lists them. */
export function tagList(s: Settings): EmailTag[] {
  const r = rulesOf(s);
  const p = s.profile;
  const nick = lower(p.schoolNickname || `${p.school || "school"} student`);
  const conn = (id: string, label: string, group: string): EmailTag => ({ id, label, category: "connection", group });
  return [
    ...rulesFor(s).filter((x) => x.category === "approach").map((x): EmailTag => ({ id: x.id, label: x.label, category: "approach" })),
    ...TAILORED.map((t): EmailTag => ({ id: t.id, label: t.label, category: "approach" })),
    { id: "template", label: "template", category: "approach" },
    { id: "other-wording", label: "other wording", category: "approach" },
    conn("tie-school", `fellow ${nick}`, GROUP.same),
    ...(r.grad.name.trim() ? [conn("tie-grad", `fellow ${nick} (${r.grad.name})`, GROUP.same)] : []),
    ...(r.city.label.trim() ? [conn("tie-city", `fellow ${r.city.label} student`, GROUP.other)] : []),
    ...(r.system.label.trim() ? [conn("tie-system", `fellow ${r.system.label} student`, GROUP.other)] : []),
    ...(r.state.label.trim() ? [conn("tie-state", `fellow ${r.state.label} student`, GROUP.other)] : []),
    conn("tie-hometown", r.hometown.demonym.trim() ? `fellow ${lower(r.hometown.demonym.trim())}` : "same hometown", GROUP.place),
    ...(r.heritage.word.trim() ? [conn("tie-heritage", `fellow ${r.heritage.word.trim()}`, GROUP.place)] : []),
    conn("tie-sport", "same sport", GROUP.place),
    conn("tie-volunteer", "same volunteering", GROUP.place),
    conn("tie-major", "same major", GROUP.place),
    conn("tie-other", "something else you share", GROUP.place),
    conn("tie-none", "standard", GROUP.none),
    { id: "ask-busy", label: "“I know that as a …”", category: "ask" },
    { id: "ask-week", label: "“a call this week or next”", category: "ask" },
    { id: "ask-short", label: "“if you happen to be available”", category: "ask" },
    { id: "opener-week", label: "“hope your week is going well”", category: "opener" },
    { id: "opener-well", label: "“hope this email finds you well”", category: "opener" },
    { id: "opener-doing", label: "“hope you're doing well”", category: "opener" },
    ...hookLines(s).map((h): EmailTag => ({ id: h.id, label: `${h.name} line`, category: "extra" })),
    { id: "tech-hook", label: "Tech line (deals)", category: "extra" },
    { id: "tech-startup", label: "Tech line (startup)", category: "extra" },
    { id: "journey", label: "“shaped that journey”", category: "extra" },
    { id: "chat-mention", label: "names someone you talked to", category: "extra" },
    { id: "followup-usual", label: "usual follow-up", category: "followup" },
    { id: "followup-new", label: "new follow-up", category: "followup" },
    { id: "followup-other", label: "other follow-up", category: "followup" },
    { id: "applied-line", label: "says you applied", category: "followup" },
    ...rulesFor(s).filter((x) => x.category === "yours").map((x): EmailTag => ({ id: x.id, label: x.label, category: "yours" })),
  ];
}

/**
 * The line about yourself, per team ("Hooks" in Settings → Email): every hook you wrote is found by its own words, so this
 * works for any field. The two tech ones keep their fixed tags, which also know the older wording.
 */
function hookLines(s: Settings): { id: string; name: string; words: string }[] {
  return hooksOf(s)
    .map((h) => ({
      id: `about-${h.id}`,
      name: h.name,
      // Its longest stretch without blanks, up to ten words of it.
      words: flat(h.text.split(/\{\{.*?\}\}|\[\[[\s\S]*?\]\]/).sort((a, b) => b.length - a.length)[0] ?? "").split(" ").slice(0, 10).join(" ").replace(/[.,;:]+$/, ""),
    }))
    .filter((h) => h.words.length >= 15 && !ABOUT_TECH.some((re) => re.test(flat(hooksOf(s).find((x) => `about-${x.id}` === h.id)!.text))));
}
const ABOUT_TECH = [/\bworked on multiple tech deals\b/i, /\bstrong interest in the tech sector\b/i];
/** Tags that are a line about yourself. */
export const aboutYou = (s: Settings) => [...hookLines(s).map((h) => h.id), "tech-hook", "tech-startup"];

const rulesFor = (s: Settings): TagRule[] => (s.emailTagRules ?? []).filter(validRule);

/** What the stored tags were made with: when it changes, sent emails are read again. */
export function taggerKey(s: Settings): string {
  const r = rulesOf(s);
  const p = s.profile;
  const text = JSON.stringify([p.school, p.schoolNickname, r.grad.name, r.city.label, r.system.label, r.state.label, r.hometown.demonym, r.heritage.word, r.volunteer.map((v) => v.mine), hookLines(s).map((h) => [h.id, h.words]), rulesFor(s).map((x) => [x.id, x.phrase, x.category])]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${TAGGER}:${h.toString(36)}`;
}

/** "I talked to Maya", "I recently had a great conversation with Maya" (a name, not "you" or "a few people"). */
const MENTION = /\b(?:I|we) (?:was |were |recently |just |had |have )*(?:(?:spoke|spoken|chatted|talked|chatting|speaking|talking) (?:with|to)|(?:a )?(?:\w+ )?(?:conversation|chat|call) with) (?!(?:you|an?|some|the|several|other)\b)[A-Z]/;

/** The tags of a first email, from its subject and text. */
export function tagFirst(subject: string, text: string, s: Settings): string[] {
  const t = flat(text);
  const all = `${flat(subject)} | ${t}`;
  const r = rulesOf(s);
  const p = s.profile;
  const nick = p.schoolNickname || `${p.school || "school"} student`;
  const out: string[] = [];

  // Connection first: a tie in the email is also what makes a plain one "template" and not "other wording".
  const school = p.school.trim();
  const heritage = r.heritage.word.trim();
  const ties: string[] = [];
  const grad = r.grad.name.trim();
  // "Fellow Bruin", "Fellow Chinese Bruin", "as a fellow Bruin" / "seeing how you also went to UCLA".
  const fellow = (w: string) => !!w.trim() && new RegExp(`\\bfellow (?:${heritage ? `${esc(heritage)} ` : "(?!)"})?${esc(flat(w))}(?![A-Za-z])`, "i").test(all);
  if (grad && new RegExp(`\\b(?:from|graduating from|went to) (?:the )?(?:${esc(school)} )?${esc(grad)}\\b`, "i").test(t)) ties.push("tie-grad");
  else if (fellow(nick) || (school && new RegExp(`\\balso (?:went to|attended|studied at) ${esc(school)}(?![A-Za-z])`, "i").test(t))) ties.push("tie-school");
  for (const k of ["city", "system", "state"] as const) {
    const label = r[k].label.trim();
    if (label && (fellow(`${label} student`) || new RegExp(`\\balso went to (?:an? ${esc(label)}|(?:school|college) in ${esc(label)})(?![A-Za-z])`, "i").test(t))) ties.push(`tie-${k}`);
  }
  if (fellow(r.hometown.demonym) || /\b(?:someone else (?:from|who lived in) my hometown|being from .{3,40} myself)\b/i.test(t)) ties.push("tie-hometown");
  if (heritage && (has(t, `being ${heritage} myself`) || new RegExp(`(?:^|fellow )${esc(heritage)}\\b.*\\bseeking to connect`, "i").test(flat(subject)))) ties.push("tie-heritage");
  // "Seeing as how you attended USC": the school is named, not the group it is in.
  const at = t.match(/\byou (?:also )?(?:attended|went to|studied at|graduated from) (?:the )?([^,.;]{2,60})/i)?.[1];
  if (at && !ties.length) {
    const k = (["city", "system", "state"] as const).find((x) => r[x].label.trim() && findMatch(r[x].match, at));
    if (k) ties.push(`tie-${k}`);
  }
  if (/\bnoticed that you also played\b/i.test(t)) ties.push("tie-sport");
  if (/\bmost meaningful high school experiences was\b/i.test(t) || r.volunteer.some((v) => v.mine.trim().length > 8 && has(t, v.mine))) ties.push("tie-volunteer");
  if (/\balso majored in\b/i.test(t)) ties.push("tie-major");
  // "Fellow CFA Member Seeking to Connect": a tie none of the rules know.
  if (!ties.length && /^fellow .{2,40} seeking to connect/i.test(flat(subject))) ties.push("tie-other");

  const own = rulesFor(s).filter((x) => phraseRe(x.phrase).test(all));
  const mine = own.find((x) => x.category === "approach");
  const version = TAILORED.find((v) => v.match.test(t));
  out.push(mine?.id ?? version?.id ?? (TEMPLATE.test(t) || ties.length ? "template" : "other-wording"));
  out.push(...(ties.length ? ties : ["tie-none"]));

  if (/\bplace a lot of value on your time\b/i.test(t)) out.push(/\bsometime this week or next week\b/i.test(t) ? "ask-week" : "ask-busy");
  else if (/\bif you happen to be available\b/i.test(t)) out.push("ask-short");
  if (/\bhope your week (?:is|has been) going well\b/i.test(t)) out.push("opener-week");
  else if (/\bhope this (?:email|message) finds you well\b/i.test(t)) out.push("opener-well");
  else if (/\bhope (?:you're|you are) doing well\b/i.test(t)) out.push("opener-doing");
  const line = hookLines(s).find((h) => has(t, h.words));
  if (line) out.push(line.id);
  else if (ABOUT_TECH[0].test(t)) out.push("tech-hook");
  else if (ABOUT_TECH[1].test(t)) out.push("tech-startup");
  if (/\bshaped (?:that|your) journey\b/i.test(t)) out.push("journey");
  if (MENTION.test(t)) out.push("chat-mention");
  out.push(...own.filter((x) => x.category === "yours").map((x) => x.id));
  return out;
}

/** The tags of a follow-up. */
export function tagFollowUp(subject: string, text: string, s: Settings): string[] {
  const t = flat(text);
  const out: string[] = [];
  if (/\banswering one question by email\b|\bsomeone else on your team you'd suggest\b/i.test(t)) out.push("followup-new");
  else if (/\b(?:follow(?:ing)? up|check in) (?:again )?on (?:my last email|your (?:availability|schedule))\b|\bcheck in again on your\b/i.test(t)) out.push("followup-usual");
  else if (/\bfollow(?:ing)? up\b/i.test(t)) out.push("followup-other");
  if (MENTION.test(t)) out.push("chat-mention");
  if (/\bI(?:'ve| have)? (?:recently |just |also )?applied (?:for|to)\b/i.test(t)) out.push("applied-line");
  out.push(...rulesFor(s).filter((x) => x.category === "yours" && phraseRe(x.phrase).test(`${flat(subject)} | ${t}`)).map((x) => x.id));
  return out;
}

/* ---------------- one person's emails ---------------- */

/** A sent email as read from Gmail (never stored whole). */
export interface SentEmail {
  id: string;
  at: string;
  subject: string;
  text: string;
  /** Gmail's thread id. */
  thread?: string;
}
export interface TaggedEmail {
  id: string;
  at: string;
  /**
   * What its own words say it is. "cold" = none of the others: whether it really was a cold email depends on what came before
   * it (lib/emailTimeline.ts). "known" = someone introduced you, or you'd talked before.
   */
  kind: "cold" | "session" | "thanks" | "interview" | "known" | "holiday";
  /** Tags if it is the first email, and if it is a follow-up: which one it is depends on the order. */
  first: string[];
  followUp: string[];
  thread?: string;
  /** The subject starts with "Re:". */
  re?: boolean;
  /** Words before the sign-off, and whether they ask something. */
  words?: number;
  asks?: boolean;
  /** It says "today" (0) or "yesterday" (1). */
  said?: 0 | 1;
}
export interface EmailTags {
  key: string;
  /** When Gmail was last read for them. */
  at: string;
  /** Oldest first. Empty = nothing found in Gmail's sent mail. */
  emails: TaggedEmail[];
  /** When they wrote to you, oldest first (no calendar answers or out-of-office). Undefined = read before 2027. */
  replies?: { at: string; thread?: string }[];
}

const KNOWN = /\b(?:connecting me with|introducing me to|putting me in touch with|referred me to you)\b|\b(?:suggested|recommended) (?:that )?I (?:reach out|contact|talk|speak|connect)\b|\bI don't know if you remember\b|\bcontinue (?:that|our) conversation\b/i;

const FEAST = "(?:thanksgiving|holidays?(?: season)?|christmas|hanukkah|lunar new year|new year)";
const GREETING = new RegExp(`\\b(?:happy|merry|warm|wonderful)\\b.{0,20}\\b${FEAST}\\b`, "i");
const TODAY = new RegExp(`\\bwith ${FEAST} (?:being today|(?:right )?around the corner|coming up|approaching|here)\\b`, "i");
const WISHES = new RegExp(`\\bwish(?:ing)? you\\b.{0,40}\\b(?:happy|merry|wonderful|great|warm)\\b.{0,20}\\b${FEAST}\\b`, "i");

/** The email without its sign-off and signature. */
const body = (text: string) => text.split(/\n\s*(?:best|thanks|thank you|many thanks|sincerely|(?:kind |warm |best )?regards|cheers|warmly)(?: again)?[,.!]\s*(?:\n|$)/i)[0];

export function tagSent(m: SentEmail, s: Settings): TaggedEmail {
  const t = flat(m.text);
  const re = /^\s*re:/i.test(m.subject);
  const thanks = isThankYouText(m.text);
  // "Thank you for the interview invitation" comes before one, not after.
  const interview = isInterviewThanks(m.text.replace(/\binterview (?:invit\w+|request|opportunity|details|confirmation|times?|slots?)\b/gi, ""), re ? "" : m.subject);
  const kind: TaggedEmail["kind"] =
    (!re && GREETING.test(m.subject)) || TODAY.test(t)
      ? "holiday"
      : /\bgreat (?:meeting|connecting with) you at\b/i.test(t)
        ? "session"
        : KNOWN.test(t) || /\breferred by\b/i.test(m.subject)
          ? "known"
          : interview
            ? "interview"
            : thanks
              ? "thanks"
              : // A cold email or a follow-up in December may end with wishes too.
                WISHES.test(t) && !/\bmy name is\b|\bfollow(?:ing)? up\b/i.test(t)
                ? "holiday"
                : "cold";
  const own = flat(body(m.text));
  return {
    id: m.id,
    at: m.at,
    kind,
    first: kind === "cold" ? tagFirst(m.subject, m.text, s) : [],
    followUp: kind === "cold" ? tagFollowUp(m.subject, m.text, s) : [],
    ...(m.thread ? { thread: m.thread } : {}),
    ...(re ? { re } : {}),
    words: own ? own.split(" ").length : 0,
    ...(own.includes("?") ? { asks: true } : {}),
    ...(/\b(?:today|tonight|this (?:morning|afternoon)|earlier this)\b/i.test(own) ? { said: 0 as const } : /\byesterday\b/i.test(own) ? { said: 1 as const } : {}),
  };
}

/** Which people's mail to read: emailed (or interviewed you), and never read, read with older rules, or in touch since. */
export function tagDue(c: Contact, key: string): boolean {
  if (!c.email || !/@/.test(c.email) || !(wasSent(c) || c.interviews?.length || c.lastEmailedAt)) return false;
  const e = c.emailTags;
  if (!e || e.key !== key) return true;
  const last = [c.lastEmailedAt, c.lastTouchAt, c.sentAt, c.lastHeardAt, c.repliedAt].filter((d): d is string => !!d).sort().pop();
  return !!last && Date.parse(last) > Date.parse(e.at);
}

/**
 * Go through everyone, a few per call, until all are done (owner, 2026-12-27: tags fill in by themselves). Whoever a call
 * hands back goes to the end of the line; a call that brings nothing back is Gmail asking to slow down, so it waits, a
 * little longer each time, and stops after `tries` of those in a row. `call` answers with who is done, or null to stop.
 * Returns how many are left.
 */
export async function readInTurns<P extends { contactId: string }>(people: P[], call: (some: P[]) => Promise<string[] | null>, wait: (ms: number) => Promise<unknown>, size = 10, tries = 3): Promise<number> {
  let line = [...people];
  const back = new Map<string, number>();
  let slow = 0;
  let skipped = 0;
  while (line.length) {
    const some = line.slice(0, size);
    const done = await call(some);
    if (!done) break;
    const ok = new Set(done);
    line = line.slice(size);
    if (some.some((p) => ok.has(p.contactId))) slow = 0;
    else if (++slow >= tries) return skipped + some.length + line.length;
    else await wait(slow * 15_000);
    for (const p of some.filter((x) => !ok.has(x.contactId))) {
      const n = (back.get(p.contactId) ?? 0) + 1;
      back.set(p.contactId, n);
      // Someone who fails every time isn't worth holding up the rest: the next sync tries again.
      if (n < tries) line.push(p);
      else skipped++;
    }
  }
  return skipped + line.length;
}

export type RowKind = EmailKind;
export const isCold = (r: Pick<EmailRow, "kind">) => r.kind === "first" || r.kind === "followup";
export interface EmailRow {
  contact: Contact;
  /** Unique, and how opens are looked up: "contact:step" for cold emails, "contact:@message" for the rest. */
  key: string;
  /** When it went out; undefined = about to be sent. */
  at?: string;
  kind: RowKind;
  /** 0 = first email, n = follow-up #n. */
  step: number;
  tags: string[];
  /** Read from Gmail, or from the draft in the dashboard (nothing read from Gmail yet, or not sent yet). */
  from: "gmail" | "draft" | "none";
  /** What THIS email got. engaged / quiet = they answered it. */
  outcome: "engaged" | "quiet" | "none" | "waiting" | "upcoming";
  answeredAt?: string;
  /** First emails: this one got nothing, but a follow-up did. */
  later?: boolean;
  /** Follow-ups: days since the email before it, and the first email's tags (that is where the tie is named). Thank-yous: days since you talked. */
  gap?: number;
  first?: string[];
  /** The email as read from Gmail, for what thank-yous are compared by. */
  sent?: TaggedEmail;
}

/** Under this many days with no answer yet, an email isn't counted either way. */
export const TOO_NEW_DAYS = 3;
const DAY = 86_400_000;

/** Bankers write from work: a personal address in the tracker is a test contact, so it isn't counted. */
const TEST_ADDRESS = /@(?:gmail|googlemail|yahoo|icloud|outlook|hotmail)\./i;

/** What puts an email under a tag, for the page's help and each list ("" = the label says it all). */
export function tagHelp(id: string, s: Settings): string {
  const r = rulesOf(s);
  const p = s.profile;
  const nick = p.schoolNickname || "student at your school";
  const same = (label: string) => `The email says "fellow ${label} student" or that you also went to school there. Schools come from Settings → Outreach rules.`;
  const own = rulesFor(s).find((x) => x.id === id);
  if (own) return `The email has your words: "${own.phrase}".`;
  const line = hookLines(s).find((h) => h.id === id);
  if (line) return `Your ${line.name} hook: “${line.words} …”`;
  return (
    {
      "tailored-v1": "The email says “Your path from … to … stood out to me” about their own career.",
      "tailored-question": "The email asks one question about something on their LinkedIn. Off unless you turn it on for a person in Drafts.",
      "tailored-other": "A line about that one person in other words, like “your journey from … to …”, “shaped your path to …” or “I noticed you were a …”.",
      template: "The standard wording: nothing in it is about that one person beyond their bank, title or school.",
      "other-wording": "None of the wordings Coverage knows. Give it a name under “Name a new wording”.",
      "tie-school": `The email says “fellow ${nick}” or that you both went to ${p.school || "your school"}.`,
      "tie-grad": `They went to ${r.grad.name || "your school's grad program"}.`,
      "tie-city": same(r.city.label),
      "tie-system": same(r.system.label),
      "tie-state": same(r.state.label),
      "tie-hometown": "The email mentions the hometown or state you share.",
      "tie-heritage": "The email mentions a background you share.",
      "tie-sport": "The email mentions a sport you both played.",
      "tie-volunteer": "The email is built on volunteering you both did.",
      "tie-major": "The email says you both studied the same major.",
      "tie-other": "The subject says “Fellow … Seeking to Connect” about something else, like a club or a certificate.",
      "tie-none": "The email names nothing you share: “UCLA Student Seeking to Connect”.".replace("UCLA", p.school || "Student at your school"),
      "ask-busy": "“I know that as a/an …, you must place a lot of value on your time, but if you happen to be available …”",
      "ask-week": "The September ask: “would you be open to having a call sometime this week or next week”.",
      "ask-short": "“If you happen to be available …”, without the line about their time.",
      "tech-hook": "“… I worked on multiple tech deals (including one on a medtech startup) …”",
      "tech-startup": "The older line about your own tech startup or venture internship.",
      journey: "“… I'd love to hear how your time at … shaped that journey.”",
      "chat-mention": "The email names someone at their bank you already talked to.",
      "applied-line": "The follow-up says you applied to their firm.",
      "followup-usual": "Your two usual follow-ups: “I just wanted to follow up on my last email …”",
      "followup-new": "The new wording: one question by email, or who else to ask.",
      "followup-other": "A follow-up in other words.",
    } as Record<string, string>
  )[id] ?? "";
}

/** Every email to these people, of every kind, with what each one got (lib/emailTimeline.ts decides both). */
export function everyEmail(contacts: Contact[], s: Settings, now = Date.now()): EmailRow[] {
  const out: EmailRow[] = [];
  const known = new Set(tagList(s).map((t) => t.id));
  const keep = (tags: string[]) => tags.filter((t) => known.has(t));
  for (const c of contacts) {
    if (c.outcome?.kind === "bounced" || TEST_ADDRESS.test(c.email)) continue;
    const settled = (at: string): EmailRow["outcome"] => (now - Date.parse(at) < TOO_NEW_DAYS * DAY ? "waiting" : "none");
    const state = replyState(c, now);
    const items = timelineOf(c, now);
    if (items) {
      const cold = items.filter(isCold);
      for (const x of items) {
        const i = isCold(x) ? x.step : 0;
        const a = x.answeredAt;
        out.push({
          contact: c,
          key: isCold(x) ? `${c.id}:${i}` : `${c.id}:@${x.m.id}`,
          at: x.m.at,
          kind: x.kind,
          step: i,
          tags: isCold(x) ? keep(i ? x.m.followUp : x.m.first) : [],
          from: "gmail",
          outcome: a ? (isCold(x) && state === "quiet" ? "quiet" : "engaged") : settled(x.m.at),
          sent: x.m,
          ...(a ? { answeredAt: a } : {}),
          ...(x.kind === "first" && !a && cold.some((y) => y.answeredAt) ? { later: true } : {}),
          ...(i ? { gap: Math.round((Date.parse(x.m.at) - Date.parse(cold[i - 1].m.at)) / DAY), first: keep(cold[0].m.first) } : {}),
          ...(x.kind === "thanks" || x.kind === "interview" ? { gap: daysAfterMeeting(c, x.m, now) } : {}),
        });
      }
      continue;
    }
    if (c.metAt?.length || c.referredBy) continue;
    if (!wasSent(c)) {
      if (c.draft?.body && (c.status === "new" || c.status === "drafted")) out.push({ contact: c, key: `${c.id}:0`, kind: "first", step: 0, tags: keep(tagFirst(c.draft.subject, c.draft.body, s)), from: "draft", outcome: "upcoming" });
      continue;
    }
    // Not read from Gmail: the dates in the tracker. Someone you'd met by then wasn't cold, and an answer after a follow-up is the follow-up's.
    const at = c.sentAt;
    if (at && meetingsOf(c, now).some((x) => x.at < Date.parse(at))) continue;
    const next = c.followUpLog?.[0]?.at ?? (c.followUps === 1 ? c.lastTouchAt : undefined);
    const later = state !== "none" && c.followUps > 0 && !(c.repliedAt && next && c.repliedAt < next);
    const text = c.draft?.body;
    out.push({ contact: c, key: `${c.id}:0`, at, kind: "first", step: 0, tags: text ? keep(tagFirst(c.draft!.subject, text, s)) : [], from: text ? "draft" : "none", outcome: state !== "none" && !later ? state : at ? settled(at) : "none", ...(later ? { later } : {}), ...(state !== "none" && !later && c.repliedAt ? { answeredAt: c.repliedAt } : {}) });
  }
  return out;
}

/** The cold emails only, sent and about to be sent: what reply rates are made of. */
export const emailRows = (contacts: Contact[], s: Settings, now = Date.now()): EmailRow[] => everyEmail(contacts, s, now).filter(isCold);

/* ---------------- Analytics ---------------- */

/** Emails with this tag, or in this connection group ("group:Same uni"); "" = all. */
export function withTag(rows: EmailRow[], id: string, tags: EmailTag[]): EmailRow[] {
  if (!id) return rows;
  const ids = id.startsWith("group:") ? tags.filter((t) => t.group === id.slice(6)).map((t) => t.id) : [id];
  return rows.filter((r) => r.tags.some((t) => ids.includes(t)));
}

