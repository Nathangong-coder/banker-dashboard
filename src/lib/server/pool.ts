import "server-only";
import { randomBytes } from "node:crypto";
import { bankerCode, db, seal, unseal } from "./accounts";
import { HttpError } from "./http";
import { isReviewUser } from "./review";
import { report, type Report, type SharedEmail } from "@/lib/compare";

/**
 * What students share for Comparison (owner, 2026-12-27: "build the opt-in sharing"). Off until someone turns it on.
 * - `poolid:<uid>` = their random student code and nothing else that names them; it exists only while they share.
 * - `pool` = a hash, student code → their emails (lib/compare.ts#SharedEmail: kinds, never names, addresses or text), sealed.
 * Nobody ever gets another student's emails, not even without names: the server answers with `report` (totals only).
 * Turning it off, or deleting the account, removes both at once.
 */
const POOL = "pool";
const ID = (uid: string) => `poolid:${uid}`;
interface Member {
  sid: string;
  /** Since when, last update, and how many emails. */
  since: string;
  at: string;
  n: number;
}
export type PoolEmail = Omit<SharedEmail, "student" | "banker"> & { to: string };
export interface PoolState {
  on: boolean;
  at?: string;
  /** Emails of yours that are in. */
  emails: number;
  /** Other students who share. */
  others: number;
  report?: Report;
}

/** Put your emails in (replaces what was there). `join` = you just pressed the button; without it nothing starts by itself. */
export async function putPool(uid: string, emails: PoolEmail[], join: boolean) {
  if (isReviewUser(uid)) throw new HttpError(403, "This is the sample account: its made-up emails can't be shared.");
  const now = new Date().toISOString();
  if (join) await db().set(ID(uid), { sid: randomBytes(9).toString("base64url"), since: now, at: now, n: 0 } satisfies Member, { nx: true });
  const me = await db().get<Member>(ID(uid));
  if (!me) return false;
  const rows = emails.map(({ to, ...e }) => ({ ...e, banker: bankerCode(to) }));
  await db().hset(POOL, { [me.sid]: seal(JSON.stringify(rows)) });
  // Turned off in another tab meanwhile: take it straight back out.
  const still = await db().get<Member>(ID(uid));
  if (still?.sid !== me.sid) {
    await db().hdel(POOL, me.sid);
    return false;
  }
  await db().set(ID(uid), { ...me, at: now, n: rows.length });
  return true;
}

export async function leavePool(uid: string) {
  const me = await db().get<Member>(ID(uid));
  if (!me) return;
  // The record first: an update still on its way then finds it gone and removes what it wrote.
  await db().del(ID(uid));
  await db().hdel(POOL, me.sid);
}

export async function poolState(uid: string): Promise<PoolState> {
  const me = await db().get<Member>(ID(uid));
  if (!me) return { on: false, emails: 0, others: await db().hlen(POOL) };
  const all = (await db().hgetall<Record<string, string>>(POOL)) ?? {};
  const mine: SharedEmail[] = [];
  const pool: SharedEmail[] = [];
  let others = 0;
  for (const [sid, sealed] of Object.entries(all)) {
    let rows: SharedEmail[];
    try {
      rows = (JSON.parse(unseal(sealed)) as SharedEmail[]).map((e) => ({ ...e, student: sid }));
    } catch {
      continue; // one unreadable entry doesn't break the page for everyone
    }
    if (sid === me.sid) mine.push(...rows);
    else if (rows.length) {
      others++;
      pool.push(...rows);
    }
  }
  return { on: true, at: me.at, emails: mine.length, others, report: report(mine, pool) };
}
