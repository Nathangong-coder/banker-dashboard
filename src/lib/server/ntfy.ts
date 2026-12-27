import "server-only";
import { HttpError, assertPublicHttps } from "./http";
import { unseal, type Account } from "./accounts";
import { plainForNtfy } from "../nightChannels";

export const NTFY_DEFAULT = "https://ntfy.sh";

/** The server address to keep: https only, public (SSRF guard), no trailing slash. */
export function ntfyServer(raw?: string) {
  const s = (raw || NTFY_DEFAULT).trim().replace(/\/+$/, "");
  assertPublicHttps(s, "ntfy server");
  return s;
}

/**
 * One push to the account's ntfy topic (owner, 2026-12-18: the 9 PM text over ntfy, since CallMeBot ran out). Plain
 * text (WhatsApp's *bold* markers removed, Markdown off). Throws unless ntfy answers 2xx; the error never names the topic.
 */
export async function sendNtfy(a: Account, title: string, text: string, opts: { urgent?: boolean; click?: string } = {}) {
  if (!a.ntfy) throw new HttpError(400, "ntfy isn't set up.");
  const server = ntfyServer(a.ntfy.server);
  const topic = unseal(a.ntfy.topic);
  const res = await fetch(`${server}/${encodeURIComponent(topic)}`, {
    method: "POST",
    headers: { Title: title.replace(/[^\x20-\x7e]/g, "").trim().slice(0, 120) || "Coverage", Tags: "bell", Markdown: "no", "Content-Type": "text/plain; charset=utf-8", ...(opts.urgent ? { Priority: "5" } : {}), ...(opts.click ? { Click: opts.click } : {}) },
    body: plainForNtfy(text),
  });
  if (!res.ok) {
    const why = (await res.text().catch(() => "")).split(topic).join("(topic)").replace(/\s+/g, " ").slice(0, 160);
    throw new Error(`ntfy: HTTP ${res.status}${why ? ` ${why}` : ""}`);
  }
}
