import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { loadAccount } from "@/lib/server/accounts";
import { requireUser } from "@/lib/server/users";
import { alertStatus } from "@/lib/server/replyAlert";
import { callWithCode, confirmCode, removePhone } from "@/lib/server/twilio";

export const maxDuration = 30;

const Body = z.discriminatedUnion("do", [
  z.object({ do: z.literal("call"), phone: z.string().trim().min(1, "Type your phone number.").max(30) }),
  z.object({ do: z.literal("confirm"), code: z.string().trim().regex(/^\d{6}$/, "The code is 6 digits.") }),
  z.object({ do: z.literal("remove") }),
]);

/** Your phone, for calls from Coverage's shared number: a call reads a code, the code proves it's yours (lib/server/twilio.ts). */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const b = Body.safeParse(await req.json().catch(() => ({})));
    if (!b.success) throw new HttpError(400, b.error.issues[0]?.message ?? "Type your phone number.");
    const a = u.accountId ? await loadAccount(u.accountId) : null;
    if (!a) throw new HttpError(409, "Connect Google in Settings → Account first.");
    if (b.data.do === "call") return Response.json({ ok: true, calling: await callWithCode(a, b.data.phone) });
    if (b.data.do === "confirm") await confirmCode(a, b.data.code);
    else await removePhone(a);
    return Response.json(await alertStatus(await loadAccount(a.id), u.id));
  } catch (e) {
    return errorResponse(e);
  }
}
