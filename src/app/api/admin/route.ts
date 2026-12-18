import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/server/http";
import { addAdmin, admins, announcement, approve, ownerEmails, removeAdmin, removeFromWaitlist, requireAdmin, setAnnouncement, setCap, signupCap, userIds, userSummary, waitlist } from "@/lib/server/admin";
import { usageBy, type AiUsageLog, type UsageSummary } from "@/lib/aiUsage";

/**
 * The admin page's data (owner, 2026-12-17): users with their AI usage (last 30 days, from each account's synced
 * usage log), the sign-up cap and waitlist, the announcement, and (owner only) the admins. Admins only.
 */
export async function GET(req: Request) {
  try {
    const { role, user } = await requireAdmin(req);
    const ids = await userIds();
    const now = new Date();
    const f = { from: new Date(now.getTime() - 30 * 86_400_000), to: now };
    const total: AiUsageLog = {};
    const users = [];
    for (const id of ids) {
      const s = await userSummary(id);
      if (!s) continue;
      const log = (s.aiUsage ?? {}) as AiUsageLog;
      // Each user's cells keep their own key; the totals add them up under the same key.
      for (const [k, c] of Object.entries(log)) {
        const t = (total[k] ??= { calls: 0, in: 0, out: 0, cached: 0 });
        t.calls += c.calls ?? 0;
        t.in += c.in ?? 0;
        t.out += c.out ?? 0;
        t.cached += c.cached ?? 0;
      }
      const sum = usageBy(log, f, "model").reduce((a, r) => ({ calls: a.calls + r.calls, tokens: a.tokens + r.in + r.out, cost: a.cost + r.cost }), { calls: 0, tokens: 0, cost: 0 });
      users.push({
        email: s.user.email,
        name: s.user.name ?? null,
        createdAt: s.user.createdAt,
        lastSignInAt: s.user.lastSignInAt ?? null,
        sending: !!s.user.accountId,
        syncs: s.lastSyncRev,
        ai: sum,
      });
    }
    users.sort((a, b) => (b.lastSignInAt ?? b.createdAt).localeCompare(a.lastSignInAt ?? a.createdAt));
    const pick = (rows: UsageSummary[]) => rows.map((r) => ({ key: r.key, label: r.label, calls: r.calls, tokens: r.in + r.out, cost: r.cost, unpriced: r.unpriced })).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
    return Response.json(
      {
        role,
        me: user.email,
        cap: await signupCap(),
        capFromEnv: !!process.env.COVERAGE_SIGNUP_CAP,
        users,
        waitlist: await waitlist(),
        announcement: await announcement(),
        ai: { byModel: pick(usageBy(total, f, "model")), byTask: pick(usageBy(total, f, "task")) },
        admins: role === "owner" ? await admins() : undefined,
        owners: role === "owner" ? ownerEmails() : undefined,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}

const Email = z.string().trim().toLowerCase().email().max(200);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), email: Email }),
  z.object({ action: z.literal("unlist"), email: Email }),
  z.object({ action: z.literal("cap"), cap: z.number().int().min(1).max(100_000) }),
  z.object({ action: z.literal("announce"), text: z.string().trim().min(1).max(400), link: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal("unannounce") }),
  z.object({ action: z.literal("addAdmin"), email: Email }),
  z.object({ action: z.literal("removeAdmin"), email: Email }),
]);

export async function POST(req: Request) {
  try {
    const b = Body.parse(await req.json());
    const owner = b.action === "addAdmin" || b.action === "removeAdmin";
    const { user } = await requireAdmin(req, owner ? "owner" : "admin");
    if (b.action === "approve") await approve(b.email);
    if (b.action === "unlist") await removeFromWaitlist(b.email);
    if (b.action === "cap") await setCap(b.cap);
    if (b.action === "announce") {
      // A link must be this site's own path or an https address.
      if (b.link && !b.link.startsWith("/") && !/^https:\/\//.test(b.link)) throw new HttpError(400, "A link must start with / or https://.");
      await setAnnouncement({ id: crypto.randomUUID().slice(0, 8), text: b.text, link: b.link || undefined, at: new Date().toISOString(), by: user.email });
    }
    if (b.action === "unannounce") await setAnnouncement(null);
    if (b.action === "addAdmin") await addAdmin(b.email);
    if (b.action === "removeAdmin") await removeAdmin(b.email);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
