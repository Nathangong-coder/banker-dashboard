/**
 * The daily digest email end to end, without touching anything real: the built site on 127.0.0.1 with stand-ins for
 * Gmail and QStash. Your time is up → one email to yourself → never a second one that day; a failed send is retried.
 * Needs `npm run build` first. A few seconds.
 *   npm run check:digestemail:live
 */
import { spawn } from "node:child_process";
import { createCipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CMD, redis, unknown } from "./memory-store.mjs";

const PORT = 4143;
const base = `http://127.0.0.1:${PORT}`;
const ME = "alex.kim@example.edu";
const QKEY = "sig_test";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mails = [];
const jobs = [];
let down = false;
const other = [];
const fakes = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const host = req.headers["x-real-host"] ?? "";
  const u = new URL(req.url, "http://x");
  const J = (o, status = 200) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
  if (host === "oauth2.googleapis.com") return J({ access_token: "fake", expires_in: 3600, scope: "" });
  if (host === "gmail.googleapis.com" && u.pathname.endsWith("/messages/send")) {
    if (down) return J({ error: { message: "backend error" } }, 503);
    return mails.push(Buffer.from(JSON.parse(body).raw, "base64url").toString()), J({ id: "m1", threadId: "m1" });
  }
  if (u.pathname.startsWith("/v2/publish/")) return jobs.push({ url: decodeURIComponent(u.pathname.slice(12)), body, notBefore: Number(req.headers["upstash-not-before"]) * 1000 }), J({ messageId: "m1" });
  other.push(`${host}${u.pathname}`);
  J({});
});
await new Promise((r) => fakes.listen(0, "127.0.0.1", r));
const FAKES = `http://127.0.0.1:${fakes.address().port}`;
const key = randomBytes(32);
const seal = (p) => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const b = Buffer.concat([c.update(p, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), b].map((x) => x.toString("base64")).join(".");
};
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
const qstash = async (job) => {
  const now = Math.floor(Date.now() / 1000);
  const j = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${j({ alg: "HS256", typ: "JWT" })}.${j({ iss: "Upstash", sub: job.url, exp: now + 300, nbf: now - 5, iat: now, jti: "x", body: createHash("sha256").update(job.body).digest("base64url") })}`;
  const r = await fetch(job.url, { method: "POST", headers: { "upstash-signature": `${head}.${createHmac("sha256", QKEY).update(head).digest("base64url")}` }, body: job.body });
  return { s: r.status, j: await r.json().catch(() => null) };
};

// A time zone where it's about noon right now, so no day changes during the run (and no 9 PM text).
const off = 12 - new Date().getUTCHours();
const tz = off ? `Etc/GMT${off > 0 ? "-" : "+"}${Math.abs(off)}` : "Etc/GMT";
const clock = () => 12 * 60 + new Date().getUTCMinutes();
const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
const token = randomBytes(24).toString("hex");
const A = "acc1".padEnd(20, "x");
const acct = (id, o) => {
  CMD.SET(`acct:${id}`, JSON.stringify({ id, tokenHash: createHash("sha256").update(token).digest("hex"), createdAt: new Date().toISOString(), tz, planAt: new Date().toISOString(), people: [{ contactId: "a", name: "Joe Made", bank: "UBS", emails: [] }], digests: { [day]: { queued: 0, items: [{ contactId: "a", name: "Joe Made (UBS)", label: "You applied: ask for a referral" }, { contactId: "b", name: "Flo Dune", label: "Follow-up #1" }] } }, google: { refresh: seal("r"), email: ME, connectedAt: "" }, ...o }));
  CMD.SADD("accts", id);
};

try {
  for (let i = 0; i < 75 && !(await fetch(`${base}/robots.txt`).then((r) => r.ok, () => false)); i++) await wait(200);
  const tick = () => qstash({ url: `http://localhost:${PORT}/api/server/tick`, body: "{}" });
  const note = (id) => String(CMD.GET(`digestmailnote:${id}`) ?? "").replace(/^"|"$/g, "");

  // Later than this hour: nothing. Inside the next hour: an alarm for that minute.
  acct(A, { digestEmail: { at: clock() + 200 } });
  let r = await tick();
  ok("hours away: nothing sent, no alarm", r.s === 200 && !mails.length && !jobs.length, [r, jobs, log.slice(-500)]);
  const at = clock() + 30;
  acct(A, { digestEmail: { at } });
  await tick();
  ok("inside the hour: an alarm for the minute you picked", jobs.length === 1 && jobs[0].url.endsWith("/api/server/run-digest") && Math.abs(jobs[0].notBefore - Date.now() - 30 * 60_000) < 90_000 && jobs[0].notBefore % 60_000 === 0, jobs);
  ok("an unsigned alarm is refused", (await fetch(jobs[0].url, { method: "POST", body: jobs[0].body })).status === 401 && !mails.length);
  ok("an alarm for a time you've since moved later does nothing", (await qstash(jobs[0])).j?.sent === false && !mails.length);
  acct(A, { digestEmail: { at: clock() } });
  r = await qstash(jobs[0]);
  ok("the alarm sends one, to you", r.j?.sent === true && mails.length === 1 && mails[0].includes(`To: ${ME}`) && !/^(?:cc|bcc):/im.test(mails[0]), [r, mails]);
  const text = Buffer.from(mails[0]?.split(/Content-Type: text\/plain[^\n]*/)[1]?.split(/\r?\n\r?\n/)[1].replace(/\s/g, "") ?? "", "base64").toString().replace(/\r/g, "");
  ok("it lists the application email and the follow-up, with links", /You applied: tell someone and ask for a referral \(1\)\n- Joe Made \(UBS\)\n {2}http\S+\/application-emails\?id=a/.test(text) && /Follow-up #1 due \(1\)/.test(text), text);
  await Promise.all([tick(), qstash(jobs[0])]);
  await tick();
  ok("never twice in a day", mails.length === 1 && note(A).startsWith(`${day}: sent`), [mails.length, note(A)]);

  // The alarm was missed, and Gmail is down the first time.
  down = true;
  acct("acc2", { digestEmail: { at: clock() - 5 } });
  await tick();
  ok("Gmail down: says so, and keeps the day open", mails.length === 1 && /couldn't send it/.test(note("acc2")), note("acc2"));
  down = false;
  await tick();
  ok("the next hour sends it", mails.length === 2 && /: sent/.test(note("acc2")), note("acc2"));
  acct("acc3", { digestEmail: { at: clock() - 5 }, digests: { [day]: { queued: 0, items: [] } } });
  await tick();
  ok("nothing to do: no email", mails.length === 2 && /nothing to do/.test(note("acc3")), note("acc3"));
  acct("acc4", {});
  await tick();
  ok("off: nothing", mails.length === 2 && !note("acc4"));

  // "Send me one now".
  const now = (t) => fetch(`${base}/api/server/digest-email`, { method: "POST", headers: { authorization: `Bearer ${A}.${t}`, "content-type": "application/json" }, body: "{}" });
  r = await now(token);
  ok("Send me one now works after tonight's went", r.status === 200 && mails.length === 3, await r.text());
  ok("someone else's token is refused", (await now("0".repeat(48))).status === 401 && mails.length === 3);
  ok("nothing else on the internet was called; the store knew every command", !other.length && !unknown.size, [other, [...unknown]]);
} catch (e) {
  bad++;
  console.error(e, log.slice(-2000));
} finally {
  site.kill();
  fakes.close();
  redis.close();
}
console.log(bad ? `\n${bad} failed` : "\nAll good.");
process.exit(bad ? 1 : 0);
