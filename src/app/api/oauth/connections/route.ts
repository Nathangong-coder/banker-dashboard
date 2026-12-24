import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { disconnect, listConnections } from "@/lib/server/oauth";
import { requireUser } from "@/lib/server/users";

/** AI apps connected to the signed-in user's account (Settings → Account → Connected apps). */
export async function GET(req: Request) {
  try {
    const u = await requireUser(req);
    return Response.json({ connections: await listConnections(u.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Disconnect one: its tokens stop working at once. */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const { id } = z.object({ id: z.string().max(40) }).parse(await req.json());
    await disconnect(u.id, id);
    return Response.json({ connections: await listConnections(u.id) });
  } catch (e) {
    return errorResponse(e);
  }
}
