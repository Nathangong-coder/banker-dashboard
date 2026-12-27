import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { requireUser } from "@/lib/server/users";
import { ADDRESS } from "@/lib/replyIntro";
import { MESSAGE_ID, draftFromPhone } from "@/lib/server/mobile";

const Body = z.object({
  /** One address, or up to three with commas (the people a banker introduced you to). */
  to: z.string().max(620).refine((s) => s.split(/,\s*/).length <= 3 && s.split(/,\s*/).every((x) => ADDRESS.test(x)), "Check the email address."),
  bcc: z.string().max(200).regex(ADDRESS).optional(),
  subject: z.string().min(1).max(300),
  body: z.string().min(1).max(20_000),
  resume: z.boolean().default(false),
  /** A reply: Gmail's thread id and the Message-ID it answers (one <id@host>, so nothing else can get into the headers). */
  threadId: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/).optional(),
  inReplyTo: z.string().regex(MESSAGE_ID).optional(),
  /** The Gmail draft to write over, when this answers the same email again. */
  draftId: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/).optional(),
});

/** The phone app's "Put in Gmail": a draft in the user's Gmail through their Connect Google connection. Nothing is sent. */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const b = Body.safeParse(await req.json());
    if (!b.success) throw new HttpError(400, b.error.issues.some((i) => i.path[0] === "to" || i.path[0] === "bcc") ? "Check the email address." : "Add a subject and some text first.");
    return Response.json(await draftFromPhone(u, b.data));
  } catch (e) {
    return errorResponse(e);
  }
}
