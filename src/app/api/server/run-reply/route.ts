import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { verifyQstash } from "@/lib/server/jobs";
import { autoSend } from "@/lib/server/replyAlert";

export const maxDuration = 60;

/** QStash, some minutes after an alert reached you: send the availability reply you let go out by itself. */
export async function POST(req: Request) {
  try {
    const { acct, item, at } = z.object({ acct: z.string(), item: z.string(), at: z.string() }).parse(JSON.parse(await verifyQstash(req)));
    return Response.json({ sent: await autoSend(acct, item, at) });
  } catch (e) {
    return errorResponse(e);
  }
}
