import "server-only";
import { unseal, type Account } from "./accounts";
import { sendNtfy } from "./ntfy";
import { sendTelegram } from "./telegram";
import { sendWhatsApp } from "./whatsapp";
import type { NightChannel } from "../nightChannels";

/** The account's own text channels, used by the hourly tick and reply alerts. */

/** The bot token, the ntfy topic and the WhatsApp number: kept out of any stored error. */
export function textSecrets(a: Account) {
  const out: string[] = [];
  try {
    if (a.telegram) out.push(unseal(a.telegram.token));
    if (a.ntfy) out.push(unseal(a.ntfy.topic));
    if (a.whatsapp) out.push(unseal(a.whatsapp.phone), unseal(a.whatsapp.apiKey));
  } catch {
    /* unreadable: the senders fail on their own */
  }
  return out;
}

/** One text through one channel; resolves with the channel's answer (CallMeBot's status), throws on failure. */
export async function sendOn(a: Account, ch: NightChannel, title: string, text: string, opts: { urgent?: boolean; click?: string } = {}): Promise<string | void> {
  if (ch === "telegram") return sendTelegram(a, text);
  if (ch === "ntfy") return sendNtfy(a, title, text, opts);
  return sendWhatsApp(a, text);
}
