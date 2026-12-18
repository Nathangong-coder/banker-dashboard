import "server-only";
import { HttpError } from "./http";
import { db, unseal } from "./accounts";
import { currentUser, loadUser, type User } from "./users";

/**
 * Sign-up cap, waitlist, admins and announcements (owner, 2026-12-17: "make sure sign ups are capped at 80 users.
 * build a waitlist system and build an admin page … add other admins … a special page to myself that manages admin
 * permissions & who is admin based on email").
 *
 * - Owner = an email in the COVERAGE_OWNER_EMAILS env var (Vercel; never in the public repo). Only owners add or remove
 *   admins. Admins = emails in the `admins` set; they see the admin page (users, waitlist, AI usage, announcements).
 * - Cap: new Google accounts are let in while there are fewer users than the cap (`signup:cap`, default 80). Past it,
 *   the sign-in becomes a waitlist entry (`waitlist` hash, email → entry). Existing users always sign in. Approved
 *   emails (`signup:approved`), admins and owners skip the cap.
 * - Users are counted from `users:all` (every user id; filled once from the `user:*` keys for accounts made before it).
 */

export const DEFAULT_CAP = 80;
const USERS = "users:all";
const INDEXED = "users:indexed";
const WAITLIST = "waitlist";
const APPROVED = "signup:approved";
const ADMINS = "admins";
const CAP = "signup:cap";
const ANNOUNCE = "announce";

export type Role = "owner" | "admin";
export interface WaitlistEntry {
  email: string;
  name?: string;
  at: string;
  /** Set when an admin approved it: they can sign in now. */
  approvedAt?: string;
}
export interface Announcement {
  id: string;
  text: string;
  link?: string;
  at: string;
  by: string;
}

const norm = (email: string) => email.trim().toLowerCase();

export function ownerEmails(): string[] {
  return (process.env.COVERAGE_OWNER_EMAILS ?? "").split(",").map(norm).filter(Boolean);
}

export async function roleOf(email: string | undefined): Promise<Role | null> {
  if (!email) return null;
  const e = norm(email);
  if (ownerEmails().includes(e)) return "owner";
  return (await db().smembers(ADMINS)).map(norm).includes(e) ? "admin" : null;
}

/** The signed-in admin (or owner), else 403. */
export async function requireAdmin(req: Request, need: Role = "admin"): Promise<{ user: User; role: Role }> {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Sign in to Coverage first.");
  const role = await roleOf(user.email);
  if (!role || (need === "owner" && role !== "owner")) throw new HttpError(403, need === "owner" ? "Only the owner can do this." : "Admins only.");
  return { user, role };
}

/** Every user id (indexes older accounts once). */
export async function userIds(): Promise<string[]> {
  if (!(await db().get(INDEXED))) {
    const ids: string[] = [];
    let cursor: string | number = 0;
    for (let i = 0; i < 200; i++) {
      const [next, keys]: [string | number, string[]] = await db().scan(cursor, { match: "user:*", count: 1000 });
      ids.push(...keys.map((k) => k.slice("user:".length)).filter(Boolean));
      cursor = next;
      if (String(next) === "0") break;
    }
    if (ids.length) await db().sadd(USERS, ...ids);
    await db().set(INDEXED, 1);
  }
  return db().smembers(USERS);
}

export async function signupCap(): Promise<number> {
  // COVERAGE_SIGNUP_CAP (env) wins: local tests set a tiny cap without touching the stored one.
  const env = Number(process.env.COVERAGE_SIGNUP_CAP);
  if (Number.isFinite(env) && env > 0) return Math.floor(env);
  const v = Number(await db().get(CAP));
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEFAULT_CAP;
}

export async function waitlist(): Promise<WaitlistEntry[]> {
  const all = (await db().hgetall<Record<string, WaitlistEntry>>(WAITLIST)) ?? {};
  return Object.values(all)
    .filter((e) => e && typeof e === "object" && e.email)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * May this NEW Google account sign up? Yes while under the cap, or when its email is approved / an admin / the owner.
 * Otherwise it joins the waitlist (once) and gets its place in line.
 */
export async function admit(p: { email: string; name?: string }): Promise<{ ok: true } | { ok: false; position: number }> {
  const email = norm(p.email);
  if (await roleOf(email)) return { ok: true };
  if ((await db().smembers(APPROVED)).map(norm).includes(email)) return { ok: true };
  const [ids, cap] = await Promise.all([userIds(), signupCap()]);
  if (ids.length < cap) return { ok: true };
  const had = await db().hget<WaitlistEntry>(WAITLIST, email);
  if (!had) await db().hset(WAITLIST, { [email]: { email, name: p.name?.slice(0, 80), at: new Date().toISOString() } satisfies WaitlistEntry });
  const list = (await waitlist()).filter((e) => !e.approvedAt);
  return { ok: false, position: Math.max(1, list.findIndex((e) => e.email === email) + 1) };
}

export async function approve(email: string) {
  const e = norm(email);
  await db().sadd(APPROVED, e);
  const had = await db().hget<WaitlistEntry>(WAITLIST, e);
  await db().hset(WAITLIST, { [e]: { ...(had ?? { email: e, at: new Date().toISOString() }), approvedAt: new Date().toISOString() } });
}

export async function removeFromWaitlist(email: string) {
  const e = norm(email);
  await db().hdel(WAITLIST, e);
  await db().srem(APPROVED, e);
}

export async function setCap(n: number) {
  await db().set(CAP, Math.max(1, Math.min(100_000, Math.floor(n))));
}

export async function admins(): Promise<string[]> {
  return (await db().smembers(ADMINS)).map(norm).sort();
}
export async function addAdmin(email: string) {
  await db().sadd(ADMINS, norm(email));
}
export async function removeAdmin(email: string) {
  await db().srem(ADMINS, norm(email));
}

export const announcement = async () => (await db().get<Announcement>(ANNOUNCE)) ?? null;
export async function setAnnouncement(a: Announcement | null) {
  if (a) await db().set(ANNOUNCE, a);
  else await db().del(ANNOUNCE);
}

/** One user for the admin list: who, when, and their AI usage doc (tokens are counted in their own browser and synced). */
export async function userSummary(id: string): Promise<{ user: User; aiUsage: Record<string, { calls: number; in: number; out: number; cached: number }> | null; lastSyncRev: number } | null> {
  const user = await loadUser(id);
  if (!user) return null;
  let aiUsage: Record<string, { calls: number; in: number; out: number; cached: number }> | null = null;
  try {
    const sealed = await db().hget<string>(`ud:${id}`, "s:aiUsage");
    if (typeof sealed === "string" && sealed.includes(".")) {
      let v: unknown = JSON.parse(unseal(sealed));
      if (typeof v === "string") v = JSON.parse(v);
      aiUsage = v && typeof v === "object" ? (v as NonNullable<typeof aiUsage>) : null;
    }
  } catch {
    aiUsage = null;
  }
  const rev = Number((await db().get<number>(`udrev:${id}`)) ?? 0);
  return { user, aiUsage, lastSyncRev: rev };
}
