import { z } from "zod";
import { bulkMatch, type MatchDetail } from "@/lib/server/apollo";
import { HttpError, errorResponse } from "@/lib/server/http";
import { keysFrom, withFallback } from "@/lib/server/keys";
import { noteOf, readApollo, readHunter, type EnrichResult, type FindCandidate, type FindStep, type HunterFind, type LookupPerson } from "@/lib/emailFind";

export type { EnrichResult } from "@/lib/emailFind";

const Body = z.object({
  revealPersonal: z.boolean().default(false),
  contacts: z
    .array(
      z.object({
        id: z.string(),
        firstName: z.string(),
        lastName: z.string(),
        name: z.string(),
        // Empty for a LinkedIn-only lookup (Apollo matches on the profile link; the firm comes back with the match).
        bank: z.string(),
        domain: z.string().optional(),
        linkedin: z.string().optional(),
        /** Their office as the sheet / LinkedIn says (for the city cross-check). */
        region: z.string().optional(),
        location: z.string().optional(),
      }),
    )
    .min(1)
    .max(10),
});

async function hunterFind(key: string, c: LookupPerson, domain?: string): Promise<HunterFind | null> {
  const q = new URLSearchParams({ first_name: c.firstName, last_name: c.lastName, api_key: key });
  if (domain) q.set("domain", domain);
  else q.set("company", c.bank);
  const res = await fetch(`https://api.hunter.io/v2/email-finder?${q}`);
  if ([401, 402, 403, 429].includes(res.status)) throw new HttpError(res.status, `Hunter: ${(await res.text()).slice(0, 160)}`);
  if (!res.ok) return null;
  const j = (await res.json()) as { data?: HunterFind };
  return j.data?.email ? j.data : null;
}

/**
 * Emails from a name / LinkedIn (stateless proxy; keys come in headers and are never logged or stored). Apollo
 * people/bulk_match first (≤ 10 per call), then Hunter's email-finder for anyone without a verified address. Only a
 * verified address is returned as `email`; the rest of what the sources said comes back as `steps` (in words via
 * lib/emailFind.ts#stepText) and `candidates` (unverified addresses, never a discarded match's), so the dashboard can
 * show why and let you decide.
 */
export async function POST(req: Request) {
  try {
    const apolloKeys = keysFrom(req, "apollo");
    const hunterKeys = keysFrom(req, "hunter");
    if (!apolloKeys.length && !hunterKeys.length) throw new HttpError(400, "Add an Apollo (or Hunter) API key in Settings → Data.");
    const { contacts, revealPersonal } = Body.parse(await req.json());

    const results: EnrichResult[] = contacts.map((c) => ({ id: c.id, email: null, source: null }));
    const steps: FindStep[][] = contacts.map(() => []);
    const cands: FindCandidate[][] = contacts.map(() => []);

    if (apolloKeys.length) {
      const details: MatchDetail[] = contacts.map((c) => ({
        first_name: c.firstName || undefined,
        last_name: c.lastName || undefined,
        name: c.name || undefined,
        organization_name: c.bank || undefined,
        domain: c.domain,
        linkedin_url: c.linkedin?.match(/linkedin\.com\/in\//) ? c.linkedin.split("?")[0] : undefined,
      }));
      const matches = await withFallback(apolloKeys, "Apollo", (k) => bulkMatch(k, details, revealPersonal));
      contacts.forEach((c, i) => {
        const a = readApollo(c, matches[i], revealPersonal);
        steps[i].push(a.step);
        if (a.candidate) cands[i].push(a.candidate);
        if (a.info) Object.assign(results[i], a.info);
        if (a.email) Object.assign(results[i], { email: a.email, source: "apollo", emailStatus: "verified" });
      });
    }

    if (hunterKeys.length) {
      await Promise.all(
        results.map(async (r, i) => {
          if (r.email) return;
          const c = contacts[i];
          if (!c.firstName || !c.lastName) return void steps[i].push({ source: "hunter", kind: "skipped", why: "it needs a first and last name" });
          if (!c.bank && !(r.domain ?? c.domain)) return void steps[i].push({ source: "hunter", kind: "skipped", why: "it needs the firm or its email domain" });
          const h = readHunter(c, await withFallback(hunterKeys, "Hunter", (k) => hunterFind(k, c, r.domain ?? c.domain)));
          steps[i].push(h.step);
          if (h.candidate) cands[i].push(h.candidate);
          if (h.email) Object.assign(r, { email: h.email, source: "hunter", emailStatus: h.status });
        }),
      );
    }

    results.forEach((r, i) => {
      r.steps = steps[i];
      r.candidates = cands[i];
      if (!r.email) r.note = noteOf(steps[i]);
    });
    return Response.json({ results });
  } catch (e) {
    return errorResponse(e);
  }
}
