import "server-only";

/**
 * Pushover (https://pushover.net): an "emergency" push repeats every minute until you open it, and on iPhone can sound
 * through silent mode and Focus once Critical Alerts are on in the app. Your own user key + application token.
 */
export interface PushoverKeys {
  user: string;
  token: string;
}
export const PUSHOVER_KEY = /^[A-Za-z0-9]{30}$/;

async function call(path: string, form: Record<string, string>, secrets: string[]) {
  const res = await fetch(`https://api.pushover.net/1/${path}`, { method: "POST", body: new URLSearchParams(form), signal: AbortSignal.timeout(10_000) });
  const j = (await res.json().catch(() => ({}))) as { status?: number; receipt?: string; errors?: string[] };
  if (!res.ok || j.status !== 1) {
    const why = secrets.reduce((s, x) => s.split(x).join("(hidden)"), (j.errors ?? [`HTTP ${res.status}`]).join("; "));
    throw new Error(`Pushover: ${why.slice(0, 160)}`);
  }
  return j;
}

/** Returns the receipt of an emergency push (cancelled once you've handled the email). */
export async function sendPushover(k: PushoverKeys, m: { title: string; body: string; url: string; emergency: boolean }) {
  const j = await call(
    "messages.json",
    {
      token: k.token,
      user: k.user,
      title: m.title.slice(0, 250),
      message: m.body.slice(0, 1000),
      url: m.url,
      url_title: "Open the reply",
      ...(m.emergency ? { priority: "2", retry: "60", expire: "1200" } : { priority: "0" }),
    },
    [k.token, k.user],
  );
  return j.receipt;
}
export const cancelPushover = (k: PushoverKeys, receipt: string) => call(`receipts/${encodeURIComponent(receipt)}/cancel.json`, { token: k.token }, [k.token]).catch(() => undefined);
