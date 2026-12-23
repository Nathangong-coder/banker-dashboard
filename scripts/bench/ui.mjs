/**
 * How fast the dashboard feels in a real browser, on a made-up workspace (~270 people / ~2,000 people):
 *   npm run build && npm run bench:ui [-- --size owner|large] [--json out.json]
 * Starts the built app on 127.0.0.1, puts the workspace in a throwaway browser profile (this browser's own data is
 * never touched), and times key press → painted, page → painted, memory after a garbage collection, and downloads.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(import.meta.dirname, "../..");
const load = createRequire(import.meta.url);
let playwright;
try {
  playwright = load("playwright");
} catch {
  console.error("bench:ui drives a real browser: install Playwright first (npm i -D playwright && npx playwright install chromium).");
  process.exit(1);
}
const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
const size = arg("--size") ?? "owner";
const port = Number(arg("--port") ?? 3917);
const base = `http://127.0.0.1:${port}`;
const seedFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cov-bench-")), "seed.json");
execFileSync("npx", ["tsx", "scripts/bench/seed.mts", size, seedFile], { cwd: root, stdio: "inherit" });

const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(port)], { cwd: root, stdio: "ignore", detached: true });
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const out = {};
try {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${base}/privacy`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const browser = await playwright.chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/privacy`);
  await page.evaluate(async (seed) => {
    localStorage.setItem("coverage:started", "1");
    localStorage.setItem("coverage:consent", "no");
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("keyval-store");
      r.onupgradeneeded = () => r.result.createObjectStore("keyval");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction("keyval", "readwrite");
    tx.objectStore("keyval").put(seed.store, "banker-dashboard");
    tx.objectStore("keyval").put(seed.snapshots, "blob:snapshots");
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  }, JSON.parse(fs.readFileSync(seedFile, "utf8")));

  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Performance.enable");
  const memory = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    return { heapMB: Number((m.JSHeapUsedSize / 1e6).toFixed(1)), nodes: m.Nodes };
  };
  // Time from an input (or a call) to the frame that shows it: two animation frames after the work.
  const painted = (fn, a) => page.evaluate(async ([src, a]) => {
    const t = performance.now();
    await new Function("a", `return (${src})(a)`)(a);
    await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }));
    return performance.now() - t;
  }, [String(fn), a]);
  const key = (k) => painted((k) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })), k);

  // Opening the app (warm HTTP cache, data in IndexedDB).
  let t = Date.now();
  await page.goto(`${base}/sheet`);
  await page.waitForSelector("table.grid-sheet td");
  out["Open the spreadsheet (page load → grid)"] = Date.now() - t;
  await page.waitForTimeout(2500); // the after-load pass
  out["JS sent for the spreadsheet page (KB)"] = Math.round(await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => /\.js/.test(r.name)).reduce((n, r) => n + (r.encodedBodySize || 0), 0) / 1024));
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.firstChild?.textContent === "B4").click());
  await page.locator('td[data-pos="18:2"]').first().click();
  const arrows = [];
  for (let i = 0; i < 12; i++) arrows.push(await key(i % 2 ? "ArrowUp" : "ArrowDown"));
  out["Arrow key in the grid"] = median(arrows);
  const edits = [];
  for (let i = 0; i < 5; i++) {
    await page.locator('td[data-pos="18:5"]').first().dblclick();
    await page.keyboard.type(` ${i}`);
    edits.push(await painted(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))));
  }
  out["Finish editing a cell"] = median(edits);
  const tabs = [];
  for (const n of ["B7", "B9", "B12", "B20", "B4"]) tabs.push(await painted((n) => [...document.querySelectorAll("button")].find((b) => b.firstChild?.textContent === n).click(), n));
  out["Switch to another tab"] = median(tabs);
  await page.waitForTimeout(3000); // the save after the last edit
  out["Memory on the spreadsheet (MB)"] = (await memory()).heapMB;

  // Moving between pages (client-side, a second visit so the code is already downloaded).
  const go = async (href, ready) => {
    await page.evaluate((h) => window.next.router.push(h), href);
    await page.waitForFunction(([h, sel]) => location.pathname === h && !!document.querySelector(sel), [href, ready], { polling: "raf" });
  };
  for (const [name, href] of [["Process tracker", "/process"], ["Follow-ups", "/followups"], ["Bank coverage", "/coverage"], ["Home", "/"]]) {
    await go(href, "main h1");
    await page.waitForTimeout(500);
    await go("/settings", "main h1");
    const a = Date.now();
    await go(href, "main h1");
    await painted(() => {});
    out[`Open ${name}`] = Date.now() - a;
    await page.waitForTimeout(200);
  }
  const m = await memory();
  out["Memory after visiting 6 pages (MB)"] = m.heapMB;
  out["Page elements on Home"] = await page.evaluate(() => document.querySelectorAll("*").length);
  if (errors.length) console.error("Page errors:", errors.slice(0, 5));
  await browser.close();
} finally {
  try {
    process.kill(-server.pid);
  } catch {}
}
for (const k of Object.keys(out)) out[k] = Number(out[k].toFixed(1));
console.log(`Dashboard in the browser (${size})`);
console.table(out);
if (arg("--json")) fs.writeFileSync(arg("--json"), JSON.stringify(out, null, 2));
