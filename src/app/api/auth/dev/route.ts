import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { createSession, createSessionToken, saveUser, loadUser, type User } from "@/lib/server/users";
import { admit } from "@/lib/server/admin";

const Body = z.object({ email: z.string().email(), name: z.string().max(80).optional(), mobile: z.boolean().optional() });

/**
 * Local testing only (no Google): signs in as a throwaway user. Answers 404 unless the server was started with
 * COVERAGE_DEV_LOGIN=1 on this machine (127.0.0.1 / localhost), and always on Vercel.
 */
export async function POST(req: Request) {
  if (process.env.VERCEL || process.env.COVERAGE_DEV_LOGIN !== "1") return new Response("Not found", { status: 404 });
  const host = new URL(req.url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") return new Response("Not found", { status: 404 });
  try {
    const b = Body.parse(await req.json());
    const id = `dev:${b.email.toLowerCase()}`;
    const now = new Date().toISOString();
    const had = await loadUser(id);
    // The same sign-up cap as Google sign-in (so the waitlist can be tested locally).
    if (!had) {
      const ok = await admit({ email: b.email, name: b.name });
      if (!ok.ok) return Response.json({ waitlist: ok.position }, { status: 403 });
    }
    const u: User = had ?? { id, email: b.email.toLowerCase(), name: b.name, createdAt: now };
    await saveUser({ ...u, lastSignInAt: now });
    // The phone app's local tests get the token itself, like a real sign-in's code exchange.
    if (b.mobile) return Response.json({ ok: true, token: await createSessionToken(id) });
    return Response.json({ ok: true }, { headers: { "Set-Cookie": await createSession(req, id) } });
  } catch (e) {
    return errorResponse(e);
  }
}
