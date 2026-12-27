import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/users";
import { leavePool, poolState, putPool } from "@/lib/server/pool";
import { ALLOWED } from "@/lib/compare";

/**
 * Comparison: GET = do I share, how many others do, and the totals; POST = share / update my emails; DELETE = stop and
 * remove them. Only known values are taken (lib/compare.ts#ALLOWED), so no text of one student can reach another.
 */
const one = (list: string[]) => z.string().refine((v) => list.includes(v), "not a known value");
const Email = z.strictObject({
  to: z.string().email().max(200),
  school: one(ALLOWED.school),
  bank: one(ALLOWED.bank),
  level: one(ALLOWED.level),
  office: one(ALLOWED.office),
  tie: z.enum(["same", "other", "background", "none"]),
  wording: z.enum(["tailored", "template", "other"]),
  hour: one(ALLOWED.hour),
  day: one(ALLOWED.day),
  replied: z.boolean(),
  opened: z.boolean().optional(),
});
const Body = z.strictObject({ join: z.boolean().optional(), emails: z.array(Email).max(2000) });
const answer = async (uid: string) => Response.json(await poolState(uid), { headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  try {
    return await answer((await requireUser(req)).id);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "Those numbers couldn't be read. Reload the page and try again.");
    await putPool(u.id, b.data.emails, !!b.data.join);
    return await answer(u.id);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requireUser(req);
    await leavePool(u.id);
    return await answer(u.id);
  } catch (e) {
    return errorResponse(e);
  }
}
