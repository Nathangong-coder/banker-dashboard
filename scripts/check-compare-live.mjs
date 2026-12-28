/**
 * Comparison's sharing end to end: the built site on 127.0.0.1, an in-memory store, made-up students. Nothing is shared
 * until someone presses the button, nobody gets another's emails, the real page starts at 5 others, and stopping or
 * deleting the account takes everything out. Needs `npm run build` first.
 *   npm run check:compare:live [-- --shots <folder>]
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import { CMD, redis, unknown } from "./memory-store.mjs";

const PORT = 4147;
const base = `http://127.0.0.1:${PORT}`;
const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const site = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  env: { ...process.env, DATA_STORE: "", KV_REST_API_URL: `http://127.0.0.1:${redis.address().port}`, KV_REST_API_TOKEN: "test", SERVER_ENC_KEY: randomBytes(32).toString("base64"), COVERAGE_DEV_LOGIN: "1", NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" },
  stdio: "ignore",
});
let failed = 0;
const ok = (name, cond, more = "") => {
  if (!cond) failed++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : `  ${JSON.stringify(more)}`}`);
};
const signIn = async (email) => (await fetch(`${base}/api/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })).headers.get("set-cookie").split(";")[0];
const api = async (cookie, method, at = "/api/compare", body) => {
  const r = await fetch(base + at, { method, headers: { cookie, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
const pool = () => CMD.HGETALL("pool");

/** One student's made-up emails; every student also writes to the same ten bankers. */
const ties = ["same", "none", "other", "none"];
const emails = (n, school) =>
  Array.from({ length: 40 }, (_, i) => ({
    to: i < 10 ? `shared.banker${i}@example.com` : `banker${n}-${i}@example.com`,
    school, bank: ["Bulge bracket", "Middle market"][i % 2], level: ["Analyst", "Associate"][(i >> 1) % 2], office: "New York",
    tie: ties[(i + n) % 4], wording: i % 3 ? "tailored" : "template", hour: "8–10am", day: ["Tue", "Wed", "Thu"][i % 3], replied: (i * 7 + n) % (4 + (n % 3)) === 0,
  }));
const contacts = Array.from({ length: 12 }, (_, i) => ({
  id: `c${i}`, name: `Jordan Pike${i}`, firstName: "Jordan", lastName: `Pike${i}`, bank: "Northgate Capital", region: "NY", location: "New York", team: "Tech", position: "Investment Banking Analyst",
  email: `jordan.pike${i}@northgate.example`, emailSource: "manual", status: i % 4 ? "sent" : "replied", sentAt: `2026-10-${String(6 + i).padStart(2, "0")}T13:30:00Z`, ...(i % 4 ? {} : { repliedAt: "2026-10-28T13:30:00Z" }),
  source: "manual", followUps: 0, history: [], comment: "a private note", draft: { subject: "Fellow Bruin Seeking to Connect", body: `Hi Jordan,\n\nSeeing how you also went to UCLA, I wanted to reach out to you specifically to hear more about your journey.`, updatedAt: "2026-10-05T00:00:00Z" },
}));

let browser;
try {
  for (let i = 0; i < 100 && !(await fetch(`${base}/robots.txt`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));
  ok("signed out: refused", (await api("", "GET")).s === 401);
  const me = await signIn("me@example.com");
  const docs = { "s:settings": { profile: { name: "Alex Kim", school: "UCLA", schoolNickname: "Bruin", year: "Class of 2029", major: "Economics", email: "me@example.com" }, onboarding: { doneAt: "2026-12-01T00:00:00Z" } }, ...Object.fromEntries(contacts.map((c) => [`c:${c.id}`, c])) };
  await api(me, "POST", "/api/sync/push", { changed: Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.stringify(v)])), removed: [] });
  let r = await api(me, "POST", "/api/compare", { emails: emails(9, "ucla") });
  ok("a background update never starts sharing", r.s === 200 && !r.j.on && !pool().length, r);
  ok("free text is refused", (await api(me, "POST", "/api/compare", { join: true, emails: [{ ...emails(9, "ucla")[0], school: "My School" }] })).s === 400);
  ok("extra fields are refused", (await api(me, "POST", "/api/compare", { join: true, emails: [{ ...emails(9, "ucla")[0], name: "Jordan" }] })).s === 400 && !pool().length);
  const cross = await fetch(`${base}/api/compare`, { method: "DELETE", headers: { cookie: me, origin: "https://elsewhere.example" } });
  ok("another website can't press the button", cross.status === 403, cross.status);

  const others = [];
  const add = async (n) => {
    const c = await signIn(`student${n}@example.com`);
    others.push(c);
    return api(c, "POST", "/api/compare", { join: true, emails: emails(n, n % 2 ? "ucla" : "michigan") });
  };
  for (let n = 0; n < 4; n++) await add(n);
  const raw = JSON.stringify(pool());
  ok("stored without names, addresses or readable text", !/student\d|banker|example|ucla|dev:/i.test(raw), raw.slice(0, 200));
  r = await api(others[0], "GET");
  ok("4 sharing: a count, no numbers", r.j.on && r.j.others === 3 && !r.j.report, r.j);

  const { chromium } = createRequire(import.meta.url)("playwright");
  browser = await chromium.launch({ args: ["--no-proxy-server"] });
  const errors = [];
  const open = async (w, dark) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    const [name, value] = me.split("=");
    await ctx.addCookies([{ name, value, domain: "127.0.0.1", path: "/" }]);
    if (dark) await ctx.addInitScript(() => localStorage.setItem("coverage:theme", "dark"));
    const p = await ctx.newPage();
    p.setDefaultTimeout(10_000);
    p.on("pageerror", (e) => errors.push(`${w}: ${e.message}`));
    p.on("console", (m) => m.type() === "error" && errors.push(`${w}: ${m.text()}`));
    await p.goto(`${base}/compare`);
    return p;
  };
  const look = async (p, name, w) => {
    ok(`${name}: no sideways scroll at ${w}`, (await p.evaluate(() => document.documentElement.scrollWidth)) <= w);
    if (shots) await p.screenshot({ path: path.join(shots, `share-${name}-${w}.png`), fullPage: name !== "ask" });
  };
  const p = await open(1400);
  const share = p.getByRole("button", { name: "Share my numbers…" });
  await share.waitFor({ timeout: 20_000 });
  ok("before sharing: the example, and it says so", (await p.getByText("Example numbers.").count()) === 1 && CMD.HLEN("pool") === 4);
  await look(p, "off", 1400);
  await share.click();
  const dialog = p.getByRole("dialog");
  ok("it shows one of your own emails first", /UCLA/.test(await dialog.innerText()) && !/Pike|Northgate|private note/.test(await dialog.innerText()), await dialog.innerText());
  await look(p, "ask", 1400);
  await dialog.getByRole("button", { name: "Share my numbers", exact: true }).click();
  await p.getByText(/You share 12 emails/).waitFor({ timeout: 10_000 });
  ok("one press: 12 of mine are in, the example stays with 4 others", CMD.HLEN("pool") === 5 && (await p.getByText("the real page starts at 5").count()) === 1);
  await look(p, "waiting", 1400);

  await add(4);
  r = await api(me, "GET");
  ok("5 others: real numbers", r.j.others === 5 && r.j.report?.students === 5 && r.j.report.gap.all.replied, r.j);
  const sids = CMD.HKEYS("pool");
  ok("the answer names no student, banker or code", !new RegExp(["example\\.com", "dev:", ...sids].join("|")).test(JSON.stringify(r.j)));
  ok("3 or fewer from one school: no split by school", !r.j.report.gap.school.replied && !r.j.report.gap.others.replied && !r.j.report.schools.replied.length);
  await Promise.all([[1400, false], [390, false], [390, true]].map(async ([w, dark]) => {
    const q = await open(w, dark);
    await q.getByText("Real numbers from 5 other students.").waitFor({ timeout: 20_000 });
    ok(`real page at ${w}${dark ? " dark" : ""}: no example text`, !/made up|Example/i.test(await q.locator("main").innerText()));
    await look(q, dark ? "real-dark" : "real", w);
  }));

  const q = await open(1400);
  await q.getByRole("button", { name: "Stop sharing" }).click();
  await q.getByRole("button", { name: "Share my numbers…" }).waitFor({ timeout: 10_000 });
  ok("Stop sharing takes mine out", CMD.HLEN("pool") === 5 && CMD.GET("poolid:dev:me@example.com") === null);
  r = await api(me, "POST", "/api/compare", { emails: emails(9, "ucla") });
  ok("and a late update doesn't put it back", !r.j.on && CMD.HLEN("pool") === 5);
  await api(others[0], "POST", "/api/auth/delete");
  ok("deleting an account takes theirs out too", CMD.HLEN("pool") === 4 && CMD.GET("poolid:dev:student0@example.com") === null);
  ok("no page errors", !errors.length, errors);
  ok("every store call is one the store knows", !unknown.size && !unknown.length, [...unknown]);
} catch (e) {
  ok("ran to the end", false, String(e?.stack ?? e));
} finally {
  await browser?.close();
  site.kill();
  redis.close();
  redis.closeAllConnections();
}
console.log(failed ? `\n${failed} failed` : "\nSharing works end to end.");
process.exit(failed ? 1 : 0);
