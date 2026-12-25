import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/users";
import { loadAccount } from "@/lib/server/accounts";
import { createInvite } from "@/lib/server/invite";

const Body = z.object({
  email: z.string().email().max(200),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).default(""),
  start: z.string().datetime({ offset: true }),
  minutes: z.number().int().min(10).max(240).default(30),
  notify: z.boolean().default(true),
});

/** The phone app's "Send invite": a call on your Google Calendar with them as a guest (server/invite.ts#createInvite). */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const a = u.accountId ? await loadAccount(u.accountId) : null;
    if (!a?.google) throw new HttpError(409, "Connect Google on the Coverage website first (Settings → Account), then try again.");
    const b = Body.parse(await req.json());
    const r = await createInvite(a, { ...b, start: new Date(b.start) });
    return Response.json({ id: r.id, url: r.htmlLink });
  } catch (e) {
    return errorResponse(e);
  }
}
