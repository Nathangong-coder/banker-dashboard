import "server-only";
import { HttpError } from "./http";
import { loadAccount, type Account } from "./accounts";
import { accessToken, gmail } from "./google";
import { plainText, type RawMsg } from "./gmailTrack";
import { brainsFrom, decideReply, settingsFrom, writeReply } from "./replyDecide";
import { readDocs } from "./userData";
import type { User } from "./users";
import { DEFAULT_AVAILABILITY, type Window } from "../availability";
import { withSignature } from "../emailFormat";
import { stripQuotedText } from "../replyTracking";
import { schedulingOf } from "../scheduling";
import { REPLY_KINDS, composeReply, factsFor, finishReply, readReply, reSubject, reminderFor, storedReply, type ReplyKind, type TheirEmail } from "../smartReply";
import type { Reminder } from "../thinkAbout";
import type { Contact, Settings, Template } from "../types";

/**
 * Smart reply for the phone app (mobile/src/app/smart-reply.tsx): the same reading and the same drafts as the website
 * (lib/smartReply.ts), written here so the phone holds no Google token. It answers with text only: nothing is saved and
 * nothing goes into Gmail until you press the button there (api/mobile/draft). The phone holds no keys either: Jev and your
 * AI model are asked from here with the keys in your account (replyDecide.ts). Without any, the fixed rules write it.
 */
export interface PhoneReply {
  theirs: { text: string; at?: string; subject: string; threadId?: string; inReplyTo?: string; id?: string };
  draft: { kind: ReplyKind; why: string; quote?: string; subject: string; body: string; resume: boolean; notes: string[]; at?: string; tz: string; theyInvite: boolean; phone?: string; /** The model that wrote it, when it's a suggested reply. */ suggestedBy?: string };
  times: { at: string; label: string }[];
  kinds: { id: ReplyKind; label: string }[];
  reminder?: Reminder;
}

const EMAIL = /^[^\s@"()<>{}]+@[^\s@"()<>{}]+\.[^\s@"()<>{}]+$/;

/** Their newest email, read from Gmail now (needs the read permission); null = none found. */
async function newestFrom(access: string, addresses: string[]): Promise<(TheirEmail & { inReplyTo?: string }) | null> {
  const from = addresses.filter((a) => EMAIL.test(a)).slice(0, 5);
  if (!from.length) return null;
  const q = encodeURIComponent(`from:{${from.join(" ")}}`);
  const list = await gmail<{ messages?: { id: string }[] }>(access, `/messages?q=${q}&maxResults=1`);
  if (!list.messages?.length) return null;
  const m = await gmail<RawMsg>(access, `/messages/${list.messages[0].id}?format=full`);
  const head = (n: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value;
  const full = plainText(m.payload).trim();
  const text = stripQuotedText(full).slice(0, 6000);
  return { text: text || full.slice(0, 3000), signature: full.slice(text.length, text.length + 3000), at: new Date(Number(m.internalDate)).toISOString(), id: m.id, threadId: m.threadId, subject: head("subject"), inReplyTo: head("message-id") };
}

/** Your busy times for the next month; undefined when the calendar isn't connected or can't be read. */
export async function busyFor(a: Account, access: string, now: Date): Promise<Window[] | undefined> {
  if (!a.google?.calendar && !a.google?.scopes?.some((s) => /calendar/.test(s))) return undefined;
  const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: now.toISOString(), timeMax: new Date(now.getTime() + 30 * 86_400_000).toISOString(), items: [{ id: "primary" }] }),
  }).catch(() => null);
  if (!res?.ok) return undefined;
  const j = (await res.json()) as { calendars?: { primary?: { busy?: { start: string; end: string }[]; errors?: unknown[] } } };
  if (j.calendars?.primary?.errors?.length) return undefined;
  return j.calendars?.primary?.busy?.map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
}

export async function replyFromPhone(u: User, o: { id: string; text?: string; kind?: ReplyKind; at?: string; tz?: string; myTz?: string }): Promise<PhoneReply> {
  const docs = await readDocs(u.id, (k) => k === `c:${o.id}` || k === "s:settings" || k === "s:templates" || k.startsWith("cm:reminders\u0000"));
  if (!docs[`c:${o.id}`]) throw new HttpError(404, "That person isn't in your account any more. Refresh and try again.");
  const c = JSON.parse(docs[`c:${o.id}`]) as Contact;
  const saved = JSON.parse(docs["s:settings"] ?? "{}") as Partial<Settings>;
  const profile = { name: "", school: "", year: "", major: "", email: "", phone: "", ...(saved.profile ?? {}) } as Settings["profile"];
  const a = u.accountId ? await loadAccount(u.accountId) : null;
  // Your hours as saved; the default week is in your zone, never the server's.
  const myTz = saved.scheduling?.availability?.tz || o.myTz || a?.tz || "America/Los_Angeles";
  const settings = { profile, scheduling: { ...(saved.scheduling ?? {}), availability: { ...DEFAULT_AVAILABILITY(myTz), ...(saved.scheduling?.availability ?? {}) } } } as Pick<Settings, "profile" | "scheduling">;
  const now = new Date();

  const access = a?.google ? await accessToken(a).catch(() => null) : null;
  const fresh = access && a?.google?.read ? await newestFrom(access, [c.email, ...(c.aliases ?? [])].filter(Boolean)).catch(() => null) : null;
  const theirs: (TheirEmail & { inReplyTo?: string }) | undefined = o.text?.trim()
    ? { ...(fresh ?? { threadId: c.threadId, at: c.lastHeardAt }), text: o.text.trim(), signature: undefined }
    : (fresh ?? storedReply(c));
  if (!theirs) throw new HttpError(409, `Coverage doesn't have ${c.firstName || c.name}'s latest email. Paste it below, or turn on reply tracking on the website (Follow-ups → Reminders).`);

  const stored = c.lastReply && c.lastReply.messageId === theirs.id ? c.lastReply : undefined;
  let read = readReply({ text: theirs.text, signature: theirs.signature, said: theirs.at ? new Date(theirs.at) : now, c, myTz: schedulingOf(settings).availability.tz, myPhone: profile.phone, later: stored?.later, hint: stored?.kind, tz: o.tz });
  const busy = access && a ? await busyFor(a, access, now) : undefined;
  const templates = JSON.parse(docs["s:templates"] ?? "[]") as Template[];
  const input = { c, text: theirs.text, read, kind: o.kind, at: o.at, settings, templates, busy, now };
  let d = composeReply(input);
  let body = withSignature(finishReply(d, undefined, factsFor(input)).body, profile);
  let suggestedBy: string | undefined;
  const full = settingsFrom(docs["s:settings"], myTz);
  const brains = brainsFrom(full);
  if (!o.kind && (brains.ai || brains.jev.length)) {
    const email = { text: theirs.text, signature: theirs.signature, at: theirs.at ? new Date(theirs.at) : now };
    const smart = await decideReply({ c, email, settings: full, brains, tz: o.tz, later: stored?.later, hint: stored?.kind })
      .then(async (r) => ({ ...r, w: await writeReply({ c, email, read: r.read, about: r.decision.about, settings: full, templates, busy, now, brains }) }))
      .catch(() => null);
    if (smart) {
      read = smart.read;
      const suggested = smart.w.kind === "suggested";
      d = composeReply({ ...input, read, kind: suggested ? undefined : (smart.w.kind as ReplyKind) });
      d = { ...d, why: smart.decision.why, notes: smart.w.notes, resume: smart.w.resume };
      body = smart.w.body;
      if (suggested) suggestedBy = smart.w.model ?? "AI";
    }
  }
  const mine = Object.fromEntries(Object.entries(docs).flatMap(([k, v]) => (k.startsWith("cm:reminders\u0000") ? [[k.slice("cm:reminders\u0000".length), JSON.parse(v) as Reminder]] : [])));
  return {
    theirs: { text: theirs.text, at: theirs.at, subject: theirs.subject ?? "", threadId: theirs.threadId, inReplyTo: theirs.inReplyTo, id: theirs.id },
    draft: { kind: d.kind, why: d.why, quote: read.quote, subject: reSubject(theirs.subject), body, resume: d.resume, notes: d.notes, at: d.at, tz: d.tz, theyInvite: read.theyInvite, phone: d.phone, suggestedBy },
    times: read.times.map(({ at, label }) => ({ at, label })),
    kinds: REPLY_KINDS.filter((k) => k.id !== "confirm" || read.times.length).map(({ id, label }) => ({ id, label })),
    reminder: d.reminder ? reminderFor(c, d.reminder.due, d.reminder.note, mine, now) : undefined,
  };
}
