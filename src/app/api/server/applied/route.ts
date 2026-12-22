import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { authAccount } from "@/lib/server/accounts";
import { claimApplied } from "@/lib/server/applied";

const Body = z.object({ keys: z.array(z.string().min(1).max(200)).min(1).max(50) });

/**
 * The open dashboard is about to text "you applied" for these firms (lib/appliedRun.ts): takes each one, so the hourly
 * run doesn't text it too, and answers with the firms the server already texted about.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req);
    const { keys } = Body.parse(await req.json());
    const holders = await Promise.all([...new Set(keys)].map(async (key) => ({ key, by: await claimApplied(a.id, key, "app") })));
    return Response.json({ told: holders.filter((h) => h.by === "server").map((h) => h.key) });
  } catch (e) {
    return errorResponse(e);
  }
}
