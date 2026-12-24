import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { reviewLoginOn, reviewSignIn } from "@/lib/server/review";
import { createSession } from "@/lib/server/users";

const Body = z.object({ email: z.string().max(200), password: z.string().max(200) });

/** Is the reviewers' test login on? */
export function GET() {
  return Response.json({ on: reviewLoginOn() }, { headers: { "Cache-Control": "no-store" } });
}

/** Sign in to the sample account (lib/server/review.ts). At most 10 tries an hour per address (proxy.ts). */
export async function POST(req: Request) {
  try {
    if (!reviewLoginOn()) throw new HttpError(404, "The test login is off.");
    const b = Body.parse(await req.json());
    const u = await reviewSignIn(b.email, b.password);
    if (!u) throw new HttpError(401, "That email and password don't match.");
    return Response.json({ ok: true }, { headers: { "Set-Cookie": await createSession(req, u.id) } });
  } catch (e) {
    return errorResponse(e);
  }
}
