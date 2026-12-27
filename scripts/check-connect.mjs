/**
 * The ChatGPT / Claude connection end to end, the way those apps do it: discovery → register → /connect in a real
 * browser (sign in, Allow) → tokens → tools → read-only → disconnect. Runs the built site on 127.0.0.1 with an
 * in-memory store and throwaway keys; nothing real is touched. Needs `npm run build` first.
 *   npm run check:connect            [-- --shots <folder>]   screenshots of the pages
 *   npm run check:connect -- --serve                          keep the test site running (for trying another client)
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import { CMD, redis, unknown } from "./memory-store.mjs";

const PORT = 4137;
const base = `http://127.0.0.1:${PORT}`;
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const shots = arg("--shots");

/* ---- the site ---- */
const review = { email: "reviewer@example.com", password: randomBytes(12).toString("hex") };
const site = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  env: {
    ...process.env,
    DATA_STORE: "",
    KV_REST_API_URL: `http://127.0.0.1:${redis.address().port}`,
    KV_REST_API_TOKEN: "test",
    SERVER_ENC_KEY: randomBytes(32).toString("base64"),
    COVERAGE_DEV_LOGIN: "1",
    COVERAGE_REVIEW_EMAIL: review.email,
    COVERAGE_REVIEW_PASSWORD: review.password,
    OPENAI_APPS_CHALLENGE: "challenge-123",
    NO_PROXY: "127.0.0.1,localhost",
    no_proxy: "127.0.0.1,localhost",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
site.stdout.on("data", (d) => (log += d));
site.stderr.on("data", (d) => (log += d));
let failed = 0;
const ok = (name, cond, more = "") => {
  if (!cond) failed++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : `  ${typeof more === "string" ? more : JSON.stringify(more)}`}`);
  return cond;
};
let browser;
let stuck;
const stop = async () => {
  await browser?.close();
  site.kill();
  redis.close();
  redis.closeAllConnections();
};
const form = (o) => ({ method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o) });
const json = (o, h = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(o) });

try {
  for (let i = 0; i < 100 && !(await fetch(`${base}/robots.txt`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));
  if (process.argv.includes("--serve")) {
    console.log(`${base}/api/mcp  review login: ${review.email} / ${review.password}  (Ctrl+C stops it)`);
    await new Promise((r) => process.on("SIGINT", r));
    await stop();
    process.exit(0);
  }
  /* ---- 1. what the app reads first ---- */
  const first = await fetch(`${base}/api/mcp`, json({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
  const meta = first.headers.get("www-authenticate")?.match(/resource_metadata="([^"]+)"/)?.[1];
  ok("signed out: 401 naming where to sign in", first.status === 401 && meta, first.status);
  const prm = await (await fetch(meta)).json();
  const site0 = new URL(prm.resource).origin;
  ok("resource is the connector's address", prm.resource === `${site0}/api/mcp`, prm);
  const as = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
  ok("PKCE S256, registration, client documents, issuer", as.code_challenge_methods_supported.includes("S256") && as.registration_endpoint && as.client_id_metadata_document_supported && as.issuer === prm.authorization_servers[0], as);
  ok("ChatGPT's domain check", (await (await fetch(`${base}/.well-known/openai-apps-challenge`)).text()).trim() === "challenge-123");
  const pre = await fetch(`${base}/api/mcp`, { method: "OPTIONS", headers: { Origin: "https://claude.ai", "Access-Control-Request-Method": "POST" } });
  ok("browser clients may call it", pre.ok && pre.headers.get("access-control-allow-origin"), pre.status);

  /* ---- 2. an app registers, a person approves in a browser ---- */
  const { chromium } = createRequire(import.meta.url)("playwright");
  browser = await chromium.launch({ args: ["--no-proxy-server"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  stuck = page;
  const consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  // The apps' own callback pages, so nothing leaves this machine.
  await ctx.route(/^https:\/\/(claude\.ai|chatgpt\.com)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "back in the app" }));
  const shot = async (n) => shots && (await page.screenshot({ path: path.join(shots, `${n}.png`), fullPage: true }));

  async function connect({ name, redirect, write = true, signIn, press = "Allow", resource = prm.resource }) {
    const reg = await (await fetch(as.registration_endpoint, json({ client_name: name, redirect_uris: [redirect], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }))).json();
    const verifier = randomBytes(32).toString("base64url");
    const u = new URL(as.authorization_endpoint);
    // A long state, like the real apps send: a cut-off one is what broke connecting before.
    const state = randomBytes(300).toString("base64url");
    for (const [k, v] of Object.entries({ response_type: "code", client_id: reg.client_id, redirect_uri: redirect, state, scope: "coverage:read coverage:write", resource, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" })) u.searchParams.set(k, v);
    await page.goto(u.href);
    if (signIn) await signIn(u);
    await page.getByRole("button", { name: "Allow" }).waitFor();
    if (!write) await page.getByLabel("Let it make changes").uncheck();
    await shot(`connect-${name}`);
    await page.getByRole("button", { name: press }).click();
    await page.waitForURL((x) => x.href.startsWith(redirect));
    const back = new URL(page.url()).searchParams;
    ok(`${name}: back in the app with its state and our issuer`, back.get("state") === state && back.get("iss") === as.issuer, Object.fromEntries(back));
    return { code: back.get("code"), error: back.get("error"), verifier, client_id: reg.client_id, redirect_uri: redirect };
  }
  const swap = (c, more = {}) => fetch(as.token_endpoint, form({ grant_type: "authorization_code", code: c.code, code_verifier: c.verifier, client_id: c.client_id, redirect_uri: c.redirect_uri, resource: prm.resource, ...more }));

  const claude = await connect({
    name: "Claude",
    redirect: "https://claude.ai/api/mcp/auth_callback",
    signIn: async (u) => {
      await page.getByRole("link", { name: "Sign in with Google" }).waitFor();
      await shot("connect-signed-out");
      const href = new URL(await page.getByRole("link", { name: "Sign in with Google" }).getAttribute("href"), base);
      ok("sign-in link carries the app's whole request", href.searchParams.get("returnTo") === u.pathname + u.search && u.search.length > 700, u.search.length);
      await page.getByRole("link", { name: "Use the test login" }).click();
      await page.getByLabel(/email/i).fill(review.email);
      await page.getByLabel(/password/i).fill(review.password);
      await shot("review-login");
      await page.getByRole("button", { name: /sign in/i }).click();
    },
  });
  ok("wrong verifier refused", (await swap(claude, { code_verifier: "x".repeat(43) })).status === 400);
  const again = await connect({ name: "Claude", redirect: "https://claude.ai/api/mcp/auth_callback" });
  const t = await (await swap(again)).json();
  ok("tokens", t.access_token && t.refresh_token && t.token_type.toLowerCase() === "bearer", t);
  ok("a code works once", (await swap(again)).status === 400);

  /* ---- 3. tools ---- */
  const rpc = async (token, method, params, id = 1) => {
    const r = await fetch(prm.resource, json({ jsonrpc: "2.0", id, method, params }, { Authorization: `Bearer ${token}`, Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" }));
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  };
  const tool = async (token, name, args = {}) => (await rpc(token, "tools/call", { name, arguments: args })).result;
  const init = await rpc(t.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } });
  ok("initialize", init.result?.serverInfo && init.result.protocolVersion === "2025-06-18", init);
  const list = (await rpc(t.access_token, "tools/list")).result.tools;
  ok("19 tools, each with all three hints and a title", list.length === 19 && list.every((x) => x.title && ["readOnlyHint", "destructiveHint", "openWorldHint"].every((h) => typeof x.annotations[h] === "boolean")), list.length);
  ok("sample people", (await tool(t.access_token, "account_overview")).structuredContent?.people > 20);
  const logged = await tool(t.access_token, "log_conversation", { person: "Marcus Chen", kind: "call", notes: "Talked about restructuring" });
  ok("log a call", !logged.isError, logged);
  ok("…and it's saved", (await tool(t.access_token, "get_person", { person: "Marcus Chen" })).structuredContent.conversations.some((c) => /restructuring/.test(c.notes)));
  const inv = await tool(t.access_token, "send_calendar_invite", { person: "Marcus Chen", start: `${new Date().getFullYear() + 1}-06-01T10:00` });
  ok("the sample account can't email a real invite", inv.isError || /sample|google/i.test(JSON.stringify(inv)), inv);
  const bad = await tool(t.access_token, "get_person", { person: "Nobody Here" });
  ok("a mistake answers with what to do", bad.isError && /Nobody in Coverage/.test(bad.content[0].text), bad);

  /* ---- 4. refresh, read-only, disconnect ---- */
  const r2 = await (await fetch(as.token_endpoint, form({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: again.client_id }))).json();
  ok("refresh gives new tokens", r2.access_token && r2.refresh_token !== t.refresh_token, r2);
  const ro = await connect({ name: "ChatGPT", redirect: "https://chatgpt.com/connector/oauth/abc123", write: false });
  const rot = await (await swap(ro)).json();
  ok("read-only: said so, and only read tools listed", rot.scope === "coverage:read" && (await rpc(rot.access_token, "tools/list")).result.tools.every((x) => x.annotations.readOnlyHint), rot.scope);
  const refused = await rpc(rot.access_token, "tools/call", { name: "add_note", arguments: { person: "Marcus Chen", note: "x" } });
  ok("read-only: a change is refused", refused.status === 403 || refused.result?.isError || refused.error, refused);
  const no = await connect({ name: "Cancelled", redirect: "https://chatgpt.com/connector/oauth/abc123", press: "Cancel" });
  ok("Cancel tells the app", no.error === "access_denied" && !no.code);

  const cookies = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const conns = await (await fetch(`${base}/api/oauth/connections`, { headers: { Cookie: cookies } })).json();
  ok("Settings lists the connected apps", conns.connections?.length >= 2, conns);
  await page.goto(`${site0}/settings?tab=account#ai-apps`);
  const off = page.getByRole("button", { name: /^Disconnect/ });
  await off.first().waitFor();
  await page.locator("#ai-apps").scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: path.join(shots, "settings-apps.png") });
  for (let n = conns.connections.length; n > 0; n--) {
    await page.locator("#ai-apps").getByRole("button", { name: /^Disconnect/ }).first().click();
    await page.waitForFunction((k) => document.querySelectorAll("#ai-apps button").length < k, n);
  }
  ok("disconnected apps stop at once", (await rpc(r2.access_token, "tools/list")).status === 401 && (await rpc(rot.access_token, "tools/list")).status === 401);

  /* ---- 5. the public pages, wide and on a phone ---- */
  consoleErrors.length = 0;
  for (const [w, h] of [[1400, 900], [390, 844]]) {
    const c2 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, deviceScaleFactor: shots ? 2 : 1 });
    c2.setDefaultTimeout(8000);
    const p = await c2.newPage();
    stuck = p;
    const errs = [];
    p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(String(e)));
    for (const url of ["/", "/connectors", "/extension", "/extension/privacy", "/extension/support", "/privacy", "/connect", "/review-login"]) {
      await p.goto(base + url, { waitUntil: "load" });
      await p.locator("h1").first().waitFor();
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`${url} at ${w}: fits, one h1`, wide <= 0 && (await p.locator("h1").count()) === 1, { wide, h1: await p.locator("h1").count() });
      if (shots) await p.screenshot({ path: path.join(shots, `${w}${url.replace(/\//g, "_")}.png`), fullPage: url !== "/" });
    }
    ok(`no console errors at ${w}`, !errs.length, errs.slice(0, 3));
    await p.goto(`${base}/?demo=1`);
    await p.getByRole("link", { name: "Pipeline" }).or(p.getByRole("button", { name: /menu/i })).first().waitFor();
    ok(`?demo=1 opens the dashboard at ${w}`, true);
    if (shots) await p.screenshot({ path: path.join(shots, `${w}_demo.png`) });
    await c2.close();
  }
  if (unknown.size) console.log(`(test store: no ${[...unknown].join(", ")})`);
} catch (e) {
  failed++;
  console.error(e);
  if (stuck) console.error(stuck.url().slice(0, 200), (await stuck.locator("body").innerText().catch(() => "")).slice(0, 600));
  console.error(log.slice(-3000));
}
await stop();
console.log(failed ? `${failed} failed` : "The connection works end to end.");
process.exit(failed ? 1 : 0);
