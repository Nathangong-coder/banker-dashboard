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
import { rulesOf } from "./outreach";
import { replyState } from "./engagement";
import { isThankYouText } from "./chatEvidence";
import { wilson, wasSent } from "./experiments";

/** Raise when a rule below changes, so sent emails are read and tagged again. */
export const TAGGER = 1;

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
  { id: "tailored-v1", label: "tailored - v1", since: "2026-10-01", match: /\byour path from\b.{3,220}?\bto\b.{2,140}?\b(?:stood out|made me)\b/i },
  // Off unless you turn it on for one person on Drafts.
  { id: "tailored-question", label: "tailored - question", since: "2026-12-26", match: /\bI (?:saw|noticed) (?:that you|this deal|.{3,80} on your profile)\b[^?]{3,260}\?/i },
];

const TEMPLATE = /hear more about your journey|interested in learning more about .{3,60} at |wanted to reach out (?:to you )?(?:specifically )?to learn more|differentiated insights|speak with someone else|most meaningful high school experiences|love to hear about your journey|close relationship between our schools|traditionally targeted by investment banks/i;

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
    conn("tie-none", "standard", GROUP.none),
    { id: "ask-busy", label: "“I know that as a …”", category: "ask" },
    { id: "ask-week", label: "“a call this week or next”", category: "ask" },
    { id: "ask-short", label: "“if you happen to be available”", category: "ask" },
    { id: "opener-week", label: "“hope your week is going well”", category: "opener" },
    { id: "opener-well", label: "“hope this email finds you well”", category: "opener" },
    { id: "tech-hook", label: "tech deals sentence", category: "extra" },
    { id: "journey", label: "“shaped that journey”", category: "extra" },
    { id: "chat-mention", label: "names someone you talked to", category: "extra" },
    { id: "followup-usual", label: "usual follow-up", category: "followup" },
    { id: "followup-new", label: "new follow-up", category: "followup" },
    ...rulesFor(s).filter((x) => x.category === "yours").map((x): EmailTag => ({ id: x.id, label: x.label, category: "yours" })),
  ];
}

const rulesFor = (s: Settings): TagRule[] => (s.emailTagRules ?? []).filter(validRule);

/** What the stored tags were made with: when it changes, sent emails are read again. */
export function taggerKey(s: Settings): string {
  const r = rulesOf(s);
  const p = s.profile;
  const text = JSON.stringify([p.school, p.schoolNickname, r.grad.name, r.city.label, r.system.label, r.state.label, r.hometown.demonym, r.heritage.word, r.volunteer.map((v) => v.mine), rulesFor(s).map((x) => [x.id, x.phrase, x.category])]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${TAGGER}:${h.toString(36)}`;
}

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
  if (/\bnoticed that you also played\b/i.test(t)) ties.push("tie-sport");
  if (/\bmost meaningful high school experiences was\b/i.test(t) || r.volunteer.some((v) => v.mine.trim().length > 8 && has(t, v.mine))) ties.push("tie-volunteer");
  if (/\balso majored in\b/i.test(t)) ties.push("tie-major");

  const own = rulesFor(s).filter((x) => phraseRe(x.phrase).test(all));
  const mine = own.find((x) => x.category === "approach");
  const version = TAILORED.find((v) => v.match.test(t));
  out.push(mine?.id ?? version?.id ?? (TEMPLATE.test(t) || ties.length ? "template" : "other-wording"));
  out.push(...(ties.length ? ties : ["tie-none"]));

  if (/\bplace a lot of value on your time\b/i.test(t)) out.push(/\bsometime this week or next week\b/i.test(t) ? "ask-week" : "ask-busy");
  else if (/\bif you happen to be available\b/i.test(t)) out.push("ask-short");
  if (/\bhope your week (?:is|has been) going well\b/i.test(t)) out.push("opener-week");
  else if (/\bhope this (?:email|message) finds you well\b/i.test(t)) out.push("opener-well");
  if (/\bworked on multiple tech deals\b|\bstrong interest in the tech sector\b/i.test(t)) out.push("tech-hook");
  if (/\bshaped (?:that|your) journey\b/i.test(t)) out.push("journey");
  if (/\b(?:I|we) (?:was |were |recently |had )*(?:spoke|spoken|chatted|talked|chatting|speaking|talking) (?:with|to) (?!you\b|an?\b|some\b|the\b|several\b|other\b)[A-Z]/.test(t)) out.push("chat-mention");
  out.push(...own.filter((x) => x.category === "yours").map((x) => x.id));
  return out;
}

/** The tags of a follow-up. */
export function tagFollowUp(subject: string, text: string, s: Settings): string[] {
  const t = flat(text);
  const out: string[] = [];
  if (/\banswering one question by email\b|\bsomeone else on your team you'd suggest\b/i.test(t)) out.push("followup-new");
  else if (/\b(?:follow(?:ing)? up|check in) (?:again )?on (?:my last email|your (?:availability|schedule))\b|\bcheck in again on your\b/i.test(t)) out.push("followup-usual");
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
}
export interface TaggedEmail {
  id: string;
  at: string;
  /** "cold" = part of the cold sequence (first or follow-up, by order); the rest aren't compared. */
  kind: "cold" | "session" | "thanks";
  /** Tags if it is the first email, and if it is a follow-up: which one it is depends on the order. */
  first: string[];
  followUp: string[];
}
export interface EmailTags {
  key: string;
  /** When Gmail was last read for them. */
  at: string;
  /** Oldest first. Empty = nothing found in Gmail's sent mail. */
  emails: TaggedEmail[];
}

export function tagSent(m: SentEmail, s: Settings): TaggedEmail {
  const t = flat(m.text);
  const kind = /\bgreat (?:meeting|connecting with) you at\b/i.test(t) ? "session" : isThankYouText(m.text) ? "thanks" : "cold";
  return { id: m.id, at: m.at, kind, first: kind === "cold" ? tagFirst(m.subject, m.text, s) : [], followUp: kind === "cold" ? tagFollowUp(m.subject, m.text, s) : [] };
}

/** Which people's sent mail to read: emailed, and never read, read with older rules, or emailed since. */
export function tagDue(c: Contact, key: string): boolean {
  if (!c.email || !/@/.test(c.email) || !wasSent(c)) return false;
  const e = c.emailTags;
  if (!e || e.key !== key) return true;
  const last = [c.lastEmailedAt, c.lastTouchAt, c.sentAt].filter((d): d is string => !!d).sort().pop();
  return !!last && Date.parse(last) > Date.parse(e.at);
}

export type RowKind = "first" | "followup";
export interface EmailRow {
  contact: Contact;
  /** When it went out; undefined = about to be sent. */
  at?: string;
  kind: RowKind;
  /** 0 = first email, n = follow-up #n. */
  step: number;
  tags: string[];
  /** Read from Gmail, or from the draft in the dashboard (nothing read from Gmail yet, or not sent yet). */
  from: "gmail" | "draft" | "none";
  outcome: "engaged" | "quiet" | "none" | "waiting" | "upcoming";
}

/** Under this many days with no answer yet, an email isn't counted either way. */
export const TOO_NEW_DAYS = 3;
const DAY = 86_400_000;

/** Every cold email to these people, sent and about to be sent, with its tags. */
export function emailRows(contacts: Contact[], s: Settings, now = Date.now()): EmailRow[] {
  const out: EmailRow[] = [];
  const known = new Set(tagList(s).map((t) => t.id));
  const keep = (tags: string[]) => tags.filter((t) => known.has(t));
  for (const c of contacts) {
    if (c.outcome?.kind === "bounced") continue;
    const reply = c.repliedAt ? Date.parse(c.repliedAt) : undefined;
    const state = replyState(c, now);
    const settled = (at: string): EmailRow["outcome"] => (now - Date.parse(at) < TOO_NEW_DAYS * DAY ? "waiting" : "none");
    if (!wasSent(c)) {
      if (c.draft?.body && (c.status === "new" || c.status === "drafted")) out.push({ contact: c, kind: "first", step: 0, tags: keep(tagFirst(c.draft.subject, c.draft.body, s)), from: "draft", outcome: "upcoming" });
      continue;
    }
    // Before their first reply, oldest first: the cold sequence. An info session email or thank-you before it means they'd met.
    const read = c.emailTags?.emails ?? [];
    const before = read.filter((m) => !reply || Date.parse(m.at) <= reply);
    if (before.length && before[0].kind !== "cold") continue;
    const seq = before.filter((m) => m.kind === "cold");
    if (!seq.length) {
      const at = c.sentAt;
      const body = c.draft?.body;
      out.push({ contact: c, at, kind: "first", step: 0, tags: body ? keep(tagFirst(c.draft!.subject, body, s)) : [], from: body ? "draft" : "none", outcome: state !== "none" ? state : at ? settled(at) : "none" });
      continue;
    }
    seq.forEach((m, i) => {
      // The first email gets the person's outcome; a follow-up gets it only when it is the email they answered.
      const answered = state !== "none" && (i === 0 || i === seq.length - 1);
      out.push({ contact: c, at: m.at, kind: i ? "followup" : "first", step: i, tags: keep(i ? m.followUp : m.first), from: "gmail", outcome: answered ? state : settled(m.at) });
    });
  }
  return out;
}

/* ---------------- Analytics ---------------- */

export interface TagStat {
  tag: EmailTag;
  sent: number;
  /** Sent long enough ago to count, or answered. */
  counted: number;
  waiting: number;
  engaged: number;
  quiet: number;
  rate: number;
  lo: number;
  hi: number;
  tracked: number;
  opened: number;
  /** Drafts written, not sent yet. */
  upcoming: number;
}

/** One line of numbers for a set of emails. `opens`: contactId → was their first email opened. */
export function statOf(tag: EmailTag, rows: EmailRow[], opens?: Map<string, boolean>): TagStat {
  const sent = rows.filter((r) => r.outcome !== "upcoming");
  const waiting = sent.filter((r) => r.outcome === "waiting").length;
  const engaged = sent.filter((r) => r.outcome === "engaged").length;
  const counted = sent.length - waiting;
  const o = sent.filter((r) => r.kind === "first" && opens?.has(r.contact.id));
  return {
    tag, sent: sent.length, counted, waiting, engaged, quiet: sent.filter((r) => r.outcome === "quiet").length,
    rate: counted ? engaged / counted : 0, ...wilson(engaged, counted),
    tracked: o.length, opened: o.filter((r) => opens!.get(r.contact.id)).length, upcoming: rows.length - sent.length,
  };
}

/** Numbers per tag (tags no email has are left out), in `tagList` order. An email counts under every tag it has. */
export function tagStats(rows: EmailRow[], tags: EmailTag[], opens?: Map<string, boolean>): TagStat[] {
  return tags.map((t) => statOf(t, rows.filter((r) => r.tags.includes(t.id)), opens)).filter((x) => x.sent || x.upcoming);
}

/** Numbers per connection group (Same uni, Other uni…): an email counts once per group. */
export function groupStats(rows: EmailRow[], tags: EmailTag[], opens?: Map<string, boolean>): TagStat[] {
  return GROUPS.map((g) => {
    const ids = new Set(tags.filter((t) => t.group === g).map((t) => t.id));
    return statOf({ id: `group:${g}`, label: g, category: "connection", group: g }, rows.filter((r) => r.tags.some((t) => ids.has(t))), opens);
  }).filter((x) => x.sent || x.upcoming);
}

/** Emails with this tag, or in this connection group ("group:Same uni"); "" = all. */
export function withTag(rows: EmailRow[], id: string, tags: EmailTag[]): EmailRow[] {
  if (!id) return rows;
  const ids = id.startsWith("group:") ? tags.filter((t) => t.group === id.slice(6)).map((t) => t.id) : [id];
  return rows.filter((r) => r.tags.some((t) => ids.includes(t)));
}

