import "server-only";
import { HttpError } from "./http";
import { unseal, type Account } from "./accounts";
import { callMeBotReply } from "../callMeBot";

export { callMeBotReply };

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
  const { ok, words } = callMeBotReply(await res.text());
  if (!res.ok || !ok) throw new Error(`CallMeBot: ${words || `HTTP ${res.status}, no reply`}`);
  return words;
}
