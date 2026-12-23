/**
 * Texts through your own Telegram bot (owner, 2026-12-22: CallMeBot ran out of messages): free, no monthly limit for
 * messages to yourself, and it says plainly when a message didn't go out. You make the bot with @BotFather (its token
 * is the key), press Start in it, and Coverage finds your chat. Pure pieces + the two calls, used by api/notify (tests,
 * browser alerts) and lib/server/telegram.ts (the server's texts). `npm run check:night`.
 */
export interface TelegramTarget {
  token: string;
  chat: string;
}
/** What BotFather hands out: "123456789:AA…" (35 characters after the colon today). */
export const BOT_TOKEN = /^\d{5,}:[\w-]{30,}$/;
export const CHAT_ID = /^-?\d{1,20}$/;

/** The bot the server sends the 9 PM text and alerts through (null = none / turned off). */
export function telegramFor(settings: { keys: { telegramToken?: string; telegramChat?: string }; alerts?: { telegramNight?: boolean } }): TelegramTarget | null {
  const token = settings.keys.telegramToken?.trim() ?? "";
  const chat = settings.keys.telegramChat?.trim() ?? "";
  return BOT_TOKEN.test(token) && CHAT_ID.test(chat) && settings.alerts?.telegramNight !== false ? { token, chat } : null;
}

/** WhatsApp's *bold* / _italic_ → Telegram's HTML, everything else escaped. ≤ 4,000 characters (its limit is 4,096), cut before the tags go in. */
export function telegramHtml(text: string) {
  return text
    .slice(0, 4000)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,:;!?])/gm, "$1<b>$2</b>")
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,:;!?])/gm, "$1<i>$2</i>");
}

type Update = { message?: { chat?: { id: number; type?: string }; date?: number } };
/** The private chat you pressed Start in (the latest one). */
export function chatFrom(updates: Update[]): string | undefined {
  const mine = updates.filter((u) => u.message?.chat?.type === "private").sort((a, b) => (b.message!.date ?? 0) - (a.message!.date ?? 0));
  return mine.length ? String(mine[0].message!.chat!.id) : undefined;
}

/** What went wrong, in words you can act on. */
export function telegramProblem(status: number, description = ""): string {
  if (status === 401 || status === 404) return "Telegram doesn't know this bot token. Copy it again from @BotFather.";
  if (/blocked/i.test(description)) return "You blocked the bot in Telegram: open it and press Restart.";
  if (/chat not found/i.test(description)) return "The bot can't write to you yet: open it in Telegram and press Start.";
  if (status === 429) return "Telegram asks to slow down: try again in a minute.";
  return `Telegram: ${description.slice(0, 160) || `HTTP ${status}`}`;
}

/** One Bot API call. The token is only in the URL we call: errors never carry it. */
export async function telegramCall<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!BOT_TOKEN.test(token)) throw new Error("That isn't a bot token. It looks like 123456789:AAE… (from @BotFather).");
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Couldn't reach Telegram.");
  }
  const j = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!res.ok || !j.ok) throw new Error(telegramProblem(res.status, j.description));
  return j.result as T;
}

export const telegramSend = (to: TelegramTarget, text: string) => telegramCall(to.token, "sendMessage", { chat_id: to.chat, text: telegramHtml(text), parse_mode: "HTML", link_preview_options: { is_disabled: true } });
