import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { requireUser } from "@/lib/server/users";
import { replyFromPhone } from "@/lib/server/smartReply";

export const maxDuration = 60;

const zone = z.string().max(64).refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown time zone");

const Body = z.object({
  id: z.string().min(1).max(200),
  /** Their email, pasted, when Coverage can't read it. */
  text: z.string().max(6000).optional(),
  kind: z.enum(["confirm", "offer", "resume", "answer", "later", "decline", "intro"]).optional(),
  at: z.string().datetime({ offset: true }).optional(),
  tz: zone.optional(),
  myTz: zone.optional(),
  /** This copy of the app can put someone in Bcc (an introduction goes to the colleague, with the introducer in Bcc). */
  canBcc: z.boolean().optional(),
});

/** The phone app's Smart reply: what they wrote and a draft answer to check. Text only: nothing is saved or put in Gmail. */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    return Response.json(await replyFromPhone(u, Body.parse(await req.json())));
  } catch (e) {
    return errorResponse(e);
  }
}
