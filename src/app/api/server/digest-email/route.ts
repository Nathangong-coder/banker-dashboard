import { authAccount } from "@/lib/server/accounts";
import { sendDigestNow } from "@/lib/server/digestMail";
import { errorResponse } from "@/lib/server/http";

export const maxDuration = 60;

/** Reminders → "Send me one now": tonight's digest email to your own address, right away. */
export async function POST(req: Request) {
  try {
    return Response.json(await sendDigestNow(await authAccount(req), req));
  } catch (e) {
    return errorResponse(e);
  }
}
