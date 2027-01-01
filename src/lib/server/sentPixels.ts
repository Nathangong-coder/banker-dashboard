import "server-only";
import { isMeetingThanks } from "@/lib/chatEvidence";
import { pixelsIn, withoutQuotes } from "@/lib/mimePixel";
import { parseAddrs, stripQuotedText } from "@/lib/replyTracking";
import type { SentMail } from "@/lib/sentPixels";
import { decodePart, plainText, type RawMsg } from "./gmailTrack";

type Part = NonNullable<RawMsg["payload"]>;

const find = (p: Part | undefined, mime: string): Part | undefined => {
  if (!p) return undefined;
  if (p.mimeType === mime) return p;
  for (const c of p.parts ?? []) {
    const hit = find(c as Part, mime);
    if (hit) return hit;
  }
  return undefined;
};

/** One message from your Sent folder → who it went to, when, and its own tracking image. null = not an email you wrote (a calendar answer, a draft, one still scheduled). */
export function readSentMail(m: RawMsg, now = Date.now()): SentMail | null {
  const at = Number(m.internalDate);
  if (!at || at > now || m.labelIds?.includes("SCHEDULED") || m.labelIds?.includes("DRAFT")) return null;
  if (find(m.payload, "text/calendar")) return null;
  const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value;
  const emails = (n: string) => parseAddrs(h(n)).map((r) => r.email.toLowerCase().slice(0, 320));
  const to = [...new Set([...emails("to"), ...emails("cc"), ...emails("bcc")])].slice(0, 20);
  if (!to.length) return null;
  const subject = (h("subject") ?? "").slice(0, 300);
  const data = find(m.payload, "text/html")?.body?.data;
  const html = data ? decodePart(data) : "";
  const images = pixelsIn(html);
  const own = withoutQuotes(html);
  return {
    id: m.id,
    threadId: m.threadId,
    at: new Date(at).toISOString(),
    to,
    subject,
    pixel: images.filter((p) => !p.quoted).at(-1)?.id,
    quoted: images.filter((p) => p.quoted).map((p) => p.id).slice(0, 10),
    thanks: isMeetingThanks(stripQuotedText(plainText(m.payload)), subject) || undefined,
    // Gmail's phone apps write their paragraphs this way; its website doesn't.
    wrote: !html ? "plain" : /^\s*<div dir="auto"|<p dir="ltr"/i.test(own) ? "phone" : undefined,
  };
}
