import { errorResponse } from "@/lib/server/http";
import { announcement } from "@/lib/server/admin";

/** The current announcement from the admins (or null). Read once per page load by the app header's bar. */
export async function GET() {
  try {
    const a = await announcement();
    return Response.json({ announcement: a ? { id: a.id, text: a.text, link: a.link ?? null, at: a.at } : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
