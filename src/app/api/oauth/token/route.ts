import { OAuthError, exchange } from "@/lib/server/oauth";
import { OAUTH_CORS, preflight } from "@/lib/server/cors";

/** Token endpoint: authorization_code (+ PKCE) and refresh_token grants, form-encoded, RFC 6749 errors. */
export async function POST(req: Request) {
  const headers = { ...OAUTH_CORS, "Cache-Control": "no-store" };
  try {
    const type = req.headers.get("content-type") ?? "";
    const form = type.includes("application/json") ? new URLSearchParams((await req.json()) as Record<string, string>) : new URLSearchParams(await req.text());
    return Response.json(await exchange(req, form), { headers });
  } catch (e) {
    const known = e instanceof OAuthError;
    return Response.json({ error: known ? e.code : "server_error", error_description: known ? e.message : "Coverage couldn't answer. Try again." }, { status: known ? 400 : 500, headers });
  }
}
export const OPTIONS = preflight;
