import type { Contact } from "./types";
import { canonBank } from "./banks";
import { chatRecords } from "./chatEvidence";
import { timelineOf } from "./emailTimeline";
import { lastExchange } from "./mailLedger";
import { settled, type InterviewLink, type Meetings } from "./meetings";
import { isRecruiter } from "./recruiters";
import { todoFor } from "./thinkAbout";
import { latestIso } from "./util";

/**
 * Rolodex (owner, 2026-12-15: "create a rolodex of contacts for people that did respond to me (that will be important
 * later)"): everyone who wrote back, met you or referred you, with how to reach them and where the relationship
 * stands. Built from what Coverage already keeps (the email conversation, chats, referrals), so it stays current with
 * no upkeep. Pure.
 *
 * It sorts itself (owner, 2027-01-01: "i'm okay if you include HR people & people i got interviewed by… but just note it
 * down so i have a clearer stats/numbers on it"): bankers you networked with (by tie), people you only know because
 * they interviewed you, and HR / recruiting. Everyone is in exactly one group, so the numbers add up.
 */
export type Tie = "referred" | "talked" | "replied";
export const TIE_LABEL: Record<Tie, string> = { referred: "Referred you", talked: "Talked", replied: "Replied" };

/** How you know them: your own networking, an interview, or recruiting / HR. */
export type Circle = "network" | "interviewer" | "hr";
export type RolodexGroup = Tie | "interviewer" | "hr";
export const GROUPS: { id: RolodexGroup; label: string; hint: string; short: string }[] = [
  { id: "referred", label: "Referred you", hint: "Passed your resume along or introduced you", short: "referred you" },
  { id: "talked", label: "Talked", hint: "You had a call or coffee chat", short: "talked" },
  { id: "replied", label: "Replied", hint: "Wrote back, no chat yet", short: "replied" },
  { id: "interviewer", label: "Interviewed you", hint: "You know them from an interview, not from networking", short: "interviewed you" },
  { id: "hr", label: "HR & recruiting", hint: "Recruiters and the people who set up your interviews", short: "HR" },
];
const GROUP_ORDER = GROUPS.map((g) => g.id);
export const CIRCLE_LABEL: Record<Circle, string> = { network: "Networking", interviewer: "Interviewed you", hr: "HR & recruiting" };
export const groupOf = (e: Pick<RolodexEntry, "circle" | "tie">): RolodexGroup => (e.circle === "network" ? e.tie : e.circle);

export interface RolodexEntry {
  c: Contact;
  tie: Tie;
  circle: Circle;
  /** The latest time they interviewed you (also for people you networked with first). */
  interviewed?: InterviewLink;
  /** HR: what they do for you ("Recruiter", "Set up your interview", "HR screener"). */
  role?: string;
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

const counted = (c: Contact, now: number) => chatRecords(c, now).filter((r) => r.state === "confirmed" || r.state === "likely");
const pastCallOf = (c: Contact, now: number) => !!c.call && Date.parse(c.call.at) <= now;
const isReferrer = (c: Contact) => !!c.referral || c.rolodex === "referred" || !!referralEvidence(c);

/** Interviews and screeners you've had with them. One Coverage isn't sure about doesn't count until you answer it. */
function interviewsOf(c: Contact, now: number, meetings?: Meetings): InterviewLink[] {
  return (c.interviews ?? []).filter((x) => Date.parse(x.at) <= now && !(meetings?.[x.ref] && !settled(meetings[x.ref])));
}

/** They answered your own outreach (or you met another way) before the interview: a networking contact who later interviewed you. */
function knewBefore(c: Contact, interviewAt: string): boolean {
  const t = Date.parse(interviewAt);
  if (c.metAt?.some((m) => Date.parse(m.at) < t) || c.referredBy) return true;
  const sent = timelineOf(c, t);
  if (sent) return sent.some((x) => (x.kind === "first" || x.kind === "followup") && !!x.answeredAt && Date.parse(x.answeredAt) < t);
  const msgs = [...(c.mail?.messages ?? [])].sort((a, b) => a.at.localeCompare(b.at));
  if (msgs.length) {
    const out = msgs.find((m) => m.dir === "out");
    return !!out && msgs.some((m) => m.dir === "in" && m.at > out.at && Date.parse(m.at) < t && !LOGISTICS.test(`${m.subject} ${m.snippet ?? ""}`));
  }
  return !!c.sentAt && !!c.repliedAt && Date.parse(c.repliedAt) > Date.parse(c.sentAt) && Date.parse(c.repliedAt) < t;
}

/** Every email with them was about arranging an interview. */
const onlyLogistics = (c: Contact) => !!c.mail?.messages.length && c.mail.messages.every((m) => LOGISTICS.test(`${m.subject} ${m.snippet ?? ""}`));

/** How you know them. Your own filing wins. */
export function circleOf(c: Contact, now = Date.now(), meetings?: Meetings): { circle: Circle; role?: string } {
  const iv = interviewsOf(c, now, meetings);
  const screened = iv.some((x) => x.kind === "screen");
  const role = isRecruiter(c) ? "Recruiter" : screened ? "HR screener" : iv.some((x) => x.scheduler) || onlyLogistics(c) ? "Set up your interview" : undefined;
  if (c.rolodexAs) return { circle: c.rolodexAs, role: c.rolodexAs === "hr" ? role : undefined };
  if (isRecruiter(c) && c.rolodex !== "referred") return { circle: "hr", role };
  if (isReferrer(c) || counted(c, now).length || pastCallOf(c, now)) return { circle: "network" };
  const first = iv.find((x) => x.kind === "interview" && !x.scheduler);
  if (first) return { circle: knewBefore(c, first.at) ? "network" : "interviewer" };
  if (screened || onlyLogistics(c)) return { circle: "hr", role };
  return { circle: "network" };
}

/** Why someone who wrote to you is still not a Rolodex contact; undefined = they belong. */
function leftOutWhy(c: Contact): string | undefined {
  if (c.rolodex === "hide") return "Removed by you";
  if (c.rolodex === "show" || c.rolodex === "referred" || c.referral || c.rolodexAs) return undefined;
  return isRoleMailbox(c) ? "A shared inbox, not a person" : undefined;
}

/** People who wrote to you but aren't in the Rolodex, with why (shown folded, with "Put back"). */
export function rolodexLeftOut(contacts: Contact[], now = Date.now(), meetings?: Meetings): { c: Contact; why: string }[] {
  const out: { c: Contact; why: string }[] = [];
  for (const c of contacts) {
    if (c.mail?.otherPerson || !wroteOrMet(c, now, meetings)) continue;
    const why = leftOutWhy(c);
    if (why) out.push({ c, why });
  }
  return out;
}

function wroteOrMet(c: Contact, now: number, meetings?: Meetings) {
  const ins = (c.mail?.messages ?? []).filter((m) => m.dir === "in");
  const wrote = !!(c.repliedAt || c.lastHeardAt || ins.length || c.lastReply);
  const marked = c.status === "replied" || c.status === "call_scheduled";
  return wrote || marked || counted(c, now).length > 0 || pastCallOf(c, now) || !!c.referral || c.rolodex === "referred" || !!c.rolodexAs || interviewsOf(c, now, meetings).length > 0;
}

export function rolodex(contacts: Contact[], now = Date.now(), meetings?: Meetings): RolodexEntry[] {
  const out: RolodexEntry[] = [];
  for (const c of contacts) {
    if (c.mail?.otherPerson) continue;
    if (!wroteOrMet(c, now, meetings) || leftOutWhy(c)) continue;
    const ins = (c.mail?.messages ?? []).filter((m) => m.dir === "in");
    const chats = counted(c, now);
    const pastCall = pastCallOf(c, now);
    const iv = interviewsOf(c, now, meetings);
    const interviewed = iv.filter((x) => x.kind === "interview" && !x.scheduler).pop();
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
      ...circleOf(c, now, meetings),
      interviewed,
      firstReply,
      lastHeard: ex.heard,
      lastYou: ex.you,
      lastContact: [ex.heard, ex.you, lastChat, c.repliedAt, c.referral?.at, iv.at(-1)?.at].reduce<string | undefined>((a, b) => latestIso(a, b && Date.parse(b) <= now ? b : undefined), undefined),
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
  return out.sort((a, b) => GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b)) || (b.lastContact ?? "").localeCompare(a.lastContact ?? ""));
}

export interface RolodexStats {
  people: number;
  banks: number;
  /** Each person is in one group, so these add up to `people`. */
  groups: Record<RolodexGroup, number>;
  /** Referred + talked + replied. */
  network: number;
  /** People you networked with who also interviewed you (counted under networking, not twice). */
  knewAndInterviewed: number;
}
export function rolodexStats(entries: RolodexEntry[]): RolodexStats {
  const groups = Object.fromEntries(GROUPS.map((g) => [g.id, entries.filter((e) => groupOf(e) === g.id).length])) as Record<RolodexGroup, number>;
  return {
    people: entries.length,
    banks: new Set(entries.map((e) => canonBank(e.c.bank)).filter(Boolean)).size,
    groups,
    network: groups.referred + groups.talked + groups.replied,
    knewAndInterviewed: entries.filter((e) => e.circle === "network" && e.interviewed).length,
  };
}

/** The list cut into sections: by how you know them, or by bank (most people first) with what each bank's people are. */
export function sectionsOf(entries: RolodexEntry[], by: "how" | "bank"): { id: string; title: string; hint: string; rows: RolodexEntry[] }[] {
  if (by === "how") return GROUPS.map((g) => ({ id: g.id, title: g.label, hint: g.hint, rows: entries.filter((e) => groupOf(e) === g.id) })).filter((s) => s.rows.length);
  const banks = new Map<string, RolodexEntry[]>();
  for (const e of entries) {
    const k = canonBank(e.c.bank) || "";
    banks.set(k, [...(banks.get(k) ?? []), e]);
  }
  return [...banks]
    .map(([id, rows]) => ({
      id,
      title: rows[0].c.bank || "No bank",
      hint: GROUPS.map((g) => ({ g, n: rows.filter((e) => groupOf(e) === g.id).length })).filter((x) => x.n).map((x) => `${x.n} ${x.g.short}`).join(", "),
      rows,
    }))
    .sort((a, b) => b.rows.length - a.rows.length || a.title.localeCompare(b.title));
}

export function filterRolodex(entries: RolodexEntry[], f: { q?: string; group?: RolodexGroup | "all"; bank?: string }): RolodexEntry[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    if (f.group && f.group !== "all" && groupOf(e) !== f.group) return false;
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
  const head = ["Name", "Bank", "Office", "Team", "Title", "Email", "Phone", "LinkedIn", "School", "How you know them", "Tie", "Interviewed you", "First reply", "Last contact", "Chats", "Referred you to", "Next", "Note"];
  const rows = entries.map((e) =>
    [e.c.name, e.c.bank, e.c.location || e.c.region, e.c.team, e.c.position, e.c.email, e.c.phone, e.c.linkedin, e.c.school, CIRCLE_LABEL[e.circle], TIE_LABEL[e.tie] + (e.flags.length ? ` (${e.flags.join(", ")})` : ""), day(e.interviewed?.at), day(e.firstReply), day(e.lastContact), e.chats, e.referredTo.join("; "), e.next, e.note]
      .map(cell)
      .join(","),
  );
  return [head.join(","), ...rows].join("\n") + "\n";
}
