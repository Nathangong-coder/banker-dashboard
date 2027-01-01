import { PIXEL_PATH_RE } from "./pixel";

/**
 * The open-tracking image added to a draft someone wrote in Gmail (owner, 2026-12-13; lib/server/draftSweep.ts).
 * Works on the raw RFC 2822 text (`drafts.get?format=raw`, base64url-decoded to a latin1 "byte string"): finds the
 * text/html part, decodes it, puts the image before its last `</div>`, re-encodes that ONE part as base64 and leaves
 * every other byte of the message (headers, plain text, attachments, the logo) exactly as it was. Anything it can't
 * read with confidence → null (the draft is left alone). Pure; runs in Node and browsers (atob / btoa).
 */

interface Span {
  start: number;
  end: number;
}

const headerEnd = (s: string, from: number, eol: string) => {
  const i = s.indexOf(eol + eol, from);
  return i < 0 ? -1 : i;
};

/** Header block → unfolded lines. */
const unfold = (h: string) => h.replace(/\r?\n[ \t]+/g, " ");

function headerValue(headers: string, name: string): string | undefined {
  const re = new RegExp(`^${name}:[ \\t]*(.*)$`, "im");
  return re.exec(unfold(headers))?.[1]?.trim();
}

function param(value: string, name: string): string | undefined {
  const m = new RegExp(`;\\s*${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, "i").exec(value);
  return m ? (m[2] ?? m[1]) : undefined;
}

/** The first text/html part (not an attachment) inside s[start, end), as the span of its headers + body. */
function findHtml(s: string, span: Span, eol: string, depth = 0): Span | null {
  if (depth > 8) return null;
  const he = headerEnd(s, span.start, eol);
  // a part with no body at all: headers run to its end
  const headers = he < 0 || he > span.end ? s.slice(span.start, span.end) : s.slice(span.start, he);
  const type = headerValue(headers, "Content-Type") ?? "text/plain";
  const mime = type.split(";")[0].trim().toLowerCase();
  if (mime === "text/html") {
    if (/^attachment/i.test(headerValue(headers, "Content-Disposition") ?? "")) return null;
    return he < 0 || he > span.end ? null : span;
  }
  if (!mime.startsWith("multipart/") || he < 0) return null;
  const boundary = param(type, "boundary");
  if (!boundary) return null;
  const d = "--" + boundary;
  const bodyStart = he + eol.length * 2;
  // delimiter lines: at the body's start or right after a line break
  const marks: number[] = [];
  for (let p = s.indexOf(d, bodyStart); p >= 0 && p < span.end; p = s.indexOf(d, p + d.length)) {
    if (p === bodyStart || s.slice(p - eol.length, p) === eol) marks.push(p);
  }
  for (let i = 0; i < marks.length - 1; i++) {
    if (s.startsWith(d + "--", marks[i])) break;
    const lineEnd = s.indexOf(eol, marks[i]);
    if (lineEnd < 0) return null;
    const part = { start: lineEnd + eol.length, end: marks[i + 1] - eol.length };
    if (part.end < part.start) continue;
    const hit = findHtml(s, part, eol, depth + 1);
    if (hit) return hit;
  }
  return null;
}

function decodeQp(s: string): string {
  return s.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function decodeBody(body: string, cte: string): string | null {
  const enc = cte.toLowerCase();
  if (enc === "quoted-printable") return decodeQp(body);
  if (enc === "base64") {
    try {
      return atob(body.replace(/\s+/g, ""));
    } catch {
      return null;
    }
  }
  if (!enc || enc === "7bit" || enc === "8bit" || enc === "binary") return body;
  return null;
}

const wrap76 = (b64: string, eol: string) => (b64.match(/.{1,76}/g) ?? [""]).join(eol);

/** The parts of an email's html that are a quoted or forwarded copy of an older one (Gmail's quote block, any blockquote). */
function quotedSpans(html: string): Span[] {
  const out: Span[] = [];
  const open: { tag: string; quote: boolean }[] = [];
  let start = -1;
  for (const m of html.matchAll(/<(\/?)(div|blockquote)\b([^>]*)>/gi)) {
    const tag = m[2].toLowerCase();
    if (!m[1]) {
      const quote = tag === "blockquote" || /\bgmail_quote\b/.test(m[3]);
      if (quote && start < 0) start = m.index;
      open.push({ tag, quote });
      continue;
    }
    // close the nearest open tag of this kind (mail html isn't always well nested)
    let i = open.length - 1;
    while (i >= 0 && open[i].tag !== tag) i--;
    if (i < 0) continue;
    open.length = i;
    if (start >= 0 && !open.some((o) => o.quote)) {
      out.push({ start, end: m.index + m[0].length });
      start = -1;
    }
  }
  if (start >= 0) out.push({ start, end: html.length });
  return out;
}

/** Every tracking image in an email's html. `quoted` = it belongs to an older email this one quotes, not to this one. */
export function pixelsIn(html: string): { id: string; quoted: boolean }[] {
  const spans = quotedSpans(html);
  return [...html.matchAll(new RegExp(PIXEL_PATH_RE.source, "g"))].map((m) => ({ id: m[1], quoted: spans.some((s) => m.index >= s.start && m.index < s.end) }));
}

/** Email html without its quoted / forwarded copies. */
export function withoutQuotes(html: string): string {
  let out = "";
  let at = 0;
  for (const s of quotedSpans(html)) {
    out += html.slice(at, s.start);
    at = s.end;
  }
  return out + html.slice(at);
}

/** This email's own tracking image (any account's), in the raw text or an encoded html part. An older email's image in a quoted copy doesn't count: replies to a tracked email went out untracked (2027-01-01). */
export function hasPixel(raw: string): boolean {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const span = findHtml(raw, { start: 0, end: raw.length }, eol);
  if (!span) return PIXEL_PATH_RE.test(raw);
  const he = headerEnd(raw, span.start, eol);
  const body = decodeBody(raw.slice(he + eol.length * 2, span.end), headerValue(raw.slice(span.start, he), "Content-Transfer-Encoding") ?? "");
  return !!body && pixelsIn(body).some((p) => !p.quoted);
}

const imgTag = (url: string) => `<img src="${url.replace(/"/g, "&quot;")}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">`;

/** Images of older tracked emails inside a quoted copy: left in, reading this email would count as an open of those. */
const dropPixels = (html: string) => html.replace(/<img\b[^>]*>/gi, (t) => (PIXEL_PATH_RE.test(t) ? "" : t));

/** The image above the quoted copy, if there is one; else before the last </div>, else before </body>, else at the end. */
function insertImg(before: string, url: string): string {
  const tag = imgTag(url);
  const html = dropPixels(before);
  const quote = quotedSpans(html)[0];
  if (quote) return html.slice(0, quote.start) + tag + html.slice(quote.start);
  const lower = html.toLowerCase();
  const at = lower.lastIndexOf("</div>");
  const pos = at >= 0 ? at : lower.lastIndexOf("</body>");
  return pos >= 0 ? html.slice(0, pos) + tag + html.slice(pos) : html + tag;
}

/** The raw message with the image added to its html part, or null (no html part, already tracked, unreadable). */
export function addPixelToRaw(raw: string, imgUrl: string): string | null {
  if (hasPixel(raw)) return null;
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const span = findHtml(raw, { start: 0, end: raw.length }, eol);
  if (!span) return null;
  const he = headerEnd(raw, span.start, eol);
  const headers = raw.slice(span.start, he);
  const bodyStart = he + eol.length * 2;
  const html = decodeBody(raw.slice(bodyStart, span.end), headerValue(headers, "Content-Transfer-Encoding") ?? "");
  if (html === null) return null;
  const lines = headers.split(eol);
  const cte = lines.findIndex((l) => /^content-transfer-encoding:/i.test(l));
  if (cte >= 0) {
    // drop any folded continuation of the old value
    let n = 1;
    while (cte + n < lines.length && /^[ \t]/.test(lines[cte + n])) n++;
    lines.splice(cte, n, "Content-Transfer-Encoding: base64");
  } else {
    const ct = lines.findIndex((l) => /^content-type:/i.test(l));
    let at = ct < 0 ? lines.length : ct + 1;
    while (ct >= 0 && at < lines.length && /^[ \t]/.test(lines[at])) at++;
    lines.splice(at, 0, "Content-Transfer-Encoding: base64");
  }
  // a top-level single part runs to the end of the message: keep one line break after it
  const tail = span.end === raw.length ? eol : "";
  const body = wrap76(btoa(insertImg(html, imgUrl)), eol) + tail;
  return raw.slice(0, span.start) + lines.join(eol) + eol + eol + body + raw.slice(span.end);
}

/** Gmail's base64url raw ↔ a latin1 byte string. */
export function decodeB64url(s: string): string {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  return atob(b + "=".repeat((4 - (b.length % 4)) % 4));
}
export function encodeB64url(s: string): string {
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
