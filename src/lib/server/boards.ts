import "server-only";
import { jobKey, type Board, type FoundJob } from "../jobFinder";

/**
 * Public job lists of the three systems banks use: Workday's own job endpoint, Greenhouse's and Lever's official feeds.
 * Boards come in checked by lib/boardSchema.ts, so only those hosts are fetched. Used by Applications → Find jobs
 * (api/jobs/search) and opening alerts (lib/server/openings.ts).
 */
const TIMEOUT = 9000;
const get = (url: string, init?: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT), headers: { Accept: "application/json", ...(init?.headers ?? {}) } });
const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** A board's postings. `terms`: Workday searches (≤ 20 results each); Greenhouse and Lever list everything. */
export async function listBoard(b: Board, terms: string[]): Promise<Omit<FoundJob, "foundAt">[]> {
  const company = b.company ?? (b.kind === "workday" ? b.tenant : b.board);
  if (b.kind === "workday") {
    const out: Omit<FoundJob, "foundAt">[] = [];
    for (const searchText of [...new Set(terms)]) {
      const res = await get(`https://${b.host}/wday/cxs/${b.tenant}/${b.site}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText }),
      });
      if (!res.ok) throw new Error(`${b.host}: ${res.status}`);
      const j = (await res.json()) as { jobPostings?: { title?: string; externalPath?: string; locationsText?: string; postedOn?: string }[] };
      for (const p of j.jobPostings ?? []) {
        if (!p.title || !p.externalPath?.startsWith("/")) continue;
        const url = `https://${b.host}/${b.site}${p.externalPath}`;
        out.push({ key: jobKey(url), company, title: clip(p.title, 200), url, location: clip(p.locationsText, 120) || undefined, posted: clip(p.postedOn, 40) || undefined, source: "workday" });
      }
    }
    return out;
  }
  if (b.kind === "greenhouse") {
    const res = await get(`https://boards-api.greenhouse.io/v1/boards/${b.board}/jobs`);
    if (!res.ok) throw new Error(`greenhouse ${b.board}: ${res.status}`);
    const j = (await res.json()) as { jobs?: { title?: string; absolute_url?: string; location?: { name?: string }; first_published?: string; updated_at?: string }[] };
    return (j.jobs ?? []).flatMap((p) =>
      p.title && p.absolute_url?.startsWith("https://")
        ? [{ key: jobKey(p.absolute_url), company, title: clip(p.title, 200), url: p.absolute_url, location: clip(p.location?.name, 120) || undefined, posted: clip(p.first_published ?? p.updated_at, 40) || undefined, source: "greenhouse" as const }]
        : [],
    );
  }
  const res = await get(`https://api.lever.co/v0/postings/${b.board}?mode=json`);
  if (!res.ok) throw new Error(`lever ${b.board}: ${res.status}`);
  const j = (await res.json()) as { text?: string; hostedUrl?: string; categories?: { location?: string }; createdAt?: number }[];
  return (Array.isArray(j) ? j : []).flatMap((p) =>
    p.text && p.hostedUrl?.startsWith("https://")
      ? [{ key: jobKey(p.hostedUrl), company, title: clip(p.text, 200), url: p.hostedUrl, location: clip(p.categories?.location, 120) || undefined, posted: p.createdAt ? new Date(p.createdAt).toISOString() : undefined, source: "lever" as const }]
      : [],
  );
}
