"use client";

import { callApi } from "./api";
import { anywayPatch, enrichPatch, verifiedPatch, verifyOutcome, type EnrichResult, type FindSource, type LookupPerson, type VerifyResult } from "./emailFind";
import { useStore } from "./store";
import type { Contact } from "./types";
import { chunk, guessDomain } from "./util";

/**
 * The browser side of "Find email" (person page) and the "Find emails" box (lib/emailFind.ts has the rules): look people
 * up through /api/enrich in batches of 10, save what you pick. Only a verified address on someone you track is saved
 * without a click (as Find emails always did); "Use it anyway" and Hunter's check are yours.
 */

/** The firm's email domain Coverage knows (your bank settings, else the built-in list). */
export function domainFor(bank: string, region?: string): string | undefined {
  const s = useStore.getState();
  return (region ? s.banks[`${bank}|${region}`]?.domain : undefined) || guessDomain(bank) || undefined;
}

/** A tracked person as the route wants them, with what you typed to refine it on top. */
export function personFor(c: Contact, refine: { linkedin?: string; firstName?: string; lastName?: string; domain?: string } = {}): LookupPerson {
  const first = refine.firstName?.trim() || c.firstName;
  const last = refine.lastName?.trim() || c.lastName;
  return {
    id: c.id,
    firstName: first,
    lastName: last,
    name: refine.firstName || refine.lastName ? `${first} ${last}`.trim() : c.name,
    bank: c.bank,
    domain: refine.domain?.trim().replace(/^@/, "").toLowerCase() || domainFor(c.bank, c.region),
    linkedin: refine.linkedin?.trim() || c.linkedin || undefined,
    region: c.region,
    location: c.location || undefined,
  };
}

/** Look these people up (≤ 10 per call). Nothing is saved here. */
export async function lookupEmails(people: LookupPerson[], onProgress?: (done: number, total: number) => void): Promise<{ results: Map<string, EnrichResult>; errors: string[] }> {
  const results = new Map<string, EnrichResult>();
  const errors: string[] = [];
  let done = 0;
  for (const batch of chunk(people, 10)) {
    try {
      const s = useStore.getState();
      const r = await callApi<{ results: EnrichResult[] }>("/api/enrich", { revealPersonal: s.settings.enrich.revealPersonalEmails, contacts: batch }, s.settings);
      for (const x of r.results) results.set(x.id, x);
    } catch (e) {
      errors.push((e as Error).message);
      // A key problem stops the run (the next batch would fail the same way).
      if (/key|401|402|403|credit/i.test((e as Error).message)) break;
    }
    done += batch.length;
    onProgress?.(done, people.length);
  }
  return { results, errors };
}

const now = () => new Date().toISOString();

/** A verified result for someone you track: save it (+ the profile gaps it fills), as Find emails always did. */
export function saveResult(contactId: string, r: EnrichResult) {
  const c = useStore.getState().contacts.find((x) => x.id === contactId);
  if (!c) return;
  useStore.getState().updateContact(c.id, enrichPatch(c, r), { at: now(), type: "enriched", note: r.email ? `Email found via ${r.source}` : r.note });
}

/** "Use it anyway": the unverified address goes on them, marked as your call. */
export function acceptAddress(contactId: string, cand: { email: string; source: FindSource; status?: string }, extra: Partial<Contact> = {}) {
  useStore.getState().updateContact(contactId, { ...extra, ...anywayPatch(cand) }, { at: now(), type: "enriched", note: `Using ${cand.email} (${cand.source}: ${cand.status || "unverified"}, not verified): your call` });
}

/** Hunter's email-verifier (1 Hunter credit). */
export async function verifyAddress(email: string): Promise<VerifyResult> {
  return callApi<VerifyResult>("/api/enrich/verify", { email }, useStore.getState().settings);
}

/** Check an address with Hunter and save it on them when it's valid. Returns the words to show. */
export async function verifyAndSave(contactId: string | undefined, email: string, extra: Partial<Contact> = {}): Promise<{ ok: boolean; text: string; emailStatus?: string }> {
  const v = await verifyAddress(email);
  const out = verifyOutcome(v);
  if (out.ok && contactId) useStore.getState().updateContact(contactId, { ...extra, ...verifiedPatch(email, out.emailStatus!) }, { at: now(), type: "enriched", note: out.text });
  return out;
}
