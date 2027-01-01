import { z } from "zod";
import { loadAccount } from "@/lib/server/accounts";
import { digestAlarm } from "@/lib/server/digestMail";
import { errorResponse } from "@/lib/server/http";
import { verifyQstash } from "@/lib/server/jobs";

export const maxDuration = 60;

/** QStash, at the minute you picked: tonight's digest email. */
export async function POST(req: Request) {
  try {
    const { acct, day } = z.object({ acct: z.string(), day: z.string() }).parse(JSON.parse(await verifyQstash(req)));
    const a = await loadAccount(acct);
    return Response.json({ sent: a ? await digestAlarm(a, day, req) : false });
  } catch (e) {
    return errorResponse(e);
  }
}
