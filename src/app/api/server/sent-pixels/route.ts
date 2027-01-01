import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { authAccount } from "@/lib/server/accounts";
import { accessToken, gmail } from "@/lib/server/google";
import type { RawMsg } from "@/lib/server/gmailTrack";
import { readSentMail } from "@/lib/server/sentPixels";
import type { SentMail } from "@/lib/sentPixels";

export const maxDuration = 60;

const Body = z.object({
  /** "YYYY/MM/DD": sent mail on or after this day. */
  after: z.string().regex(/^\d{4}\/\d{2}\/\d{2}$/),
  /** Gmail's page token from the previous answer (`next`). */
  page: z.string().max(200).optional(),
});

const PER_CALL = 100;
const BUDGET_MS = 45_000;

/**
 * Which emails in your Sent folder carry the open-tracking image (owner, 2027-01-01: "it's not tracking all my
 * emails"). The image inside the sent email is the proof it's tracked and Gmail's date is when it went out, so the
 * tracking page no longer depends on whoever made the email having reported it. Read-only Gmail; nothing is stored here
 * and no email text is returned. `done: false` = Gmail asked us to slow down or time ran out: the list is a part.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req);
    const b = Body.parse(await req.json());
    if (!a.google?.read) return Response.json({ read: false, mails: [], done: true });
    const access = await accessToken(a);
    const limited = (e: unknown) => e instanceof HttpError && (e.status === 429 || (e.status === 403 && /rate.?limit|quota/i.test(e.message)));
    const mails: SentMail[] = [];
    let done = true;
    let next: string | undefined;
    try {
      const list = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(
        access,
        `/messages?q=${encodeURIComponent(`in:sent after:${b.after}`)}&maxResults=${PER_CALL}${b.page ? `&pageToken=${encodeURIComponent(b.page)}` : ""}`,
      );
      next = list.nextPageToken;
      const ids = (list.messages ?? []).map((m) => m.id);
      const started = Date.now();
      let i = 0;
      const worker = async () => {
        while (i < ids.length && done) {
          if (Date.now() - started > BUDGET_MS) {
            done = false;
            return;
          }
          try {
            const mail = readSentMail(await gmail<RawMsg>(access, `/messages/${ids[i++]}?format=full`));
            if (mail) mails.push(mail);
          } catch (e) {
            if (e instanceof HttpError && e.status === 404) continue; // deleted since the list was read
            if (!limited(e)) throw e;
            done = false;
          }
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
    } catch (e) {
      if (!limited(e)) throw e;
      done = false;
    }
    return Response.json({ read: true, mails, done, next: done ? next : undefined });
  } catch (e) {
    return errorResponse(e);
  }
}
