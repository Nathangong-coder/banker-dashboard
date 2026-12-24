import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { redeemCode } from "@/lib/server/mobile";
import { loadUser, publicUser } from "@/lib/server/users";

const Body = z.object({ code: z.string().max(100), verifier: z.string().max(200) });

/** The phone app trades its one-time sign-in code + secret for a session token (lib/server/mobile.ts). */
export async function POST(req: Request) {
  try {
    const b = Body.parse(await req.json());
    const { token, uid } = await redeemCode(b.code, b.verifier);
    const user = await loadUser(uid);
    return Response.json({ token, user: user ? publicUser(user) : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
