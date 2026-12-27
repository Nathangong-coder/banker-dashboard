import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "./http";
import { unseal, type Account } from "./accounts";

/** Your own Twilio number (twilio/setup): signature check for its webhooks, and calls / texts to your own phone only. */

/** Twilio's X-Twilio-Signature: base64 HMAC-SHA1 (auth token) of the full URL + every POST param, sorted by name, as name+value. */
export function validSignature(token: string, url: string, params: URLSearchParams, signature: string) {
  const keys = [...new Set(params.keys())].sort();
  const data = url + keys.map((k) => params.getAll(k).map((v) => k + v).join("")).join("");
  const want = Buffer.from(createHmac("sha1", token).update(data, "utf8").digest("base64"));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function post(a: Account, path: string, form: [string, string][]) {
  if (!a.twilio) throw new HttpError(409, "Connect your Twilio number first.");
  const [sid, token] = [unseal(a.twilio.sid), unseal(a.twilio.token)];
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams([["To", a.twilio.myPhone], ["From", a.twilio.number], ...form]),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
  if (!res.ok) throw new HttpError(502, `Twilio${j.code ? ` ${j.code}` : ""}: ${(j.message ?? res.statusText).split(a.twilio.myPhone).join("your phone").slice(0, 160)}`);
  return j.sid ?? "";
}

/**
 * Ring your phone. `url` answers with what to say. It rings for about 20 seconds, so most voicemails don't pick up, and
 * `statusUrl` hears how it ended (no answer = one more try, which also gets past Focus with "Allow Repeated Calls").
 */
export const ring = (a: Account, url: string, statusUrl: string) =>
  post(a, "/Calls.json", [
    ["Url", url],
    ["Method", "POST"],
    ["Timeout", "20"],
    ["StatusCallback", statusUrl],
    ["StatusCallbackMethod", "POST"],
    ["StatusCallbackEvent", "completed"],
  ]);
export const textPhone = (a: Account, body: string) => post(a, "/Messages.json", [["Body", body.slice(0, 600)]]);
