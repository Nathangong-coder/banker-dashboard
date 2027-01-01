import "server-only";
import { buildDigestEmail } from "../digestEmail";
import { DIGEST_MAIL, DIGEST_MAIL_NOTE, appUrl, db, localMinutes, localNow, type Account } from "./accounts";
import { accessToken, gmail } from "./google";
import { HttpError } from "./http";
import { queueDigestJob } from "./jobs";
import { mime } from "./mobile";
import { gatherNight } from "./night";

/**
 * The daily digest email (words: lib/digestEmail.ts): sent from your own Gmail to your own address, so it costs nothing
 * and nobody else ever sees it. The hourly tick hands QStash the exact minute you picked; if that's missed (Coverage
 * was deploying, QStash was late) the next hour sends it, once per day.
 */
async function build(a: Account, app: string, day: string) {
  const n = await gatherNight(a, app, day);
  const banks = Object.fromEntries([...(a.people ?? [])].map((p) => [p.contactId, p.bank]));
  return buildDigestEmail({ day, items: n.items, banks, toLog: n.toLog, ahead: n.ahead, notes: [n.calendarNote, n.jobLine, n.stale].filter((x): x is string => !!x), progress: a.progress, progressNote: n.progressNote, app });
}

async function deliver(a: Account, app: string, day: string) {
  if (!a.google) throw new HttpError(409, "Connect Google first: the email goes out from your own Gmail.");
  const mail = await build(a, app, day);
  if (!mail) return null;
  const raw = Buffer.from(mime({ to: a.google.email, subject: mail.subject, body: "", alt: { text: mail.text, html: mail.html } })).toString("base64url");
  await gmail(await accessToken(a), "/messages/send", { method: "POST", body: JSON.stringify({ raw }) });
  return mail;
}

/** Tonight's email, unless today's already went. Returns whether one was sent. */
export async function sendDigest(a: Account, req: Request): Promise<boolean> {
  if (!a.digestEmail) return false;
  const { day } = localNow(a.tz);
  // Claim the day first, so the timed job and the tick can't both send it.
  const prev = await db().getset<string>(DIGEST_MAIL(a.id), day);
  if (prev === day) return false;
  try {
    const mail = await deliver(a, appUrl(req), day);
    await db().set(DIGEST_MAIL_NOTE(a.id), mail ? `${day}: sent, “${mail.subject}”` : `${day}: nothing to do, so no email`);
    return !!mail;
  } catch (e) {
    await db().set(DIGEST_MAIL(a.id), prev ?? "");
    await db().set(DIGEST_MAIL_NOTE(a.id), `${day}: couldn't send it (${(e as Error).message.replace(/\s+/g, " ").slice(0, 140)}). Trying again within the hour.`);
    throw e;
  }
}

/** Hourly: send it if its time has passed today, or set the alarm for a time inside the next hour. */
export async function digestTick(a: Account, req: Request): Promise<boolean> {
  if (!a.digestEmail || !a.google) return false;
  const left = a.digestEmail.at - localMinutes(a.tz);
  if (left <= 0) return sendDigest(a, req);
  if (left <= 60 && (await db().get<string>(DIGEST_MAIL(a.id))) !== localNow(a.tz).day) {
    const at = new Date(Math.floor(Date.now() / 60_000) * 60_000 + left * 60_000);
    await queueDigestJob(req, a.id, localNow(a.tz).day, at);
  }
  return false;
}

/** The alarm went off. A time you've since moved later, turned off, or a day that's over = nothing. */
export async function digestAlarm(a: Account, day: string, req: Request): Promise<boolean> {
  if (!a.digestEmail || localNow(a.tz).day !== day || localMinutes(a.tz) < a.digestEmail.at - 2) return false;
  return sendDigest(a, req);
}

/** "Send me one now": doesn't use up tonight's. */
export async function sendDigestNow(a: Account, req: Request) {
  const mail = await deliver(a, appUrl(req), localNow(a.tz).day);
  if (!mail) throw new HttpError(409, "Nothing is due right now, so there's nothing to put in the email.");
  return { to: a.google!.email, subject: mail.subject };
}
