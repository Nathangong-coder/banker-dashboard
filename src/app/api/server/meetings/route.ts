import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { authAccount } from "@/lib/server/accounts";
import { accessToken, gmail } from "@/lib/server/google";
import { plainText, type RawMsg } from "@/lib/server/gmailTrack";
import { AUTO_REPLY, CALENDAR, personQuery, stripQuotedText } from "@/lib/replyTracking";
import { readMeetingMail, type MeetingMail, type MeetingMsg } from "@/lib/meetingWords";

export const maxDuration = 60;

const Body = z.object({
  meetings: z
    .array(z.object({ id: z.string().min(1).max(300), at: z.string().datetime({ offset: true }), emails: z.array(z.string().email().max(320)).min(1).max(4) }))
    .min(1)
    .max(12),
});

const DAY = 86_400_000;
const BUDGET_MS = 35_000;

/**
 * What the emails around a calendar event say it was (owner, 2026-12-24: "checking calendar invites with the guy who sent
 * the invite on gmail and seeing what type it was"): the threads with the people on the invite, from 60 days before to 3
 * days after, read with the server's read-only Gmail access → lib/meetingWords.ts#readMeetingMail. Only that reading is
 * returned (who wrote first, a few of their words, what your thank-you called it); no email text, nothing stored here.
 * No read access = `read: false`.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req);
    const b = Body.parse(await req.json());
    if (!a.google?.read) return Response.json({ read: false, items: [], left: [] });
    const access = await accessToken(a);
    const started = Date.now();
    const items: { id: string; mail: MeetingMail }[] = [];
    const left: string[] = [];
    const slash = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "/");
    let i = 0;
    const worker = async () => {
      while (i < b.meetings.length) {
        const m = b.meetings[i++];
        if (Date.now() - started > BUDGET_MS) {
          left.push(m.id);
          continue;
        }
        try {
          const at = Date.parse(m.at);
          const q = `${personQuery(m.emails, new Date(at - 60 * DAY).toISOString())} before:${slash(at + 4 * DAY)}`;
          const list = await gmail<{ threads?: { id: string }[] }>(access, `/threads?q=${encodeURIComponent(q)}&maxResults=6`);
          const threads = await Promise.all((list.threads ?? []).map((t) => gmail<{ messages?: RawMsg[] }>(access, `/threads/${t.id}?format=full`)));
          items.push({ id: m.id, mail: readMeetingMail(threads.map((t) => (t.messages ?? []).flatMap(toWords)), at) });
        } catch (e) {
          // Rate limit / a hiccup: this one waits for the next call. A revoked token fails the whole call.
          if (e instanceof HttpError && e.status === 401) throw e;
          left.push(m.id);
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    return Response.json({ read: true, items, left });
  } catch (e) {
    return errorResponse(e);
  }
}

/** A real message's own words (no drafts, unsent mail, out-of-office or calendar notices). */
function toWords(m: RawMsg): MeetingMsg[] {
  const labels = m.labelIds ?? [];
  if (labels.includes("DRAFT") || labels.includes("SCHEDULED")) return [];
  const subject = (m.payload?.headers?.find((h) => h.name.toLowerCase() === "subject")?.value ?? "").slice(0, 300);
  if (AUTO_REPLY.test(subject) || CALENDAR.test(subject)) return [];
  return [{ at: Number(m.internalDate), dir: labels.includes("SENT") ? "out" : "in", subject, text: stripQuotedText(plainText(m.payload)).slice(0, 4000) }];
}
