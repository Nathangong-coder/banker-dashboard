import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { approve, checkAuthRequest, issuer } from "@/lib/server/oauth";
import { requireUser } from "@/lib/server/users";
import { grantedScopes, mayWrite } from "@/lib/oauthRules";

const Body = z.object({
  client_id: z.string().max(500),
  redirect_uri: z.string().max(2000),
  code_challenge: z.string().max(200),
  code_challenge_method: z.string().max(10).optional(),
  response_type: z.string().max(20).optional(),
  state: z.string().max(4000).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(500).optional(),
  /** check = which app is asking (for the approval screen, before signing in); allow / deny = the user's answer. */
  action: z.enum(["check", "allow", "deny"]),
  /** The "let it make changes" tick. */
  write: z.boolean().optional(),
});

/** The /connect page's approval, for the signed-in user. Answers with where to send the browser (code or error + iss). */
export async function POST(req: Request) {
  try {
    const b = Body.parse(await req.json());
    const client = await checkAuthRequest(req, b);
    const back = new URL(b.redirect_uri);
    if (b.action === "check") return Response.json({ client: client.client_name, host: back.hostname, local: back.protocol === "http:", asksWrite: mayWrite(grantedScopes(b.scope, true)) });
    const user = await requireUser(req);
    if (b.state) back.searchParams.set("state", b.state);
    back.searchParams.set("iss", issuer(req));
    if (b.action === "deny") {
      back.searchParams.set("error", "access_denied");
      return Response.json({ redirect: back.toString() });
    }
    back.searchParams.set("code", await approve(req, user, client, b, b.write !== false));
    return Response.json({ redirect: back.toString() });
  } catch (e) {
    return errorResponse(e);
  }
}
