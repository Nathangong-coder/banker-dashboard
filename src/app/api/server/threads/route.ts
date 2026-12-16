import { z } from "zod";
import { errorResponse } from "@/lib/server/http";
import { authAccount } from "@/lib/server/accounts";
import { accessToken, gmail } from "@/lib/server/google";
import { META, toMsg, type RawMsg } from "@/lib/server/gmailTrack";
import { threadFromMessages, threadQueries, type BankerThread } from "@/lib/bankerThreads";

export const maxDuration = 60;

const Domain = z.string().min(3).max(120).regex(/^[a-z0-9.-]+\.[a-z]{2,}$/);
const Body = z.object({ domains: z.array(Domain).min(1).max(300), days: z.number().int().min(7).max(400).default(365), limit: z.number().int().min(10).max(250).default(200) });

const BUDGET_MS = 45_000;

/**
 * Every email thread with a banker (owner, 2026-12-16, Conversations): Gmail search for threads with anyone at these
 * bank domains in the last `days`, newest `limit`, read as metadata (From / To / Cc / Subject + snippet) with the
 * server's read-only Gmail access → lib/bankerThreads.ts. Nothing is stored here. No read access = `read: false`.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req);
    const b = Body.parse(await req.json());
    if (!a.google?.read) return Response.json({ read: false, threads: [] });
    const access = await accessToken(a);
    const started = Date.now();
    const since = new Date(Date.now() - b.days * 86_400_000).toISOString().slice(0, 10);
    const banks = new Set(b.domains);
    // Every matching thread id (each search is newest first), then the most recently active ones by historyId.
    const ids = new Map<string, bigint>();
    for (const q of threadQueries(b.domains, since)) {
      let page: string | undefined;
      for (let n = 0; n < 3 && Date.now() - started < BUDGET_MS / 3; n++) {
        const r = await gmail<{ threads?: { id: string; historyId: string }[]; nextPageToken?: string }>(access, `/threads?q=${encodeURIComponent(q)}&maxResults=100${page ? `&pageToken=${page}` : ""}`);
        for (const t of r.threads ?? []) ids.set(t.id, BigInt(t.historyId || "0"));
        page = r.nextPageToken;
        if (!page) break;
      }
    }
    const order = [...ids].sort((x, y) => (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0)).map(([id]) => id).slice(0, b.limit + 20);
    const threads: BankerThread[] = [];
    let i = 0;
    let partial = false;
    const worker = async () => {
      while (i < order.length) {
        const id = order[i++];
        if (Date.now() - started > BUDGET_MS) {
          partial = true;
          return;
        }
        try {
          const t = await gmail<{ messages?: RawMsg[] }>(access, `/threads/${id}?format=metadata&${META}`);
          const th = threadFromMessages((t.messages ?? []).map(toMsg), [a.google!.email], banks);
          if (th) threads.push(th);
        } catch {
          partial = true;
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    threads.sort((x, y) => y.lastAt.localeCompare(x.lastAt));
    return Response.json({ read: true, threads: threads.slice(0, b.limit), found: ids.size, partial });
  } catch (e) {
    return errorResponse(e);
  }
}
