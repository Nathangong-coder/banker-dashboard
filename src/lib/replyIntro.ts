import { dateTimeLabel, tzLabel } from "./availability";
import { REPLY_SIGN_OFF } from "./emailFormat";
import { nameFromAddress } from "./offSheet";
import { fieldForPerson } from "./sectors";
import { freeAt, freeLines, type ReplyInput } from "./smartReply";
import type { Settings } from "./types";
import { personName } from "./util";

/**
 * A banker introduces you to a colleague copied on their email (owner, 2026-12-27: "it should bcc the original and
 * direct message the other person"): the reply goes To the colleague, in the same thread, with the banker who introduced
 * you in Bcc. It opens by thanking them and saying so, then talks to the colleague. Pure; `npm run check:replyalert`.
 */
export interface Person {
  name: string;
  email: string;
}

/** One plain address, safe to put in a To or Bcc header. */
export const ADDRESS = /^[^\s@"'()<>[\]{},;:\\]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const SHARED = /^(?:no-?reply|do-?not-?reply|info|hello|support|careers?|recruit(?:ing|ment)|campus\w*|hr|admin|team|contact|jobs|talent\w*|events?|ibd?|office|assistant)\b/i;
const local = (e: string) => e.split("@")[0].toLowerCase();
const site = (e: string) => (e.split("@")[1] ?? "").toLowerCase().split(".").slice(-2).join(".");

/** Everyone else on their email: not them, not you (any of your addresses, "g.school.edu" included), one line each. */
export function othersOn(people: Person[], from: string, me: { name?: string; emails: (string | undefined)[] }): Person[] {
  const mine = me.emails.filter((e): e is string => !!e?.includes("@"));
  const myName = personName(me.name ?? "").toLowerCase();
  const seen = new Set<string>([from.toLowerCase()]);
  const out: Person[] = [];
  for (const p of people) {
    const email = p.email.toLowerCase();
    if (!ADDRESS.test(email) || seen.has(email)) continue;
    seen.add(email);
    const name = personName(p.name.includes("@") ? "" : p.name) || nameFromAddress(email);
    if (mine.some((e) => e.toLowerCase() === email || (local(e) === local(email) && site(e) === site(email))) || (myName && name.toLowerCase() === myName)) continue;
    out.push({ name: name || email, email });
  }
  return out.slice(0, 20);
}

const COPIED = /\b(?:cc(?:'|’)?(?:ing|ed|d)?|copied|copying|loop(?:ing|ed)? in|adding|introduc\w*|e-?meet|connect(?:ing)? you)\b/i;
const HANDOFF = new RegExp(`${COPIED.source}|\\b(?:meet|connect|in touch|reach out|speak|talk|chat|better person|right person|(?:great|good|best) (?:person|next|contact|resource)|happy to|can (?:help|share|answer|tell|walk)|would (?:love|be))\\b`, "i");
/** Copied to book a call with the sender, not to talk to you. */
const BOOKING = /\b(?:my|our) (?:assistant|ea|admin)\b|\bassistant\b|\bmy (?:calendar|schedule)\b|\b(?:time|call|slot) for us\b|\b(?:schedul|coordinat)\w* (?:our|us|a time with me)\b/i;

/** Who they handed you to: copied on the email, and named in it as someone to talk to. Empty = not an introduction. */
export function introducedIn(text: string, others: Person[]): Person[] {
  const people = others.filter((p) => !SHARED.test(local(p.email)));
  if (!people.length || people.length > 6) return [];
  const sentences = text.replace(/\s*\n\s*/g, " ").split(/(?<=[.!?])\s+/);
  const named = (s: string, p: Person) => p.name.split(/\s+/).some((w) => w.length > 1 && !w.includes("@") && new RegExp(`(?<![A-Za-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`).test(s));
  const hits = people.filter((p) => {
    const first = p.name.split(/\s+/)[0].replace(/[^A-Za-z'’-]/g, "");
    return sentences.some((s) => named(s, p) && (HANDOFF.test(s) || new RegExp(`\\+\\s?${first}\\b`).test(s)) && !BOOKING.test(s) && !(first && new RegExp(`\\b${first}\\b[^.!?]{0,20}\\band I\\b|\\bI and ${first}\\b`).test(s)));
  });
  if (hits.length) return hits.slice(0, 3);
  // "Copying my colleague here, who covers tech": nobody named, and only one person it can be.
  return people.length === 1 && !sentences.some((s) => people.some((p) => named(s, p))) && sentences.some((s) => COPIED.test(s) && !BOOKING.test(s)) ? people : [];
}

const firstOf = (name: string) => (name.includes("@") ? name : name.split(/\s+/)[0]);
/** "Jordan", "Jordan and Casey", "Jordan, Casey and Lee". */
export const firstNames = (people: Person[]) => people.map((p) => firstOf(p.name)).join(", ").replace(/, ([^,]*)$/, " and $1");

export interface IntroInput extends Pick<ReplyInput, "c" | "read" | "busy" | "now"> {
  /** Who it's written to; `c` = who introduced you (Bcc). */
  people: Person[];
  /** `c`'s address, to tell whether they're at the same firm. */
  fromEmail?: string;
  settings: Pick<Settings, "profile" | "scheduling"> & Partial<Pick<Settings, "recruiting">>;
  /** The model's paragraphs to them, when it wrote some. Never used when there are times to give. */
  written?: string;
}

/** Their email asks for times, or gives one: the reply answers with real ones, so it's never left to a model. */
export const introHasTimes = (r: ReplyInput["read"]) => r.asksTimes || r.times.length > 0;

/** The whole email: thanks to who introduced you, then the note to who you're meeting. Your signature is added by the caller. */
export function introDraft(o: IntroInput): { body: string; resume: boolean; notes: string[]; at?: string; tz: string } {
  const p = o.settings.profile;
  const { read: r, now } = o;
  const from = o.c.firstName || firstOf(o.c.name);
  const names = firstNames(o.people);
  const notes: string[] = [];
  const same = !!o.c.bank && o.people.every((x) => !o.fromEmail || site(x.email) === site(o.fromEmail));
  const study = [p.major, "student"].filter(Boolean).join(" ");
  const who = `${/^[aeiou]/i.test(study) ? "an" : "a"} ${study}${p.school ? ` at ${p.school}` : ""}`;
  const hello = `Hope your week is going well! ${p.name.trim() ? `My name is ${p.name.trim()}, and I'm` : "I'm"} ${who} interested in ${fieldForPerson(o.c.bank, o.settings.recruiting?.sectors ?? ["ib"])}. I'd love to hear about your experience${same ? ` at ${o.c.bank}` : ""} and what drew you to it.`;
  let at: string | undefined;
  let mid = o.written?.trim() ?? "";
  if (introHasTimes(r)) {
    at = r.times.find((t) => freeAt(new Date(t.at), o.settings, o.busy, now))?.at;
    if (at) mid = `${hello}\n\n${dateTimeLabel(new Date(at), r.tz)} works great for me, and I'll send over a calendar invite shortly. I've also attached my resume for more on my background.`;
    else {
      const t = freeLines({ c: o.c, text: "", read: r, settings: o.settings, templates: [], busy: o.busy, now });
      if (t.note) notes.push(t.note);
      const lines = t.lines.length ? t.lines.map((l) => `- ${l}`).join("\n") : "[Your free times]";
      mid = `${hello}\n\nI understand your schedule is likely quite busy, but if you're open to a brief call, here's when I'm free:\n\n${lines}\n\nIf none of those work, I'm happy to work around your schedule. I've also attached my resume for more on my background.`;
    }
    if (!o.busy) notes.push("Your calendar wasn't checked, only your hours in Settings.");
    notes.push(`Times are in ${tzLabel(r.tz, now)}, from ${from}'s office. Check that ${names} ${o.people.length > 1 ? "are" : "is"} there too.`);
  }
  if (!mid) mid = `${hello}\n\nI understand your schedule is likely quite busy, but I was wondering if you have some availability this week or next week for a brief call. I've also attached my resume for more on my background.\n\nThank you for your time, and I look forward to hearing from you!`;
  return { body: `${introOpening(from, names)}\n\nHi ${names},\n\n${mid}\n\n${REPLY_SIGN_OFF}\n${me(p)}`, resume: true, notes, at, tz: r.tz };
}
const me = (p: Settings["profile"]) => p.name.trim().split(/\s+/)[0] ?? "";
/** The owner's own line, the same in every introduction they've answered. */
export const introOpening = (from: string, names: string) => `Thank you, ${from}, for connecting me with ${names}; I truly appreciate all your help! I'm moving you to bcc to spare your inbox.`;

/** "They introduced you to Jordan". */
export const introWhy = (people: Person[]) => `They introduced you to ${firstNames(people)}`;

/** When you'd rather answer only the person who introduced you. */
export const thanksForIntro = (from: string, people: Person[], p: Settings["profile"]) =>
  `Hi ${from},\n\nThank you so much for connecting me with ${firstNames(people)}, I really appreciate it! I'll reach out to them directly so I don't crowd your inbox.\n\n${REPLY_SIGN_OFF}\n${me(p)}`;

/** The headers: To the people you were introduced to with the introducer in Bcc, or just the person who wrote. */
export const recipientsOf = (from: string, people?: Person[]) => (people?.length ? { to: people.map((p) => p.email).join(", "), bcc: from } : { to: from, bcc: undefined });
