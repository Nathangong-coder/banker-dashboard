import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { loadAccount } from "@/lib/server/accounts";
import { requireUser } from "@/lib/server/users";
import { checkTest, startTest } from "@/lib/server/replyAlert";

export const maxDuration = 90;

const Body = z.object({ do: z.enum(["start", "check"]), kind: z.enum(["availability", "other", "intro", "custom"]).default("availability"), text: z.string().max(4000).optional() });

/** The live test: a made-up banker's email from your Gmail to yourself, through the real path. Only ever writes to you. */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const b = Body.parse(await req.json());
    const a = u.accountId ? await loadAccount(u.accountId) : null;
    if (!a?.google) throw new HttpError(409, "Connect Google in Settings → Account first.");
    return Response.json(b.do === "check" ? { found: await checkTest(a, req) } : await startTest(a, b.kind, b.text, req));
  } catch (e) {
    return errorResponse(e);
  }
}
