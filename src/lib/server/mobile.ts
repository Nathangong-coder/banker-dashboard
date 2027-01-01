import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { HttpError } from "./http";
import { db, loadAccount } from "./accounts";
import { accessToken, gmail } from "./google";
import { trackRaw } from "./draftSweep";
import { getPart, pullDocs } from "./userData";
import type { User } from "./users";
import { bodyToHtml, bodyToPlain, normalizeSubject } from "../emailFormat";
import { EMAIL_FONTS, type EmailFont } from "../types";

/**
 * The phone app (owner, 2026-12-24; `mobile/`): it signs in with the same Google account as the website and then
 * talks to the same server with a session token in a header instead of a cookie.
 *
 * Sign-in: the app opens `/api/auth/google/start?app=<its redirect>&challenge=<sha256 hex of a random verifier>` in the
 * system's sign-in browser. After Google, the callback makes a session, keeps it for 5 minutes under a one-time code
 * and sends the browser to `<app redirect>?code=…`. The app trades the code + its verifier for the session token
 * (`/api/auth/mobile/token`). Another app that grabs the redirect only gets a code it can't use without the verifier.
 */

/** Where the sign-in may send the code: the app's own scheme, or Expo Go while developing. */
export function appRedirect(raw: string | null): string | null {
  if (!raw || raw.length > 300) return null;
  return /^(coverage|exps?):\/\/[A-Za-z0-9.:/_-]*$/.test(raw) ? raw : null;
}
export const validChallenge = (c: string | null) => !!c && /^[a-f0-9]{64}$/.test(c);

const CODE = (c: string) => `mauth:${c}`;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function issueCode(token: string, challenge: string, uid: string) {
  const code = randomBytes(24).toString("base64url");
  await db().set(CODE(code), { token, challenge, uid }, { ex: 300 });
  return code;
}

/** The session token for a code, once, if the verifier matches the challenge the sign-in started with. */
export async function redeemCode(code: string, verifier: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code) || verifier.length < 32 || verifier.length > 200) throw new HttpError(400, "That sign-in code isn't valid. Sign in again.");
  const hit = await db().getdel<{ token: string; challenge: string; uid: string }>(CODE(code));
  if (!hit) throw new HttpError(400, "That sign-in expired. Sign in again.");
  const a = Buffer.from(sha(verifier), "hex");
  const b = Buffer.from(hit.challenge, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(400, "That sign-in didn't start on this phone. Sign in again.");
  return { token: hit.token, uid: hit.uid };
}

/* ---------------- Gmail drafts from the phone ---------------- */

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const wrap76 = (s: string) => s.replace(/.{76}/g, "$&\r\n");

interface Attachment {
  name: string;
  type: string;
  data: Buffer;
}

/** One Message-ID as Gmail gives it: <something@host>, no spaces or line breaks (it goes into the reply's headers). */
export const MESSAGE_ID = /^<[^<>\s]{1,300}>$/;

/** RFC 2822 message like the dashboard's (gmail.ts#buildMime): plain text + Gmail-style HTML, the resume attached. */
export function mime(d: { to: string; bcc?: string; subject: string; body: string; font?: string; attachment?: Attachment; inReplyTo?: string; /** Ready-made versions instead of `body` (the digest email). */ alt?: { text: string; html: string } }) {
  const id = randomBytes(8).toString("hex");
  const alt = `alt_${id}`;
  const mixed = `mix_${id}`;
  const part = (type: string, content: string) => [`Content-Type: ${type}; charset="UTF-8"`, "Content-Transfer-Encoding: base64", "", wrap76(b64(content))].join("\r\n");
  const headers = [`To: ${d.to}`, ...(d.bcc ? [`Bcc: ${d.bcc}`] : []), `Subject: =?UTF-8?B?${b64(normalizeSubject(d.subject))}?=`, "MIME-Version: 1.0"];
  if (d.inReplyTo && MESSAGE_ID.test(d.inReplyTo)) headers.push(`In-Reply-To: ${d.inReplyTo}`, `References: ${d.inReplyTo}`);
  const alternative = [
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    "",
    `--${alt}`,
    part("text/plain", (d.alt?.text ?? bodyToPlain(d.body)).replace(/\n/g, "\r\n")),
    `--${alt}`,
    part("text/html", d.alt?.html ?? bodyToHtml(d.body, d.font)),
    `--${alt}--`,
  ].join("\r\n");
  if (!d.attachment) return [...headers, alternative].join("\r\n");
  const name = d.attachment.name.replace(/["\r\n]/g, "");
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    "",
    `--${mixed}`,
    alternative,
    `--${mixed}`,
    `Content-Type: ${d.attachment.type || "application/pdf"}; name="${name}"`,
    `Content-Disposition: attachment; filename="${name}"`,
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(d.attachment.data.toString("base64")),
    `--${mixed}--`,
  ].join("\r\n");
}

/** Your resume as the website stored it in your account (lib/sync.ts#encodeBlob: parts, maybe gzipped, a file header). */
async function readResume(uid: string, meta: { parts: number; gz?: boolean; kind: string; deleted?: boolean }): Promise<Attachment | null> {
  if (meta.deleted || meta.kind !== "file" || meta.parts < 1 || meta.parts > 4) return null;
  const parts: Uint8Array[] = [];
  for (let i = 0; i < meta.parts; i++) {
    const p = await getPart(uid, "resume", i);
    if (!p) return null;
    parts.push(p);
  }
  return decodeResume(Buffer.concat(parts), !!meta.gz);
}

/** The bytes of a stored file blob → the file (4-byte header length, JSON header, then the file). */
export function decodeResume(stored: Buffer, gz: boolean): Attachment {
  const bytes = gz ? gunzipSync(stored) : stored;
  const n = bytes.readUInt32BE(0);
  const head = JSON.parse(bytes.subarray(4, 4 + n).toString("utf8")) as { name?: string; type?: string };
  return { name: head.name || "Resume.pdf", type: head.type || "application/pdf", data: bytes.subarray(4 + n) };
}

/** The few saved docs a draft needs: your font and the resume's file entry. */
async function draftDocs(uid: string) {
  const out: { font?: string; resume?: { parts: number; gz?: boolean; kind: string; deleted?: boolean } } = {};
  let since = 0;
  for (let i = 0; i < 20; i++) {
    const r = await pullDocs(uid, since);
    if (r.docs["s:settings"]) {
      const font = (JSON.parse(r.docs["s:settings"]) as { emailStyle?: { font?: EmailFont } }).emailStyle?.font;
      out.font = font ? EMAIL_FONTS[font]?.css : undefined;
    }
    if (r.docs["bm:resume"]) out.resume = JSON.parse(r.docs["bm:resume"]);
    if (!r.more) break;
    since = r.rev;
  }
  return out;
}

/** The finished message, base64url, with your font and (when asked and saved) your resume. */
export async function rawEmail(uid: string, d: { to: string; bcc?: string; subject: string; body: string; resume: boolean; inReplyTo?: string }) {
  const docs = await draftDocs(uid);
  const attachment = d.resume && docs.resume ? await readResume(uid, docs.resume) : null;
  return { raw: Buffer.from(mime({ ...d, font: docs.font, attachment: attachment ?? undefined })).toString("base64url"), attached: !!attachment };
}

/**
 * Put an email in the user's Gmail drafts through their "Connect Google" connection (gmail.compose), so the phone never
 * holds a Google token. Nothing is sent: they open Gmail to send or schedule it. With `threadId` + `inReplyTo` it's a
 * reply in that thread; `draftId` writes over the draft made for the same email before (a new one if it's gone).
 */
export async function draftFromPhone(u: User, d: { to: string; bcc?: string; subject: string; body: string; resume: boolean; threadId?: string; inReplyTo?: string; draftId?: string }) {
  const a = u.accountId ? await loadAccount(u.accountId) : null;
  if (!a?.google) throw new HttpError(409, "Connect Google on the Coverage website first (Settings → Account), then try again.");
  const { raw: untracked, attached } = await rawEmail(u.id, d);
  const { raw, made } = await trackRaw(a, untracked, d);
  const access = await accessToken(a);
  type Made = { id: string; message: { id: string; threadId?: string } };
  const body = JSON.stringify({ message: { raw, ...(d.threadId ? { threadId: d.threadId } : {}) } });
  const over = d.draftId
    ? await gmail<Made>(access, `/drafts/${d.draftId}`, { method: "PUT", body }).catch((e: unknown) => {
        if (e instanceof HttpError && e.status === 404) return null;
        throw e;
      })
    : null;
  const r = over ?? (await gmail<Made>(access, "/drafts", { method: "POST", body }));
  await made({ draftId: r.id, threadId: r.message.threadId ?? d.threadId });
  return { id: r.id, messageId: r.message.id, threadId: r.message.threadId, resume: attached, url: d.threadId ? `https://mail.google.com/mail/#all/${r.message.threadId ?? d.threadId}` : `https://mail.google.com/mail/#drafts?compose=${r.message.id}` };
}
