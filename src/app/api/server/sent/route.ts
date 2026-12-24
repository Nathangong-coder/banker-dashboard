import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { authAccount } from "@/lib/server/accounts";
import { accessToken, gmail } from "@/lib/server/google";
import { parseAddrs, stripQuotedText } from "@/lib/replyTracking";
import { THANKS_QUERY, isThankYouText } from "@/lib/chatEvidence";
import { isInterviewThanks } from "@/lib/meetingWords";
import { plainText, type RawMsg } from "@/lib/server/gmailTrack";

const Body = z.object({
  /** "YYYY/MM/DD": sent mail on or after this day. */
  after: z.string().regex(/^\d{4}\/\d{2}\/\d{2}$/),
  /** Gmail's page token from the previous answer (`next`). */
  page: z.string().max(200).optional(),
  /** "thanks": only thank-you emails after a chat (lib/chatEvidence.ts#THANKS_QUERY), for counting chats. */
  kind: z.enum(["all", "thanks"]).default("all"),
});

type Meta = RawMsg;

const PER_CALL = 250;
const BUDGET_MS = 25_000;

/**
 * Who you emailed (owner, 2026-10-28): the To / Cc / Bcc of your sent mail since `after`, read with the server's
 * read-only Gmail access, so the dashboard can find bankers you wrote to who aren't in the tracker (lib/offSheet.ts)
 * without a Google popup in the tab. Three Tidal info-session thank-yous and two Mizuho ones (mizuhogroup.com) were
 * missed because the old scan only ran with a Gmail token in the browser, and only read To. Nothing is stored.
 * No read access = `read: false`.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req);
    const b = Body.parse(await req.json());
    if (!a.google?.read) return Response.json({ read: false, recipients: [] });
    const access = await accessToken(a);
    let list: { messages?: { id: string }[]; nextPageToken?: string };
    try {
      list = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(
        access,
        `/messages?q=${encodeURIComponent(`in:sent after:${b.after}${b.kind === "thanks" ? ` ${THANKS_QUERY}` : ""}`)}&maxResults=${PER_CALL}${b.page ? `&pageToken=${encodeURIComponent(b.page)}` : ""}`,
      );
    } catch (e) {
      // Gmail's per-user quota ("Total Query Cost", 2026-11-23: the third page of the owner's scan got a 403 and the
      // whole scan was thrown away): say so, the dashboard keeps what it has and tries again next sync.
      if (e instanceof HttpError && (e.status === 429 || (e.status === 403 && /rate.?limit|quota/i.test(e.message))))
        return Response.json({ read: true, recipients: [], next: b.page ?? "", partial: true, rateLimited: true });
      throw e;
    }
    const ids = (list.messages ?? []).map((m) => m.id);
    const started = Date.now();
    const out: { id: string; email: string; name: string; at: number; subject: string; threadId: string; about?: "interview" }[] = [];
    let i = 0;
    let stopped = false;
    const worker = async () => {
      while (i < ids.length) {
        if (stopped || Date.now() - started > BUDGET_MS) {
          stopped = true;
          return;
        }
        const id = ids[i++];
        let m: Meta;
        try {
          // Thank-yous are judged on the email's own words (owner, 2026-11-22: Gmail's search also matched quoted text and
          // "would you have time to chat?", so one chat with Joe Romagnoli at UBS counted as three).
          m = await gmail<Meta>(access, b.kind === "thanks" ? `/messages/${id}?format=full` : `/messages/${id}?format=metadata&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Bcc&metadataHeaders=Subject`);
        } catch (e) {
          // Gmail's per-user rate limit answers 403 / 429 "rateLimitExceeded": hand back what we have, the dashboard
          // asks for this page again (it skips messages it already has). Other errors (no access) still fail.
          if (e instanceof HttpError && (e.status === 429 || (e.status === 403 && /rate.?limit|quota/i.test(e.message)))) {
            stopped = true;
            return;
          }
          throw e;
        }
        const at = Number(m.internalDate);
        // A Schedule-send email that hasn't gone out isn't one to follow up on yet.
        if (m.labelIds?.includes("SCHEDULED") || at > Date.now()) continue;
        const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value;
        const subject = (h("subject") ?? "").slice(0, 200);
        // "Thanks for the interview" isn't a chat (owner, 2026-12-24): said apart, so it's never counted as one.
        const own = b.kind === "thanks" ? stripQuotedText(plainText(m.payload)) : "";
        const about = b.kind === "thanks" && isInterviewThanks(own, subject) ? ("interview" as const) : undefined;
        if (b.kind === "thanks" && !about && !isThankYouText(own)) continue;
        for (const r of [...parseAddrs(h("to")), ...parseAddrs(h("cc")), ...parseAddrs(h("bcc"))])
          out.push({ id: m.id, email: r.email.toLowerCase().slice(0, 320), name: (r.name ?? "").slice(0, 200), at, subject, threadId: m.threadId, ...(about ? { about } : {}) });
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    // Out of time mid-page: the dashboard asks for the same page again and skips messages it already has.
    return Response.json({ read: true, recipients: out, next: stopped ? (b.page ?? "") : (list.nextPageToken ?? null), partial: stopped });
  } catch (e) {
    return errorResponse(e);
  }
}
