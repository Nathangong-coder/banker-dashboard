/** CallMeBot's reply as plain words: no HTML, digit runs (your number) masked. The whole reply, not cut. */
const plainWords = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\+?\d[\d\s-]{6,}\d/g, "your number").replace(/\s+/g, " ").trim();

/** CallMeBot confirms with "Message queued…" / "Message sent…"; anything else (expired key, paused number, limit) is a failure. */
const OK = /\bmessage (?:is )?(?:queued|sent)\b/i;

/**
 * Reads CallMeBot's reply. It echoes the whole text first ("Message to: … Text to send: <your 1,400 chars>") and says
 * "Message queued" AFTER it, so the check reads the whole reply (owner, 2026-12-17: checking only the first 160 chars
 * failed every real send, and the retry sent the first message again each hour). `words` = what to show: the status
 * sentence on success, else the end of the reply (where CallMeBot puts its error), never the echoed text.
 */
export function callMeBotReply(body: string): { ok: boolean; words: string } {
  const all = plainWords(body);
  const m = OK.exec(all);
  if (m) return { ok: true, words: all.slice(m.index).slice(0, 160) };
  const echo = all.search(/\btext to send:/i);
  const tail = echo >= 0 ? all.slice(-200) : all.slice(0, 200);
  return { ok: false, words: tail.trim() };
}
