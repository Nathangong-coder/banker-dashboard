import "server-only";
import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { keysFrom } from "@/lib/server/keys";
import { webSearch } from "@/lib/server/search";
import { listBoard } from "@/lib/server/boards";
import { BoardZ } from "@/lib/boardSchema";
import { boardOf, inUS, isInternship, isTargetRole, jobKey, parseResultTitle, type Board, type FoundJob } from "@/lib/jobFinder";

export const maxDuration = 60;

/**
 * Applications → Find jobs. Stateless: reads public job lists and returns postings; nothing is stored or logged.
 *   boards  = career boards to list (Workday's public job endpoint, Greenhouse's and Lever's official job feeds).
 *   queries = Google searches (your Serper / Brave key) over those systems, for banks whose board isn't known yet;
 *             every board a result points to is listed too, and returned as `boards` so the browser remembers it.
 * Only these three systems' own hosts are ever fetched (no user-supplied addresses: SSRF).
 */
const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");

const Body = z.object({
  terms: z.string().max(120).default("summer analyst"),
  years: z.array(z.number().int().min(2024).max(2035)).max(4).default([]),
  boards: z.array(BoardZ).max(40).default([]),
  queries: z.array(z.string().max(400)).max(8).default([]),
  /** Keep only investment-banking-ish internships (on by default). */
  bankingOnly: z.boolean().default(true),
  /** Keep only US postings (or ones with no location given). */
  usOnly: z.boolean().default(true),
  /** The sectors you recruit for: the role filter keeps their postings (none = investment banking). */
  sectors: z.array(z.enum(["ib", "pe", "vc", "hf", "am", "quant"])).max(6).default(["ib"]),
});

export async function POST(req: Request) {
  try {
    const { terms, years, boards, queries, bankingOnly, usOnly, sectors } = Body.parse(await req.json());
    const serperKeys = keysFrom(req, "serper");
    const braveKeys = keysFrom(req, "brave");
    if (!boards.length && (!queries.length || (!serperKeys.length && !braveKeys.length)))
      throw new HttpError(400, "Add a Serper or Brave Search key (Settings → Data) to search, or track a job on a bank's Workday / Greenhouse / Lever site so Coverage can list that board.");

    const warnings: string[] = [];
    const found: Omit<FoundJob, "foundAt">[] = [];
    const learned = new Map<string, Board>();

    // 1. Google over the application systems (sequential: Brave's free plan is 1 request/second).
    if (serperKeys.length || braveKeys.length) {
      for (const q of queries) {
        try {
          for (const r of await webSearch(serperKeys, braveKeys, q, 10, warnings)) {
            if (!r.link || !/^https:\/\//.test(r.link)) continue;
            const b = boardOf(r.link);
            const parsed = parseResultTitle(r.title ?? "");
            if (b) learned.set(JSON.stringify(b), { ...b, company: parsed.company || undefined });
            if (/\/job(s)?\//.test(r.link) || b?.kind !== "workday")
              found.push({ key: jobKey(r.link), company: parsed.company || (b ? (b.kind === "workday" ? b.tenant : b.board) : ""), title: clip(parsed.title, 200), url: r.link, snippet: clip(r.snippet, 300) || undefined, source: "search" });
          }
        } catch (e) {
          warnings.push(`Search: ${(e as Error).message}`);
          break;
        }
      }
    }

    // 2. Every board: given, plus learned from the search (capped).
    const all = new Map<string, Board>();
    for (const b of [...boards, ...learned.values()]) {
      const id = b.kind === "workday" ? `w:${b.host}/${b.site}` : `${b.kind}:${b.board}`;
      if (!all.has(id)) all.set(id, b);
    }
    const list = [...all.values()].slice(0, 40);
    for (let i = 0; i < list.length; i += 6) {
      const batch = await Promise.allSettled(list.slice(i, i + 6).map((b) => listBoard(b, [terms, "intern"])));
      batch.forEach((r, k) => {
        if (r.status === "fulfilled") found.push(...r.value);
        else warnings.push(`Couldn't list ${list[i + k].kind === "workday" ? (list[i + k] as { host: string }).host : (list[i + k] as { board: string }).board}: ${(r.reason as Error).message}`);
      });
    }

    const seen = new Set<string>();
    const jobs = found.filter((f) => {
      if (!f.title || seen.has(f.key)) return false;
      seen.add(f.key);
      return isInternship(f.title, years) && (!bankingOnly || isTargetRole(f.title, f.snippet, sectors.length ? sectors : ["ib"])) && (!usOnly || inUS(f.location));
    });
    return Response.json({ jobs: jobs.slice(0, 300), boards: [...learned.values()], warnings: warnings.slice(0, 10) });
  } catch (e) {
    return errorResponse(e);
  }
}
