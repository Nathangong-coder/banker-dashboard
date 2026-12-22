/**
 * How long Coverage's extension takes to put drafts in Gmail's Schedule send, on a stand-in for Gmail's page
 * (scripts/bench/forms/gmail.js; your mailbox is never touched):
 *   npm run build && npm run bench:gmail [-- --json out.json] [--app ../other-checkout]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { arg, command, median, root, sleep, start } from "./harness.mjs";

const mail = Array.from({ length: 20 }, (_, i) => ({ id: `aaaa${String(i).padStart(4, "0")}`, threadId: `bbbb${String(i).padStart(4, "0")}`, to: `banker${i}@example.com`, subject: "UCLA Student Seeking to Connect" }));
const page = `<!doctype html><title>Inbox</title><body><script type="application/json" id="mail">${JSON.stringify(mail)}</script><script>${fs.readFileSync(path.join(root, "scripts/bench/forms/gmail.js"), "utf8")}</script>`;
const handler = (req, res) => res.writeHead(200, { "content-type": "text/html" }).end(page);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cov-gmail-"));
const seedFile = path.join(tmp, "seed.json");
execFileSync("npx", ["tsx", "scripts/bench/seed-apply.mts", seedFile, "[]"], { cwd: root, stdio: "inherit" });
const port = Number(arg("--port", 3941));
const b = await start({ app: path.resolve(arg("--app", root)), port, httpsPort: port + 5000, handler, seed: JSON.parse(fs.readFileSync(seedFile, "utf8")) });
const out = {};
const problems = [];
try {
  await b.worker.evaluate(() => chrome.storage.local.set({ gmailSchedule: true }));
  await b.dash.goto(`${b.base}/outgoing`);
  await sleep(1500);
  const run = async (n, from) => {
    const at = new Date(Date.now() + 3 * 86_400_000);
    at.setHours(9, 7, 0, 0);
    const items = mail.slice(from, from + n).map((m, i) => ({ id: `s:B1:${19 + i}`, to: m.to, subject: m.subject, messageId: m.id, threadId: m.threadId, at: new Date(at.getTime() + i * 7 * 60_000).toISOString() }));
    // What Gmail ended up with, read from its page just before the extension closes the window.
    let state = null;
    const watch = setInterval(async () => {
      const g = b.ctx.pages().find((p) => p.url().startsWith("https://mail.google.com"));
      state = (await g?.evaluate(() => ({ scheduled: window.__scheduled, sent: window.__sent })).catch(() => null)) ?? state;
    }, 50);
    const t0 = Date.now();
    const r = await command(b.dash, "scheduleInGmail", { items });
    const ms = Date.now() - t0;
    clearInterval(watch);
    const bad = r.results.filter((x) => !x.ok);
    if (bad.length) problems.push(`${n} emails: ${bad.map((x) => x.error).join("; ")}`);
    if (state?.sent?.length) problems.push("pressed the plain Send button");
    return ms / 1000;
  };
  const one = [];
  for (let i = 0; i < 3; i++) one.push(await run(1, i));
  out["Schedule 1 email (s)"] = median(one);
  out["Schedule 5 emails (s)"] = await run(5, 5);
  // As from the dashboard's Schedule button: Gmail starts loading while the drafts are being checked (3 s here).
  if (await command(b.dash, "warmGmail", { off: false }).then(() => true, () => false)) {
    await sleep(3000);
    out["Schedule 1 email, Gmail already opening (s)"] = await run(1, 3);
  }
} finally {
  await b.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log("Scheduling in Gmail with the extension");
console.table(out);
if (problems.length) console.log(problems.join("\n"));
if (arg("--json")) fs.writeFileSync(arg("--json"), JSON.stringify({ results: out, problems }, null, 2));
process.exit(0);
