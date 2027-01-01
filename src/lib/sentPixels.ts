import type { TrackedKind, TrackedMessage } from "./opens";
import { trackingArmOf } from "./outreach";
import type { Contact } from "./types";

/**
 * Your Sent folder decides what's tracked (owner, 2027-01-01: "45 seems like a very low number"). Every other path
 * (Coverage's drafts, the draft sweep, the extension) says "I put an image in this one" and can be missed or dropped;
 * the image inside the sent email can't. `reconcileSent` registers every sent email that carries one, with Gmail's own
 * date, and lists the ones that don't. Pure; lib/sentPixelsRun.ts reads Gmail through the server.
 */
export interface SentMail {
  /** Gmail message id. */
  id: string;
  threadId: string;
  at: string;
  /** To, Cc and Bcc, lower-cased. */
  to: string[];
  subject: string;
  /** The tracking image this email carries. */
  pixel?: string;
  /** Images inside a quoted copy of an older email. */
  quoted: string[];
  /** Reads as a thank-you after a chat or an interview. */
  thanks?: boolean;
  wrote?: "phone" | "plain";
}

export interface UntrackedMail {
  id: string;
  threadId: string;
  at: string;
  to: string[];
  subject: string;
  contactId?: string;
  why: "phone" | "plain" | "test-group" | "gmail";
}

export const WHY_UNTRACKED: Record<UntrackedMail["why"], string> = {
  phone: "Looks written on your phone",
  plain: "Plain text, can't hold an image",
  "test-group": "Test group: left out on purpose",
  gmail: "Sent from Gmail without the image",
};

const CLOSE = 5 * 60_000;
const near = (a?: string, b?: string) => !!a && !!b && Math.abs(Date.parse(a) - Date.parse(b)) <= CLOSE;

/** Which of your emails to them this was, by when it went out. */
function kindOf(m: SentMail, c: Contact | undefined): { kind: TrackedKind; step?: number } {
  if (c && near(m.at, c.sentAt) && !m.thanks) return { kind: "first", step: 0 };
  const logged = c?.followUpLog?.find((x) => near(m.at, x.at));
  if (logged) return { kind: "follow-up", step: logged.step };
  if (c && c.followUps > 0 && near(m.at, c.lastTouchAt) && !m.thanks) return { kind: "follow-up", step: c.followUps };
  if (m.thanks) return { kind: "thank-you" };
  if (c && /^\s*re\s*:/i.test(m.subject)) return { kind: "reply" };
  return { kind: "gmail" };
}

export function reconcileSent(
  messages: TrackedMessage[],
  mails: SentMail[],
  contacts: Contact[],
  mine: string[],
): { messages: TrackedMessage[]; added: number; changed: number; untracked: UntrackedMail[] } {
  const byAddr = new Map<string, Contact>();
  for (const c of contacts) for (const e of [c.email, ...(c.aliases ?? [])]) if (e && !byAddr.has(e.trim().toLowerCase())) byAddr.set(e.trim().toLowerCase(), c);
  const me = new Set(mine.map((e) => e.trim().toLowerCase()));
  const byId = new Map(messages.map((m) => [m.id, m]));
  const out = new Map(byId);
  const untracked: UntrackedMail[] = [];
  const claimed = new Set<string>();
  let added = 0;
  let changed = 0;
  // Oldest first: an image seen again later is a copy of the first email that carried it.
  for (const mail of [...mails].sort((a, b) => a.at.localeCompare(b.at))) {
    const c = mail.to.map((e) => byAddr.get(e)).find(Boolean);
    // The draft sweep used to put its image inside the quoted copy: it's that email's own when it was made for this thread and hasn't gone out.
    const swept = mail.pixel ? undefined : mail.quoted.find((id) => byId.get(id)?.source === "sweep" && byId.get(id)!.threadId === mail.threadId && !claimed.has(id) && (!byId.get(id)!.sentAt || near(byId.get(id)!.sentAt, mail.at)));
    const id = mail.pixel ?? swept;
    const prev = id ? byId.get(id) : undefined;
    const toMe = mail.to.every((e) => me.has(e));
    if (toMe && !prev?.to.length) continue;
    const copy = !!id && (claimed.has(id) || (!!prev?.messageId && prev.messageId !== mail.id && !!prev.sentAt && prev.sentAt < mail.at));
    if (!id || copy) {
      if (toMe) continue;
      const why = c && trackingArmOf(c) === "untracked" && near(mail.at, c.sentAt) ? "test-group" : (mail.wrote ?? "gmail");
      untracked.push({ id: mail.id, threadId: mail.threadId, at: mail.at, to: mail.to, subject: mail.subject, contactId: c?.id, why });
      continue;
    }
    claimed.add(id);
    // Only opens (or your own views) had arrived for it: nobody ever said what the email was.
    const stub = prev && !prev.to.length;
    if (prev && !stub) {
      if (prev.messageId === mail.id && near(prev.sentAt, mail.at)) continue;
      // Written in Gmail: now that it's in your Sent folder, say who it was to and what kind it is.
      const known = prev.kind === "gmail" ? { ...kindOf(mail, c), contactId: prev.contactId ?? c?.id } : {};
      out.set(id, { ...prev, ...known, sentAt: near(prev.sentAt, mail.at) ? prev.sentAt : mail.at, threadId: mail.threadId, messageId: mail.id });
      changed++;
      continue;
    }
    out.set(id, {
      id,
      to: mail.to,
      subject: mail.subject,
      ...kindOf(mail, c),
      contactId: c?.id,
      createdAt: prev && prev.createdAt < mail.at ? prev.createdAt : mail.at,
      sentAt: mail.at,
      threadId: mail.threadId,
      messageId: mail.id,
      source: "gmail",
      hits: prev?.hits ?? [],
      seen: prev?.seen ?? [],
    });
    added++;
  }
  return { messages: [...out.values()], added, changed, untracked };
}
