/**
 * What the extension benchmarks share: the built dashboard on 127.0.0.1, a throwaway Chromium with the unpacked
 * extension (full copy, allowed on every site), and made-up pages served at the real hostnames from this machine
 * (nothing leaves it: every hostname the browser asks for resolves to 127.0.0.1).
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

export const root = path.resolve(import.meta.dirname, "../..");
export const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

export function loadPlaywright() {
  try {
    return createRequire(import.meta.url)("playwright");
  } catch {
    console.error("This benchmark drives a real browser: install Playwright first (npm i -D playwright && npx playwright install chromium).");
    process.exit(1);
  }
}

/** `app` = folder of the built dashboard + its extension/ (another checkout, to compare two versions). */
export async function start({ app = root, port = 3921, httpsPort = 8843, handler, seed }) {
  const { chromium } = loadPlaywright();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cov-bench-"));
  const pem = [path.join(tmp, "k.pem"), path.join(tmp, "c.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", pem[0], "-out", pem[1], "-days", "2", "-subj", "/CN=bench"], { stdio: "ignore" });
  const pages = https.createServer({ key: fs.readFileSync(pem[0]), cert: fs.readFileSync(pem[1]) }, handler).listen(httpsPort, "127.0.0.1");

  // The extension as you'd load it unpacked, already allowed on every site (a headless browser can't click "Allow").
  const ext = path.join(tmp, "ext");
  fs.cpSync(path.join(app, "extension"), ext, { recursive: true });
  const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
  mf.host_permissions = ["<all_urls>"];
  fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf));

  const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(port)], { cwd: app, stdio: "ignore", detached: true });
  const stop = async () => {
    await ctx?.close().catch(() => {});
    pages.closeAllConnections();
    pages.close();
    try {
      process.kill(-server.pid);
    } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  };
  let ctx;
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 80; i++) {
      if (await fetch(`${base}/privacy`).then((r) => r.ok, () => false)) break;
      await sleep(250);
    }
    ctx = await chromium.launchPersistentContext(path.join(tmp, "profile"), {
      channel: "chromium",
      headless: true,
      viewport: null,
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server", "--ignore-certificate-errors", `--host-resolver-rules=MAP *:443 127.0.0.1:${httpsPort}`, "--window-size=1400,900"],
    });
    const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
    await worker.evaluate((d) => Promise.all([chrome.storage.sync.set({ dashboard: d }), chrome.storage.local.set({ consent: { v: 1, at: new Date().toISOString() } })]), base);
    const dash = ctx.pages()[0] ?? (await ctx.newPage());
    await dash.goto(`${base}/privacy`);
    await dash.evaluate(async (s) => {
      localStorage.setItem("coverage:started", "1");
      localStorage.setItem("coverage:consent", "no");
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open("keyval-store");
        r.onupgradeneeded = () => r.result.createObjectStore("keyval");
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const tx = db.transaction("keyval", "readwrite");
      const st = tx.objectStore("keyval");
      st.put(s.store, "banker-dashboard");
      st.put(s.snapshots, "blob:snapshots");
      if (s.resume) st.put({ name: "resume.pdf", type: "application/pdf", data: Uint8Array.from(atob(s.resume), (c) => c.charCodeAt(0)).buffer }, "blob:resume");
      await new Promise((r) => (tx.oncomplete = r));
      db.close();
    }, seed);
    return { ctx, dash, worker, base, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

/** Ask the extension to do something, the way the dashboard's buttons do. */
export const command = (dash, type, payload) =>
  dash.evaluate(
    ([type, payload]) =>
      new Promise((res, rej) => {
        const id = `bench${Math.random()}`;
        const on = (e) => {
          if (e.data?.kind !== "commandResult" || e.data.id !== id) return;
          removeEventListener("message", on);
          if (e.data.ok) res(e.data.result);
          else rej(new Error(e.data.error));
        };
        addEventListener("message", on);
        postMessage({ channel: "coverage-ext", kind: "command", id, type, payload }, location.origin);
      }),
    [type, payload],
  );
