import { authServerMetadata } from "@/lib/server/oauth";
import { OAUTH_CORS, preflight } from "@/lib/server/cors";

/** OAuth authorization server metadata (RFC 8414) for the Claude connector. */
export function GET(req: Request) {
  return Response.json(authServerMetadata(req), { headers: { ...OAUTH_CORS, "Cache-Control": "public, max-age=3600" } });
}
export const OPTIONS = preflight;
