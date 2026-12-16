import type { Contact } from "./types";
import { chatRecords } from "./chatEvidence";
import { lastExchange } from "./mailLedger";
import { todoFor } from "./thinkAbout";
import { latestIso } from "./util";

/**
 * Rolodex (owner, 2026-12-15: "create a rolodex of contacts for people that did respond to me (that will be important
 * later)"): everyone who wrote back, met you or referred you, with how to reach them and where the relationship
 * stands. Built from what Coverage already keeps (the email conversation, chats, referrals), so it stays current with
 * no upkeep. Pure.
 */
export type Tie = "referred" | "talked" | "replied";
export const TIE_LABEL: Record<Tie, string> = { referred: "Referred you", talked: "Talked", replied: "Replied" };
const TIE_ORDER: Tie[] = ["referred", "talked", "replied"];

export interface RolodexEntry {
  c: Contact;
  tie: Tie;
  /** The first time they wrote to you (the conversation, else the reply date on file). */
  firstReply?: string;
  lastHeard?: string;
  lastYou?: string;
  /** Latest of their email, yours and a chat. */
  lastContact?: string;
  /** Chats counted (confirmed or likely: lib/chatEvidence.ts). */
  chats: number;
  lastChat?: string;
  /** A call booked with them, still ahead. */
  callAhead?: string;
  /** Emails both ways in the conversation Coverage read (the newest 12 at most). */
  exchanges: number;
  /** Who they referred you to. */
  referredTo: string[];
  /** The newest chat's notes, else their last email's summary. */
  note?: string;
  /** What you owe them now, if anything ("Reply owed", "Thank-you owed", "Check in"). */
  next?: string;
  /** "Declined", "Left the firm". */
  flags: string[];
}

const NEXT: Record<string, string> = { reply: "Reply owed", thank: "Thank-you owed", quiet: "Nudge", check_in: "Check in" };

/** A shared inbox, not a person: ftpcareers@, campusrecruitingcoordinator@, talent@… */
const ROLE_MAILBOX = /(career|recruit|campus|talent|hiring|^hr$|^hr[._-]|^info$|^team$|admission|no-?reply|^events?$|^jobs?$|university|graduate)/i;
export const isRoleMailbox = (c: Contact) => ROLE_MAILBOX.test((c.email ?? "").split("@")[0] ?? "");

/** Interview logistics: a coordinator who only wrote about scheduling rounds (Lauren Falk at Mizuho). */
const LOGISTICS = /\b(interview|hirevue|superday|super day|assessment|first round|second round|final round|onsite|on-site|confirmation|confirm(ed)? your|availability for)\b/i;
/** They passed you along: "forwarding my resume", "logging my resume", "referred you", "put in a good word". */
const REFERRAL_WORDS = /(forward(ed|ing)? (my|your) (resume|cv|info)|log(ged|ging)? (my|your) (resume|cv)|pass(ed|ing)? (my|your) (resume|cv|info|name)|shar(ed|ing) (my|your) (resume|cv)|sen(t|d|ding) (my|your) (resume|cv) (to|along)|refer(red|ring)? (me|you)\b|put in a good word|flag(ged)? (my|your) (resume|application))/i;

/** The sentence that shows they referred you, from the conversation either way. */
export function referralEvidence(c: Contact): string | undefined {
  const texts = [...(c.mail?.messages ?? []).map((m) => m.snippet ?? ""), c.lastReply?.text ?? ""];
  for (const t of texts) {
    const m = REFERRAL_WORDS.exec(t);
    if (!m) continue;
    const start = Math.max(0, t.lastIndexOf(".", m.index) + 1);
    const end = t.indexOf(".", m.index + m[0].length);
    return t.slice(start, end < 0 ? undefined : end + 1).trim().slice(0, 200);
  }
  return undefined;
}

/** Why someone who wrote to you is still not a Rolodex contact; undefined = they belong. */
function leftOutWhy(c: Contact, now: number): string | undefined {
  if (c.rolodex === "hide") return "Removed by you";
  if (c.rolodex === "show" || c.rolodex === "referred" || c.referral) return undefined;
  if (isRoleMailbox(c)) return "A shared inbox, not a person";
  const msgs = c.mail?.messages ?? [];
  const talked = chatRecords(c, now).some((r) => r.state === "confirmed" || r.state === "likely") || (!!c.call && Date.parse(c.call.at) <= now);
  if (!talked && msgs.length && !referralEvidence(c) && msgs.every((m) => LOGISTICS.test(`${m.subject} ${m.snippet ?? ""}`))) return "Interview scheduling only";
  return undefined;
}

/** People who wrote to you but aren't in the Rolodex, with why (shown folded, with "Put back"). */
export function rolodexLeftOut(contacts: Contact[], now = Date.now()): { c: Contact; why: string }[] {
  const out: { c: Contact; why: string }[] = [];
  for (const c of contacts) {
    if (c.mail?.otherPerson || !wroteOrMet(c, now)) continue;
    const why = leftOutWhy(c, now);
    if (why) out.push({ c, why });
  }
  return out;
}

function wroteOrMet(c: Contact, now: number) {
  const ins = (c.mail?.messages ?? []).filter((m) => m.dir === "in");
  const chats = chatRecords(c, now).filter((r) => r.state === "confirmed" || r.state === "likely");
  const pastCall = !!c.call && Date.parse(c.call.at) <= now;
  const wrote = !!(c.repliedAt || c.lastHeardAt || ins.length || c.lastReply);
  const marked = c.status === "replied" || c.status === "call_scheduled";
  return wrote || marked || chats.length > 0 || pastCall || !!c.referral || c.rolodex === "referred";
}

export function rolodex(contacts: Contact[], now = Date.now()): RolodexEntry[] {
  const out: RolodexEntry[] = [];
  for (const c of contacts) {
    if (c.mail?.otherPerson) continue;
    if (!wroteOrMet(c, now) || leftOutWhy(c, now)) continue;
    const ins = (c.mail?.messages ?? []).filter((m) => m.dir === "in");
    const chats = chatRecords(c, now).filter((r) => r.state === "confirmed" || r.state === "likely");
    const pastCall = !!c.call && Date.parse(c.call.at) <= now;
    const evidence = c.referral ? undefined : referralEvidence(c);
    const tie: Tie = c.referral || c.rolodex === "referred" || evidence ? "referred" : chats.length || pastCall ? "talked" : "replied";
    const ex = lastExchange(c);
    const lastChat = chats.map((r) => r.at).sort().pop() ?? (pastCall ? c.call!.at : undefined);
    const firstReply = ins.map((m) => m.at).sort()[0] ?? c.repliedAt;
    const noted = [...(c.chats ?? [])].filter((x) => x.notes?.trim() && Date.parse(x.at) <= now).sort((a, b) => b.at.localeCompare(a.at))[0];
    const todo = todoFor(c, now);
    const flags: string[] = [];
    if (c.outcome?.kind === "declined") flags.push("Declined");
    if (c.outcome?.kind === "left") flags.push("Left the firm");
    out.push({
      c,
      tie,
      firstReply,
      lastHeard: ex.heard,
      lastYou: ex.you,
      lastContact: [ex.heard, ex.you, lastChat, c.repliedAt, c.referral?.at].reduce<string | undefined>((a, b) => latestIso(a, b && Date.parse(b) <= now ? b : undefined), undefined),
      callAhead: c.call && Date.parse(c.call.at) > now ? c.call.at : undefined,
      chats: chats.length || (pastCall ? 1 : 0),
      lastChat,
      exchanges: c.mail?.messages.length ?? 0,
      referredTo: (c.referral?.to ?? []).map((t) => t.name),
      note: noted?.notes?.trim() || evidence || c.lastReply?.summary || undefined,
      next: todo && !todo.hidden ? NEXT[todo.kind] : undefined,
      flags,
    });
  }
  return out.sort((a, b) => TIE_ORDER.indexOf(a.tie) - TIE_ORDER.indexOf(b.tie) || (b.lastContact ?? "").localeCompare(a.lastContact ?? ""));
}

export function filterRolodex(entries: RolodexEntry[], f: { q?: string; tie?: Tie | "all"; bank?: string }): RolodexEntry[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    if (f.tie && f.tie !== "all" && e.tie !== f.tie) return false;
    if (f.bank && e.c.bank !== f.bank) return false;
    if (!words.length) return true;
    const hay = [e.c.name, e.c.bank, e.c.team, e.c.location, e.c.position, e.c.email, e.c.school, e.note].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const day = (iso?: string) => (iso ? iso.slice(0, 10) : "");

/** One row per person, for Excel / Sheets. */
export function rolodexCsv(entries: RolodexEntry[]): string {
  const head = ["Name", "Bank", "Office", "Team", "Title", "Email", "Phone", "LinkedIn", "School", "Tie", "First reply", "Last contact", "Chats", "Referred you to", "Next", "Note"];
  const rows = entries.map((e) =>
    [e.c.name, e.c.bank, e.c.location || e.c.region, e.c.team, e.c.position, e.c.email, e.c.phone, e.c.linkedin, e.c.school, TIE_LABEL[e.tie] + (e.flags.length ? ` (${e.flags.join(", ")})` : ""), day(e.firstReply), day(e.lastContact), e.chats, e.referredTo.join("; "), e.next, e.note]
      .map(cell)
      .join(","),
  );
  return [head.join(","), ...rows].join("\n") + "\n";
}
