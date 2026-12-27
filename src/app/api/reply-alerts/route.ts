import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { loadAccount } from "@/lib/server/accounts";
import { requireUser } from "@/lib/server/users";
import { alertStatus, listItems, saveConf } from "@/lib/server/replyAlert";

export const maxDuration = 30;

/** Reply alerts: how it's set up and the emails waiting on you (GET); your settings (POST). lib/server/replyAlert.ts. */
export async function GET(req: Request) {
  try {
    const u = await requireUser(req);
    const a = u.accountId ? await loadAccount(u.accountId) : null;
    return Response.json({ ...(await alertStatus(a, u.id)), items: a ? await listItems(a.id) : [] });
  } catch (e) {
    return errorResponse(e);
  }
}

const hour = z.number().int().min(0).max(23);
const Body = z.object({
  config: z.object({
    on: z.boolean(),
    call: z.boolean(),
    sms: z.boolean(),
    pushover: z.boolean(),
    texts: z.boolean(),
    quiet: z.object({ from: hour, to: hour }).nullable(),
    autoAfter: z.union([z.literal(0), z.literal(5), z.literal(10), z.literal(15)]),
  }),
  /** New Pushover keys; null = remove them; absent = keep. */
  pushover: z.object({ user: z.string().trim().max(60), token: z.string().trim().max(60) }).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const b = Body.safeParse(await req.json());
    if (!b.success) throw new HttpError(400, "Those settings don't look right. Reload the page and try again.");
    const a = u.accountId ? await loadAccount(u.accountId) : null;
    if (!a) throw new HttpError(409, "Connect Google in Settings → Account first.");
    await saveConf(a, u.id, b.data.config, b.data.pushover);
    return Response.json(await alertStatus(a, u.id));
  } catch (e) {
    return errorResponse(e);
  }
}
