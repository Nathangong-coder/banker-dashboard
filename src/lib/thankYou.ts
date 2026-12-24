import type { Contact, InfoSession, Template } from "./types";
import { INFO_SESSION_TEMPLATE } from "./defaults";

/**
 * Thank-you emails written on the go (/thank-you; owner, 2026-12-24: the phone website's main jobs are thank-you and
 * info session emails). Your words only: the one personal line is what YOU type in "What stood out?", never a model's
 * guess. The info-session email is your saved template (`tpl_infosession`) or the default, word for word, its
 * [[AI: …]] blank becoming your note. The caller adds the signature (emailFormat.ts#withSignature).
 */
export type ThankKind = "chat" | "session";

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
  const saved = o.kind === "session" ? (o.templates.find((t) => t.id === INFO_SESSION_TEMPLATE.id) ?? INFO_SESSION_TEMPLATE) : undefined;
  let subject = saved?.subject ?? CHAT_SUBJECT;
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

/** The info sessions someone was met at, newest first. */
export function sessionsOf(c: Pick<Contact, "metAt">, sessions: InfoSession[]): InfoSession[] {
  const ids = new Set((c.metAt ?? []).map((m) => m.sessionId));
  return sessions.filter((s) => ids.has(s.id)).sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
}
