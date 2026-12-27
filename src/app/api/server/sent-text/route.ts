import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { authAccount } from "@/lib/server/accounts";
import { accessToken, gmail } from "@/lib/server/google";
import { plainText, type RawMsg } from "@/lib/server/gmailTrack";
import { stripQuotedText } from "@/lib/replyTracking";

export const maxDuration = 60;

const Body = z.object({
  people: z
    .array(z.object({ contactId: z.string().max(200), emails: z.array(z.string().email().max(320)).min(1).max(4) }))
    .min(1)
    .max(12),
});

const BUDGET_MS = 40_000;

/**
 * The emails you sent these people in the last year: date, subject and your own words (quoted history cut), so the
 * dashboard can tag what each one says (lib/emailTags.ts; owner, 2026-12-27). Read-only Gmail access; nothing is stored
 * here, and the dashboard keeps only the tags. No read access = `read: false`.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req);
    const b = Body.parse(await req.json());
    if (!a.google?.read) return Response.json({ read: false, people: [], left: [] });
    const access = await accessToken(a);
    const started = Date.now();
    const after = new Date(started - 365 * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "/");
    const people: { contactId: string; emails: { id: string; at: string; subject: string; text: string }[] }[] = [];
    const left: string[] = [];
    let i = 0;
    const worker = async () => {
      while (i < b.people.length) {
        const p = b.people[i++];
        if (Date.now() - started > BUDGET_MS) {
          left.push(p.contactId);
          continue;
        }
        try {
          const q = `in:sent {${p.emails.map((e) => `to:${e}`).join(" ")}} after:${after}`;
          const list = await gmail<{ messages?: { id: string }[] }>(access, `/messages?q=${encodeURIComponent(q)}&maxResults=25`);
          const raw = await Promise.all((list.messages ?? []).map((m) => gmail<RawMsg>(access, `/messages/${m.id}?format=full`)));
          const emails = raw
            .filter((m) => !m.labelIds?.includes("DRAFT") && !m.labelIds?.includes("SCHEDULED") && Number(m.internalDate) <= Date.now())
            .sort((x, y) => Number(x.internalDate) - Number(y.internalDate))
            .map((m) => ({
              id: m.id,
              at: new Date(Number(m.internalDate)).toISOString(),
              subject: (m.payload?.headers?.find((h) => h.name.toLowerCase() === "subject")?.value ?? "").slice(0, 200),
              text: stripQuotedText(plainText(m.payload)).slice(0, 3000),
            }));
          people.push({ contactId: p.contactId, emails });
        } catch (e) {
          // Rate limit / a hiccup: hand this person back for the next call. A revoked token fails the whole call.
          if (e instanceof HttpError && e.status === 401) throw e;
          left.push(p.contactId);
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    return Response.json({ read: true, people, left });
  } catch (e) {
    return errorResponse(e);
  }
}
