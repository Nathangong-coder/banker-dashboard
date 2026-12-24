import { resourceMetadata } from "@/lib/server/oauth";
import { OAUTH_CORS, preflight } from "@/lib/server/cors";

/** Protected resource metadata (RFC 9728): /api/mcp is protected by Coverage's own authorization server. */
export function GET(req: Request) {
  return Response.json(resourceMetadata(req), { headers: { ...OAUTH_CORS, "Cache-Control": "public, max-age=3600" } });
}
export const OPTIONS = preflight;
