/**
 * How long one application takes to fill, end to end, with the real extension and the real dashboard:
 *   npm run build && npm run bench:autofill [-- --rounds 3] [--json out.json] [--app ../other-checkout] [--only greenhouse|workday|lever|agent|batch] [--stopwatch]
 * The forms are made up (scripts/bench/forms/app.tsx). AI answers come from this machine after a fixed wait (AI below),
 * the same for every version, so the numbers compare Coverage's own work, not one provider's mood that day.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { arg, command, median, root, sleep, start } from "./harness.mjs";

/** Simulated AI answer times (ms). */
const AI = { cover: 5000, choose: 700, answer: 5000, agent: 1500 };
const FORMS = {
  greenhouse: { host: "job-boards.greenhouse.io", path: "/harborbank/jobs/", company: "Harbor Bank" },
  workday: { host: "harbor.wd5.myworkdayjobs.com", path: "/en-US/careers/job/", company: "Harbor Securities" },
  lever: { host: "jobs.lever.co", path: "/pier/", company: "Pier Partners" },
  agent: { host: "jobs.lever.co", path: "/cove/", company: "Cove Partners" },
};
const EDU = "University of California, Los Angeles";
const WANT = {
  greenhouse: { first_name: "Sam", last_name: "Rivera", email: "sam.rivera@example.com", phone: "555-010-0199", country: "United States", resume: /pdf$/, cover_letter: /Cover Letter/, "school--0": EDU, "degree--0": "Bachelor's Degree", "discipline--0": "Economics", q_linkedin: /linkedin/, q_gpa: "3.9", q_auth: "Yes", q_sponsor: "No", q_18: "Yes", q_heard: "LinkedIn", q_office: "New York", q_why: /Bench answer/, q_deal: /Bench answer/, gender: /Decline/, hispanic_ethnicity: "No", veteran_status: /not a protected/, disability_status: /do not want/ },
  workday: { source: "LinkedIn", country: "United States", firstName: "Sam", lastName: "Rivera", address1: "1 Example Way", city: "Los Angeles", state: "California", zip: "90001", phone: "555-010-0199", resume: /pdf$/, school: EDU, degree: "Bachelor's", gpa: "3.9", linkedin: /linkedin/, auth: "Yes", sponsor: "No", over18: "Yes", relocate: "Yes", office: "Technology", why: /Bench answer/, gender: /not wish/, hispanic: "No", veteran: /not a protected/ },
  lever: { resume: /pdf$/, name: "Sam Rivera", email: "sam.rivera@example.com", phone: "555-010-0199", org: /linkedin/, school: EDU, major: "Economics", auth: "Yes", sponsor: "No", heard: "LinkedIn", gender: /Decline/ },
};
WANT.agent = { ...WANT.lever, odd1: "Summer 2028", odd2: "Not listed", odd3: "Soup" };

const rounds = Number(arg("--rounds", 3));
const only = arg("--only");
const kinds = Object.keys(FORMS).filter((k) => !only || k === only);
const jobs = kinds.flatMap((k) => Array.from({ length: rounds }, (_, i) => ({ id: `${k}_${i}`, company: FORMS[k].company, url: `https://${FORMS[k].host}${FORMS[k].path}${100 + i}`, kind: k })));
// Three different applications in one go ("Fill selected").
const batch = only && only !== "batch" ? [] : ["greenhouse", "workday", "lever"].map((k) => ({ id: `${k}_batch`, company: FORMS[k].company, url: `https://${FORMS[k].host}${FORMS[k].path}900`, kind: k }));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cov-forms-"));
const seedFile = path.join(tmp, "seed.json");
execFileSync("npx", ["tsx", "scripts/bench/seed-apply.mts", seedFile, JSON.stringify([...jobs, ...batch])], { cwd: root, stdio: "inherit" });
const esbuild = createRequire(path.join(root, "package.json"))("esbuild");
const js = (await esbuild.build({ entryPoints: [path.join(root, "scripts/bench/forms/app.tsx")], bundle: true, write: false, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, minify: true })).outputFiles[0].text;
const css = "body{font:14px sans-serif;max-width:720px;margin:20px auto}.field{margin:14px 0}label{display:block}label+input,textarea{width:100%}.pop{border:1px solid #999;margin:0;padding:4px;list-style:none;max-height:200px;overflow:auto}";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
/** The agent's model, played by a script: one reply that types the three odd fields, then done. */
function agentReply(text) {
  const idx = (label) => text.match(new RegExp(`\\[(\\d+)\\] input[^\\n]*"${label}[^\\n]*`));
  const acts = Object.entries({ "Preferred start term": "Summer 2028", "Desk code from the posting": "Not listed", "Favorite lunch order": "Soup" }).flatMap(([l, v]) => {
    const m = idx(l);
    return m && !m[0].includes("value=") ? [{ type: "type", index: Number(m[1]), text: v }] : [];
  });
  return { thought: "bench", actions: acts.length ? acts : [{ type: "done", success: true, answer: "Filled." }] };
}
const handler = (req, res) => {
  const host = req.headers.host?.split(":")[0];
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  if (host === "api.deepseek.com") {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", async () => {
      await sleep(AI.agent);
      const text = JSON.parse(body).messages.at(-1).content;
      res.writeHead(200, cors).end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(agentReply(text)) } }], usage: { prompt_tokens: 5000, completion_tokens: 80 } }));
    });
    return;
  }
  const kind = Object.keys(FORMS).find((k) => FORMS[k].host === host && req.url.startsWith(FORMS[k].path));
  if (req.url === "/app.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  res.writeHead(kind ? 200 : 404, { "content-type": "text/html" }).end(`<!doctype html><title>Summer Analyst</title><style>${css}</style><body data-form="${kind ?? ""}"><div id="root"></div><script src="/app.js"></script>`);
};

const b = await start({ app: path.resolve(arg("--app", root)), port: Number(arg("--port", 3921)), httpsPort: Number(arg("--port", 3921)) + 5000, handler, seed: JSON.parse(fs.readFileSync(seedFile, "utf8")) });
const results = {};
const problems = [];
try {
  const { ctx, dash, worker, base } = b;
  // The model for the "agent" form, as the dashboard hands it over.
  if (process.argv.includes("--debug")) worker.on("console", (m) => console.log("worker:", m.text()));
  await worker.evaluate(() => chrome.storage.local.set({ picked: { provider: "deepseek", model: "bench-model" }, keys: { deepseek: "bench" } }));
  // The dashboard's AI routes, answered here after the fixed wait.
  const json = (r, body) => r.fulfill({ contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
  await dash.route("**/api/apply/cover", async (r) => (await sleep(AI.cover), json(r, { letter: "Dear Hiring Team,\n\nBench letter.\n\nSincerely,\nSam Rivera" })));
  await dash.route("**/api/apply/choose", async (r) => {
    const { questions } = r.request().postDataJSON();
    await sleep(AI.choose);
    // Office / group questions: sure of the first option; facts for unplaced text fields: none fits.
    json(r, { picks: questions.map((q) => { const o = q.options.find((o) => o.value === "none") ?? q.options[0]; return { id: q.id, value: o.value, label: o.label, confidence: 0.9 }; }) });
  });
  await dash.route("**/api/apply/answer", async (r) => {
    const { questions } = r.request().postDataJSON();
    await sleep(AI.answer);
    json(r, { answers: questions.map((q) => ({ id: q.id, answer: q.options?.length ? q.options[0].value : `Bench answer to "${q.label.slice(0, 40)}". ${"It is a full paragraph of plain text. ".repeat(8)}`, needsYou: false, note: "" })) });
  });
  await dash.goto(`${base}/applications`);
  await dash.evaluate(() => {
    window.__fill = [];
    window.__plans = [];
    addEventListener("message", (e) => {
      if ((e.data?.kind === "request" && e.data.type.startsWith("plan")) || e.data?.kind === "response") window.__plans.push(e.data);
    });
    addEventListener("message", (e) => e.data?.kind === "request" && e.data.type === "fillStatus" && window.__fill.push({ ...e.data.payload, at: Date.now() }));
  });
  await dash.waitForTimeout(3000);

  const run = async (list) => {
    const t0 = Date.now();
    await command(dash, "fillJobs", { jobs: list.map(({ id, url, company }) => ({ id, url, company })), watch: false });
    const end = await dash.waitForFunction((ids) => {
      const last = ids.map((id) => window.__fill.filter((f) => f.jobId === id).at(-1));
      return last.every((f) => f && !["queued", "filling"].includes(f.status)) ? last : null;
    }, list.map((j) => j.id), { timeout: 240_000, polling: 100 });
    const last = await end.jsonValue();
    for (const [i, j] of list.entries()) {
      const page = ctx.pages().find((p) => p.url() === j.url);
      const { values, submits, times } = await page.evaluate(() => ({ values: window.__values, submits: window.__submits, times: window.__times }));
      const bad = Object.entries(WANT[j.kind]).filter(([k, w]) => !(w instanceof RegExp ? w.test(String(values[k] ?? "")) : values[k] === w)).map(([k]) => `${k}=${String(values[k]).slice(0, 40)}`);
      j.right = Object.keys(WANT[j.kind]).length - bad.length;
      j.first = Math.min(...Object.values(times)) - t0;
      if (process.argv.includes("--debug")) console.log(j.id, Object.entries(times).map(([k, t]) => `${k} ${((t - t0) / 1000).toFixed(2)}`).join(" · "));
      if (submits) problems.push(`${j.id}: pressed Submit ${submits}x`);
      if (bad.length || last[i].status !== "ready") problems.push(`${j.id}: ${last[i].status} (${last[i].note ?? ""}) wrong / empty: ${bad.join(", ")}`);
      await page.close();
    }
    return Math.max(...last.map((f) => f.at)) - t0;
  };
  // --stopwatch: the extension's stopwatch (sites/stopwatch.js) on a form filled at a known pace: 5 fields 400 ms apart.
  if (process.argv.includes("--stopwatch")) {
    const url = `https://${FORMS.lever.host}${FORMS.lever.path}777`;
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForSelector("input");
    const ext = await ctx.newPage();
    await ext.goto(worker.url().replace(/[^/]*$/, "options.html"));
    await ext.evaluate(async (url) => {
      const { stopwatch } = await import(chrome.runtime.getURL("sites/stopwatch.js"));
      const t = (await chrome.tabs.query({})).find((x) => x.url === url);
      await chrome.scripting.executeScript({ target: { tabId: t.id }, func: stopwatch });
    }, url);
    await ext.close();
    await page.bringToFront();
    await page.locator("#coverage-stopwatch select").selectOption("By hand");
    await page.locator("#coverage-stopwatch button", { hasText: "Start" }).click();
    const boxes = page.locator('input:not([type=file]):not([type=radio]):not([type=checkbox]):not([role=combobox]):visible');
    const n = Math.min(5, await boxes.count());
    await page.mouse.click(5, 5); // "the tool's own button"
    for (let i = 0; i < n; i++) (await sleep(400), await boxes.nth(i).fill(`value ${i}`));
    await page.locator("#coverage-stopwatch button", { hasText: "Save" }).click({ timeout: 20_000 });
    await page.locator("#coverage-stopwatch p", { hasText: "Saved" }).waitFor();
    console.log("stopwatch:", (await page.locator("#coverage-stopwatch .box").innerText()).replace(/\n+/g, " · "));
    await page.close();
  }
  for (const k of kinds) {
    const mine = jobs.filter((j) => j.kind === k);
    const took = [];
    for (const j of mine) took.push(await run([j]));
    results[k] = { seconds: median(took) / 1000, firstField: median(mine.map((j) => j.first)) / 1000, right: `${Math.min(...mine.map((j) => j.right))}/${Object.keys(WANT[k]).length}` };
  }
  // What was scanned and planned, page by page (--debug): for a field that came out wrong.
  if (process.argv.includes("--debug")) console.log(JSON.stringify(await dash.evaluate(() => window.__plans.flatMap((m) => (m.payload?.fields ? [m.payload.fields.map((f) => ({ ...f, options: f.options?.length }))] : m.result?.items ? [{ items: m.result.items.map((i) => ({ ...i, fileData: undefined })), skipped: m.result.skipped }] : []))), null, 1));
  if (batch.length) results["3 at once"] = { seconds: (await run(batch)) / 1000, right: `${batch.reduce((n, j) => n + j.right, 0)}/${batch.reduce((n, j) => n + Object.keys(WANT[j.kind]).length, 0)}` };
} finally {
  await b.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`Application autofill, seconds (median of ${rounds}; simulated AI: cover letter ${AI.cover / 1000} s, answers ${AI.answer / 1000} s, Jev ${AI.choose / 1000} s, agent ${AI.agent / 1000} s a step)`);
console.table(results);
if (problems.length) console.log(problems.join("\n"));
if (arg("--json")) fs.writeFileSync(arg("--json"), JSON.stringify({ ai: AI, results, problems }, null, 2));
process.exit(0);
