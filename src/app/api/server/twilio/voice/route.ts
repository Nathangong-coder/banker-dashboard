import { appUrl, loadAccount, unseal } from "@/lib/server/accounts";
import { getItem, hushPush, loadConf, putItem, ringYou, sendItem } from "@/lib/server/replyAlert";
import { escapeXml, validSignature } from "@/lib/server/twilio";
import { callScript, type CallStep } from "@/lib/replyAlert";

export const maxDuration = 60;

const PATH = "/api/server/twilio/voice";
const VOICE = "Polly.Joanna";

/**
 * The phone call of a reply alert. Twilio asks what to say (?a=<account>&i=<email>), sends the key you pressed
 * (&k=<where in the call>), and says how the call ended (&s=1: no answer → one more try). Signed by Twilio with your own
 * auth token over the full address, and only ever about a call to your own phone.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const params = new URLSearchParams(await req.text());
  const a = await loadAccount(q.get("a") ?? "").catch(() => null);
  if (!a?.twilio) return new Response("Not found", { status: 404 });
  const signed = validSignature(unseal(a.twilio.token), `${appUrl(req)}${PATH}${url.search}`, params, req.headers.get("x-twilio-signature") ?? "");
  if (!signed || params.get("AccountSid") !== unseal(a.twilio.sid) || params.get("To") !== a.twilio.myPhone) return new Response("Bad signature", { status: 403 });
  const i = await getItem(a.id, q.get("i") ?? "");
  const app = appUrl(req);

  if (q.get("s")) {
    if (i?.state === "waiting" && /^(?:no-answer|busy)$/.test(params.get("CallStatus") ?? "") && (i.callTries ?? 1) < 2) {
      await putItem(a.id, { ...i, callTries: 2 });
      await ringYou(a, i, app).catch((e: Error) => console.warn(`[reply-alert] second call: ${e.message.slice(0, 160)}`));
    }
    return new Response(null, { status: 204 });
  }

  const say = (step: CallStep, where: "menu" | "heard" = "menu") => {
    if (!i) return xml([`This email isn't in Coverage any more. Goodbye.`]);
    const s = callScript(step, i);
    return xml(s.say, s.keys ? `${PATH}?a=${encodeURIComponent(a.id)}&i=${encodeURIComponent(i.id)}&k=${where}` : undefined);
  };
  if (!i || i.state !== "waiting") return say("gone");
  const key = params.get("Digits");
  const where = q.get("k");
  if (!where || !key) return say("answer");
  await hushPush(a, i);
  if (key === "1") return say("hear", "heard");
  if (key === "3") {
    // "Leave it" also means it doesn't go out by itself.
    if (i.autoAt) await putItem(a.id, { ...i, autoAt: undefined });
    return say("left");
  }
  if (key === "2" && where === "heard" && i.oneTap) {
    try {
      const conf = await loadConf(a.id);
      await sendItem(a, conf!.uid, i, "call");
      return say("sent");
    } catch (e) {
      console.warn(`[reply-alert] by phone: ${(e as Error).message.slice(0, 160)}`);
      return say("failed");
    }
  }
  return say("again", where === "heard" ? "heard" : "menu");
}

/** Lines to read, and where the next key goes. No key in time = goodbye. */
function xml(lines: string[], next?: string) {
  const say = lines.map((l) => `<Say voice="${VOICE}">${escapeXml(l)}</Say><Pause length="1"/>`).join("");
  const body = next ? `<Gather numDigits="1" timeout="8" action="${escapeXml(next)}" method="POST">${say}</Gather><Say voice="${VOICE}">It's waiting in Coverage. Goodbye.</Say>` : say;
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, { headers: { "Content-Type": "text/xml; charset=utf-8" } });
}
