import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { keysFrom, withFallback } from "@/lib/server/keys";
import type { VerifyResult } from "@/lib/emailFind";

const Body = z.object({ email: z.string().trim().email().max(254) });

/**
 * Check one address with Hunter's email-verifier (1 credit): "Check it with Hunter" on an address Apollo / Hunter's
 * finder had but didn't mark verified (lib/emailFind.ts#verifyOutcome says what the answer means). Stateless proxy:
 * keys come in the x-hunter-keys header, tried in order, never logged or stored.
 */
export async function POST(req: Request) {
  try {
    const keys = keysFrom(req, "hunter");
    if (!keys.length) throw new HttpError(400, "Add a Hunter API key in Settings → Data to check addresses.");
    const { email } = Body.parse(await req.json());
    const out = await withFallback(keys, "Hunter", async (key): Promise<VerifyResult> => {
      const q = new URLSearchParams({ email, api_key: key });
      const res = await fetch(`https://api.hunter.io/v2/email-verifier?${q}`);
      if ([401, 402, 403, 429].includes(res.status)) throw new HttpError(res.status, `Hunter: ${(await res.text()).slice(0, 160)}`);
      // 202 = still verifying (slow mail servers), 222 = the mail server didn't answer properly.
      if (res.status === 202) return { email, status: "pending" };
      if (res.status === 222) return { email, status: "unknown" };
      if (!res.ok) throw new HttpError(502, `Hunter couldn't check it (${res.status}).`);
      const j = (await res.json()) as { data?: { status?: string; score?: number; result?: string } };
      return { email, status: j.data?.status || "unknown", score: j.data?.score, result: j.data?.result };
    });
    return Response.json(out);
  } catch (e) {
    return errorResponse(e);
  }
}
