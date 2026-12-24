import { revokeToken } from "@/lib/server/oauth";
import { OAUTH_CORS, preflight } from "@/lib/server/cors";

/** Token revocation (RFC 7009): always 200. */
export async function POST(req: Request) {
  const form = new URLSearchParams(await req.text().catch(() => ""));
  const token = form.get("token");
  if (token) await revokeToken(token).catch(() => undefined);
  return new Response(null, { status: 200, headers: OAUTH_CORS });
}
export const OPTIONS = preflight;
