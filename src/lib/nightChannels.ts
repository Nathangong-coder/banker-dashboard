/**
 * Where the server's texts go (owner, 2026-12-18: CallMeBot now refuses "You have 0 messages left… subscribe", so the
 * 9 PM text and the info-session texts also go over ntfy push). Pure, so `npm run check:night` covers it; the senders
 * are lib/server/telegram.ts, lib/server/ntfy.ts and lib/server/whatsapp.ts.
 *
 * Rules: Telegram (2026-12-22) first, then ntfy, then WhatsApp; a message counts as sent when at least one channel took it (so the 9 PM text's
 * part counter advances and a retry never repeats it); the note says which channel worked and why another failed,
 * never the message text and never the ntfy topic.
 */

export type NightChannel = "telegram" | "ntfy" | "whatsapp";

export const CHANNEL_NAME: Record<NightChannel, string> = { telegram: "Telegram", ntfy: "ntfy", whatsapp: "WhatsApp" };

/** The channels an account can send through, in order. */
export function channelsOf(a: { telegram?: unknown; ntfy?: unknown; whatsapp?: unknown }): NightChannel[] {
  return [...(a.telegram ? (["telegram"] as const) : []), ...(a.ntfy ? (["ntfy"] as const) : []), ...(a.whatsapp ? (["whatsapp"] as const) : [])];
}

/** ntfy shows plain text: WhatsApp's *bold* / _italic_ / ~strike~ markers come off (the words stay). ≤ 4,000 chars (ntfy's limit is 4 KB). */
export function plainForNtfy(text: string) {
  return text
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,:;!?])/gm, "$1$2")
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,:;!?])/gm, "$1$2")
    .replace(/(^|[\s(])~([^~\n]+)~(?=$|[\s).,:;!?])/gm, "$1$2")
    .slice(0, 4000);
}

/** A title for the push: the first line without its markers (≤ 80 chars), else "Coverage". */
export function ntfyTitle(text: string) {
  const first = plainForNtfy(text).split("\n").find((l) => l.trim())?.trim() ?? "";
  return (first || "Coverage").slice(0, 80);
}

/** Removes secrets (the ntfy topic, a phone number) from an error before it's stored or shown. */
export function redact(msg: string, secrets: string[]) {
  let out = msg;
  for (const s of secrets) if (s && s.length >= 3) out = out.split(s).join("(hidden)");
  return out.replace(/\s+/g, " ").trim().slice(0, 200);
}

export interface ChannelTally {
  channel: NightChannel;
  /** Messages this channel took tonight. */
  sent: number;
  /** The channel's last answer on success (CallMeBot's status sentence). */
  reply?: string;
  /** Why it failed (already redacted). */
  error?: string;
}

/**
 * Sends one message through every channel. Returns which took it; `ok` = at least one did. A channel that already
 * failed tonight (`skip`) isn't tried again for the later messages.
 */
export async function sendEverywhere(
  channels: NightChannel[],
  send: (ch: NightChannel) => Promise<string | void>,
  tallies: Map<NightChannel, ChannelTally>,
  secrets: string[] = [],
) {
  let ok = false;
  for (const ch of channels) {
    const t = tallies.get(ch) ?? { channel: ch, sent: 0 };
    tallies.set(ch, t);
    if (t.error) continue;
    try {
      const reply = await send(ch);
      t.sent++;
      if (typeof reply === "string" && reply) t.reply = reply.slice(0, 160);
      ok = true;
    } catch (e) {
      t.error = redact((e as Error).message || "failed", secrets);
    }
  }
  return ok;
}

/** The Reminders page's "Last text" line: "2026-12-18: 3 messages · ntfy: sent · WhatsApp: failed (CallMeBot: …)". */
export function channelNote(day: string, total: number, tallies: ChannelTally[]) {
  return [`${day}: ${total} message${total === 1 ? "" : "s"}`, channelParts(total, tallies)].filter(Boolean).join(" · ");
}

/** Each channel's outcome: "ntfy: sent · WhatsApp: 1 of 3, then failed (…)". */
export function channelParts(total: number, tallies: ChannelTally[]) {
  return tallies
    .map((t) => {
      const name = CHANNEL_NAME[t.channel];
      if (!t.error) return `${name}: sent${t.reply ? ` (${t.channel === "whatsapp" ? `CallMeBot said "${t.reply}"` : t.reply})` : ""}`;
      return `${name}: ${t.sent ? `${t.sent} of ${total}, then ` : ""}failed (${t.error})`;
    })
    .join(" · ");
}

/** The ntfy topic the server pushes the 9 PM text to (null = none / turned off). Only topics ntfy accepts are sent. */
export function ntfyFor(settings: { keys: { ntfyTopic?: string; ntfyServer?: string }; alerts?: { ntfyNight?: boolean } }) {
  const topic = settings.keys.ntfyTopic?.trim() ?? "";
  if (!/^[\w-]{3,64}$/.test(topic) || settings.alerts?.ntfyNight === false) return null;
  const server = (settings.keys.ntfyServer?.trim() || "https://ntfy.sh").replace(/\/+$/, "");
  return /^https:\/\//.test(server) ? { server, topic } : null;
}
