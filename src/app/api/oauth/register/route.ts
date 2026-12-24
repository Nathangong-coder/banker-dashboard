import { OAuthError, registerClient } from "@/lib/server/oauth";
import { OAUTH_CORS, preflight } from "@/lib/server/cors";
import { SCOPES } from "@/lib/oauthRules";

/** Dynamic client registration (RFC 7591): public clients only (PKCE, no secret). */
export async function POST(req: Request) {
  try {
    const c = await registerClient(((await req.json().catch(() => null)) as object | null) ?? {});
    return Response.json(
      {
        ...c,
        created: undefined,
        client_id_issued_at: Math.floor(Date.parse(c.created) / 1000),
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        scope: SCOPES.join(" "),
      },
      { status: 201, headers: { ...OAUTH_CORS, "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const known = e instanceof OAuthError;
    return Response.json({ error: known ? e.code : "server_error", error_description: (e as Error).message }, { status: known ? 400 : 500, headers: OAUTH_CORS });
  }
}
export const OPTIONS = preflight;
