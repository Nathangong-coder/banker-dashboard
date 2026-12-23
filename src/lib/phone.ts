/**
 * Texting yourself from an open dashboard (the applied text, "search finished", "applications filled"): through the
 * first channel that takes it. Telegram, then ntfy, then WhatsApp, because CallMeBot runs out of messages (owner,
 * 2026-12-22). The server's own texts are lib/nightChannels.ts.
 */
import { callApi } from "./api";
import { useStore } from "./store";
import type { Settings } from "./types";

export type PhoneChannel = "telegram" | "ntfy" | "whatsapp";

export function phonesOf(k: Settings["keys"]): PhoneChannel[] {
  return [...(k.telegramToken && k.telegramChat ? (["telegram"] as const) : []), ...(k.ntfyTopic ? (["ntfy"] as const) : []), ...(k.whatsappPhone && k.whatsappApiKey ? (["whatsapp"] as const) : [])];
}

/** One message on one channel. Throws with the channel's own reason. */
export function sendPhone(channel: PhoneChannel, title: string, message: string) {
  const st = useStore.getState();
  const k = st.settings.keys;
  return callApi(
    "/api/notify",
    channel === "telegram"
      ? { channel, title, message, telegram: { token: k.telegramToken, chat: k.telegramChat } }
      : channel === "ntfy"
        ? { channel, title, message: message.replace(/\*/g, ""), ntfy: { server: k.ntfyServer || "https://ntfy.sh", topic: k.ntfyTopic } }
        : { channel, title, message, whatsapp: { phone: k.whatsappPhone, apiKey: k.whatsappApiKey } },
    st.settings,
  );
}

/** Sends on the first channel that takes it. False = none is set up; throws when every one refused. */
export async function textMe(title: string, message: string): Promise<boolean> {
  const errors: string[] = [];
  for (const ch of phonesOf(useStore.getState().settings.keys)) {
    try {
      await sendPhone(ch, title, message);
      return true;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  if (errors.length) throw new Error(errors.join(" · "));
  return false;
}
