import "server-only";
import { HttpError } from "./http";
import { unseal, type Account } from "./accounts";
import { telegramSend } from "../telegram";

/** One message from the account's own bot to its owner. Throws unless Telegram took it; the error never has the token. */
export async function sendTelegram(a: Account, text: string) {
  if (!a.telegram) throw new HttpError(400, "Telegram isn't set up.");
  await telegramSend({ token: unseal(a.telegram.token), chat: unseal(a.telegram.chat) }, text);
}
