/**
 * Reply alerts end to end, without touching anything real: the built site on 127.0.0.1 with stand-ins for Gmail,
 * Google Calendar, Twilio, Pushover, Jev, an AI model and QStash. A banker's email "arrives" → you're rung → you press 1
 * and 2 on the call, or Send on the page, or let the timer do it → what went to Gmail is checked word for word.
 * Needs `npm run build` first. About 20 seconds.
 *   npm run check:replyalert:live            [-- --shots <folder>]   screenshots of the pages (1400 and 390 px)
 *
 * To test with your own phone and Gmail, use the page itself: Replies → Reply alerts → Run the test.
 */
import { spawn } from "node:child_process";
import { createCipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { CMD, redis, unknown } from "./memory-store.mjs";

const PORT = 4141;
const base = `http://127.0.0.1:${PORT}`;
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const ME = "alex.kim@example.edu";
const TOKEN = randomBytes(16).toString("hex");
const SID = `AC${randomBytes(16).toString("hex")}`;
const SHARED = "+12135550100";
const SHARED_SID = `AC${randomBytes(16).toString("hex")}`;
const SHARED_TOKEN = randomBytes(16).toString("hex");
const QKEY = "sig_test";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- the stand-ins ---- */
const box = []; // Gmail: {id, threadId, labels, headers, text, at}
let hist = 1000;
const out = { calls: [], sms: [], push: [], cancelled: [], jobs: [], ai: [], jev: 0 };
const mode = { jev: "ok", twilio: "ok", busy: [], ai: "ok", confused: false };
const enc = (s) => Buffer.from(s).toString("base64url");
const raw = (m, full) => ({
  id: m.id,
  threadId: m.threadId,
  labelIds: m.labels,
  internalDate: String(m.at),
  payload: { mimeType: "text/plain", headers: Object.entries(m.headers).map(([name, value]) => ({ name, value })), ...(full ? { body: { data: enc(m.text) } } : {}) },
});
function mail(o) {
  const id = randomBytes(8).toString("hex");
  const m = { id, threadId: o.threadId ?? id, labels: o.labels ?? ["INBOX"], headers: { "Message-ID": `<${id}@mail.example.com>`, ...o.headers }, text: o.text, at: o.at ?? Date.now(), hist: ++hist };
  box.push(m);
  return m;
}
const received = (rawB64) => {
  const s = Buffer.from(rawB64, "base64url").toString();
  const get = (n) => s.match(new RegExp(`^${n}: (.*)$`, "mi"))?.[1]?.trim();
  const part = s.match(/Content-Type: text\/plain[\s\S]*?\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i)?.[1] ?? s;
  const text = /^[A-Za-z0-9+/=\r\n]+$/.test(part.trim()) ? Buffer.from(part.replace(/\s/g, ""), "base64").toString() : part;
  return { to: get("To"), bcc: get("Bcc"), subject: get("Subject")?.replace(/=\?UTF-8\?B\?([^?]+)\?=\s*/gi, (_, b) => Buffer.from(b, "base64").toString()), inReplyTo: get("In-Reply-To"), text };
};
const HELLO = "Hope your week is going well! I'm an Economics student at State University.\n\nI was wondering if you have some availability this week or next week for a brief call. I've also attached my resume for more on my background.";
const SMART = "Of course! I worked on a software sell-side during my internship, and I liked how much came down to the product.\n\nI'd love to hear what drew you to it.";
const fakes = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const host = req.headers["x-real-host"] ?? "";
  const u = new URL(req.url, "http://x");
  const J = (o, status = 200) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
  if (host === "oauth2.googleapis.com") return J({ access_token: "fake", expires_in: 3600, scope: "" });
  if (host === "www.googleapis.com" && u.pathname.endsWith("/freeBusy")) return J({ calendars: { primary: { busy: mode.busy } } });
  if (host === "gmail.googleapis.com") {
    const p = u.pathname.replace("/gmail/v1/users/me", "");
    if (p === "/profile") return J({ emailAddress: ME, historyId: String(hist) });
    if (p === "/watch") return J({ historyId: String(hist), expiration: String(Date.now() + 7 * 864e5) });
    if (p === "/history") {
      const from = Number(u.searchParams.get("startHistoryId"));
      return J({ historyId: String(hist), history: box.filter((m) => m.hist > from).map((m) => ({ id: String(m.hist), messagesAdded: [{ message: { id: m.id, threadId: m.threadId, labelIds: m.labels } }] })) });
    }
    if (p === "/messages/send") {
      const b = JSON.parse(body);
      const r = received(b.raw);
      const self = r.to === ME;
      const m = mail({ threadId: b.threadId, labels: self ? ["SENT", "INBOX"] : ["SENT"], headers: { From: ME, To: r.to, ...(r.bcc ? { Bcc: r.bcc } : {}), Subject: r.subject, ...(r.inReplyTo ? { "In-Reply-To": r.inReplyTo } : {}) }, text: r.text });
      return J({ id: m.id, threadId: m.threadId });
    }
    if (p === "/drafts") {
      const b = JSON.parse(body).message;
      const r = received(b.raw);
      const m = mail({ threadId: b.threadId, labels: ["DRAFT"], headers: { To: r.to, ...(r.bcc ? { Bcc: r.bcc } : {}), Subject: r.subject }, text: r.text });
      return J({ id: `r-${m.id}`, message: { id: m.id, threadId: m.threadId } });
    }
    if (p === "/messages") {
      const from = u.searchParams.get("q")?.match(/from:\{([^}]+)\}/)?.[1].split(" ") ?? [];
      return J({ messages: box.filter((m) => m.labels.includes("INBOX") && from.some((f) => m.headers.From?.includes(f))).reverse().slice(0, 1).map((m) => ({ id: m.id })) });
    }
    let k = p.match(/^\/messages\/(\w+)$/);
    if (k) {
      const m = box.find((x) => x.id === k[1]);
      return m ? J(raw(m, u.searchParams.get("format") === "full")) : J({ error: "gone" }, 404);
    }
    k = p.match(/^\/threads\/(\w+)$/);
    if (k) return J({ id: k[1], messages: box.filter((x) => x.threadId === k[1]).map((m) => raw(m, u.searchParams.get("format") === "full")) });
  }
  if (host === "api.twilio.com") {
    if (mode.twilio !== "ok") return J({ code: 21215, message: "Calls to this number aren't allowed" }, 400);
    const f = Object.fromEntries(new URLSearchParams(body));
    (u.pathname.endsWith("/Calls.json") ? out.calls : out.sms).push(f);
    return J({ sid: "CA1" }, 201);
  }
  if (host === "api.pushover.net") {
    const f = Object.fromEntries(new URLSearchParams(body));
    if (u.pathname.includes("/receipts/")) return out.cancelled.push(u.pathname.split("/")[3]), J({ status: 1 });
    out.push.push(f);
    return J({ status: 1, receipt: f.priority === "2" ? `rcpt${out.push.length}` : undefined });
  }
  if (host === "api.typesafe.ai") {
    out.jev++;
    if (mode.jev === "down") return J({ detail: "busy" }, 503);
    const text = JSON.parse(body).state.split("NEWEST EMAIL:")[1];
    let choice = /few times|works|free|available|resched|can you do/i.test(text) ? "availability" : "other";
    if (mode.confused) choice = choice === "other" ? "availability" : "other";
    return J({ answers: { about: { type: "choice", choice, confidence: 0.96, probabilities: {} } } });
  }
  if (host === "api.deepseek.com") {
    const b = JSON.parse(body);
    const all = JSON.stringify(b.messages);
    out.ai.push(all);
    if (mode.ai === "down") return J({ error: { message: "overloaded" } }, 503);
    const reading = all.includes("say what it needs");
    const about = /few times|works|free next/i.test(all.split("NEWEST EMAIL")[1] ?? "") ? "availability" : "other";
    return J({ id: "1", object: "chat.completion", created: 1, model: b.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: reading ? JSON.stringify({ about, reason: "test", proposed: [] }) : mode.ai === "invents" ? `${SMART} I also interned at Goldman Sachs.` : all.includes("WRITE TO:") ? HELLO : SMART } }], usage: { prompt_tokens: 900, completion_tokens: 60, total_tokens: 960 } });
  }
  if (u.pathname.startsWith("/v2/publish/")) {
    out.jobs.push({ url: decodeURIComponent(u.pathname.slice(12)), body, notBefore: Number(req.headers["upstash-not-before"]) * 1000 });
    return J({ messageId: "m1" });
  }
  J({ error: `unexpected ${host}${u.pathname}` }, 500);
});
await new Promise((r) => fakes.listen(0, "127.0.0.1", r));
const FAKES = `http://127.0.0.1:${fakes.address().port}`;

/* ---- the site ---- */
const key = randomBytes(32);
const seal = (p) => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const b = Buffer.concat([c.update(p, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), b].map((x) => x.toString("base64")).join(".");
};
const PUSH_SECRET = randomBytes(12).toString("hex");
const site = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "production",
    NODE_OPTIONS: `--import ${fileURLToPath(new URL("./replyalert-fakes.mjs", import.meta.url))}`,
    FAKES_URL: FAKES,
    DATA_STORE: "",
    KV_REST_API_URL: `http://127.0.0.1:${redis.address().port}`,
    KV_REST_API_TOKEN: "test",
    SERVER_ENC_KEY: key.toString("base64"),
    GOOGLE_CLIENT_ID: "x",
    GOOGLE_CLIENT_SECRET: "fake",
    COVERAGE_DEV_LOGIN: "1",
    GMAIL_PUSH_TOPIC: "projects/test/topics/test",
    GMAIL_PUSH_SECRET: PUSH_SECRET,
    COVERAGE_TWILIO_SID: SHARED_SID,
    COVERAGE_TWILIO_TOKEN: SHARED_TOKEN,
    COVERAGE_TWILIO_NUMBER: SHARED,
    QSTASH_TOKEN: "test",
    QSTASH_URL: FAKES,
    QSTASH_CURRENT_SIGNING_KEY: QKEY,
    QSTASH_NEXT_SIGNING_KEY: QKEY,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
site.stdout.on("data", (d) => (log += d));
site.stderr.on("data", (d) => (log += d));
let bad = 0;
const ok = (n, c, got = "") => {
  if (!c) bad++;
  console.log(c ? "ok  " : "FAIL", n, c ? "" : JSON.stringify(got)?.slice(0, 900));
};
let cookie = "";
const api = async (p, o, headers = {}) => {
  const r = await fetch(base + p, { method: o === undefined ? "GET" : "POST", headers: { "content-type": "application/json", cookie, ...headers }, body: o === undefined ? undefined : JSON.stringify(o) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
/** Gmail tells Coverage the mailbox changed. */
const knock = () => fetch(`${base}/api/gmail/push?k=${PUSH_SECRET}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: { data: Buffer.from(JSON.stringify({ emailAddress: ME, historyId: hist })).toString("base64") } }) });
const banker = (text, o = {}) => mail({ headers: { From: o.from ?? "Rosa Delgado <rosa.delgado@pjtpartners.com>", To: ME, Subject: o.subject ?? "Re: Fellow Student Seeking to Connect", ...(o.headers ?? {}) }, text, threadId: o.threadId, at: o.at });
const items = async () => (await api("/api/reply-alerts")).j.items;
const newest = async () => (await items())[0];
/** Twilio calls the address it was given, signed with the auth token. */
const twilio = async (url, params, token = TOKEN) => {
  const all = { AccountSid: SID, To: "+14255550123", From: "+13105550123", ...params };
  const sig = createHmac("sha1", token).update(url + Object.keys(all).sort().map((k) => k + all[k]).join("")).digest("base64");
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sig }, body: new URLSearchParams(all) });
  return { s: r.status, x: await r.text() };
};
const next = (x) => new URL(x.match(/action="([^"]+)"/)[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)), out.calls.at(-1).Url).href;
const qstash = async (job) => {
  const now = Math.floor(Date.now() / 1000);
  const j = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${j({ alg: "HS256", typ: "JWT" })}.${j({ iss: "Upstash", sub: job.url, exp: now + 300, nbf: now - 5, iat: now, jti: "x", body: createHash("sha256").update(job.body).digest("base64url") })}`;
  const r = await fetch(job.url, { method: "POST", headers: { "upstash-signature": `${head}.${createHmac("sha256", QKEY).update(head).digest("base64url")}` }, body: job.body });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const sent = () => box.filter((m) => m.labels.includes("SENT"));
const CFG = { on: true, call: true, sms: false, pushover: true, texts: true, quiet: null, autoAfter: 0 };
const cfg = (patch = {}, more = {}) => api("/api/reply-alerts", { config: { ...CFG, ...patch }, ...more });

try {
  for (let i = 0; i < 75 && !(await fetch(`${base}/robots.txt`).then((r) => r.ok, () => false)); i++) await wait(200);
  {
    const r = await fetch(`${base}/api/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: ME }) });
    cookie = r.headers.get("set-cookie")?.split(";")[0] ?? "";
  }
  const key1 = { id: "k1", value: "sk-test", label: "", ok: true };
  const docs = {
    "s:settings": {
      profile: { name: "Alex Kim", school: "State University", year: "Class of 2029", major: "Economics", email: ME, phone: "555-010-0199", linkedin: "", pitch: "I worked on a software sell-side during a summer internship." },
      scheduling: { availability: undefined },
      vault: { apollo: [], hunter: [], serper: [], brave: [], jev: [key1], ai: [{ ...key1, provider: "deepseek" }] },
      ai: { provider: "deepseek", model: "deepseek-chat" },
      onboarding: { doneAt: new Date().toISOString() },
    },
    "s:templates": [],
    "aj:j1": { id: "j1", company: "PJT Partners", role: "2028 Summer Analyst", url: "", status: "submitted", createdAt: "2026-12-01T00:00:00Z", submittedAt: "2026-12-03T20:00:00Z" },
    "c:a": { id: "a", name: "Rosa Delgado", firstName: "Rosa", lastName: "Delgado", bank: "PJT Partners", region: "NY", location: "New York", email: "rosa.delgado@pjtpartners.com", status: "replied", history: [], followUps: 0 },
  };
  await api("/api/sync/push", { changed: Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.stringify(v)])), removed: [] });
  ok("without Google: says so", (await cfg()).s === 409);
  const ukey = `user:dev:${ME}`;
  CMD.SET(ukey, JSON.stringify({ ...JSON.parse(CMD.GET(ukey)), accountId: "acc1" }));
  const acct = (more = {}) =>
    CMD.SET("acct:acc1", JSON.stringify({ id: "acc1", tokenHash: "x", createdAt: new Date().toISOString(), tz: "America/Los_Angeles", digests: {}, track: [{ contactId: "a", name: "Rosa Delgado", emails: ["rosa.delgado@pjtpartners.com"] }], people: [{ contactId: "a", name: "Rosa Delgado", bank: "PJT Partners", emails: [] }], google: { refresh: seal("r"), email: ME, connectedAt: "", read: true, calendar: true }, twilio: { sid: seal(SID), token: seal(TOKEN), number: "+13105550123", myPhone: "+14255550123" }, ...more }));
  acct();

  /* setup */
  banker("An old one from before", { at: Date.now() - 60_000 });
  let r = await cfg({}, { pushover: { user: "u".repeat(30), token: "t".repeat(30) } });
  ok("turned on; Gmail is watched; keys not sent back", r.s === 200 && r.j.instant.watching && r.j.pushover === true && r.j.jev && r.j.ai === "deepseek-chat" && !JSON.stringify(r.j).includes("uuuu"), r);
  ok("signed out: refused", (await fetch(`${base}/api/reply-alerts`)).status === 401);
  await knock();
  ok("emails from before you turned it on don't ring", !out.calls.length && !(await items()).length, out.calls);
  ok("a knock without the secret is refused", (await fetch(`${base}/api/gmail/push?k=wrong`, { method: "POST", body: "{}" })).status === 403);

  /* about your availability → one keypress */
  const t0 = Date.now();
  const ask = banker("Hi Alex,\n\nHappy to chat. Could you send over a few times next week?\n\nBest,\nRosa");
  await knock();
  let i = await newest();
  ok(`rung ${((Date.now() - t0) / 1000).toFixed(1)} s after the email`, out.calls.length === 1 && out.push.length === 1, out);
  ok("a loud push that repeats, with a link, without the email's text", out.push[0]?.priority === "2" && out.push[0].url.endsWith(`/reply?i=${i.id}`) && /Rosa Delgado at PJT Partners/.test(out.push[0].title) && !/Happy to chat/.test(JSON.stringify(out.push[0])), out.push[0]);
  ok("about availability, sure, ready", i.about === "availability" && i.sure && i.oneTap && i.draft.writtenBy === "template", i);
  ok("real times in their zone, your signature", /ET\b/.test(i.draft.body) && /Alex Kim\nState University Class of 2029/.test(i.draft.body.replace(/\*/g, "")), i.draft.body);
  ok("nothing was sent or drafted by itself", !sent().length && !box.some((m) => m.labels.includes("DRAFT")));
  await knock();
  ok("the same email never rings twice", out.calls.length === 1 && (await items()).length === 1);
  if (process.argv.includes("-v")) console.log(i.draft.body);

  const url = out.calls[0].Url;
  ok("a call nobody signed is refused", (await twilio(url, {}, "0".repeat(32))).s === 403);
  let c = await twilio(url, { CallStatus: "in-progress" });
  ok("the call says who, not what", /Rosa Delgado at PJT Partners just emailed you/.test(c.x) && !/Happy to chat/.test(c.x), c);
  let k = await twilio(next(c.x), { Digits: "2" });
  ok("2 before hearing it sends nothing", !sent().length && /<Gather/.test(k.x), k);
  c = await twilio(next(c.x), { Digits: "1" });
  ok("1 reads their email and your reply", /Happy to chat/.test(c.x) && /Your reply says/.test(c.x) && /Eastern|AM to|PM to/.test(c.x), c);
  k = await twilio(next(c.x), { Digits: "2" });
  const went = sent()[0];
  ok("2 sends it, in their thread, to them only", /Sent\./.test(k.x) && sent().length === 1 && went.threadId === ask.threadId && went.headers.To === "rosa.delgado@pjtpartners.com" && went.headers["In-Reply-To"] === ask.headers["Message-ID"] && went.headers.Subject.startsWith("Re: "), [k, went]);
  ok("word for word what was read out", went && went.text.replace(/\u200c/g, "").includes(i.draft.body.split("\n\n")[2].split("\n")[0]), went?.text);
  ok("the repeating push is stopped", out.cancelled.length >= 1, out.cancelled);
  k = await twilio(next(c.x), { Digits: "2" });
  ok("pressing 2 again sends nothing more", sent().length === 1 && /already taken care of/.test(k.x), k);
  ok("page says sent from the call", (await newest()).state === "sent" && (await newest()).doneBy === "call");

  /* not about your availability → flagged, a suggestion, never in one press */
  out.ai.length = 0;
  banker("Hi Alex,\n\nBefore we find time, can you tell me why you're interested in tech banking?\n\nRosa");
  await knock();
  i = await newest();
  ok("a question: flagged as not about availability", i.about === "other" && i.sure && !i.oneTap && i.why.startsWith("Not about when you're free"), i);
  ok("a suggested reply by the model, with your sign-off", i.draft?.kind === "suggested" && i.draft.writtenBy === "ai" && i.draft.body.startsWith("Hi Rosa,\n\nOf course!") && /Alex\n\nAlex Kim/.test(i.draft.body) && i.draft.model?.includes("deepseek"), i.draft);
  ok("no times offered", !/\d\s?(?:AM|PM)/.test(i.draft.body));
  c = await twilio(out.calls.at(-1).Url, {});
  c = await twilio(next(c.x), { Digits: "1" });
  ok("the call can't send it", /isn&#39;t about your availability/.test(c.x) && !/<Gather/.test(c.x), c);
  k = await twilio(`${out.calls.at(-1).Url}&k=heard`, { Digits: "2" });
  ok("not even with a forced key", sent().length === 1, k);
  r = await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: i.draft.subject, body: i.draft.body.replace("Of course!", "Sure thing!"), resume: false });
  ok("you edit it and press Send: your version goes out", r.s === 200 && sent().length === 2 && sent()[1].text.includes("Sure thing!"), r);

  /* have you applied? → what your Applications list says */
  out.ai.length = 0;
  banker("Hi Alex,\n\nHave you applied yet?\n\nRosa");
  await knock();
  ok("the model is told you applied, and when", out.ai.some((x) => /APPLICATION: already applied to the 2028 Summer Analyst program on December 3/.test(x)), out.ai.map((x) => x.match(/APPLICATION: [^"]{0,80}/g)));

  /* an introduction → To the colleague, whoever introduced you in Bcc */
  banker("Hi Alex,\n\nHappy to help. Jordan is copied here and would be a great person to talk to!\n\nRosa", { headers: { Cc: "Jordan Lee <jordan.lee@pjtpartners.com>, Alex Kim <alex.kim@g.example.edu>" } });
  await knock();
  i = await newest();
  ok("an introduction: written to Jordan, thanks Rosa, says bcc", i.draft?.kind === "intro" && i.draft.intro.length === 1 && i.draft.body.startsWith("Thank you, Rosa, for connecting me with Jordan; I truly appreciate all your help! I'm moving you to bcc") && /\n\nHi Jordan,\n\nHope your week is going well!/.test(i.draft.body) && /Best,\nAlex\n\nAlex Kim/.test(i.draft.body) && !i.oneTap, i.draft);
  const nIntro = sent().length;
  r = await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: i.draft.subject, body: i.draft.body.replace("I've also attached my resume for more on my background.", ""), resume: false, intro: true });
  ok("Send: To Jordan, Bcc Rosa, same thread", r.s === 200 && sent().length === nIntro + 1 && sent().at(-1).headers.To === "jordan.lee@pjtpartners.com" && sent().at(-1).headers.Bcc === "rosa.delgado@pjtpartners.com" && sent().at(-1).threadId === i.threadId, [r, sent().at(-1)?.headers]);
  banker("Hi Alex,\n\nLooping in Jordan. Send Jordan a few times that work next week.\n\nRosa", { headers: { Cc: "Jordan Lee <jordan.lee@pjtpartners.com>" } });
  await knock();
  i = await newest();
  ok("an introduction that asks for times: real ones, to Jordan", i.draft?.kind === "intro" && i.draft.writtenBy === "template" && /AM ET|PM ET/.test(i.draft.body), i.draft);
  r = await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: i.draft.subject, body: "Hi Rosa,\n\nThank you!", resume: false });
  ok("or only to Rosa, no bcc", r.s === 200 && sent().at(-1).headers.To === "rosa.delgado@pjtpartners.com" && !sent().at(-1).headers.Bcc, sent().at(-1)?.headers);
  banker("Hi Alex,\n\nHappy to stay in touch.\n\nRosa");
  await knock();
  i = await newest();
  r = await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: "Re: hi", body: "Hi,\n\nHello.", resume: false, intro: true });
  ok("nobody else on the email: can't be sent to anyone else", r.s === 400, r);

  /* judges disagree, services down */
  mode.confused = true;
  banker("Hi Alex,\n\nCould you send a few times for next week?\n\nRosa");
  await knock();
  i = await newest();
  ok("Jev disagrees: the model breaks the tie", i.by.join() === "rules,jev,ai" && i.about === "availability" && i.sure, i);
  mode.confused = false;
  const callsDown = out.calls.length;
  mode.jev = mode.ai = "down";
  banker("Hi Alex,\n\nCould you send a few times for next week?\n\nRosa");
  await knock();
  i = await newest();
  ok("Jev and the model both down: you're still rung, but it needs a look", !i.sure && !i.oneTap && i.draft && out.calls.length === callsDown + 1, i);
  mode.jev = "ok";
  mode.ai = "invents";
  banker("Hi Alex,\n\nWhy banking?\n\nRosa");
  await knock();
  i = await newest();
  ok("a fact the model made up is pointed out", i.draft.notes.some((n) => /Goldman Sachs/.test(n)), i.draft);
  mode.ai = "ok";
  mode.twilio = "down";
  banker("Hi Alex,\n\nCould you send a few times?\n\nRosa");
  await knock();
  i = await newest();
  ok("the call fails: the push still goes, and the page says why", i.alerts.some((a) => a.channel === "call" && !a.ok && /21215/.test(a.note)) && i.alerts.some((a) => a.channel === "pushover" && a.ok), i.alerts);
  mode.twilio = "ok";

  /* who counts */
  const n0 = (await items()).length;
  const calls0 = out.calls.length;
  banker("50% off", { from: "Shop <deals@shop.example.com>" });
  banker("Your weekly note", { headers: { "List-Unsubscribe": "<mailto:x@example.com>" } });
  banker("I'm out of office until Monday.", { headers: { "Auto-Submitted": "auto-replied" }, subject: "Automatic reply: hi" });
  banker("A very old one", { at: Date.now() - 6 * 3600_000 });
  await knock();
  ok("shops, newsletters, out-of-office and old email don't ring", (await items()).length === n0 && out.calls.length === calls0, (await items())[0]);
  banker("Hi Alex, my colleague passed me your note. Are you free next Tuesday at 2pm ET?\n\nMorgan", { from: "Morgan Vale <morgan.vale@gs.com>" });
  await knock();
  i = await newest();
  ok("a banker who isn't in the tracker rings too, and is never one press", /Morgan Vale/.test(i.from.name) && out.calls.length === calls0 + 1 && !i.oneTap && i.draft.notes.some((x) => /isn't in your tracker/.test(x)), i);
  banker("Thanks!", {});
  await knock();
  i = await newest();
  ok("only thanks: a quiet push, no call, no reply", i.noReply === "thanks" && !i.draft && out.calls.length === calls0 + 1 && out.push.at(-1).priority === "0", i);

  /* no answer → a second ring, not a third */
  banker("Hi Alex,\n\nCould you send a few times?\n\nRosa");
  await knock();
  i = await newest();
  const n1 = out.calls.length;
  const cb = out.calls.at(-1).StatusCallback;
  await twilio(cb, { CallStatus: "no-answer" });
  await twilio(cb, { CallStatus: "no-answer" });
  ok("missed call: rings once more, then stops", out.calls.length === n1 + 1, out.calls.length - n1);

  /* you answered in Gmail / they wrote again */
  mail({ threadId: i.threadId, labels: ["SENT"], headers: { From: ME, To: "rosa.delgado@pjtpartners.com", Subject: "Re: hi" }, text: "Done by hand" });
  let before = sent().length;
  r = await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: "Re: hi", body: "Hi Rosa,\n\nHello.", resume: false });
  ok("you already answered in Gmail: nothing goes out", r.s === 409 && /already answered/.test(r.j.error) && sent().length === before && (await api("/api/reply-alerts/item", { id: i.id, do: "open" })).j.item.state === "answered", r);
  const a1 = banker("Hi Alex,\n\nCould you send a few times?\n\nRosa");
  await knock();
  i = await newest();
  banker("Actually, never mind this week.", { threadId: a1.threadId });
  r = await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: "Re: hi", body: i.draft.body, resume: false });
  ok("they wrote again: nothing goes out until you've read it", r.s === 409 && /written again/.test(r.j.error) && sent().length === before, r);

  /* two presses at once */
  banker("Hi Alex,\n\nCould you send a few times?\n\nRosa");
  await knock();
  i = await newest();
  const two = await Promise.all([1, 2].map(() => api("/api/reply-alerts/item", { id: i.id, do: "send", subject: i.draft.subject, body: i.draft.body, resume: false })));
  ok("Send pressed twice: one email", sent().length === before + 1 && two.filter((x) => x.s === 200).length === 1, two);

  /* by itself, only when you turned it on */
  before = sent().length;
  ok("no timer was ever set", !out.jobs.length);
  await cfg({ autoAfter: 5 });
  banker("Hi Alex,\n\nCould you send a few times next week?\n\nRosa");
  await knock();
  i = await newest();
  ok("a timer 5 minutes out", out.jobs.length === 1 && Math.abs(out.jobs[0].notBefore - Date.now() - 300_000) < 15_000 && i.autoAt, [out.jobs, i.autoAt]);
  ok("a made-up job is refused", (await api("/api/server/run-reply", { acct: "acc1", item: i.id, at: i.autoAt })).s === 401);
  await api("/api/reply-alerts/item", { id: i.id, do: "stop" });
  await qstash(out.jobs[0]);
  ok("stopped: it doesn't go out", sent().length === before);
  banker("Hi Alex,\n\nCould you send a few times next week?\n\nRosa");
  await knock();
  const job = out.jobs.at(-1);
  mode.busy = [];
  r = await qstash(job);
  await qstash(job);
  ok("not stopped: it goes out once", r.j?.sent === true && sent().length === before + 1 && (await newest()).doneBy === "auto", r);
  banker("Hi Alex,\n\nDoes the group matter to you?\n\nRosa");
  await knock();
  ok("a question never gets a timer", out.jobs.length === 2 && !(await newest()).autoAt);
  await cfg({ autoAfter: 0 });

  /* quiet hours */
  const nowH = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format());
  await cfg({ quiet: { from: nowH, to: (nowH + 2) % 24 } });
  const n2 = out.calls.length;
  banker("Hi Alex,\n\nCould you send a few times?\n\nRosa");
  await knock();
  ok("quiet hours: no call, one normal push", out.calls.length === n2 && out.push.at(-1).priority === "0");
  await cfg({});

  /* the test you run yourself */
  before = sent().length;
  r = await api("/api/reply-alerts/test", { do: "start", kind: "availability" });
  ok("your test: an email to yourself", r.s === 200 && r.j.instant && sent().length === before + 1 && sent().at(-1).headers.To === ME, r);
  await knock();
  i = (await items()).find((x) => x.test?.nonce === r.j.nonce);
  ok("found, times in New York time, rung, ready", i?.oneTap && / ET/.test(i.draft.body) && i.alerts.some((a) => a.channel === "call" && a.ok) && i.steps.map((s) => s.step).join() === "sent,noticed,read,decided,drafted,alerted", i);
  c = await twilio(out.calls.at(-1).Url, {});
  ok("the call says it's a test", /This is a test/.test(c.x));
  c = await twilio(next(c.x), { Digits: "1" });
  await twilio(next(c.x), { Digits: "2" });
  i = (await items()).find((x) => x.test?.nonce === r.j.nonce);
  ok("the reply only goes to you", i.state === "sent" && sent().at(-1).headers.To === ME && i.steps.at(-1).step === "delivered", i);
  r = await api("/api/reply-alerts/test", { do: "start", kind: "intro" });
  await knock();
  i = (await items()).find((x) => x.test?.nonce === r.j.nonce);
  await api("/api/reply-alerts/item", { id: i.id, do: "send", subject: i.draft.subject, body: "Hi Casey,\n\nHello.", resume: false, intro: true });
  ok("the introduction test: to Casey and bcc Jordan, both of them you", i.draft.kind === "intro" && /Hi Casey,/.test(i.draft.body) && sent().at(-1).headers.To === ME && sent().at(-1).headers.Bcc === ME, [i.draft, sent().at(-1).headers]);
  mail({ labels: ["INBOX"], headers: { From: ME, To: ME, Subject: "Coverage test zzzzzzzz" }, text: "Could you send a few times?" });
  const n3 = (await items()).length;
  await knock();
  ok("a test you didn't start is ignored", (await items()).length === n3);

  /* try an email: nothing kept */
  const cc = [{ name: "Jordan Lee", email: "jordan.lee@pjtpartners.com" }];
  const introBody = { contact: { id: "try", name: "Rosa Delgado", firstName: "Rosa", bank: "PJT Partners", region: "NY", email: "rosa.delgado@pjtpartners.com" }, text: "Jordan is copied here and would be a great person to talk to!", at: new Date().toISOString(), profile: docs["s:settings"].profile, busy: [] };
  r = await api("/api/replies/suggest", { ...introBody, copied: cc });
  ok("Smart reply on the website: an introduction goes to Jordan", r.s === 200 && r.j.reply.kind === "intro" && r.j.reply.intro[0].email === cc[0].email && /Hi Jordan,/.test(r.j.reply.body), r);
  r = await api("/api/replies/suggest", { ...introBody, copied: [{ name: "x", email: "a@b.com\r\nBcc: z@z.com" }] });
  ok("and a broken address is refused", r.s === 400, r);
  banker("Hi Alex,\n\nHappy to help. Jordan is copied here and would be a great person to talk to!\n\nRosa", { headers: { Cc: "Jordan Lee <jordan.lee@pjtpartners.com>" } });
  r = await api("/api/mobile/reply", { id: "a", canBcc: true });
  const fromApp = r.j;
  ok("Smart reply in the app: To Jordan, Bcc Rosa", r.s === 200 && r.j.draft.kind === "intro" && r.j.draft.to === cc[0].email && r.j.draft.bcc === "rosa.delgado@pjtpartners.com" && r.j.kinds[0].label === "Write to Jordan", r);
  r = await api("/api/mobile/reply", { id: "a" });
  ok("an older copy of the app only answers Rosa", r.s === 200 && r.j.draft.kind !== "intro" && !r.j.draft.bcc, r);
  r = await api("/api/mobile/draft", { to: fromApp.draft.to, bcc: fromApp.draft.bcc, subject: fromApp.draft.subject, body: fromApp.draft.body, threadId: fromApp.theirs.threadId, inReplyTo: fromApp.theirs.inReplyTo });
  ok("its Gmail draft: To Jordan, Bcc Rosa", r.s === 200 && box.at(-1).labels[0] === "DRAFT" && box.at(-1).headers.To === cc[0].email && box.at(-1).headers.Bcc === "rosa.delgado@pjtpartners.com", [r, box.at(-1)]);
  r = await api("/api/mobile/draft", { to: "a@b.com, nope", subject: "x", body: "x" });
  ok("and checks every address", r.s === 400, r);
  r = await api("/api/replies/suggest", { contact: { id: "try", name: "Jordan Banker", firstName: "Jordan", bank: "", region: "NY" }, text: "Can you do Tuesday at 3pm ET?", at: new Date().toISOString(), profile: docs["s:settings"].profile, busy: [] }, { "x-jev-keys": JSON.stringify(["sk"]) });
  ok("Try an email: a decision and a reply, nothing stored or sent", r.s === 200 && r.j.decision.about === "availability" && r.j.reply.kind === "confirm" && (await items()).length === n3, r);
  mode.confused = true;
  r = await api("/api/replies/suggest", { contact: { id: "try", name: "Jordan Banker", firstName: "Jordan", bank: "", region: "NY" }, text: "Can you do Tuesday at 3pm ET?", at: new Date().toISOString(), profile: docs["s:settings"].profile, busy: [] }, { "x-jev-keys": JSON.stringify(["sk"]) });
  mode.confused = false;
  ok("Jev alone against an exact time they wrote: their time, but not sure", r.j.decision.about === "availability" && !r.j.decision.sure && r.j.reply.kind === "confirm", r.j?.decision);

  /* one number for everyone: type your phone, answer the call, type the code */
  const phone = (o) => api("/api/reply-alerts/phone", o);
  const codeIn = (call) => call.Twiml.match(/(?:\d, ){5}\d/)[0].replace(/\D/g, "");
  r = await api("/api/reply-alerts");
  ok("your own Twilio keeps ringing you until your phone is confirmed", r.j.shared === true && r.j.phone.shared === false && r.j.phone.number === "+13105550123", r.j?.phone);
  let nc = out.calls.length;
  r = await phone({ do: "call", phone: "+44 20 7946 0958" });
  ok("a number abroad is refused before any call", r.s === 400 && /US and Canad/.test(r.j.error) && out.calls.length === nc, r);
  r = await phone({ do: "call", phone: "(206) 555-0147" });
  ok("a call from Coverage's number reads a code", r.s === 200 && out.calls.length === nc + 1 && out.calls.at(-1).To === "+12065550147" && out.calls.at(-1).From === SHARED && !JSON.stringify(r.j).includes(codeIn(out.calls.at(-1))), [r, out.calls.at(-1)]);
  const code = codeIn(out.calls.at(-1));
  r = await phone({ do: "confirm", code: code === "000000" ? "000001" : "000000" });
  ok("a wrong code confirms nothing", r.s === 400 && !(await api("/api/reply-alerts")).j.phone.shared, r);
  r = await phone({ do: "confirm", code });
  ok("the right one: that phone, that number", r.s === 200 && r.j.phone.shared && r.j.phone.myPhone === "+12065550147" && r.j.phone.number === SHARED && !r.j.phone.texts, r);
  ok("a code works once", (await phone({ do: "confirm", code })).s === 400);
  ok("your phone is stored encrypted", !CMD.GET("acct:acc1").includes("2065550147"));
  await cfg({ sms: true });
  await knock();
  nc = out.calls.length;
  banker("Hi Alex,\n\nCould you send over a few times next week?\n\nRosa");
  await knock();
  i = await newest();
  ok("a banker writes: the shared number rings, and doesn't text", out.calls.length === nc + 1 && out.calls.at(-1).To === "+12065550147" && out.calls.at(-1).From === SHARED && !i.alerts.some((a) => a.channel === "sms"), [out.calls.at(-1), i.alerts]);
  const fromShared = { AccountSid: SHARED_SID, To: "+12065550147", From: SHARED };
  c = await twilio(out.calls.at(-1).Url, fromShared, SHARED_TOKEN);
  ok("and says who wrote", /Rosa Delgado at PJT Partners/.test(c.x), c);
  ok("your own Twilio's key can't open that call", (await twilio(out.calls.at(-1).Url, {})).s === 403 && (await twilio(out.calls.at(-1).Url, fromShared)).s === 403);
  c = await twilio(`${base.replace("127.0.0.1", "localhost")}/api/server/twilio/voice`, fromShared, SHARED_TOKEN);
  ok("ringing it back says nothing about who wrote", /only makes calls/.test(c.x) && !/Rosa/.test(c.x), c);
  CMD.SET(`calls:acc1:${new Date().toISOString().slice(0, 10)}`, "25");
  banker("Hi Alex,\n\nCould you send a few times?\n\nRosa");
  await knock();
  i = await newest();
  ok("25 calls a day at most; the push still goes", i.alerts.some((a) => a.channel === "call" && !a.ok && /25 calls today/.test(a.note)) && i.alerts.some((a) => a.channel === "pushover" && a.ok), i.alerts);
  CMD.DEL(`calls:acc1:${new Date().toISOString().slice(0, 10)}`);
  for (let x = 0; x < 3; x++) r = await phone({ do: "call", phone: "(206) 555-0148" });
  const many = await phone({ do: "call", phone: "(206) 555-0148" });
  ok("only a few codes an hour", r.s === 200 && many.s === 429, [r, many]);
  for (let x = 0; x < 5; x++) r = await phone({ do: "confirm", code: "123123" });
  r = await phone({ do: "confirm", code: codeIn(out.calls.at(-1)) });
  ok("and five tries at one code", r.s === 429, r);
  r = await phone({ do: "remove" });
  ok("Stop calling: the phone is gone, your own Twilio is back", r.s === 200 && !r.j.phone.shared && !JSON.parse(CMD.GET("acct:acc1")).phone, r);
  CMD.DEL(`phc:acc1:${new Date().toISOString().slice(0, 13)}`);
  ok("nothing private in the server's log", !/Happy to chat|sk-test|Could you send|2065550147/.test(log) && !log.includes(TOKEN) && !log.includes(SHARED_TOKEN), log.slice(-1500));

  if (shots) {
    const { chromium } = createRequire(import.meta.url)("playwright");
    const b = await chromium.launch();
    const waitingOther = (banker("Hi Alex,\n\nBefore we find time, why tech banking?\n\nRosa"), await knock(), await newest());
    const waitingTimes = (banker("Hi Alex,\n\nHappy to chat. Could you send over a few times next week?\n\nBest,\nRosa"), await knock(), await newest());
    const waitingIntro = (banker("Hi Alex,\n\nHappy to help. Jordan is copied here and would be a great person to talk to!\n\nRosa", { headers: { Cc: "Jordan Lee <jordan.lee@pjtpartners.com>" } }), await knock(), await newest());
    const errors = [];
    await Promise.all(
      [1400, 390].map(async (w) => {
        const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
        const [name, value] = cookie.split("=");
        await ctx.addCookies([{ name, value, domain: "127.0.0.1", path: "/" }]);
        const p = await ctx.newPage();
        p.on("pageerror", (e) => errors.push(`${w}: ${e.message}`));
        p.on("console", (m) => m.type() === "error" && errors.push(`${w}: ${m.text()}`));
        for (const [n, to] of [["alerts", "/reply-alerts"], ["times", `/reply?i=${waitingTimes.id}`], ["question", `/reply?i=${waitingOther.id}`], ["intro", `/reply?i=${waitingIntro.id}`]]) {
          await p.goto(base + to);
          await p.getByText(n === "alerts" ? "How you're told" : "Your reply to").first().waitFor({ timeout: 20_000 });
          await p.waitForTimeout(400);
          ok(`${n} at ${w}: no sideways scroll`, (await p.evaluate(() => document.documentElement.scrollWidth)) <= w);
          await p.screenshot({ path: path.join(shots, `ra-${n}-${w}.png`), fullPage: true });
        }
        if (w === 390) {
          const box = p.locator("textarea");
          await p.getByLabel("Who it goes to").selectOption("them");
          ok("Only Rosa: a thank-you to Rosa", /^Hi Rosa,\n\nThank you so much for connecting me with Jordan/.test(await box.inputValue()) && (await p.getByRole("button", { name: "Send to Rosa now" }).count()) === 1);
          await p.getByLabel("Who it goes to").selectOption("intro");
          ok("and back to Jordan, as it was", /Hi Jordan,/.test(await box.inputValue()) && (await p.getByRole("button", { name: "Send to Jordan now" }).count()) === 1);
          const n = sent().length;
          await p.goto(`${base}/reply?i=${waitingTimes.id}`);
          await p.getByRole("button", { name: /Send to Rosa now/ }).click();
          await p.getByText(/Your reply went out/).waitFor({ timeout: 10_000 });
          ok("Send on the phone page works", sent().length === n + 1);
          await p.screenshot({ path: path.join(shots, "ra-sent-390.png"), fullPage: true });
          await p.goto(`${base}/reply-alerts`);
          await p.getByRole("button", { name: "Change", exact: true }).click();
          await p.getByLabel("Your phone").fill("206 555 0149");
          await p.getByRole("button", { name: "Call me with a code" }).click();
          const input = p.getByLabel(/Code from the call to \(206\) 555-0149/);
          await input.waitFor({ timeout: 10_000 });
          await p.screenshot({ path: path.join(shots, "ra-phone-390.png"), fullPage: true });
          await input.fill(out.calls.filter((x) => x.Twiml).at(-1).Twiml.match(/(?:\d, ){5}\d/)[0].replace(/\D/g, ""));
          await p.getByRole("button", { name: "Confirm" }).click();
          await p.getByText("(213) 555-0100 rings (206) 555-0149").waitFor({ timeout: 10_000 });
          ok("adding your phone on the page works", (await p.evaluate(() => document.documentElement.scrollWidth)) <= w);
          await p.screenshot({ path: path.join(shots, "ra-phone-done-390.png"), fullPage: true });
        }
      }),
    );
    ok("no page errors", !errors.length, errors);
    await b.close();
  }
} catch (e) {
  bad++;
  console.log(e, log.slice(-2500));
} finally {
  if (bad) console.log(log.slice(-1500));
  site.kill();
  for (const s of [redis, fakes]) {
    s.close();
    s.closeAllConnections();
  }
  if (unknown.size) console.log("store commands missing:", [...unknown]);
  console.log(bad ? `${bad} failed` : "All good.");
  process.exit(bad ? 1 : 0);
}
