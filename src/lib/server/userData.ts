import "server-only";
import { createHash } from "node:crypto";
import { del as blobDel, get as blobGet, list as blobList, put as blobPut } from "@vercel/blob";
import { HttpError } from "./http";
import { db, seal, unseal } from "./accounts";
import { validDocKey } from "../syncDocs";

/**
 * A user's dashboard data on the server (owner, 2026-10-25). The browser cuts its saved state into docs
 * (lib/syncDocs.ts); each is stored sealed with SERVER_ENC_KEY (AES-256-GCM) in one Redis hash. Every push gets a new
 * revision, and a sorted set records the revision each doc last changed at, so a pull asks only for what changed since
 * the revision it has. A removed doc stays in that log (its hash field is gone), which is how deletes reach other tabs.
 *
 * Big files (workbook, parsed sheets, resumes, logo) are stored in parts of ≤3 MB (Vercel caps a request at 4.5 MB):
 * in Vercel Blob (private) when BLOB_READ_WRITE_TOKEN is set, else in Redis (local testing).
 */

const DOCS = (uid: string) => `ud:${uid}`;
const LOG = (uid: string) => `udlog:${uid}`;
const REV = (uid: string) => `udrev:${uid}`;
/** One pull answer stays under this many characters of doc JSON (Vercel's response cap is 4.5 MB). */
const PULL_BUDGET = 3_000_000;

export async function pushDocs(uid: string, changed: Record<string, string>, removed: string[]) {
  for (const k of [...Object.keys(changed), ...removed]) if (!validDocKey(k)) throw new HttpError(400, `Unknown data key "${k.slice(0, 40)}".`);
  const rev = await db().incr(REV(uid));
  const keys = [...Object.keys(changed), ...removed];
  if (!keys.length) return rev;
  const sealed = Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, seal(v)]));
  const tx = db().multi();
  if (Object.keys(sealed).length) tx.hset(DOCS(uid), sealed);
  if (removed.length) tx.hdel(DOCS(uid), ...removed);
  const [first, ...rest] = keys.map((member) => ({ score: rev, member }));
  tx.zadd(LOG(uid), first, ...rest);
  await tx.exec();
  return rev;
}

/**
 * Docs changed after revision `since` (0 = everything). `docs` holds current values, `removed` the keys deleted since.
 * When the answer would be too big, `more` is true and `rev` is where to continue from.
 */
export async function pullDocs(uid: string, since: number) {
  const top = Number((await db().get<number>(REV(uid))) ?? 0);
  if (since >= top) return { rev: top, docs: {}, removed: [] as string[], more: false };
  const entries = (await db().zrange<(string | number)[]>(LOG(uid), `(${since}`, "+inf", { byScore: true, withScores: true })) ?? [];
  const pairs: { key: string; score: number }[] = [];
  for (let i = 0; i < entries.length; i += 2) pairs.push({ key: String(entries[i]), score: Number(entries[i + 1]) });
  const docs: Record<string, string> = {};
  const removed: string[] = [];
  let size = 0;
  for (let i = 0; i < pairs.length; i += 200) {
    const chunk = pairs.slice(i, i + 200);
    const values = (await db().hmget<Record<string, string | null>>(DOCS(uid), ...chunk.map((p) => p.key))) ?? {};
    for (const p of chunk) {
      const v = values[p.key];
      if (v === null || v === undefined) {
        removed.push(p.key);
        continue;
      }
      const plain = unseal(String(v));
      if (size + plain.length > PULL_BUDGET && size > 0) {
        // Continue from just before this doc's revision next time (a few docs may come twice: harmless).
        return { rev: p.score - 1, docs, removed, more: true };
      }
      docs[p.key] = plain;
      size += plain.length;
    }
  }
  return { rev: top, docs, removed, more: false };
}

/** Current values of the docs `want` picks (the ChatGPT / Claude connector reads only what its tools need). */
export async function readDocs(uid: string, want: (key: string) => boolean): Promise<Record<string, string>> {
  const keys = ((await db().hkeys(DOCS(uid))) ?? []).map(String).filter(want);
  const chunks = Array.from({ length: Math.ceil(keys.length / 200) }, (_, i) => keys.slice(i * 200, i * 200 + 200));
  const parts = await Promise.all(chunks.map((c) => db().hmget<Record<string, string | null>>(DOCS(uid), ...c)));
  const out: Record<string, string> = {};
  for (const p of parts) for (const [k, v] of Object.entries(p ?? {})) if (v !== null && v !== undefined) out[k] = unseal(String(v));
  return out;
}

export async function dataStatus(uid: string) {
  const rev = Number((await db().get<number>(REV(uid))) ?? 0);
  const docs = await db().hlen(DOCS(uid));
  let contacts = 0;
  let cursor: string | number = 0;
  do {
    const [next, fields] = (await db().hscan(DOCS(uid), cursor, { match: "c:*", count: 1000 })) as [string | number, unknown[]];
    contacts += fields.length / 2;
    cursor = next;
  } while (String(cursor) !== "0");
  return { rev, docs, contacts };
}

/* ---------------- big files ---------------- */

export const BLOB_NAME = /^(workbook|snapshots|resume|logo|appresume:[A-Za-z0-9_-]{1,40})$/;
export const PART_BYTES = 3 * 1024 * 1024;
const blobStoreOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const folder = (uid: string) => `u/${createHash("sha256").update(uid).digest("hex").slice(0, 32)}`;
const blobPath = (uid: string, name: string, part: number) => `${folder(uid)}/${name.replace(":", "-")}.${part}`;
const REDIS_PART = (uid: string, name: string, part: number) => `ublob:${uid}:${name}:${part}`;

function checkName(name: string, part: number) {
  if (!BLOB_NAME.test(name)) throw new HttpError(400, "Unknown file name.");
  if (!Number.isInteger(part) || part < 0 || part > 40) throw new HttpError(400, "Bad file part.");
}

/**
 * Vercel Blob first; Redis when Blob fails. The Hobby store was suspended for going over its monthly limits
 * (2026-11-02) and every upload answered 500 in a loop. A part written to Redis is read from there first, and a later
 * Blob write removes it, so whichever copy is newest wins.
 */
let blobDownUntil = 0;
const blobUsable = () => blobStoreOn() && Date.now() >= blobDownUntil;
function blobFailed(e: unknown) {
  // Suspended / missing store: don't try again for 10 minutes on this instance (each try is another error).
  blobDownUntil = Date.now() + 10 * 60_000;
  console.warn(`[blob] ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}; using Redis`);
}

export async function putPart(uid: string, name: string, part: number, bytes: Uint8Array) {
  checkName(name, part);
  if (bytes.byteLength > PART_BYTES) throw new HttpError(413, "File part too big.");
  if (blobUsable()) {
    try {
      await blobPut(blobPath(uid, name, part), Buffer.from(bytes), { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/octet-stream" });
      await db().del(REDIS_PART(uid, name, part));
      return;
    } catch (e) {
      blobFailed(e);
    }
  }
  await db().set(REDIS_PART(uid, name, part), Buffer.from(bytes).toString("base64"));
}

export async function getPart(uid: string, name: string, part: number): Promise<Uint8Array | null> {
  checkName(name, part);
  const b64 = await db().get<string>(REDIS_PART(uid, name, part));
  if (b64) return new Uint8Array(Buffer.from(b64, "base64"));
  if (!blobUsable()) return null;
  try {
    const r = await blobGet(blobPath(uid, name, part), { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return new Uint8Array(await new Response(r.stream).arrayBuffer());
  } catch (e) {
    blobFailed(e);
    throw new HttpError(503, "File storage is unavailable right now; this file will come down on a later sync.");
  }
}

/** Remove a file's parts from `from` on (all of them by default; a shorter new version drops its old tail). */
export async function deleteParts(uid: string, name: string, from = 0, upTo = 40) {
  checkName(name, from);
  const parts = Array.from({ length: upTo - from + 1 }, (_, i) => from + i);
  await db().del(...parts.map((i) => REDIS_PART(uid, name, i)));
  if (!blobUsable()) return;
  // By pathname: list() is an "advanced operation" on Blob's monthly quota, deletes aren't.
  try {
    await blobDel(parts.map((i) => blobPath(uid, name, i)));
  } catch (e) {
    blobFailed(e);
  }
}

/** Everything this user stored (account deletion). */
export async function deleteUserData(uid: string) {
  // Parts can be in either store (Redis while Blob was down), so both are cleared.
  let cursor: string | number = 0;
  do {
    const [next, keys] = (await db().scan(cursor, { match: `ublob:${uid}:*`, count: 500 })) as [string | number, string[]];
    if (keys.length) await db().del(...keys);
    cursor = next;
  } while (String(cursor) !== "0");
  if (blobStoreOn()) {
    let after: string | undefined;
    do {
      const r = await blobList({ prefix: `${folder(uid)}/`, cursor: after });
      if (r.blobs.length) await blobDel(r.blobs.map((b) => b.url));
      after = r.hasMore ? r.cursor : undefined;
    } while (after);
  }
  await db().del(DOCS(uid), LOG(uid), REV(uid));
}
