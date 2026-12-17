import "server-only";
import { HttpError } from "./http";
import { unseal, type Account } from "./accounts";

/** CallMeBot's reply, as words (no HTML, no digits runs that could be your number). */
export const callMeBotWords = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/\+?\d[\d\s-]{6,}\d/g, "your number").replace(/\s+/g, " ").trim().slice(0, 160);

/** CallMeBot confirms with "Message queued…" / "Message sent…"; anything else (expired key, paused number, limit) is a failure. */
export const callMeBotOk = (words: string) => /\bmessage (?:is )?(?:queued|sent)\b/i.test(words);

/**
 * One WhatsApp message to the account's own number via CallMeBot (free, self-only, send-now). Throws unless CallMeBot
 * says it queued / sent it (owner, 2026-12-16: the 9 PM text stopped arriving while the server counted it as sent;
 * only "invalid / error / not activated" used to count as a failure, so an expired key or a paused number passed).
 * Returns CallMeBot's reply.
 */
export async function sendWhatsApp(a: Account, text: string) {
  if (!a.whatsapp) throw new HttpError(400, "WhatsApp isn't connected.");
  const q = new URLSearchParams({ phone: unseal(a.whatsapp.phone).replace(/[^\d+]/g, ""), apikey: unseal(a.whatsapp.apiKey), text: text.slice(0, 1500) });
  const res = await fetch(`https://api.callmebot.com/whatsapp.php?${q}`);
  const words = callMeBotWords(await res.text());
  if (!res.ok || !callMeBotOk(words)) throw new Error(`CallMeBot: ${words || `HTTP ${res.status}, no reply`}`);
  return words;
}
