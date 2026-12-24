import type { Contact, InfoSession, Profile, Template } from "./types";

/**
 * Thank-you emails written on the phone. Your words only: the one personal line is what YOU type in "What stood out?",
 * never a model's guess (the website's rule: never invent details). The info-session email is your saved template
 * (`tpl_infosession`, edited on the website) or the website's default, word for word; its [[AI: …]] blank becomes
 * your note. Every email ends with the website's sign-off + signature block (src/lib/emailFormat.ts).
 */
export type Kind = "chat" | "session";

const CHAT_SUBJECT = "Thank you, {{first_name}}";
const CHAT_BODY = `Hi {{first_name}},

Thank you so much for taking the time to speak with me {{when}}!{{note}} Our conversation made me even more excited about {{bank}}, and I'll be sure to keep you posted on how my recruiting goes.

Thank you again for your time, and I hope we stay in touch!

Sincerely,
{{my_first_name}}`;

/** src/lib/defaults.ts#INFO_SESSION_TEMPLATE, used until the website adds your own copy. */
const SESSION_SUBJECT = "Thank you – {{bank}} info session";
const SESSION_BODY = `Hi {{first_name}},

It was great meeting you at the {{session}} {{session_when}}. Thank you for sharing your experiences at {{bank}}[[AI: perspective]]! All of you had such thoughtful things to say about the firm and the culture, which made me even more excited about {{bank}}. My name is {{my_name}}, and I'm an {{my_major}} student at {{my_school}}.

I'd love to chat briefly and learn more about your experiences at {{bank}}. If you happen to be available, I would greatly appreciate the opportunity for a call! I can send over my availability, and I've also attached my resume for information on my background.

Thank you so much for your time, and I look forward to hearing from you!

Sincerely,
{{my_first_name}}`;

const DAY = 86_400_000;
/** "today", "yesterday", "on Monday", "last week" (src/lib/infoSessions.ts#sessionWhenWord). */
export function whenWord(at?: string, now = Date.now()) {
  if (!at) return "";
  const d = new Date(at);
  const start = (t: number) => new Date(new Date(t).toDateString()).getTime();
  const days = Math.round((start(now) - start(d.getTime())) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `on ${d.toLocaleDateString("en-US", { weekday: "long" })}`;
  return "last week";
}

const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";
/** "Morgan Stanley Info Session" stays; a bare firm becomes "<Firm> info session". */
const sessionName = (s?: InfoSession) => (!s ? "info session" : /info\s*session/i.test(s.title) ? s.title.replace(/\s*\(.*\)\s*$/, "") : `${s.firm} info session`);

export interface Draft {
  to: string;
  subject: string;
  body: string;
  resume: boolean;
}

/** The website's signature (emailFormat.ts#signatureBlock): name, school + class, *major*, phone | LinkedIn | email. */
export function signatureBlock(p: Profile) {
  const name = p.name?.trim() ?? "";
  if (p.signature?.trim()) {
    const sig = p.signature.trim();
    return sig.toLowerCase().startsWith(name.toLowerCase()) || !name ? sig : `${name}\n${sig}`;
  }
  const year = p.year?.trim();
  const url = p.linkedin?.trim() ? (/^https?:\/\//.test(p.linkedin.trim()) ? p.linkedin.trim() : `https://${p.linkedin.trim()}`) : "";
  const classOf = p.school?.trim() && year ? `${p.school.trim()} ${/class/i.test(year) ? year : `Class of ${year}`}` : "";
  const major = p.major?.trim() ? `*${p.major.trim()}*` : "";
  const contact = [p.phone?.trim(), url && `[LinkedIn](${url})`, p.email?.trim()].filter(Boolean).join(" | ");
  return [name, classOf, major, contact].filter(Boolean).join("\n");
}

function fill(text: string, values: Record<string, string>) {
  // "an {{my_major}}" → the right article for what's filled in.
  const withArticles = text.replace(/\b(a|an) \{\{(\w+)\}\}/g, (_m, _a, k: string) => {
    const v = values[k] ?? "";
    return v ? `${/^[aeiou]/i.test(v) ? "an" : "a"} ${v}` : `a {{${k}}}`;
  });
  return withArticles.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (values[k] !== undefined && values[k] !== "" ? values[k] : m));
}

/** The whole draft for one person: template + their details + your note + your signature. */
export function compose(o: { kind: Kind; name: string; email: string; bank: string; note: string; profile: Profile; templates: Template[]; session?: InfoSession; chatAt?: string }): Draft {
  const p = o.profile;
  const note = o.note.trim().replace(/[.!\s]+$/, "");
  const saved = o.kind === "session" ? o.templates.find((t) => t.id === "tpl_infosession") : undefined;
  let subject = o.kind === "session" ? (saved?.subject ?? SESSION_SUBJECT) : CHAT_SUBJECT;
  let body = o.kind === "session" ? (saved?.body ?? SESSION_BODY) : CHAT_BODY;
  // The template's one blank: your note, or nothing.
  body = body.replace(/\[\[AI:[\s\S]*?\]\]/g, o.kind === "session" && note ? `, I especially liked your perspective on ${lowerFirst(note)}` : "");
  const values: Record<string, string> = {
    first_name: firstOf(o.name),
    name: o.name,
    bank: o.bank,
    session: sessionName(o.session),
    session_when: whenWord(o.session?.start),
    when: whenWord(o.chatAt) || "today",
    note: o.kind === "chat" && note ? ` I especially enjoyed hearing about ${lowerFirst(note)}.` : "",
    my_name: p.name ?? "",
    my_first_name: firstOf(p.name ?? ""),
    my_major: p.major ?? "",
    my_school: p.school ?? "",
  };
  subject = fill(subject, values);
  body = fill(body, values).replace(/[ \t]+\n/g, "\n");
  const sig = signatureBlock(p);
  // The signature goes after the first-name line with one blank line (the website's rule), once.
  if (sig && !body.includes(sig.split("\n")[0] + "\n" + (sig.split("\n")[1] ?? ""))) body = `${body.trimEnd()}\n\n${sig}`;
  return { to: o.email.trim(), subject, body, resume: o.kind === "session" };
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) && !/^(I|I'm|I've)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** People you owe a thank-you: a call in the last 14 days with no email from you since (thinkAbout.ts#todoFor, simplified). */
export function owedThanks(contacts: Contact[], now = Date.now()) {
  return contacts
    .filter((c) => {
      const at = c.call?.at ? Date.parse(c.call.at) : NaN;
      if (!(at < now && now - at < 14 * DAY)) return false;
      const last = Math.max(c.lastEmailedAt ? Date.parse(c.lastEmailedAt) : 0, c.handledAt ? Date.parse(c.handledAt) : 0);
      return last < at;
    })
    .sort((a, b) => Date.parse(b.call!.at) - Date.parse(a.call!.at));
}

/** Calls coming up in the next 7 days, soonest first. */
export function upcomingChats(contacts: Contact[], now = Date.now()) {
  return contacts.filter((c) => c.call?.at && Date.parse(c.call.at) >= now - 3_600_000 && Date.parse(c.call.at) - now < 7 * DAY).sort((a, b) => Date.parse(a.call!.at) - Date.parse(b.call!.at));
}
