import { randomBytes } from "node:crypto";
import { appUrl, db } from "@/lib/server/accounts";
import { SIGNIN_CALLBACK, signInUrl } from "@/lib/server/googleSignIn";
import { SIGNIN_COOKIE, cookie } from "@/lib/server/users";
import { appRedirect, validChallenge } from "@/lib/server/mobile";

const RETURN = /^\/[A-Za-z0-9/_?=&.%~+!*'()-]*$/;
/** An app connecting (ChatGPT, Claude) comes back to /connect with its whole request in the address: a cut-off one can't be approved. */
const MAX_RETURN = 6000;

/**
 * "Sign in with Google": a plain link (GET), so it works from any page. The state is kept in Redis for 10 minutes and
 * in a cookie on this browser, so a sign-in started somewhere else can't be finished here (login CSRF).
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const base = appUrl(req);
  const r = u.searchParams.get("returnTo") ?? "/";
  const returnTo = r.length <= MAX_RETURN && RETURN.test(r) && !r.startsWith("//") ? r : "/";
  try {
    const state = randomBytes(24).toString("base64url");
    // From the phone app: where to send the one-time code, and the hash of the app's secret (lib/server/mobile.ts).
    const app = appRedirect(u.searchParams.get("app"));
    const challenge = u.searchParams.get("challenge");
    if (u.searchParams.get("app") && (!app || !validChallenge(challenge))) throw new Error("This sign-in link from the app isn't valid. Update the app and try again.");
    await db().set(`signin:${state}`, app ? { returnTo, app, challenge } : { returnTo }, { ex: 600 });
    const hint = u.searchParams.get("hint") ?? undefined;
    return new Response(null, {
      status: 302,
      headers: { Location: signInUrl(`${base}${SIGNIN_CALLBACK}`, state, hint && /^[^@\s]+@[^@\s]+$/.test(hint) ? hint : undefined), "Set-Cookie": cookie(req, SIGNIN_COOKIE, state, 600, "/api/auth") },
    });
  } catch (e) {
    return Response.redirect(`${base}/?signin=error&reason=${encodeURIComponent((e as Error).message.slice(0, 200))}`, 302);
  }
}
