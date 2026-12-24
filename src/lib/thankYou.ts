import type { Contact, InfoSession, Template } from "./types";
import { INFO_SESSION_SUBJECT_V1, INFO_SESSION_TEMPLATE } from "./defaults";
import { properBankName } from "./banks";

/**
 * The two emails written on the go (components/QuickEmail.tsx; owner, 2026-12-24): a thank-you after a chat, and the
 * email after an info session (a first email, not a thank-you). Your words only: the one personal line is what YOU type in "What stood out?", never a model's
 * guess. The info-session email is your saved template (`tpl_infosession`) or the default, word for word, its
 * [[AI: …]] blank becoming your note. The caller adds the signature (emailFormat.ts#withSignature).
 */
export type ThankKind = "chat" | "session";

/** A template with this id (Templates page) replaces the starter chat thank-you below. */
export const CHAT_THANKS_ID = "tpl_chat_thanks";
const CHAT_SUBJECT = "Thank you, {{first_name}}";
const CHAT_BODY = `Hi {{first_name}},

Thank you so much for taking the time to speak with me {{when}}!{{note}} Our conversation made me even more excited about {{bank}}, and I'll be sure to keep you posted on how my recruiting goes.

Thank you again for your time, and I hope we stay in touch!

Sincerely,
{{my_first_name}}`;

const DAY = 864e5;
/** "today", "yesterday", "on Monday", "last week", "recently". */
export function whenWord(at: string | undefined, now = new Date()) {
  if (!at) return "";
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const s = new Date(at);
  const n = Math.round((day(now) - day(s)) / DAY);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 7 && s.getDay() < now.getDay()) return `on ${s.toLocaleDateString("en-US", { weekday: "long" })}`;
  return n < 14 ? "last week" : "recently";
}

const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";
/** "How small teams work" → "how small teams work"; names ("Evercore's deal teams", "Sarah's move") stay as typed. */
const COMMON = new Set("the a an how what why when where your his her their its our my working being getting moving learning building small big long early late".split(" "));
const lowerFirst = (s: string) => {
  const w = s.split(/\s+/)[0] ?? "";
  return COMMON.has(w.toLowerCase()) && /^[A-Z][a-z]*$/.test(w) ? s[0].toLowerCase() + s.slice(1) : s;
};

function fill(text: string, values: Record<string, string>) {
  // "an {{my_major}}" → the right article for what's filled in.
  const withArticles = text.replace(/\b(a|an) \{\{(\w+)\}\}/g, (_m, _a, k: string) => {
    const v = values[k] ?? "";
    return v ? `${/^[aeiou]/i.test(v) ? "an" : "a"} ${v}` : `a {{${k}}}`;
  });
  return withArticles.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (values[k] !== undefined && values[k] !== "" ? values[k] : m));
}

export interface ThankDraft {
  subject: string;
  body: string;
  /** Info-session emails carry your resume (they double as a first email); chat thank-yous don't. */
  resume: boolean;
}

export interface Me {
  name?: string;
  major?: string;
  school?: string;
}

/** The email for one person: the template + their details + your note (no signature yet). */
export function composeThankYou(o: { kind: ThankKind; c: Pick<Contact, "name" | "bank">; note: string; me: Me; templates: Template[]; session?: { title: string; start: string }; sessionName?: string; chatAt?: string; now?: Date }): ThankDraft {
  const note = o.note.trim().replace(/[.!\s]+$/, "");
  // The info-session email = your saved template (else the default). A chat thank-you = your template saved as
  // CHAT_THANKS_ID when there is one, else the starter wording below.
  const saved = o.kind === "session" ? (o.templates.find((t) => t.id === INFO_SESSION_TEMPLATE.id) ?? INFO_SESSION_TEMPLATE) : o.templates.find((t) => t.id === CHAT_THANKS_ID);
  let subject = !saved ? CHAT_SUBJECT : saved.subject.trim() === INFO_SESSION_SUBJECT_V1 ? INFO_SESSION_TEMPLATE.subject : saved.subject;
  let body = saved?.body ?? CHAT_BODY;
  body = body.replace(/\[\[AI:[\s\S]*?\]\]/g, o.kind === "session" && note ? `, I especially liked your perspective on ${lowerFirst(note)}` : "");
  const values: Record<string, string> = {
    first_name: firstOf(o.c.name),
    name: o.c.name,
    bank: o.c.bank,
    session: o.sessionName ?? o.session?.title ?? "info session",
    session_when: whenWord(o.session?.start, o.now),
    when: whenWord(o.chatAt, o.now) || "today",
    note: o.kind === "chat" && note ? ` I especially enjoyed hearing about ${lowerFirst(note)}.` : "",
    my_name: o.me.name ?? "",
    my_first_name: firstOf(o.me.name ?? ""),
    my_major: o.me.major ?? "",
    my_school: o.me.school ?? "",
  };
  subject = fill(subject, values);
  body = fill(body, values).replace(/[ \t]+\n/g, "\n");
  return { subject, body, resume: o.kind === "session" };
}

/** Info sessions from the last `days` days up to now, newest first (the session email's first screen). */
export function recentSessions(sessions: InfoSession[], now = Date.now(), days = 30): InfoSession[] {
  return sessions.filter((s) => Date.parse(s.start) <= now && Date.parse(s.start) > now - days * DAY).sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
}

/** Everyone saved as met at a session. */
export function metAt(s: Pick<InfoSession, "id">, contacts: Contact[]): Contact[] {
  return contacts.filter((c) => c.metAt?.some((m) => m.sessionId === s.id));
}

/**
 * The session's name for the email. At a bank it's always "<Bank> Investment Banking Info Session" (owner, 2026-12-24:
 * "removes 2028 SA info session and only says the bank name, stripping all other identifiers so it matches the
 * template"): "Evercore 2028 SA Diversity Info Session (must go)" never reaches the email. A club's or society's
 * session keeps its own title, without "(notes)".
 */
const CLUB = /\b(club|society|association|fellowship|chapter|council|organization|alliance)\b/i;
export function sessionNameOf(title: string, firm: string): string {
  const t = title.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const f = firm.trim();
  if (f && !CLUB.test(`${t} ${f}`)) return `${properBankName(f)} Investment Banking Info Session`;
  return t || `${f} info session`;
}
