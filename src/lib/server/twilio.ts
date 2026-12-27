import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { HttpError } from "./http";
import { db, loadAccount, phoneIndex, saveAccount, seal, unseal, type Account } from "./accounts";
import { callable, codeScript } from "../phoneNumber";

/**
 * Calls (and texts) to your own phone, from one of two numbers (owner, 2026-12-27: "one shared number through all users"):
 *  - Coverage's, shared by everyone: COVERAGE_TWILIO_SID / _TOKEN / _NUMBER in the environment. You only type your phone
 *    and the code it reads out. The site pays, so calls are counted and capped, and only a phone that proved it's yours
 *    is ever rung.
 *  - Your own Twilio number (twilio/setup), as before.
 */
export interface Line {
  sid: string;
  token: string;
  number: string;
  myPhone: string;
  shared: boolean;
}

const E164 = /^\+[1-9]\d{6,14}$/;
export function sharedNumber(): Omit<Line, "myPhone" | "shared"> | null {
  const [sid, token, number] = ["SID", "TOKEN", "NUMBER"].map((k) => process.env[`COVERAGE_TWILIO_${k}`]?.trim() ?? "");
  return /^AC[0-9a-fA-F]{32}$/.test(sid) && token && E164.test(number) ? { sid, token, number } : null;
}
/** US carriers block texts from a number until it's registered, so the shared one only texts once the owner says it is. */
export const sharedTexts = () => process.env.COVERAGE_TWILIO_TEXTS === "1";

/** What rings you: the shared number once your phone is confirmed, else your own Twilio. */
export function lineOf(a: Account | null | undefined): Line | null {
  const s = a?.phone ? sharedNumber() : null;
  if (s) return { ...s, myPhone: unseal(a!.phone!.sealed), shared: true };
  return a?.twilio ? { sid: unseal(a.twilio.sid), token: unseal(a.twilio.token), number: a.twilio.number, myPhone: a.twilio.myPhone, shared: false } : null;
}

/** Twilio's X-Twilio-Signature: base64 HMAC-SHA1 (auth token) of the full URL + every POST param, sorted by name, as name+value. */
export function validSignature(token: string, url: string, params: URLSearchParams, signature: string) {
  const keys = [...new Set(params.keys())].sort();
  const data = url + keys.map((k) => params.getAll(k).map((v) => k + v).join("")).join("");
  const want = Buffer.from(createHmac("sha1", token).update(data, "utf8").digest("base64"));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const VOICE = "Polly.Joanna";

/* ---------------- what the shared number may spend ---------------- */

/** Calls + texts one person may get in a day, codes a day over everyone, and the month's total (COVERAGE_CALLS_PER_MONTH). */
const PER_DAY = 25;
const CODES_PER_DAY = 150;
const perMonth = () => Number(process.env.COVERAGE_CALLS_PER_MONTH) || 2000;
const day = () => new Date().toISOString().slice(0, 10);

async function count(key: string, max: number, seconds: number, full: string) {
  const n = await db().incr(key);
  if (n === 1) await db().expire(key, seconds);
  if (n > max) throw new HttpError(429, full);
}

async function spend(id: string) {
  await count(`calls:${id}:${day()}`, PER_DAY, 2 * 86_400, `That's ${PER_DAY} calls today, the most Coverage makes to one person. Your other alerts still work.`);
  await count(`calls:all:${day().slice(0, 7)}`, perMonth(), 40 * 86_400, "Coverage has used up its calls for this month. Your other alerts still work.");
}

async function post(l: Line, path: string, form: [string, string][]) {
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${l.sid}${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${l.sid}:${l.token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams([["To", l.myPhone], ["From", l.number], ...form]),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
  if (!res.ok) throw new HttpError(502, `Twilio${j.code ? ` ${j.code}` : ""}: ${(j.message ?? res.statusText).split(l.myPhone).join("your phone").slice(0, 160)}`);
  return j.sid ?? "";
}

async function toPhone(a: Account, path: string, form: [string, string][]) {
  const l = lineOf(a);
  if (!l) throw new HttpError(409, "Add your phone number first.");
  if (l.shared) await spend(a.id);
  return post(l, path, form);
}

/**
 * Ring your phone. `url` answers with what to say. It rings for about 20 seconds, so most voicemails don't pick up, and
 * `statusUrl` hears how it ended (no answer = one more try, which also gets past Focus with "Allow Repeated Calls").
 */
export const ring = (a: Account, url: string, statusUrl: string) =>
  toPhone(a, "/Calls.json", [
    ["Url", url],
    ["Method", "POST"],
    ["Timeout", "20"],
    ["StatusCallback", statusUrl],
    ["StatusCallbackMethod", "POST"],
    ["StatusCallbackEvent", "completed"],
  ]);
export const textPhone = (a: Account, body: string) => toPhone(a, "/Messages.json", [["Body", body.slice(0, 600)]]);

/* ---------------- proving a phone is yours ---------------- */

const PENDING = (id: string) => `phv:${id}`;
const CODE_LIFE = 600;
const TRIES = 5;
interface Pending {
  phone: string;
  code: string;
}
const codeHash = (id: string, code: string) => createHmac("sha256", process.env.SERVER_ENC_KEY ?? "").update(`phone-code:${id}:${code}`).digest("hex");

/** A call that reads out a 6-digit code. A call, not a text: texts from an unregistered number never arrive in the US. */
export async function callWithCode(a: Account, typed: string) {
  const s = sharedNumber();
  if (!s) throw new HttpError(503, "Coverage's number isn't set up on this site yet.");
  const p = callable(typed);
  if ("error" in p) throw new HttpError(400, p.error);
  if (p.phone === s.number) throw new HttpError(400, "That's Coverage's own number. Type yours.");
  const wait = "That's a lot of codes. Try again in an hour.";
  await count(`phc:${a.id}:${new Date().toISOString().slice(0, 13)}`, 4, 3700, wait);
  await count(`phc:n:${phoneIndex(p.phone)}:${day()}`, 5, 2 * 86_400, "That number was already called 5 times today. Try again tomorrow.");
  await count(`phc:all:${day()}`, CODES_PER_DAY, 2 * 86_400, "Too many codes went out today. Try again tomorrow.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db().set(PENDING(a.id), { phone: seal(p.phone), code: codeHash(a.id, code) } satisfies Pending, { ex: CODE_LIFE });
  await db().del(`${PENDING(a.id)}:n`);
  const say = codeScript(code).map((l) => `<Say voice="${VOICE}">${escapeXml(l)}</Say><Pause length="1"/>`).join("");
  await post({ ...s, myPhone: p.phone, shared: true }, "/Calls.json", [["Twiml", `<Response><Pause length="1"/>${say}</Response>`], ["Timeout", "25"]]);
  return p.phone;
}

/** The right code = that phone is yours. One account per phone: the last one to prove it has it. */
export async function confirmCode(a: Account, code: string) {
  const p = await db().get<Pending>(PENDING(a.id));
  if (!p) throw new HttpError(400, "That code has expired. Ask for a new call.");
  await count(`${PENDING(a.id)}:n`, TRIES, CODE_LIFE, "Too many wrong codes. Ask for a new call.");
  const [want, got] = [p.code, codeHash(a.id, code)].map((x) => Buffer.from(x));
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new HttpError(400, "That isn't the code. Check it, or ask for a new call.");
  await db().del(PENDING(a.id), `${PENDING(a.id)}:n`);
  const phone = unseal(p.phone);
  const index = phoneIndex(phone);
  const before = await db().get<string>(index);
  if (before && before !== a.id) {
    const other = await loadAccount(before);
    if (other?.phone && phoneIndex(unseal(other.phone.sealed)) === index) {
      delete other.phone;
      await saveAccount(other);
    }
  }
  await forget(a, index);
  a.phone = { sealed: p.phone, confirmedAt: new Date().toISOString() };
  await saveAccount(a);
  await db().set(index, a.id);
}

const forget = async (a: Account, keep?: string) => {
  const old = a.phone ? phoneIndex(unseal(a.phone.sealed)) : null;
  if (old && old !== keep && (await db().get<string>(old)) === a.id) await db().del(old);
};

/** "Stop calling this phone": the number is deleted from Coverage. */
export async function removePhone(a: Account) {
  if (!a.phone) return;
  await forget(a);
  delete a.phone;
  await saveAccount(a);
}
