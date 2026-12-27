/** Loaded into the test site (check-replyalert-live.mjs): every call to Gmail, Twilio, Pushover, Jev and the AI model goes to the test instead. Anything else outside this computer is refused. */
const real = globalThis.fetch;
globalThis.fetch = Object.assign(async (input, init = {}) => {
  const u = new URL(String(input?.url ?? input));
  if (u.hostname === "127.0.0.1" || u.hostname === "localhost") return real(input, init);
  const body = init.body === undefined || init.body === null ? undefined : String(init.body);
  return real(`${process.env.FAKES_URL}${u.pathname}${u.search}`, { method: init.method ?? "GET", headers: { "x-real-host": u.hostname, authorization: new Headers(init.headers).get("authorization") ?? "" }, body, signal: init.signal });
}, real);
