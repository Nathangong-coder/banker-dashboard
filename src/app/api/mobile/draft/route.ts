import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { requireUser } from "@/lib/server/users";
import { draftFromPhone } from "@/lib/server/mobile";

const Body = z.object({
  to: z.string().email().max(200),
  subject: z.string().min(1).max(300),
  body: z.string().min(1).max(20_000),
  resume: z.boolean().default(false),
});

/** The phone app's "Put in Gmail": a draft in the user's Gmail through their Connect Google connection. Nothing is sent. */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    return Response.json(await draftFromPhone(u, Body.parse(await req.json())));
  } catch (e) {
    return errorResponse(e);
  }
}
