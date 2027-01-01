import "server-only";
import { addPixelToRaw, decodeB64url, encodeB64url, hasPixel } from "@/lib/mimePixel";
import { addressesIn, bankerAddresses, pickSweepDrafts, type DraftMeta } from "@/lib/draftSweepRules";
import { mintPixelId, pixelKeyFor, pixelUrl } from "@/lib/pixel";
import { SITE } from "@/lib/site";
import { appUrl, db, type Account } from "./accounts";
import { accessToken, gmail } from "./google";

/**
 * The draft sweep (owner, 2026-12-13: "edit emails that I manually draft to have the pixel"): adds the open-tracking
 * image to drafts written in Gmail (any device) to bankers, once they've sat 10 minutes untouched. Runs from the hourly
 * tick, the dashboard's sync (≥ 5 min apart) and Gmail push. Only drafts can be changed: Gmail's API can't edit a
 * message already in the Scheduled folder. Each image added is kept in `sweep:<acct>` (14 days) until the dashboard
 * has registered it (`ackSwept`), so it can show the email on the tracking page.
 */

export interface SweptPixel {
  id: string;
  to: string[];
  subject: string;
  draftId: string;
  threadId: string;
  at: string;
}

const SWEEP = (id: string) => `sweep:${id}`;
const SWEEP_AT = (id: string) => `sweepat:${id}`;
const KEEP_S = 14 * 86_400;

interface RawDraft {
  id: string;
  message: { id: string; threadId: string; internalDate?: string; raw?: string; payload?: { headers?: { name: string; value: string }[] } };
}

const header = (d: RawDraft, name: string) => d.message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

function metaOf(d: RawDraft): DraftMeta {
  return {
    id: d.id,
    messageId: d.message.id,
    threadId: d.message.threadId,
    to: [header(d, "To")].filter(Boolean),
    cc: [header(d, "Cc")].filter(Boolean),
    subject: header(d, "Subject"),
    internalDate: Number(d.message.internalDate ?? 0),
  };
}

const getMeta = (access: string, id: string) => gmail<RawDraft>(access, `/drafts/${id}?format=metadata&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject`);

/** The site's public address for the image (no request in the hourly tick). */
function pixelBase(req: Request | null): string {
  try {
    return appUrl(req ?? undefined);
  } catch {
    return SITE.url;
  }
}

/** Add the image to this account's quiet drafts to bankers. Returns how many drafts got one. Never throws for one draft. */
export async function sweepDrafts(a: Account, req: Request | null, opts: { minGapMs: number; budgetMs: number }): Promise<number> {
  if (!a.tracking?.on || a.tracking.sweep === false || !a.google) return 0;
  const secret = process.env.SERVER_ENC_KEY;
  if (!secret) return 0;
  const start = Date.now();
  const last = await db().get<string>(SWEEP_AT(a.id));
  if (last && start - Date.parse(last) < opts.minGapMs) return 0;
  await db().set(SWEEP_AT(a.id), new Date(start).toISOString(), { ex: 86_400 });

  const access = await accessToken(a);
  const list = await gmail<{ drafts?: { id: string }[] }>(access, "/drafts?maxResults=50");
  const metas: DraftMeta[] = [];
  for (const { id } of list.drafts ?? []) {
    if (Date.now() - start > opts.budgetMs / 2) break;
    try {
      metas.push(metaOf(await getMeta(access, id)));
    } catch {
      // gone between the list and the read
    }
  }
  const who = bankerAddresses(a.people, a.track);
  const key = await pixelKeyFor(secret, a.id);
  const base = pixelBase(req);
  let added = 0;
  for (const m of pickSweepDrafts(metas, who, start, new Set((a.tracking.skip ?? []).map((e) => e.toLowerCase())))) {
    if (Date.now() - start > opts.budgetMs) break;
    try {
      const full = await gmail<RawDraft>(access, `/drafts/${m.id}?format=raw`);
      const raw = decodeB64url(full.message.raw ?? "");
      if (!raw || hasPixel(raw)) continue;
      const id = await mintPixelId(a.id, key);
      const next = addPixelToRaw(raw, pixelUrl(base, id));
      if (!next) continue;
      // Touched since we read it (open in Gmail right now)? Leave it for the next run.
      const again = metaOf(await getMeta(access, m.id));
      if (again.internalDate !== m.internalDate || again.messageId !== full.message.id) continue;
      const updated = await gmail<RawDraft>(access, `/drafts/${m.id}`, { method: "PUT", body: JSON.stringify({ id: m.id, message: { raw: encodeB64url(next), threadId: m.threadId } }) });
      const swept: SweptPixel = { id, to: [...m.to, ...m.cc].flatMap((h) => h.split(",")).map((s) => s.trim()).filter(Boolean), subject: m.subject.slice(0, 300), draftId: m.id, threadId: updated.message?.threadId ?? m.threadId, at: new Date().toISOString() };
      await db().hset(SWEEP(a.id), { [id]: swept });
      await db().expire(SWEEP(a.id), KEEP_S);
      added++;
    } catch (e) {
      console.warn(`[sweep] ${a.id} draft ${m.id}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  return added;
}

/**
 * An email the server itself writes (the phone app's drafts, a reply sent from an alert) with the image added, when
 * tracking is on and none of the recipients is in the no-tracking group. `made` tells the dashboard what it was. Never
 * throws: without an image the email still goes out.
 */
export async function trackRaw(a: Account, raw: string, d: { to: string; subject: string }, req: Request | null = null): Promise<{ raw: string; made: (ids: { draftId?: string; threadId?: string }) => Promise<void> }> {
  const plain = { raw, made: async () => undefined };
  const secret = process.env.SERVER_ENC_KEY;
  const to = addressesIn(d.to);
  const skip = new Set((a.tracking?.skip ?? []).map((e) => e.toLowerCase()));
  if (!a.tracking?.on || !secret || !to.length || to.some((e) => skip.has(e))) return plain;
  try {
    const id = await mintPixelId(a.id, await pixelKeyFor(secret, a.id));
    const next = addPixelToRaw(decodeB64url(raw), pixelUrl(pixelBase(req), id));
    if (!next) return plain;
    return {
      raw: encodeB64url(next),
      made: async ({ draftId, threadId }) => {
        const swept: SweptPixel = { id, to, subject: d.subject.slice(0, 300), draftId: draftId ?? "", threadId: threadId ?? "", at: new Date().toISOString() };
        await db()
          .hset(SWEEP(a.id), { [id]: swept })
          .then(() => db().expire(SWEEP(a.id), KEEP_S))
          .catch((e: Error) => console.warn(`[track] ${a.id}: ${e.message.slice(0, 200)}`));
      },
    };
  } catch (e) {
    console.warn(`[track] ${a.id}: ${(e as Error).message.slice(0, 200)}`);
    return plain;
  }
}

/** Images added and not yet registered by the dashboard. */
export async function sweptList(accountId: string): Promise<SweptPixel[]> {
  const all = (await db().hgetall<Record<string, SweptPixel>>(SWEEP(accountId))) ?? {};
  return Object.values(all).slice(0, 200);
}

export async function ackSwept(accountId: string, ids: string[]) {
  if (ids.length) await db().hdel(SWEEP(accountId), ...ids.slice(0, 200));
}
