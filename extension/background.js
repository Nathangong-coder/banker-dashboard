// The extension's background worker.
//
// Autofill one page (popup → "Autofill this page"):
//   1. read the form on the job tab (sites/apply.js#scanForm; the popup click grants access to that tab, and a site
//      you allowed (optional host permission) also lets it read forms embedded from that site),
//   2. ask your open Coverage tab what goes in each field (content/dashboard.js → src/lib/applyBridge.ts),
//   3. type those values into the scanned fields (sites/apply.js#fillForm).
// On Workday, "Fill the next pages too" repeats this page by page, pressing Next by fixed rules (clickNext) and
// stopping at anything that needs you, any error the site shows, or the review page. Nothing ever submits.
//
// Fill selected (dashboard → Applications → "Fill selected", 1.3): the dashboard sends a list of tracked jobs; each
// opens in a "Coverage" tab group and is filled up to its review page, signing in with a saved login when you
// turned that on (vault.js), and reporting back a status per job. Only sites you allowed are filled this way.
// "Watch it work" fills one tab at a time in front of you, typing visibly, with a Stop button on the page.
//
// lab:start
// LinkedIn / Handshake job search (opt-in, test build only): reads a job search in your own browser at a human pace
// and hands each job to your dashboard, where the AI reviews it. The store build has no access to either site.
// Fill selected on a Handshake posting presses "Apply externally" and fills the bank's form it opens.
//
// lab:end
// The job page never talks to the extension: it only gets values typed into its fields.
import { getDashboard } from "./settings.js";
import { loginFor } from "./vault.js";
import {
  clickNext,
  fillForm,
  isBlockedSite,
  isMultiPageSite,
  loginState,
  pageState,
  reactList,
  reactReady,
  scanForm,
  signIn,
  sitePattern,
  startApplication,
  stopRequested,
  switchToSignIn,
} from "./sites/apply.js";
// lab:start
import { saveLogin, vaultStatus } from "./vault.js";
import { createAccount, switchToCreateAccount } from "./sites/apply.js";
import { captureLinkedInJob, isLinkedInWall, linkedinJobsUrl, readLinkedInJobs, readLinkedInPeople, readLinkedInProfile } from "./sites/linkedin.js";
import { runFill, runTask, gateOf, paced } from "./agent/agent.js";
import { careful } from "./pace.js";
import { scheduleDraftInPage } from "./sites/gmailSchedule.js";
import { PORTAL_URL, openEmailSignIn, readWorkdayStatus } from "./sites/workdayStatus.js";
import { captureHandshakeJob, clickApplyExternally, handshakeJobUrl, handshakePage, isHandshake, isHandshakeWall, readHandshakeJobs } from "./sites/handshake.js";
// lab:end
import { consentGiven, watchConsent } from "./consent.js";
// gmail-track:start
// Tracking never opens a tab: with no Coverage tab open its calls fail fast and wait in the outbox.
const askQuiet = (type, payload) => askDashboard(type, payload, { create: false });
import { GMAIL_ORIGIN, TRACKING_TYPES, flushOutbox, fromGmail, syncPixelKey, watchGmailScript } from "./tracking.js";
// gmail-track:end

const progress = (tabId, text) => chrome.runtime.sendMessage({ type: "autofill-progress", tabId, text }).catch(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// lab:start
const LINKEDIN = "https://www.linkedin.com/*";
const HANDSHAKE = "https://*.joinhandshake.com/*";
// lab:end

/**
 * The open Coverage tab (or a new one), with its bridge answering. Tabs are found by asking each one: only the bridge
 * script answers, with its page's origin (the extension can't read other tabs' addresses, and doesn't need to).
 */
// Every status report, plan and lookup goes through the dashboard tab, so finding it is on the hot path: it used to ask
// every open tab, one after another, on every call (dozens of round trips with a full tab strip). Now the last tab
// that answered is asked first, and a search asks all tabs at once (owner, 2026-10-28: "slow and memory intensive").
let dashTabId = null;
async function dashboardTab({ create = true } = {}) {
  const dashboard = await getDashboard();
  const ping = (id) => chrome.tabs.sendMessage(id, { to: "dashboard", type: "ping" }).then((r) => r?.ok === true && r.origin === dashboard, () => false);
  if (dashTabId === null) dashTabId = (await chrome.storage.session.get("dashTab")).dashTab ?? null;
  if (dashTabId !== null && (await ping(dashTabId))) {
    const t = await chrome.tabs.get(dashTabId).catch(() => null);
    if (t) return t;
  }
  const tabs = (await chrome.tabs.query({})).filter((t) => !t.discarded && /^https?:/.test(t.url ?? "https:"));
  const hits = await Promise.all(tabs.map((t) => ping(t.id)));
  let found = tabs.find((_, i) => hits[i]);
  if (!found && create) {
    const t = await chrome.tabs.create({ url: `${dashboard}/applications`, active: false });
    for (let i = 0; i < 40 && !found; i++) {
      await sleep(500);
      if (await ping(t.id)) found = t;
    }
  }
  if (!found) throw new Error(`Couldn't reach Coverage at ${dashboard}. Open your dashboard in a tab and try again.`);
  dashTabId = found.id;
  await chrome.storage.session.set({ dashTab: found.id });
  return found;
}

async function askDashboard(type, payload, { create = true } = {}) {
  const tab = await dashboardTab({ create });
  const res = await chrome.tabs.sendMessage(tab.id, { to: "dashboard", type, payload });
  if (!res?.ok) throw new Error(res?.error || "Coverage didn't answer.");
  return res.result;
}

/** The plan comes from the dashboard, but check it against what was scanned before typing anything. */
function checkPlan(plan, fields) {
  const byId = new Map(fields.map((f) => [f.id, f]));
  return (Array.isArray(plan?.items) ? plan.items : []).flatMap((it) => {
    const f = it && byId.get(it.id);
    if (!f) return [];
    const out = { id: f.id, label: f.label, source: it.source === "ai" ? "ai" : "profile" };
    if (it.fileData) {
      if (f.kind !== "file" || typeof it.fileData.base64 !== "string" || it.fileData.base64.length > 11_000_000) return [];
      return [{ ...out, fileData: { name: String(it.fileData.name).slice(0, 200), type: String(it.fileData.type).slice(0, 100), base64: it.fileData.base64 } }];
    }
    if (typeof it.checked === "boolean") return [{ ...out, checked: it.checked, value: typeof it.value === "string" ? it.value.slice(0, 10) : undefined }];
    if (typeof it.value !== "string") return [];
    if (["select", "radio", "checkboxes", "listbox"].includes(f.kind)) {
      const opt = f.options?.find((o) => o.value === it.value);
      if (!opt) return [];
      return [{ ...out, value: it.value, optionLabel: opt.label }];
    }
    const alts = Array.isArray(it.alts) ? it.alts.filter((a) => typeof a === "string").map((a) => a.slice(0, 100)).slice(0, 8) : undefined;
    // School searches: what to type, in order, and only accept a real match (the dashboard's schoolNames).
    const search = Array.isArray(it.search) ? it.search.filter((a) => typeof a === "string").map((a) => a.slice(0, 100)).slice(0, 4) : undefined;
    return [{ ...out, value: it.value.slice(0, 20000), ...(f.kind === "typeahead" && alts ? { alts } : {}), ...(f.kind === "typeahead" && search ? { search, strict: it.strict === true } : {}) }];
  });
}

/**
 * Scan every frame we may read (the page itself, plus forms embedded from an application site you allowed) and
 * use the one with the most fields. Frames we have no access to are skipped.
 */
async function scanBest(tabId) {
  let results;
  try {
    results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: scanForm });
  } catch {
    results = await chrome.scripting.executeScript({ target: { tabId }, func: scanForm });
  }
  const ok = results.filter((r) => r.result && Array.isArray(r.result.fields));
  const top = ok.find((r) => r.frameId === 0)?.result;
  const best = ok.reduce((a, r) => (!a || r.result.fields.length > a.result.fields.length ? r : a), null);
  return { frameId: best?.frameId ?? 0, scan: best?.result, frames: top?.frames ?? [] };
}

/** One page: scan → plan (in your Coverage tab) → fill. `opts`: { jobId, watch, batch } for Fill selected. */
async function fillPage(tabId, confirmed, opts = {}) {
  const tab = await chrome.tabs.get(tabId);
  const dashboard = await getDashboard();
  if (!/^https?:\/\//.test(tab.url ?? "")) throw new Error("Open the application page first.");
  if (isBlockedSite(tab.url)) throw new Error("Autofill doesn't run on LinkedIn. Click Apply there (not Easy Apply) to get to the bank's own form.");
  if (tab.url.startsWith(dashboard)) throw new Error("That's your Coverage tab. Open the job application, then click Autofill there.");

  progress(tabId, "Reading the form…");
  // The caller just read this page (Fill selected checks what's on it first): not read twice.
  const { frameId, scan, frames } = opts.scanned ?? (await scanBest(tabId));
  if (!scan?.fields?.length) {
    // The form is embedded from another site: allow that site (if it's an application system) and try again.
    const frame = frames.find((f) => sitePattern(f)) ?? frames[0];
    if (frame) throw new Error(`FRAME:${frame}`);
    const seen = scan?.seen;
    if (seen?.error) throw new Error(`Couldn't read this form (${seen.error}). Reload the page and try again, and tell Coverage's developer this message.`);
    if (seen && seen.inputs + seen.dropdowns > 0)
      throw new Error(`Found ${seen.inputs} inputs and ${seen.dropdowns} dropdowns, but none look fillable (hidden or disabled). Close any open popup on the page, scroll the form into view and try again.`);
    throw new Error("No form fields on this page. Open the application form itself (after any 'Apply' button).");
  }

  let auto = false;
  // lab:start
  auto = await autoMode();
  // lab:end
  progress(tabId, `Found ${scan.fields.length} fields. Asking Coverage what goes in them…`);
  const ask = {
    url: scan.url,
    title: scan.title,
    pageText: scan.text,
    fields: scan.fields,
    confirmed: !!confirmed || auto,
    // Auto mode: the plan ticks the consent / privacy boxes too.
    auto,
    ...(opts.jobId ? { jobId: opts.jobId, batch: true } : {}),
  };
  // Resume first (below): only your saved info is asked for then, no AI, since the page is read again right after.
  const uploads = !opts.resumeDone && isMultiPageSite(scan.url) && scan.fields.some((f) => f.kind === "file" && !f.filled);
  let plan = uploads ? await askDashboard("plan", { ...ask, stages: true, rulesOnly: true }) : null;
  const resumeFirst = !!plan?.items?.some((i) => i.fileData) && plan.items.length > 1;
  // In stages: what your saved info answers comes back at once and is typed while the AI writes the rest (planMore).
  if (!resumeFirst) plan = await askDashboard("plan", { ...ask, stages: true });

  // Still the same page? (A redirect while the AI was writing would put the answers somewhere else.)
  const now = await chrome.tabs.get(tabId);
  if (frameId === 0 && new URL(now.url).origin !== new URL(scan.url).origin) throw new Error("The page changed while answers were being written. Click Autofill again.");

  progress(tabId, "Filling…");
  let items = checkPlan(plan, scan.fields);
  // Resume first (owner, 2026-10-26): on sites that read the resume into the form (Workday's experience / education),
  // upload it, give the site a moment to parse it, then look at the page again and fill the rest from there.
  const fill = async (list, review) => (await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: fillForm, args: [list, { watch: !!opts.watch, ...review }] }))[0]?.result;
  if (resumeFirst) {
    progress(tabId, "Uploading your resume first (the site fills your experience from it)…");
    await fill(items.filter((i) => i.fileData), { skipped: [] });
    // Give the site time to read the resume: until it stops showing a spinner and changing (at most 12 s).
    await settled(tabId, { frameId, min: 1200, quiet: 500, max: 12_000 });
    return fillPage(tabId, true, { ...opts, scanned: undefined, resumeDone: true });
  }
  const shape = (list) => (Array.isArray(list) ? list : []).slice(0, 40).map((s) => ({ id: s.id, label: String(s.label ?? "").slice(0, 200), why: String(s.why ?? "").slice(0, 300) }));
  let skipped = shape(plan.skipped);
  let aiError = plan.ai?.error;
  const first = await fill(items, { skipped, pending: !!plan.more });
  let filled = first?.filled ?? 0;
  const failed = [...(first?.failed ?? [])];
  let stopped = !!first?.stopped;
  // The AI's part, typed as each piece is ready (option picks in about a second, written answers after).
  let more = typeof plan.more === "string" ? plan.more : null;
  while (more && !stopped) {
    progress(tabId, "Your saved info is in. Writing the open questions…");
    const next = await askDashboard("planMore", { token: more });
    const at = await chrome.tabs.get(tabId);
    if (frameId === 0 && new URL(at.url).origin !== new URL(scan.url).origin) throw new Error("The page changed while answers were being written. Click Autofill again.");
    const extra = checkPlan(next, scan.fields).filter((x) => !items.some((i) => i.id === x.id));
    skipped = [...skipped.filter((x) => !extra.some((e) => e.id === x.id)), ...shape(next.skipped)].slice(0, 40);
    aiError = next.ai?.error ?? aiError;
    more = typeof next.more === "string" ? next.more : null;
    if (!extra.length && more) continue;
    items = [...items, ...extra];
    const r = await fill(extra, { skipped, before: filled, pending: !!more });
    filled += r?.filled ?? 0;
    failed.push(...(r?.failed ?? []));
    stopped = !!r?.stopped;
  }
  const required = new Set(scan.fields.filter((f) => f.required).map((f) => f.id));
  const failedRequired = failed.filter((x) => scan.fields.some((f) => f.label === x.label && f.required));
  return {
    job: plan.job ?? null,
    filled,
    failed,
    skipped,
    stopped,
    // Required questions still empty after this page (a multi-page run stops here so you can answer them).
    needsYou: [...skipped.filter((s) => required.has(s.id)).map((s) => s.label), ...failedRequired.map((x) => x.label)],
    aiError,
    ai: items.filter((i) => i.source === "ai").length,
    frameId,
    url: scan.url,
    at: Date.now(),
  };
}

async function remember(tabId, result) {
  const multi = isMultiPageSite(result.url);
  const pattern = sitePattern(result.url);
  const allowed = pattern ? await chrome.permissions.contains({ origins: [pattern] }) : false;
  const r = { ...result, multi, pattern, allowed };
  await chrome.storage.session.set({ [`autofill:${tabId}`]: r });
  return r;
}

// lab:start
/**
 * Auto mode, from the toolbar button: get from wherever the tab is to the form (sign in with a saved login, create an
 * account, open the application from the job page). Returns a note when it needs you.
 */
async function reachForm(tabId) {
  let tries = 0;
  let created = false;
  let started = false;
  for (let step = 0; step < 6; step++) {
    const tab = await chrome.tabs.get(tabId);
    const ls = await inTab(tabId, loginState).catch(() => null);
    if (ls?.kind === "signin" || ls?.kind === "signup") {
      const cred = await loginFor(tab.url);
      if (cred.username && ls.kind === "signup" && ls.signInSwitch && tries < 2) {
        await inTab(tabId, switchToSignIn);
        await pastLogin(tabId, "signup", 3000);
      } else if (cred.username && ls.kind === "signin" && tries < 2) {
        progress(tabId, "Signing in with your saved login…");
        await inTab(tabId, signIn, [cred.username, cred.password, new URL(tab.url).origin]);
        await pastLogin(tabId, "signin");
      } else if (!cred.username && ls.kind === "signin" && !created) {
        if (!(await inTab(tabId, switchToCreateAccount))?.clicked) return "Sign in in this tab, then press Autofill again.";
        progress(tabId, "No account here yet: opening Create Account…");
        await pastLogin(tabId, "signin", 4000);
      } else if (!cred.username && ls.kind === "signup" && !created) {
        created = true;
        const made = await makeAccount(tabId, tab.url, { id: "" });
        if (!made.clicked) return made.why;
        progress(tabId, "Created an account (password saved in your saved logins)…");
        await pastLogin(tabId, "signup");
      } else return "Sign in in this tab, then press Autofill again.";
      tries++;
      continue;
    }
    if (ls?.kind === "verify") return "Verify your email (the link in your inbox), sign in, then press Autofill again.";
    const { scan } = await scanBest(tabId);
    if ((scan?.fields?.length ?? 0) >= 3 || started) return null;
    started = true;
    const label = await openApplication(tabId);
    if (!label) return null;
    progress(tabId, `Opened the application (${label})…`);
  }
  return null;
}
// lab:end

/** Press the job page's Apply (rules: Workday, Lever, any "Apply now" button or link). The label, or null. */
async function openApplication(tabId) {
  const before = await inTab(tabId, pageState).catch(() => null);
  const s = await inTab(tabId, startApplication).catch(() => null);
  if (!s?.clicked && !s?.href) return null;
  if (s.href) await chrome.tabs.update(tabId, { url: s.href });
  await settled(tabId, { from: before?.sig, max: 6000 });
  return s.label;
}

async function autofill(tabId, confirmed) {
  let auto = false;
  // lab:start
  auto = await autoMode();
  if (auto) {
    const why = await reachForm(tabId);
    if (why) throw new Error(why);
  }
  // lab:end
  let r = await remember(tabId, await fillPage(tabId, confirmed || auto));
  // lab:start
  // Auto mode: the next pages too (Workday), without stopping to read AI drafts (you read the review page).
  if (auto && r.multi && !r.stopped && (await hasAccess(r.url))) r = await remember(tabId, await continuePages(tabId, { batch: true }));
  // The toolbar button gets the same backup as Fill selected: the AI agent finishes what the rules / Jev / the
  // answer model left (it runs on after the popup closes; its steps show on the page).
  if (needsAgent(r) && (await agentModel())) {
    const tab = await chrome.tabs.get(tabId);
    void agentFinish(tabId, { id: r.job?.id ?? "", url: tab.url })
      .catch(() => {})
      .finally(() => detachDebugger(tabId));
    return { ...r, agent: true };
  }
  // lab:end
  return r;
}

async function waitForNextPage(tabId, frameId, before) {
  const st = await settled(tabId, { from: before.sig, frameId, errors: before.errors, max: 20_000 });
  if (st.error) return { st, error: st.error };
  return st.timeout ? { error: "The next page didn't load. Check the form and click Autofill again." } : { st };
}

/**
 * Workday: press Next and fill each following page, stopping at anything that needs you or the review page.
 * `opts.batch` (Fill selected): AI drafts don't stop it (you read everything on the review page), Stop on the page does.
 */
async function continuePages(tabId, opts = {}) {
  const key = `autofill:${tabId}`;
  let last = (await chrome.storage.session.get(key))[key];
  if (!last) throw new Error("Fill this page first.");
  if (!last.multi) throw new Error("Page-by-page filling is for Workday applications.");
  if (!(await hasAccess(last.url))) throw new Error("Allow Coverage on this site first (button above).");
  const frameIds = [last.frameId ?? 0];
  for (let step = 0; step < 10; step++) {
    if (last.stopped) return { ...last, stop: "You pressed Stop." };
    if (last.needsYou?.length) return { ...last, stop: `This page needs you: ${last.needsYou.slice(0, 3).join(", ")}${last.needsYou.length > 3 ? "…" : ""}` };
    if (last.ai && !opts.batch) return { ...last, stop: "This page has AI-drafted answers: read them, then click Continue again." };
    const [{ result: before }] = await chrome.scripting.executeScript({ target: { tabId, frameIds }, func: pageState });
    if (!before) throw new Error("The page changed. Click Autofill again.");
    if (before.review) return { ...last, review: true, stop: "Reached the review page. Check everything and submit it yourself." };
    progress(tabId, "Going to the next page…");
    const [{ result: click }] = await chrome.scripting.executeScript({ target: { tabId, frameIds }, func: clickNext });
    if (!click.clicked) return { ...last, stop: click.why };
    const next = await waitForNextPage(tabId, frameIds[0], before);
    if (next.error) return { ...last, stop: `The site said: ${next.error}` };
    if (next.st.review) {
      last = await remember(tabId, { ...last, filled: 0, failed: [], skipped: [], needsYou: [], ai: 0 });
      return { ...last, review: true, stop: "Reached the review page. Check everything and submit it yourself." };
    }
    progress(tabId, `Page ${step + 2}: filling…`);
    last = await remember(tabId, await fillPage(tabId, true, { ...opts, scanned: undefined }));
  }
  return { ...last, stop: "Stopped after 10 pages. Check where it is and continue yourself." };
}

/* ---------------- Fill selected (from the dashboard) ---------------- */

const batchKey = (tabId) => `batch:${tabId}`;
const report = (jobId, status, note, needs) => askDashboard("fillStatus", { jobId, status, note, needs }).catch(() => {});

/** Does the extension have access to this page's site (an application site you allowed in Options or the popup)? */
async function hasAccess(url) {
  try {
    return await chrome.permissions.contains({ origins: [`${new URL(url).origin}/*`] });
  } catch {
    return false;
  }
}

/**
 * Wait until a page is ready to work on: loaded, taken over by its own scripts, something to fill or press on it, and
 * no longer changing. This replaced fixed waits (2.5 s after opening, 3.5 s after Apply, 5 s after an account…): a quick
 * page costs a fraction of a second and a slow one gets longer than it used to. `from` = the page before a click
 * (pageState's sig): waits for a different one. Returns the page's state; `timeout` when `max` ran out first.
 */
async function settled(tabId, { from, frameId = 0, min = 0, quiet = 240, max = 8000, errors } = {}) {
  const t0 = Date.now();
  let last = "";
  let since = 0;
  let st = null;
  for (;;) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw new Error("The tab was closed.");
    const age = Date.now() - t0;
    const cur = tab.status === "complete" || age > 6000 ? await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: pageState }).then(([r]) => r?.result, () => null) : null;
    if (cur) {
      st = cur;
      // An error message that wasn't there before the click (or is still there a moment after it).
      if (errors && cur.errors.length && cur.sig === from && (cur.errors.join() !== errors.join() || age > 900)) return { ...cur, error: cur.errors.join(" · ") };
      const key = `${tab.url}|${cur.sig}|${cur.size}`;
      if (key !== last) {
        last = key;
        since = Date.now();
      }
      const moved = from === undefined || cur.sig !== from;
      // Nothing to fill or press yet (an app still starting up): up to the 2.5 s every page used to get.
      if (moved && !cur.busy && age >= min && Date.now() - since >= quiet && (cur.enough || age >= 2500)) {
        const ready = await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: reactReady, world: "MAIN" }).then(([r]) => r?.result !== false, () => true);
        if (ready || age >= 5000) return cur;
      }
    }
    if (Date.now() - t0 > max) return { ...(st ?? {}), timeout: true };
    await sleep(70);
  }
}

/** After pressing Sign in / Create Account: until the page is no longer that form, then until it settles. */
async function pastLogin(tabId, kind, max = 8000) {
  const end = Date.now() + max;
  while (Date.now() < end) {
    await sleep(200);
    const ls = await inTab(tabId, loginState).catch(() => null);
    if (ls && ls.kind !== kind) break;
  }
  await loaded(tabId);
  await settled(tabId, { max: 6000 });
}

async function loaded(tabId) {
  for (let i = 0; i < 300; i++) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) throw new Error("The tab was closed.");
    if (t.status === "complete") return t;
    await sleep(100);
  }
  return chrome.tabs.get(tabId);
}

// lab:start
/* ---------------- real clicks and typing (test build, 1.11; owner 2026-10-26) ----------------
 * Greenhouse's dropdowns (react-select) and similar widgets ignore script-made events: a dispatched mousedown /
 * keydown / input never opens them (checked on a live Greenhouse form). Chrome's debugging protocol delivers input
 * exactly like a person's mouse and keyboard, and works in background tabs. The page scripts Coverage injects ask for
 * it ("cov-click" / "cov-type" / "cov-key"); Chrome shows "Coverage started debugging this browser" while a tab is
 * attached. The store build has no "debugger" permission, so there the page scripts fall back to dispatched events. */

const attached = new Set();
const attaching = new Map();
const canDebug = () => typeof chrome.debugger?.attach === "function";

async function cdp(tabId, method, params) {
  if (!attached.has(tabId)) {
    // One attach per tab, even when two calls ask at once (the cursor and the click it goes with).
    if (!attaching.has(tabId)) attaching.set(tabId, chrome.debugger.attach({ tabId }, "1.3").then(() => attached.add(tabId)).finally(() => attaching.delete(tabId)));
    await attaching.get(tabId);
  }
  return chrome.debugger.sendCommand({ tabId }, method, params);
}
async function detachDebugger(tabId) {
  if (!attached.has(tabId)) return;
  attached.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
}
if (canDebug()) chrome.debugger.onDetach.addListener((src) => attached.delete(src.tabId));
chrome.tabs.onRemoved.addListener((tabId) => attached.delete(tabId));

/**
 * The cursor you see (owner, 2026-11-23: "it doesn't show the cursor, it just randomly clicks / disappears"): CDP input
 * is invisible, so before each real click an arrow glides from its last spot to the target and pulses, then the click
 * lands there. Drawn in the page (pointer-events: none, so it never takes the click), gone 6 s after the last action.
 */
const CURSOR_JS = (x, y, ms) => `(() => {
  const id = "__coverage_cursor";
  let c = document.getElementById(id);
  if (!c) {
    c = document.createElement("div");
    c.id = id;
    c.setAttribute("aria-hidden", "true");
    c.style.cssText = "position:fixed;left:0;top:0;width:24px;height:24px;pointer-events:none;z-index:2147483647;transform:translate(" + (innerWidth / 2) + "px," + (innerHeight / 2) + "px)";
    c.innerHTML = '<span style="position:absolute;left:-12px;top:-12px;width:24px;height:24px;border-radius:50%;border:2px solid #1f7a5c;opacity:0;transform:scale(.3);transition:opacity 220ms,transform 220ms"></span><svg width="24" height="24" viewBox="0 0 24 24" style="position:absolute;left:-3px;top:-2px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))"><path d="M4 2.5l6.8 18.2 2.5-7.3 7.4-2.6z" fill="#0e1a2b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    void c.offsetWidth;
  }
  c.style.transition = "transform ${ms}ms cubic-bezier(.2,.8,.2,1)";
  c.style.transform = "translate(${x}px,${y}px)";
  const ring = c.firstElementChild;
  clearTimeout(window.__covCursorPulse);
  window.__covCursorPulse = setTimeout(() => {
    ring.style.opacity = "1"; ring.style.transform = "scale(1)";
    setTimeout(() => { ring.style.opacity = "0"; ring.style.transform = "scale(.3)"; }, 260);
  }, ${Math.max(ms - 20, 0)});
  clearTimeout(window.__covCursorBye);
  window.__covCursorBye = setTimeout(() => c.remove(), 6000);
  return true;
})()`;
async function showCursor(tabId, x, y) {
  // At the "Careful" speed (Options) the click waits for the cursor to get there; otherwise it's drawn alongside, and
  // costs nothing (it was 430 ms before every click: about 20 s of a Greenhouse form).
  const slow = await careful();
  const draw = cdp(tabId, "Runtime.evaluate", { expression: CURSOR_JS(Math.round(x), Math.round(y), slow ? 380 : 90) }).catch(() => {});
  if (!slow) return;
  await draw;
  await sleep(430);
}

async function trustedClick(tabId, x, y) {
  await showCursor(tabId, x, y);
  const at = { x: Math.round(x), y: Math.round(y) };
  // Not waited for: Chrome answers a move at the page's next frame, slow in a window behind yours. Order is kept.
  void cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseMoved", ...at }).catch(() => {});
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", buttons: 1, clickCount: 1 });
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", buttons: 0, clickCount: 1 });
}
const KEYS = { Enter: 13, ArrowDown: 40, ArrowUp: 38, Escape: 27, Tab: 9, Backspace: 8 };
async function trustedKey(tabId, key) {
  const code = KEYS[key];
  if (!code) return;
  for (const type of ["rawKeyDown", "keyUp"]) await cdp(tabId, "Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
}
/** Real input for a page script (top frame only: its coordinates are the tab's). */
async function trustedInput(msg, sender) {
  if (!canDebug() || !sender.tab?.id || sender.frameId !== 0) return false;
  const tabId = sender.tab.id;
  if (msg.type === "cov-click" && Number.isFinite(msg.x) && Number.isFinite(msg.y)) await trustedClick(tabId, msg.x, msg.y);
  else if (msg.type === "cov-type" && typeof msg.text === "string") {
    // Long answers go in pieces (it used to stop at 500 characters, cutting essay answers off mid-word).
    const text = msg.text.slice(0, 12000);
    for (let i = 0; i < text.length; i += 400) await cdp(tabId, "Input.insertText", { text: text.slice(i, i + 400) });
  }
  else if (msg.type === "cov-key" && typeof msg.key === "string") await trustedKey(tabId, msg.key);
  else return false;
  return true;
}

/* ---------------- accounts (opt-in, test build; owner 2026-10-26) ---------------- */

/**
 * Auto mode (extension Options, test build; owner 2026-10-28: 'a mode like "dangerously skip permissions"'): off
 * unless you turn it on. With it on, Coverage doesn't stop to ask: it opens the application from the job page (Apply /
 * Apply Now, else the AI agent finds the way in), creates accounts with a generated password kept in your saved logins
 * (which stay unlocked on this device), ticks the data-privacy / terms / consent boxes, fills sites that aren't
 * tracked jobs without the "fill this site?" check, and keeps going page after page. It still never presses the final
 * Submit: you read the review page and submit it yourself.
 */
async function autoMode() {
  const { autoMode: on } = await chrome.storage.local.get("autoMode");
  return on === true;
}

/** "Create accounts for me" (extension Options), or Auto mode: off unless you turned one on. */
async function autoAccountsOn() {
  const { autoAccounts, autoMode: auto } = await chrome.storage.local.get(["autoAccounts", "autoMode"]);
  return autoAccounts === true || auto === true;
}
// lab:end

/**
 * How many applications fill at once in the background (Options; default 2). Each is a full browser tab (a Workday
 * form is several hundred MB), so 4 at once was heavy on a laptop that's also running other work.
 */
async function fillWidth() {
  const { fillWidth: n } = await chrome.storage.local.get("fillWidth");
  return [1, 2, 3, 4].includes(Number(n)) ? Number(n) : 2;
}

// lab:start
/** A strong password: 20 characters with upper / lower / digit / symbol (what application sites require). */
function newPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%*?"];
  const all = sets.join("");
  const pick = (chars) => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length];
  const out = [...sets.map(pick), ...Array.from({ length: 16 }, () => pick(all))];
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

/**
 * Create an account on this site: your email and name from Coverage (My info), a new password saved to your vault
 * first (so it's never lost), then the site's own create-account form. Returns { clicked } or { why }.
 */
async function makeAccount(tabId, url, job) {
  const st = await vaultStatus();
  if (!st.on || !st.hasPin) return { why: "To create accounts, turn on saved logins (extension Options) so the password Coverage makes is kept." };
  if (!st.unlocked) return { why: "Unlock your saved logins (extension Options → enter your PIN) so Coverage can save the new password, then press Fill again." };
  const me = await askDashboard("accountInfo", {}).catch(() => null);
  if (!me?.email) return { why: "Add your email in Applications → My info, then press Fill again." };
  const password = newPassword();
  const origin = new URL(url).origin;
  await saveLogin(url, me.email, password);
  const r = await inTab(tabId, createAccount, [me.email, password, me.firstName ?? "", me.lastName ?? "", origin]);
  await askDashboard("accountCreated", { jobId: job.id, origin, email: me.email, clicked: !!r?.clicked }).catch(() => {});
  return r?.clicked ? { clicked: true } : { why: r?.why ?? "Filled the account form; press Create Account in that tab." };
}
// lab:end

/** All of a batch's tabs go in one "Coverage" tab group in the dashboard's window. */
async function addToGroup(tabId) {
  try {
    const { batchGroup } = await chrome.storage.session.get("batchGroup");
    const tab = await chrome.tabs.get(tabId);
    const group = batchGroup && (await chrome.tabGroups.get(batchGroup).catch(() => null));
    // Only the group in this tab's window (grouping into another window's group would move the tab there).
    const ok = group && group.windowId === tab.windowId;
    const groupId = await chrome.tabs.group(ok ? { groupId: batchGroup, tabIds: [tabId] } : { tabIds: [tabId] });
    if (!ok) {
      await chrome.tabGroups.update(groupId, { title: "Coverage", color: "green" });
      await chrome.storage.session.set({ batchGroup: groupId });
    }
  } catch {
    // Grouping is a nicety: the fill works without it.
  }
}

const inTab = async (tabId, func, args = []) => (await chrome.scripting.executeScript({ target: { tabId }, func, args }))[0]?.result;

/**
 * Drives one tracked job's tab from wherever it is (job page, sign-in, form) to its review page. Returns when it's
 * done or when it needs you; a tab waiting for you to sign in is picked up again by itself (onUpdated below).
 */
async function drive(tabId, job) {
  const key = batchKey(tabId);
  await chrome.storage.session.set({ [key]: { ...job, stage: "filling" } });
  const wait = async (status, note) => {
    await chrome.storage.session.set({ [key]: { ...job, stage: "waiting" } });
    return report(job.id, status, note);
  };
  let signInTries = 0;
  let started = false;
  // lab:start
  let created = false;
  let verifyTries = 0;
  const since = Date.now();
  // lab:end
  for (let step = 0; step < 12; step++) {
    if (await inTab(tabId, stopRequested)) return report(job.id, "stopped", "You pressed Stop on the page.");
    let tab = await chrome.tabs.get(tabId);
    // lab:start
    if (isHandshake(tab.url) && !isHandshakeWall(tab.url)) {
      progress(tabId, "Pressing Apply externally on Handshake…");
      const h = await handshakeHandOff(tabId, job);
      if (h.needs) return wait("needs_you", h.needs);
      if (h.error) return wait("needs_you", h.error);
      if (h.tabId !== tabId) return drive(h.tabId, job);
      tab = await chrome.tabs.get(tabId);
    }
    // lab:end
    if (!(await hasAccess(tab.url)))
      return wait("access", `The application moved to ${new URL(tab.url).hostname}. Allow that site in the extension's Options, then press Fill again.`);
    const ls = await inTab(tabId, loginState);
    if (ls?.kind === "signin" || ls?.kind === "signup") {
      const cred = await loginFor(tab.url);
      if (ls.kind === "signup" && cred.username && ls.signInSwitch && signInTries < 2) {
        await inTab(tabId, switchToSignIn);
        signInTries++;
        await pastLogin(tabId, "signup", 3000);
        continue;
      }
      // lab:start
      // A sign-in page and no saved login for this site: open its "Create Account" (Workday shows sign-in first).
      if (ls.kind === "signin" && !cred.username && !created && signInTries === 0 && (await autoAccountsOn())) {
        const sw = await inTab(tabId, switchToCreateAccount);
        if (sw?.clicked) {
          signInTries++;
          progress(tabId, "No account here yet: opening Create Account…");
          await pastLogin(tabId, "signin", 4000);
          continue;
        }
      }
      // No account here yet: create one (opt-in), with a password saved to your vault BEFORE it's used.
      if (ls.kind === "signup" && !cred.username && !created && (await autoAccountsOn())) {
        const made = await makeAccount(tabId, tab.url, job);
        created = true;
        if (made.clicked) {
          progress(tabId, "Created an account (password saved in your vault)…");
          await pastLogin(tabId, "signup");
          continue;
        }
        return wait("account", made.why);
      }
      // lab:end
      if (ls.kind === "signup") return wait("account", `${new URL(tab.url).hostname} wants an account. Create it in that tab (Chrome can make and save the password); Coverage carries on once you're in.`);
      if (cred.username && signInTries < 2) {
        progress(tabId, "Signing in with your saved login…");
        const r = await inTab(tabId, signIn, [cred.username, cred.password, new URL(tab.url).origin]);
        signInTries++;
        if (r?.clicked) {
          await pastLogin(tabId, "signin");
          continue;
        }
      }
      const why = {
        locked: "Unlock your saved logins (extension Options), or sign in in that tab. Coverage carries on once you're in.",
        off: "Sign in in that tab (Chrome fills your saved password with one click). Coverage carries on once you're in.",
        none: "Sign in in that tab. Coverage carries on once you're in (save this login in the extension's Options to skip this next time).",
        several: "You saved more than one login for this site: sign in in that tab. Coverage carries on once you're in.",
      }[cred.why] ?? "Sign in in that tab. Coverage carries on once you're in.";
      return wait("signin", signInTries ? "Your saved login didn't get in. Sign in in that tab; Coverage carries on once you're in." : why);
    }
    if (ls?.kind === "verify") {
      // lab:start
      // The site emailed a verification link: your Coverage tab finds it in Gmail; it's opened here, then sign-in
      // (saved login) and the application carry on.
      if (verifyTries < 2 && (await autoAccountsOn())) {
        verifyTries++;
        await report(job.id, "filling", "Waiting for the verification email (Coverage checks your Gmail)…");
        const link = await askDashboard("verifyLink", { jobId: job.id, url: tab.url, since }).catch(() => null);
        if (typeof link === "string" && /^https:\/\//.test(link)) {
          progress(tabId, "Opening the verification link…");
          await chrome.tabs.update(tabId, { url: link });
          await settled(tabId, { min: 1500, quiet: 800, max: 10_000 });
          // Back to the job (verification pages land on the site's home or sign-in page).
          await chrome.tabs.update(tabId, { url: job.url });
          await settled(tabId, { min: 500 });
          continue;
        }
      }
      // lab:end
      return wait("account", "Verify your email (check your inbox), then sign in in that tab. Coverage carries on once you're in.");
    }

    const scanned = await scanBest(tabId);
    const { scan } = scanned;
    if ((scan?.fields?.length ?? 0) < 3 && !started) {
      // Still the job description: open the application (Workday Apply → Apply Manually, Lever's apply link).
      started = true;
      const label = await openApplication(tabId);
      if (label) {
        progress(tabId, `Opened the application (${label})…`);
        continue;
      }
    }
    if (!scan?.fields?.length) {
      // lab:start
      // No form the rules can read (a careers page with its own Apply flow, an unusual site): the AI agent takes it.
      const run = await agentFinish(tabId, job);
      if (run) {
        await chrome.storage.session.remove(key);
        return agentReport(job, run, "");
      }
      // lab:end
      await chrome.storage.session.remove(key);
      return report(job.id, "error", "No application form on that page. Open it there and use the Coverage icon.");
    }

    let r = await remember(tabId, await fillPage(tabId, true, { jobId: job.id, watch: job.watch, scanned }));
    if (r.multi && !r.stopped) r = await continuePages(tabId, { jobId: job.id, watch: job.watch, batch: true });
    if (r.stopped) {
      await chrome.storage.session.remove(key);
      return report(job.id, "stopped", "You pressed Stop on the page.");
    }
    // lab:start
    // The AI agent is the backup (owner, 2026-10-26: "use the other frameworks for most of the stuff"): it only runs
    // when the rules, Jev and the answer model left something it could do.
    const run = needsAgent(r) ? await agentFinish(tabId, job) : null;
    if (run) {
      await chrome.storage.session.remove(key);
      return agentReport(job, run, `Rules filled ${r.filled ?? 0} field${r.filled === 1 ? "" : "s"}.`);
    }
    // lab:end
    await chrome.storage.session.remove(key);
    if (r.needsYou?.length) return report(job.id, "needs_you", `${r.needsYou.length} required question${r.needsYou.length === 1 ? "" : "s"} left for you.`, r.needsYou.slice(0, 10));
    if (r.review || !r.multi)
      return report(job.id, "ready", `${r.multi ? "On the review page" : `Filled ${r.filled} field${r.filled === 1 ? "" : "s"}`}${r.ai ? " (AI drafts to read)" : ""}. Check it and submit it yourself.`);
    return report(job.id, "needs_you", r.stop || "Stopped before the review page: carry on in that tab.");
  }
  return report(job.id, "error", "Gave up after too many steps. Carry on in that tab.");
}

/**
 * Where a background batch runs (owner, 2026-10-26: "running in the background of my work"): its own window, opened
 * behind yours, so the applications aren't hidden tabs Chrome slows to a crawl in the window you're using. Keep it
 * open (not minimized: Chrome pauses minimized windows). Watching fills in your window instead.
 */
async function batchWindow() {
  const { batchWin } = await chrome.storage.session.get("batchWin");
  if (batchWin && (await chrome.windows.get(batchWin).catch(() => null))) return batchWin;
  const w = await chrome.windows.create({ focused: false, state: "normal", width: 1280, height: 900 });
  await chrome.storage.session.set({ batchWin: w.id, batchGroup: null });
  return w.id;
}

async function fillOne(job, active) {
  const windowId = active ? (await dashboardTab()).windowId : await batchWindow();
  // A window of their own keeps background fills out of your tab strip; their waits are timed by this worker (see
  // "cov-sleep"), so being a hidden tab doesn't stall them, and they're never discarded mid-fill.
  const tab = await chrome.tabs.create({ url: job.url, active, windowId });
  await chrome.tabs.update(tab.id, { autoDiscardable: false }).catch(() => {});
  await addToGroup(tab.id);
  await chrome.storage.session.set({ [batchKey(tab.id)]: { ...job, stage: "filling" } });
  await report(job.id, "filling", "Opening the application…");
  await loaded(tab.id);
  await settled(tab.id); // single-page apps render after "complete"
  await inTab(tab.id, () => delete document.documentElement.dataset.coverageStop).catch(() => {});
  return drive(tab.id, job)
    .catch((e) => report(job.id, "error", e instanceof Error ? e.message : String(e)))
    .finally(async () => {
      // lab:start
      await detachDebugger(tab.id);
      // lab:end
      // Done with it: Workday keeps the application on its side page by page, so Chrome may free this tab's memory
      // when it needs to (it reloads where it was when you open it). Single-page forms (Greenhouse, Lever) would lose
      // their typed answers, so those stay in memory until you close them.
      const t = await chrome.tabs.get(tab.id).catch(() => null);
      if (t && isMultiPageSite(t.url)) await chrome.tabs.update(tab.id, { autoDiscardable: true }).catch(() => {});
    });
}

let running = Promise.resolve();

/** Fill selected: one tab at a time when you watch, two at a time otherwise. */
function fillJobs({ jobs, watch }) {
  const list = jobs.slice(0, 50);
  running = running.then(async () => {
    const queue = [];
    for (const job of list) {
      if (isBlockedSite(job.url)) await report(job.id, "error", "That's a LinkedIn listing: add the bank's own application link to the job.");
      // lab:start
      else if (isHandshake(job.url) && !(await hasAccess(job.url))) await report(job.id, "access", "Turn on Handshake job search in the extension's Options (test build), then press Fill again.");
      // lab:end
      else if (!(await hasAccess(job.url))) await report(job.id, "access", `Allow Coverage on ${new URL(job.url).hostname} (extension Options → Application sites), then press Fill again.`);
      else queue.push({ ...job, watch });
    }
    // How many at once is yours to set (Options, 1-4, default 2: every tab is a full page). The AI's model calls are
    // paced across all tabs (agent.js#paced), so more tabs don't mean more rate-limit errors; watching = one at a time.
    const width = watch ? 1 : await fillWidth();
    for (const [i, job] of queue.entries()) if (i >= width) await report(job.id, "queued", `Waiting: #${i - width + 1} in line (${width} fill at a time).`);
    const workers = Array.from({ length: width }, async (_, w) => {
      await sleep(w * 400); // staggered starts
      while (queue.length) {
        const job = queue.shift();
        await fillOne(job, watch);
        queue.forEach((q, i) => void report(q.id, "queued", `Waiting: #${i + 1} in line (${width} fill at a time).`));
      }
    });
    await Promise.all(workers);
  });
  return { queued: list.length };
}

// A tab that was waiting for you to sign in (or create an account) carries on once the page changes and isn't a
// login page any more.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== "complete") return;
  const key = batchKey(tabId);
  const job = (await chrome.storage.session.get(key))[key];
  if (!job || job.stage !== "waiting") return;
  await settled(tabId);
  const ls = await inTab(tabId, loginState).catch(() => null);
  if (!ls || ls.kind !== "none") return;
  await report(job.id, "filling", "You're in. Carrying on…");
  drive(tabId, job).catch((e) => report(job.id, "error", e instanceof Error ? e.message : String(e)));
});
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(batchKey(tabId)));

async function focusJob(jobId) {
  const all = await chrome.storage.session.get(null);
  const hit = Object.entries(all).find(([k, v]) => k.startsWith("batch:") && v?.id === jobId);
  const tabId = hit ? Number(hit[0].slice(6)) : null;
  const tab = tabId && (await chrome.tabs.get(tabId).catch(() => null));
  if (!tab) return { found: false };
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  return { found: true };
}

// lab:start
/* ---------------- AI agent finishes the application (test build, 1.5) ---------------- */

/**
 * The model you picked in the agent test bench (side panel), with its key, if "Finish applications with this model"
 * isn't turned off there. The store build ships a stub runAgent (null): no agent.
 */
async function agentModel() {
  if (typeof runFill !== "function") return null;
  const S = await chrome.storage.local.get({ keys: {}, bases: {}, picked: {}, prefs: {}, compare: [], benchTurn: 0 });
  if (S.prefs.fillAgent === false) return null;
  // Benchmark mode (Options): take turns through the models ticked in the agent test bench's comparison list, so each
  // model gets a share of the same kind of applications (Applications → Agent benchmark compares them).
  const pool = S.prefs.benchmark ? (S.compare ?? []).filter((c) => c.on && c.model && S.keys[c.provider]) : [];
  let pick = S.picked ?? {};
  if (pool.length > 1) {
    pick = pool[S.benchTurn % pool.length];
    await chrome.storage.local.set({ benchTurn: S.benchTurn + 1 });
  }
  const { provider, model } = pick;
  if (!provider || !model || !S.keys[provider]) return null;
  return { provider, model, key: S.keys[provider], baseURL: S.bases[provider] };
}

/**
 * "Mix models" (Options): the models ticked in the agent test bench's comparison list take turns step by step (not in
 * benchmark mode, which keeps one model per job so they can be compared). Returns null when off / fewer than two.
 */
async function mixedModels() {
  const S = await chrome.storage.local.get({ keys: {}, bases: {}, prefs: {}, compare: [] });
  if (!S.prefs.mix || S.prefs.benchmark) return null;
  const pool = (S.compare ?? []).filter((c) => c.on && c.model && S.keys[c.provider]).map((c) => ({ provider: c.provider, model: c.model, key: S.keys[c.provider], baseURL: S.bases[c.provider] }));
  return pool.length > 1 ? pool : null;
}

/**
 * Can this model read a screenshot? Claude, Gemini and GPT-4o-class models can; for Qwen / GLM / other OpenAI-compatible
 * ones only vision models (names with VL / V / vision / omni). DeepSeek's API takes no images.
 */
function canSee(m) {
  if (!m) return false;
  if (m.provider === "anthropic" || m.provider === "google") return true;
  if (m.provider === "openai") return /gpt-4o|gpt-4\.1|gpt-5|^o\d/i.test(m.model);
  if (m.provider === "deepseek") return false;
  return /vl|vision|omni|(^|-)v(\d|$|-)|\dv\b|4v|5v/i.test(m.model);
}

/** The optional vision helper (Options): reads the screenshots when the agent's own model can't (DeepSeek). */
async function visionModel() {
  const S = await chrome.storage.local.get({ keys: {}, bases: {}, prefs: {} });
  const v = S.prefs.vision;
  return v?.provider && v?.model && S.keys[v.provider] ? { provider: v.provider, model: v.model, key: S.keys[v.provider], baseURL: S.bases[v.provider] } : undefined;
}

/**
 * After the rule-based fill (and the resume upload), the AI agent finishes the page and the next ones: experience
 * entries, custom widgets, questions the rules skipped, Next / Continue. It stops at the final submit (fillGate).
 * Returns null when there's no agent model.
 */
async function agentFinish(tabId, job) {
  const model = await agentModel();
  if (!model) return null;
  const tab = await chrome.tabs.get(tabId);
  const brief = await askDashboard("agentBrief", { jobId: job.id, url: tab.url });
  if (!brief?.task) return null;
  // Auto mode: the agent may tick privacy / consent boxes and open the application from the job page itself.
  if (await autoMode())
    brief.task += "\n\nAUTO MODE (the student turned it on): tick data-privacy, terms and consent acknowledgement boxes; on a job description page, press its Apply / Apply Now / Start application button to open the form. Still never press the final Submit.";
  await report(job.id, "filling", `AI agent (${model.model}) is filling the rest…`);
  const ctrl = new AbortController();
  const vision = await visionModel();
  const models = await mixedModels();
  // runFill: several actions per model call, text first, a screenshot only when stuck (agent/agent.js).
  const started = Date.now();
  const run = await runFill({
    tabId,
    task: brief.task,
    secrets: brief.secrets ?? {},
    model,
    models: models ?? undefined,
    maxSteps: 30,
    // Screenshots go to the main model only when it can read images; otherwise only to the vision helper.
    screenshots: canSee(model),
    vision,
    // Why it's paused right now (shown on the page): its turn in the pacing, or the provider being busy.
    onWait: (msg) => progress(tabId, msg),
    // Answers that worked here are remembered for the next application on the same platform (no AI call then).
    learn: (a) => askDashboard("learnAnswer", { ...a, url: tab.url }).catch(() => {}),
    // Dropdown wording not found: Jev (your TypeSafe key, through your Coverage tab) picks from the shown options.
    pick: (q) => askDashboard("pickOption", { ...q, jobId: job.id }),
    // Screenshots through the debugging protocol: background tabs too (test build).
    shot: canDebug() ? async (id) => `data:image/jpeg;base64,${(await cdp(id, "Page.captureScreenshot", { format: "jpeg", quality: 50, optimizeForSpeed: true })).data}` : undefined,
    signal: ctrl.signal,
    onStep: (s) => {
      progress(tabId, `AI step ${s.n}: ${s.thought || s.result}`);
      inTab(tabId, stopRequested).then((stop) => stop && ctrl.abort(), () => {});
    },
  });
  // For the agent benchmark (Applications): model, steps, tokens, time, how it ended.
  void askDashboard("agentRun", {
    jobId: job.id,
    url: tab.url,
    provider: run.provider,
    model: run.model,
    vision: vision?.model,
    steps: run.steps,
    inTokens: run.inTokens,
    cachedTokens: run.cachedTokens,
    outTokens: run.outTokens,
    ms: Date.now() - started,
    failedActions: run.failedActions,
    visionSteps: run.visionSteps,
    outcome: run.outcome,
    answer: String(run.answer ?? "").slice(0, 300),
  }).catch(() => {});
  return run;
}

/** Skips the agent shouldn't act on either (yours to decide), so they don't call it in. */
const YOURS = /consent|certification|salary|optional|never filled|sensitive|leave for|left for you|not set in your info|cover letter|attach this file|replace it/i;

/**
 * Did the rule-based fill leave work the agent could do? A required question still empty, a field that failed, a
 * field nobody could place, or (multi-page sites) not at the review page yet.
 */
function needsAgent(r) {
  if (r.needsYou?.length || r.failed?.length) return true;
  if (r.multi && !r.review) return true;
  return (r.skipped ?? []).some((s) => !YOURS.test(s.why ?? ""));
}

/** The agent's result as a Fill selected status. */
function agentReport(job, run, before) {
  if (run.outcome === "stopped") return report(job.id, "stopped", "You pressed Stop on the page.");
  if (run.outcome === "done") return report(job.id, "ready", `${before ? `${before} ` : ""}AI agent: ${run.answer || "filled up to review"}. Check it and submit it yourself.`.trim());
  const why = run.outcome === "max_steps" ? "Ran out of steps" : run.outcome === "error" ? `AI error: ${run.answer}` : run.answer || "Stopped";
  return report(job.id, "needs_you", `${why}. Carry on in that tab.`.slice(0, 300));
}

/* ---------------- LinkedIn / Handshake job readers (opt-in, test build) ---------------- */

const SITES = {
  linkedin: {
    name: "LinkedIn",
    origin: LINKEDIN,
    flag: "linkedinAgent",
    dayKey: "liDay",
    page: (url, i) => {
      const u = new URL(url);
      if (i) u.searchParams.set("start", String(i * 25));
      return u.toString();
    },
    view: (id) => `https://www.linkedin.com/jobs/view/${id}/`,
    read: readLinkedInJobs,
    capture: captureLinkedInJob,
    wall: isLinkedInWall,
  },
  handshake: {
    name: "Handshake",
    origin: HANDSHAKE,
    flag: "handshakeAgent",
    dayKey: "hsDay",
    page: (url, i) => handshakePage(url, i + 1),
    view: handshakeJobUrl,
    read: readHandshakeJobs,
    capture: captureHandshakeJob,
    wall: isHandshakeWall,
  },
};
/** Per run and per day, per site: a good session is 30; three of those a day (owner, 2026-10-25). */
const PER_RUN = 30;
const PER_DAY = 90;

async function siteReady(site) {
  const s = SITES[site];
  const flags = await chrome.storage.local.get(s.flag);
  return flags[s.flag] === true && (await chrome.permissions.contains({ origins: [s.origin] }).catch(() => false));
}

const finder = (text, done = false) => askDashboard("finderStatus", { text, done }).catch(() => {});

/** Waits for a tab to finish loading, at most `ms` (never forever: a stuck page is skipped). */
async function loadedWithin(tabId, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) throw new Error("The tab was closed.");
    if (t.status === "complete") return true;
    await sleep(400);
  }
  return false;
}

/**
 * Reads up to `max` new jobs from a LinkedIn / Handshake search in your browser: the search pages one by one
 * (ids you already have are skipped without opening them), then each new job's own page at a person's pace, handing
 * every posting to your dashboard (which stores it and has the AI review it). Every wait has a time limit.
 */
async function readJobs(site, { urls, max, watch, known }) {
  const url = urls[0];
  const s = SITES[site];
  if (!(await siteReady(site))) throw new Error(`Turn on ${s.name} job search in the extension's Options first (test build only).`);
  const today = new Date().toISOString().slice(0, 10);
  const day = (await chrome.storage.local.get(s.dayKey))[s.dayKey];
  const used = day?.date === today ? day.count : 0;
  const n = Math.max(0, Math.min(max, PER_RUN, PER_DAY - used));
  if (!n) throw new Error(`Reached today's limit of ${PER_DAY} ${s.name} jobs (kept low so it reads like a person). Try again tomorrow.`);
  const dash = await dashboardTab();
  const tab = await chrome.tabs.create({ url: s.page(url, 0), active: !!watch, windowId: dash.windowId });
  await addToGroup(tab.id);
  (async () => {
    let got = 0;
    const skip = new Set(known);
    try {
      // 1. The list: each search (your words, then variations), page after page, until there are enough new ids.
      const ids = [];
      for (const [q, search] of urls.entries())
      for (let page = 0; page < (urls.length > 1 ? 3 : 6) && ids.length < n; page++) {
        if (page || q) await chrome.tabs.update(tab.id, { url: s.page(search, page) });
        await loadedWithin(tab.id, 30000);
        await sleep(3500 + Math.random() * 2000);
        if (s.wall((await chrome.tabs.get(tab.id)).url)) return finder(`${s.name} asked you to sign in or pass a check. Do that in the tab, then search again.`, true);
        finder(`Reading ${s.name} results, page ${page + 1}…`);
        const list = (await inTab(tab.id, s.read, [n - ids.length, [...skip]]).catch(() => [])) ?? [];
        if (!list.length) break; // this search has no more new jobs: next variation
        for (const j of list) {
          if (skip.has(j.id)) continue;
          skip.add(j.id);
          ids.push(j);
        }
      }
      if (!ids.length) return finder(`No new ${s.name} jobs on that search (the ones listed are already in Coverage).`, true);
      // 2. Each job's own page (full description), at a person's pace.
      for (const [i, j] of ids.slice(0, n).entries()) {
        finder(`Reading ${s.name} job ${i + 1} of ${Math.min(n, ids.length)}: ${j.company || ""} ${j.title}`.trim());
        await chrome.tabs.update(tab.id, { url: s.view(j.id) });
        if (!(await loadedWithin(tab.id, 30000))) continue; // didn't load in time: skip it
        await sleep(6000 + Math.random() * 8000); // a person's pace, not a scraper's
        if (s.wall((await chrome.tabs.get(tab.id)).url)) return finder(`${s.name} asked for a check after ${got} jobs. Stopped there.`, true);
        const job = await inTab(tab.id, s.capture).catch(() => null);
        if (job && !job.error) {
          await askDashboard("foundJob", { ...job, site }).catch(() => {});
          got++;
          await chrome.storage.local.set({ [s.dayKey]: { date: today, count: used + got } });
        }
      }
      finder(`Done: read ${got} ${s.name} job${got === 1 ? "" : "s"}.`, true);
    } catch (e) {
      finder(`${s.name} search stopped after ${got} jobs: ${e instanceof Error ? e.message : String(e)}`, true);
    } finally {
      chrome.tabs.remove(tab.id).catch(() => {});
    }
  })();
  return { started: true, max: n };
}

/* ---------------- LinkedIn people search (opt-in, test build; owner, 2026-11-27) ---------------- */

const PEOPLE_FLAG = "linkedinPeople";
/** Searches and profiles a day: kept low so it reads like a person looking people up. */
const SEARCHES_PER_DAY = 90; // result pages, not searches: each search reads 1-3 pages (owner, 2026-12-03)
const PROFILES_PER_DAY = 40;
const PEOPLE_SEARCH = /^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=[^#]{1,600}$/;
let peopleStop = false;
let peopleRunning = false;

async function peopleReady() {
  const flags = await chrome.storage.local.get(PEOPLE_FLAG);
  return flags[PEOPLE_FLAG] === true && (await chrome.permissions.contains({ origins: [LINKEDIN] }).catch(() => false));
}

/** Pages per search at most: it reads on while a page still has people at that bank (the dashboard decides). */
const MAX_PAGES = 10;

/**
 * A people run talks ONLY to the Coverage tab that started it (owner, 2026-12-04: "it said done but showed no
 * progress"). It used to use askDashboard, i.e. the last Coverage tab that answered: with two Coverage tabs open, the
 * pages went to the other tab, which had no run, answered "enough" for every bank (one page, no rewording) and
 * showed the "done" notification, while the tab you were watching stayed at 0%. Every message carries the run id;
 * the tab refuses one that isn't its run. A closed / reloaded tab stops the run with a reason.
 */
function homeOf(home, runId, gone = "The Coverage tab that started this search was closed or reloaded, so nothing it found could be shown there. Start it again from Find people") {
  return async (type, payload) => {
    const tab = await chrome.tabs.get(home).catch(() => null);
    if (!tab) throw new Error(gone);
    const res = await chrome.tabs.sendMessage(home, { to: "dashboard", type, payload: { ...payload, runId } }).catch(() => null);
    if (!res) throw new Error(gone);
    if (!res.ok) throw new Error(res.error || "Coverage didn't take the results");
    return res.result;
  };
}

async function dayCount(key) {
  const today = new Date().toISOString().slice(0, 10);
  const day = (await chrome.storage.local.get(key))[key];
  return { today, used: day?.date === today ? day.count : 0 };
}

/**
 * "Find people on LinkedIn": your search hooks typed into LinkedIn's people search, one search after another, each
 * result page's cards handed to the dashboard (it decides who's a match: src/lib/peopleSearch.ts). Keeps going until
 * the list is done, you press Stop, LinkedIn asks for a check, or today's limit; then says so once (the dashboard
 * pings your phone / laptop). Only reads pages: never connects, messages or follows.
 */
async function findPeople({ searches, perSearch, watch, home, runId }) {
  if (!(await peopleReady())) throw new Error("Turn on LinkedIn people search in the extension's Options first (test build only).");
  if (peopleRunning) throw new Error("A LinkedIn people search is already running. Stop it first.");
  const { today, used } = await dayCount("liPeopleDay");
  // n = result pages left today (each search reads 1-3 pages).
  const n = Math.max(0, SEARCHES_PER_DAY - used);
  if (!n || !searches.length) throw new Error(!n ? `Reached today's limit of ${SEARCHES_PER_DAY} LinkedIn result pages (kept low so it reads like a person). Try again tomorrow.` : "Nothing to search.");
  const tell = homeOf(home, runId);
  const dash = await chrome.tabs.get(home);
  const tab = await chrome.tabs.create({ url: "about:blank", active: !!watch, windowId: dash.windowId });
  await addToGroup(tab.id);
  peopleStop = false;
  peopleRunning = true;
  (async () => {
    let done = 0;
    let cards = 0;
    let why = "";
    let final = { text: "Stopped.", done: true, error: true };
    // Offices the dashboard says have enough people: their remaining searches are skipped (no wasted searches).
    const full = new Set();
    // The list grows while it runs: the dashboard adds reworded searches for a bank whose searches find nobody there.
    const queue = [...searches];
    let searchesRun = 0;
    try {
      for (let qi = 0; qi < queue.length; qi++) {
        const s = queue[qi];
        if (peopleStop) {
          why = "you pressed Stop";
          break;
        }
        if (full.has(s.bank)) continue;
        searchesRun++;
        for (let page = 1; page <= MAX_PAGES; page++) {
          if (peopleStop) break;
          if (done >= n) {
            why = `today's limit of ${SEARCHES_PER_DAY} result pages`;
            break;
          }
          await tell("peopleStatus", { text: `Search ${qi + 1} of ${queue.length}: ${s.bank}, ${s.label}, page ${page}…`, done: false, pos: qi + 1, total: queue.length, page, pages: done, cards, bank: s.bank, url: s.url });
          await chrome.tabs.update(tab.id, { url: page > 1 ? `${s.url}&page=${page}` : s.url });
          if (!(await loadedWithin(tab.id, 30000))) throw new Error("LinkedIn didn't load in 30 seconds");
          await sleep(3000 + Math.random() * 2500);
          if (isLinkedInWall((await chrome.tabs.get(tab.id)).url)) throw new Error("LinkedIn asked you to sign in or pass a check. Do that in the tab, then run it again");
          const list = (await inTab(tab.id, readLinkedInPeople, [perSearch])) ?? [];
          done++;
          cards += list.length;
          await chrome.storage.local.set({ liPeopleDay: { date: today, count: used + done } });
          // No silent failures: a tab that can't take the page stops the run and says why.
          const ans = await tell("peopleFound", { bank: s.bank, office: s.office, hookId: s.hookId, label: s.label, url: s.url, page, cards: list, pos: qi + 1, total: queue.length });
          if (ans?.enough) full.add(s.bank);
          if (Array.isArray(ans?.more) && ans.more.length) queue.push(...cleanSearches(ans.more).slice(0, 6));
          await sleep(5000 + Math.random() * 7000); // a person's pace between pages
          if (ans?.enough || !ans?.nextPage || list.length === 0) break;
        }
        if (why) break;
      }
      final = { text: `Done: ${searchesRun} search${searchesRun === 1 ? "" : "es"} (${done} result page${done === 1 ? "" : "s"}), ${cards} people read${why ? ` (stopped: ${why})` : ""}.`, done: true, searched: done, total: queue.length, cards, stopped: why || undefined };
    } catch (e) {
      final = { text: `LinkedIn search stopped after ${done} result page${done === 1 ? "" : "s"}: ${e instanceof Error ? e.message : String(e)}.`, done: true, searched: done, total: searches.length, cards, error: true };
    } finally {
      // Free first: the dashboard answers "done" by asking for the matches' profiles straight away.
      peopleRunning = false;
      await chrome.tabs.remove(tab.id).catch(() => {});
      await tell("peopleStatus", final).catch(() => {});
    }
  })();
  return { started: true, total: searches.length };
}

/** The profiles of people you added (for tailored emails): each /in/ page's text, at a person's pace. */
/** Does a profile's text have its Experience list (a job with dates)? */
const hasJobs = (text) => /(^|\n)Experience\n[^]{0,400}?(Present|\b(19|20)\d\d\b)/.test(text);

async function readProfiles(people, watch, home, runId) {
  if (!(await peopleReady())) throw new Error("Turn on LinkedIn people search in the extension's Options first (test build only).");
  if (peopleRunning) throw new Error("A LinkedIn search is already running. Wait for it, or stop it.");
  const { today, used } = await dayCount("liProfileDay");
  const n = Math.max(0, Math.min(people.length, PROFILES_PER_DAY - used));
  if (!n) throw new Error(`Reached today's limit of ${PROFILES_PER_DAY} LinkedIn profiles. Try again tomorrow.`);
  const tell = homeOf(home, runId);
  const dash = await chrome.tabs.get(home);
  const tab = await chrome.tabs.create({ url: "about:blank", active: !!watch, windowId: dash.windowId });
  await addToGroup(tab.id);
  peopleStop = false;
  peopleRunning = true;
  (async () => {
    let got = 0;
    let final = { text: "Stopped.", done: true, profiles: true, error: true };
    try {
      for (const [i, p] of people.slice(0, n).entries()) {
        if (peopleStop) break;
        await tell("peopleStatus", { text: `Checking profile ${i + 1} of ${n}…`, done: false, profiles: true, pos: i + 1, total: n });
        await chrome.tabs.update(tab.id, { url: `https://www.linkedin.com/in/${encodeURIComponent(p.slug)}/` });
        if (!(await loadedWithin(tab.id, 30000))) continue;
        await sleep(3000 + Math.random() * 3000);
        if (isLinkedInWall((await chrome.tabs.get(tab.id)).url)) throw new Error("LinkedIn asked for a check");
        const r = await inTab(tab.id, readLinkedInProfile).catch(() => null);
        // A background tab often never renders Experience (LinkedIn loads it on scroll, and hidden tabs don't scroll),
        // so the current job and its office couldn't be checked. Its own page lists the jobs at the top: read that too.
        if (r?.text && !hasJobs(r.text) && !peopleStop) {
          await sleep(2000 + Math.random() * 2000);
          await chrome.tabs.update(tab.id, { url: `https://www.linkedin.com/in/${encodeURIComponent(p.slug)}/details/experience/` });
          if (await loadedWithin(tab.id, 30000)) {
            await sleep(2500 + Math.random() * 2000);
            if (isLinkedInWall((await chrome.tabs.get(tab.id)).url)) throw new Error("LinkedIn asked for a check");
            const e = await inTab(tab.id, readLinkedInProfile).catch(() => null);
            if (e?.text && hasJobs(e.text)) r.text = `${r.text}\n${e.text.slice(e.text.search(/(^|\n)Experience\n/))}`.slice(0, 12000);
          }
        }
        if (r?.text) {
          got++;
          await chrome.storage.local.set({ liProfileDay: { date: today, count: used + got } });
          await tell("profileRead", { id: p.id, slug: p.slug, text: r.text });
        }
        await sleep(6000 + Math.random() * 8000);
      }
      final = { text: `Read ${got} LinkedIn profile${got === 1 ? "" : "s"}.`, done: true, profiles: true, read: got, stopped: peopleStop ? "you pressed Stop" : undefined };
    } catch (e) {
      final = { text: `Profile reading stopped after ${got}: ${e instanceof Error ? e.message : String(e)}.`, done: true, profiles: true, read: got, error: true };
    } finally {
      peopleRunning = false;
      await chrome.tabs.remove(tab.id).catch(() => {});
      await tell("peopleStatus", final).catch(() => {});
    }
  })();
  return { started: true, total: n };
}

/** People searches from the dashboard are untrusted input too: rebuilt with caps, LinkedIn people search URLs only. */
function cleanSearches(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 300).flatMap((s) => {
    const url = String(s?.url ?? "");
    if (!PEOPLE_SEARCH.test(url)) return [];
    const pages = Math.max(1, Math.min(5, Number(s.pages) || 1));
    return [{ url, bank: String(s.bank ?? "").slice(0, 120), office: String(s.office ?? "").slice(0, 40), hookId: String(s.hookId ?? "").slice(0, 40), label: String(s.label ?? "").slice(0, 120), pages }];
  });
}

/**
 * Fill selected on a Handshake posting: press "Apply externally" and carry on in the bank's form. A link is opened in
 * the same tab; a button opens a new tab, which takes this job over (the Handshake tab is closed).
 */
async function handshakeHandOff(tabId, job) {
  const r = await inTab(tabId, clickApplyExternally);
  if (r?.href) {
    await chrome.tabs.update(tabId, { url: r.href });
    await loadedWithin(tabId, 30000);
    await sleep(2500);
    return { tabId };
  }
  if (r?.clicked) {
    const child = await new Promise((resolve) => {
      const done = (id) => {
        chrome.tabs.onCreated.removeListener(onCreated);
        clearTimeout(timer);
        resolve(id);
      };
      const onCreated = (t) => t.openerTabId === tabId && done(t.id);
      const timer = setTimeout(() => done(null), 15000);
      chrome.tabs.onCreated.addListener(onCreated);
    });
    if (!child) {
      // Some postings open the form in the same tab instead.
      await loadedWithin(tabId, 15000);
      return isHandshake((await chrome.tabs.get(tabId)).url) ? { error: "Pressed Apply externally, but no application opened. Carry on in that tab." } : { tabId };
    }
    await addToGroup(child);
    await chrome.storage.session.remove(batchKey(tabId));
    await chrome.storage.session.set({ [batchKey(child)]: { ...job, stage: "filling" } });
    chrome.tabs.remove(tabId).catch(() => {});
    // Handshake opens the tab blank, then sends it to the bank's site: wait for a real address (≤ 25 s).
    for (let i = 0; i < 50; i++) {
      const t = await chrome.tabs.get(child).catch(() => null);
      if (!t) return { error: "The application tab was closed." };
      if (/^https?:\/\//.test(t.url ?? t.pendingUrl ?? "") && !/^about:/.test(t.url ?? "")) break;
      await sleep(500);
    }
    await loadedWithin(child, 30000);
    await sleep(2500);
    return { tabId: child };
  }
  if (r?.internal) return { needs: "This one applies inside Handshake: pick your resume there and submit it yourself." };
  return { error: "Couldn't find Handshake's Apply externally button. Carry on in that tab." };
}
// lab:end

/* ---------------- saved logins sync (1.3.1) ---------------- */

// The vault (vault.js) is encrypted with your PIN; only that ciphertext goes to your Coverage account, through the
// dashboard tab, so another browser where you sign in to Coverage gets the same logins (unlock with the same PIN).
// The newer copy wins (`vaultAt`); a copy taken from the account locks this browser's vault until the PIN is entered.
const okVault = (b) => b === null || (b && b.v === 1 && ["salt", "iv", "data"].every((k) => typeof b[k] === "string" && b[k].length < 400_000));
let lastAdopted = null;
let vaultBusy = false;
// lab:start
/**
 * Your AI keys from the Coverage dashboard (Settings → Data), so the agent test bench, Mix models and the vision helper
 * can use them without typing them again (owner, 2026-10-27). Runs when your Coverage tab opens. A key you typed in the
 * extension for a provider the dashboard doesn't have is kept; the dashboard's wins for the same provider.
 */
async function syncAiKeys() {
  const list = await askDashboard("aiKeys", {}).catch(() => null);
  if (!Array.isArray(list) || !list.length) return;
  const S = await chrome.storage.local.get({ keys: {}, bases: {}, models: {} });
  for (const k of list) {
    if (!k || typeof k.provider !== "string" || typeof k.key !== "string" || !/^(anthropic|openai|google|deepseek|qwen|glm|compatible)$/.test(k.provider)) continue;
    S.keys[k.provider] = k.key.slice(0, 400);
    if (typeof k.baseURL === "string" && /^https:\/\//.test(k.baseURL)) S.bases[k.provider] = k.baseURL.slice(0, 300);
    if (Array.isArray(k.models)) S.models[k.provider] = k.models.filter((m) => typeof m === "string").slice(0, 200);
  }
  await chrome.storage.local.set({ keys: S.keys, bases: S.bases, models: S.models, aiKeysAt: new Date().toISOString() });
}
// lab:end

async function syncVault() {
  if (vaultBusy) return { busy: true };
  vaultBusy = true;
  try {
    const { vault, vaultAt } = await chrome.storage.local.get(["vault", "vaultAt"]);
    const remote = await askDashboard("vault", { op: "get" }).catch(() => undefined);
    if (remote === undefined) return { synced: false };
    const localAt = typeof vaultAt === "string" ? vaultAt : "";
    const remoteAt = typeof remote?.at === "string" ? remote.at : "";
    if (remote && remoteAt > localAt && okVault(remote.blob)) {
      lastAdopted = JSON.stringify(remote.blob ?? null);
      if (remote.blob) await chrome.storage.local.set({ vault: remote.blob, vaultAt: remoteAt, vaultOn: true });
      else {
        await chrome.storage.local.remove(["vault", "vaultOn"]);
        await chrome.storage.local.set({ vaultAt: remoteAt });
      }
      // Another browser's copy (maybe another PIN / salt): this device's kept key doesn't open it.
      await chrome.storage.session.remove("vaultKey");
      // lab:start
      await chrome.storage.local.remove("vaultKeyDevice");
      // lab:end
      return { synced: true, from: "account" };
    }
    if (localAt && localAt > remoteAt) {
      await askDashboard("vault", { op: "put", blob: vault ?? null, at: localAt });
      return { synced: true, from: "here" };
    }
    return { synced: true };
  } finally {
    vaultBusy = false;
  }
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !("vault" in changes)) return;
  // The change that syncVault just made itself: nothing to send back.
  if (lastAdopted !== null && JSON.stringify(changes.vault.newValue ?? null) === lastAdopted) {
    lastAdopted = null;
    return;
  }
  chrome.storage.local.set({ vaultAt: new Date().toISOString() }).then(() => syncVault().catch(() => {}));
});

/* ---------------- messages ---------------- */

const ID = /^[A-Za-z0-9_-]{1,60}$/;
// lab:start
/**
 * A dashboard contact id: "c_ab12…" for people added in Coverage, "s:<tab>:<row>" for spreadsheet rows, and a tab name
 * can hold spaces, "(NY)", "&". The job-style ID above silently dropped every spreadsheet person from Gmail scheduling
 * (owner, 2026-12-03: Ian / Abhishek / Leo stayed "waiting" with no error). Echoed back only, never put in a URL.
 */
const CONTACT_ID = /^[^\u0000-\u001f<>"`]{1,200}$/;
// lab:end
function cleanJobs(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 50).flatMap((j) => {
    // https only (plain http just for a local dev server, as in settings.js).
    if (!j || typeof j !== "object" || !ID.test(String(j.id)) || typeof j.url !== "string" || !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(j.url)) return [];
    return [{ id: String(j.id), url: j.url.slice(0, 2000), company: String(j.company ?? "").slice(0, 120) }];
  });
}

// lab:start
/* ---------------- Gmail Schedule send (test build; owner, 2026-11-23) ----------------
 * The dashboard's "to schedule in Gmail" list (src/lib/handoff.ts): open each draft in your Gmail tab and use Gmail's
 * own Schedule send at its time (sites/gmailSchedule.js). One at a time, 2 s apart, real input with the visible cursor.
 * Gmail's Scheduled folder is what the dashboard trusts afterwards; this only reports failures. Needs Options →
 * "Schedule emails in Gmail" (the optional mail.google.com access). */
function cleanSchedule(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 50).flatMap((i) => {
    if (!i || typeof i !== "object" || !CONTACT_ID.test(String(i.id)) || !/^[0-9a-f]{6,24}$/i.test(String(i.messageId)) || !/^[^\s@]+@[^\s@]+$/.test(String(i.to)) || Number.isNaN(Date.parse(i.at))) return [];
    const threadId = /^[0-9a-f]{6,24}$/i.test(String(i.threadId ?? "")) ? String(i.threadId) : undefined;
    return [{ id: String(i.id), to: String(i.to).slice(0, 320), subject: String(i.subject ?? "").slice(0, 300), messageId: String(i.messageId), threadId, at: String(i.at) }];
  });
}
/**
 * The AI agent's turn at one Gmail draft, in the Gmail tab that's already open (owner, 2026-12-02: "more like Claude
 * in Chrome, where you read the screen"). The plain Send button and Discard are never allowed; Gmail's own Schedule
 * send menu is. Success = it finished AND Gmail said "Send scheduled"; the dashboard still trusts only Gmail's
 * Scheduled folder afterwards.
 */
const GMAIL_RULES = {
  allow: ["schedul", "more send options", "pick date", "^\\s*(ok|done|save)\\s*$"],
  block: ["^\\s*send\\b(?!.*schedul)", "discard", "delete", "^\\s*send now", "trash", "forward", "reply all"],
};
async function agentScheduleOne(tabId, it, when, model, vision, onStep) {
  const subject = it.subject ? ` with the subject "${it.subject}"` : " (a reply in an existing thread)";
  const task =
    `In this Gmail tab, schedule ONE existing draft. The draft is addressed to ${it.to}${subject}. Find it in Drafts ` +
    `(searching Gmail for "in:drafts to:${it.to}" works) and open it. Then use Gmail's Schedule send: the small arrow ` +
    `next to the Send button → "Schedule send" → "Pick date & time" → type the date exactly as "${when.date}" and the time exactly as "${when.time}" (Gmail reads those formats) ` +
    `→ press "Schedule send". NEVER press the plain Send button and never change the email's text or recipients. You're ` +
    `done when Gmail shows "Send scheduled for …"; if you can't find the draft, finish with done/success:false.`;
  const run = await runTask({ tabId, task, model, vision, canSee: canSee(model), see: "auto", maxSteps: 20, shot: canDebug() ? cdpShot : undefined, gate: gateOf(GMAIL_RULES), ask: async () => "skip", onStep, pace: paced, pressKey: agentKey });
  const confirmed = await chrome.scripting
    .executeScript({ target: { tabId }, func: () => [...document.querySelectorAll("[role=alert], .bAq, .vh")].some((n) => /send scheduled|scheduled for/i.test(n.textContent ?? "")) })
    .then(([r]) => !!r?.result)
    .catch(() => false);
  return { ok: run.outcome === "done" && (confirmed || /scheduled/i.test(run.answer)), run };
}

async function scheduleInGmail(items, opts = {}) {
  if (!items.length) return { results: [] };
  const agent = typeof runTask === "function" ? await modelFrom(opts.agent) : null;
  const agentVision = agent ? ((await modelFrom(opts.vision)) ?? (await visionModel())) : undefined;
  if (!(await chrome.permissions.contains({ origins: [`${GMAIL_ORIGIN}/*`] }).catch(() => false)))
    throw new Error("Turn on “Schedule emails in Gmail” in the Coverage extension's Options (it asks for access to Gmail), then try again.");
  if (typeof scheduleDraftInPage !== "function") throw new Error("This copy of the extension can't schedule in Gmail (store build).");
  // Gmail in a window of its own, opened behind yours and closed when done (owner, 2026-12-01: "I don't want it to
  // change my browser, just create a new tab and have it do it itself"). It used to take over your Gmail tab.
  const ready = await takeWarmGmail();
  const yours = ready?.yours ?? (await chrome.windows.getLastFocused().catch(() => null));
  if (!ready) await closeLeftoverGmailWindow();
  // Gmail search "in:drafts to:<them>": the page script then clicks the row of this draft's thread. Checked on live
  // Gmail 2026-12-01: #drafts?compose=<message id> now opens a blank New Message, and #drafts/<thread id> opens a
  // new-email draft but not a reply in its thread.
  const searchFor = (it) => `${GMAIL_ORIGIN}/mail/u/0/#search/${encodeURIComponent(`in:drafts to:${it.to}`).replace(/%20/g, "+")}`;
  // Opened straight at the first email's search (owner, 2026-12-15, "see how long it takes to send an email": it
  // opened #drafts, then #drafts again, then the search, with 1.2 s + 2.5 s fixed waits; the page script already
  // waits for the row to show up).
  // Or already opened when you pressed Schedule (warmGmail), while the dashboard was still checking the drafts.
  const win = ready?.win ?? (await openGmailWindow(searchFor(items[0])));
  // Remembered so a run Chrome cut short (the worker stopped mid-run) doesn't leave the window open: the next time
  // the worker wakes it closes it (owner, 2026-12-02: "auto-close the browser once you're done; it still lingers").
  gmailRunActive = true;
  await chrome.storage.session.set({ gmailWin: win.id }).catch(() => {});
  const tabId = win.tabs?.[0]?.id ?? (await chrome.tabs.query({ windowId: win.id }))[0]?.id;
  if (!tabId) {
    gmailRunActive = false;
    await chrome.windows.remove(win.id).catch(() => {});
    throw new Error("Couldn't open a Gmail window.");
  }
  await chrome.tabs.update(tabId, { autoDiscardable: false }).catch(() => {});
  let focusedIt = false;
  const results = [];
  let previous = null;
  try {
    if (ready) await chrome.tabs.update(tabId, { url: searchFor(items[0]) });
    // Attached while Gmail loads (was after, plus 1.2 s): the debugging bar is up before Gmail lays the page out.
    if (canDebug()) await cdp(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await loadedWithin(tabId, 30_000);
    // Real input attaches Chrome's debugger, whose "Coverage started debugging this browser" bar shrinks the page when
    // it appears. Attached lazily on the first click, it appeared AFTER the page had measured the send arrow, and
    // Gmail's compose window (anchored to the bottom) moved up under the click, so More send options was never opened
    // (owner, 2026-12-01: "it opens Gmail but doesn't actually schedule anything"). Attach first, let Gmail re-lay
    // out, and have Gmail act as if it had focus (its menus close on blur).
    if (canDebug()) await sleep(300);
    // A window fully behind yours can count as hidden, and Gmail doesn't draw its menus then: bring it forward for the
    // run (your window gets focus back at the end).
    const [{ result: shown } = {}] = await chrome.scripting.executeScript({ target: { tabId }, func: () => document.visibilityState }).catch(() => []);
    if (shown !== "visible") {
      await chrome.windows.update(win.id, { focused: true }).catch(() => {});
      focusedIt = true;
      await sleep(800);
    }
    for (const it of items) {
      const d = new Date(it.at);
      if (d.getTime() < Date.now() + 2 * 60_000) {
        results.push({ id: it.id, ok: false, error: "its time has passed (pick a new one)" });
        continue;
      }
      // Gmail's picker takes your browser's local time ("Nov 24, 2026" / "9:07 AM").
      // Plain spaces: some ICU versions put a narrow no-break space before AM / PM, which Gmail's box may not read.
      const plain = (s) => s.replace(/[  ]/g, " ");
      const when = {
        date: plain(d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })),
        time: plain(d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })),
        ms: d.getTime(),
      };
      // The first email's search is where the window opened. Later ones go through #drafts so the hash always changes
      // (two emails to one person), then a short pause so the last search's rows are gone.
      if (previous) {
        // The last search's rows are marked, so the page script never takes one for this email's (it finds the row by
        // its thread; these waits were 1.2 s per email).
        await chrome.scripting.executeScript({ target: { tabId }, func: () => document.querySelectorAll("tr.zA").forEach((r) => r.setAttribute("data-coverage-old", "")) }).catch(() => {});
        if (searchFor(it) === searchFor(previous)) {
          await chrome.tabs.update(tabId, { url: `${GMAIL_ORIGIN}/mail/u/0/#drafts` });
          await sleep(400);
        }
        await chrome.tabs.update(tabId, { url: searchFor(it) });
      }
      previous = it;
      // At most 90 s per email: a Gmail page that never answers used to hold the run open forever, so the window
      // was never closed.
      const [{ result }] = opts.onlyAgent && agent
        ? [{ result: { ok: false, error: "(AI agent only)" } }]
        : await Promise.race([
            chrome.scripting.executeScript({ target: { tabId }, func: scheduleDraftInPage, args: [it, when] }),
            sleep(90_000).then(() => [{ result: { ok: false, error: "Gmail didn't respond within 90 seconds" } }]),
          ]).catch((e) => [{ result: { ok: false, error: e.message } }]);
      // The script couldn't (Gmail changed something, an odd draft): the AI agent reads the screen and tries.
      if (!result?.ok && agent) {
        await chrome.tabs.update(tabId, { url: `${GMAIL_ORIGIN}/mail/u/0/#drafts` });
        await sleep(2000);
        const steps = [];
        const a = await agentScheduleOne(tabId, it, when, agent, agentVision, (s) => steps.push(`${s.n}. ${s.thought} → ${s.results.join("; ")}`)).catch((e) => ({ ok: false, run: { answer: e.message } }));
        results.push({ id: it.id, ok: a.ok, by: "agent", model: agent.model, error: a.ok ? undefined : `script: ${String(result?.error ?? "no answer").slice(0, 80)}; AI agent: ${String(a.run?.answer ?? "didn't finish").slice(0, 120)}`, steps: steps.slice(-20) });
        await sleep(1500);
        continue;
      }
      results.push({ id: it.id, ok: !!result?.ok, by: "script", error: result?.ok ? undefined : String(result?.error ?? "no answer").slice(0, 200) });
      // A failed one can leave a menu or the picker open: Escape twice, so the next email starts clean.
      if (!result?.ok && canDebug()) for (let k = 0; k < 2; k++) await trustedKey(tabId, "Escape").catch(() => {});
    }
  } finally {
    // Close first: a detach that hangs must not keep the window open.
    await Promise.race([detachDebugger(tabId), sleep(3000)]);
    await chrome.windows.remove(win.id).catch(() => {});
    await chrome.storage.session.remove("gmailWin").catch(() => {});
    gmailRunActive = false;
    if (focusedIt && yours?.id) await chrome.windows.update(yours.id, { focused: true }).catch(() => {});
  }
  return { results };
}

/** Gmail in a window of its own, behind yours. */
const openGmailWindow = (url) => chrome.windows.create({ url, focused: false, state: "normal", width: 1280, height: 900 });

/**
 * Starting Gmail is the longest wait of scheduling one email, so the dashboard asks for it the moment you press
 * Schedule, and it loads while the drafts are checked. Not used within 25 s (or called off) = closed again.
 */
let warm = null;
async function warmGmail(off) {
  if (off) {
    const w = await takeWarmGmail();
    if (w) await chrome.windows.remove(w.win.id).catch(() => {});
    await chrome.storage.session.remove("gmailWin").catch(() => {});
    return { warm: false };
  }
  if (warm || gmailRunActive || typeof scheduleDraftInPage !== "function") return { warm: !!warm };
  const { gmailSchedule } = await chrome.storage.local.get("gmailSchedule");
  if (gmailSchedule !== true || !(await chrome.permissions.contains({ origins: [`${GMAIL_ORIGIN}/*`] }).catch(() => false))) return { warm: false };
  if (warm || gmailRunActive) return { warm: !!warm };
  warm = (async () => {
    const yours = await chrome.windows.getLastFocused().catch(() => null);
    const win = await openGmailWindow(`${GMAIL_ORIGIN}/mail/u/0/#drafts`);
    await chrome.storage.session.set({ gmailWin: win.id }).catch(() => {});
    return { win, yours, timer: setTimeout(() => warmGmail(true).catch(() => {}), 25_000) };
  })();
  warm.catch(() => (warm = null));
  await warm;
  return { warm: true };
}
/** The warmed-up window, for a run to use (null when there's none, or you closed it). */
async function takeWarmGmail() {
  const w = await warm?.catch(() => null);
  warm = null;
  if (!w) return null;
  clearTimeout(w.timer);
  const tabs = await chrome.tabs.query({ windowId: w.win.id }).catch(() => []);
  return tabs.length ? { ...w, win: { ...w.win, tabs } } : null;
}

/** True while scheduleInGmail runs in this worker; a remembered window without a run is a leftover. */
let gmailRunActive = false;
async function closeLeftoverGmailWindow() {
  if (gmailRunActive || warm) return;
  const { gmailWin } = await chrome.storage.session.get("gmailWin").catch(() => ({}));
  if (typeof gmailWin !== "number") return;
  // Only our own window: it still shows Gmail (never a window you've since used for something else).
  const tabs = await chrome.tabs.query({ windowId: gmailWin }).catch(() => []);
  if (tabs.length && tabs.every((t) => !t.url || t.url.startsWith(GMAIL_ORIGIN))) await chrome.windows.remove(gmailWin).catch(() => {});
  await chrome.storage.session.remove("gmailWin").catch(() => {});
}
// A new worker means no run is going on: close a Gmail window an interrupted run left behind.
closeLeftoverGmailWindow().catch(() => {});

/* ---------------- Application portals (test build; owner, 2026-12-26) ----------------
 * Applications → Status → "Check portals": opens each firm's Workday Candidate Home in a window of Coverage's own, behind
 * yours, reads the My Applications list (sites/workdayStatus.js: read only, it can't reach Withdraw) and hands the rows
 * to the Coverage tab that asked. Signs in only with a login you saved (vault.js); without one the portal's tab stays
 * open as "sign in needed" and is read by itself once you're in. Never creates an account, and no login ever goes to
 * the dashboard. `quiet` (the once-a-day check) only reads portals that are still signed in: it types nothing and
 * leaves no window behind. Needs Options → "Check my application portals". */
const PORTALS_PER_RUN = 25;
/** Sign-in tabs left open for you at once; the rest say "sign in needed" and are read on the next check. */
const PORTAL_TABS = 6;
const portalKey = (tabId) => `portal:${tabId}`;
const PORTAL_GONE = "The Coverage tab that started this check was closed. Start it again from Applications → Status";
let portalRun = null;
let portalStop = false;
const portalBusy = new Set();

async function portalsOn() {
  return (await chrome.storage.local.get("portalCheck")).portalCheck === true;
}

function cleanPortals(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, PORTALS_PER_RUN).flatMap((p) => {
    const url = String(p?.url ?? "");
    return PORTAL_URL.test(url) ? [{ key: String(p.key ?? "").slice(0, 200), firm: String(p.firm ?? "").slice(0, 120), url }] : [];
  });
}

/** Points a tab at an address and waits until that page has loaded (at most `ms`; the reader then waits for its content). */
function goTo(tabId, url, ms = 30_000) {
  return new Promise((resolve, reject) => {
    const done = (ok) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(on);
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), ms);
    const on = (id, info) => id === tabId && info.status === "complete" && done(true);
    chrome.tabs.onUpdated.addListener(on);
    chrome.tabs.update(tabId, { url }).catch((e) => {
      done(false);
      reject(e);
    });
  });
}

/** Reads one portal from wherever its tab is. `hands` = you're signing in yourself: nothing is typed or pressed for you. */
async function readPortal(tabId, p, { quiet = false, hands = false } = {}) {
  let typed = false;
  let switched = 0;
  let homes = 0;
  const signin = (note) => ({ state: "signin", note });
  for (let step = 0; step < 20; step++) {
    if (portalStop && !hands) return { state: "stopped", note: "You pressed Stop." };
    if (!(await loadedWithin(tabId, 30_000))) return { state: "error", note: "Their portal didn't load in 30 seconds." };
    const { url, pendingUrl } = await chrome.tabs.get(tabId);
    if (pendingUrl || url === "about:blank") {
      await sleep(150); // a new window's empty page, before the portal itself starts loading
      continue;
    }
    if (!url || new URL(url).origin !== new URL(p.url).origin) return signin("It signs in through another site: sign in in that tab.");
    // Null = the page moved on while it was being read (a redirect, or you just signed in): read the next one.
    const r = await inTab(tabId, readWorkdayStatus).catch(() => null);
    if (!r) {
      await sleep(200);
      continue;
    }
    if (r.state === "read") return r;
    if (r.state === "unknown") return { state: "unknown", note: r.why };
    if (r.state === "elsewhere") {
      // While you sign in, other pages are yours (forgot password, verify your email) until the header says you're in.
      if (hands && !r.signedIn) return { state: "waiting" };
      if (homes++ >= 2) return { state: "error", note: "Their portal keeps opening another page instead of My Applications." };
      await goTo(tabId, p.url);
      continue;
    }
    if (hands) return { state: "waiting" };
    if (quiet) return signin("Signed out.");
    const cred = await loginFor(url);
    if (!cred.username) {
      return signin(
        {
          locked: "Unlock your saved logins (extension Options) and check again, or sign in in its tab.",
          none: "Sign in in its tab. Save this login in the extension's Options to skip this next time.",
          several: "You saved more than one login for this site: sign in in its tab.",
        }[cred.why] ?? "Sign in in its tab.",
      );
    }
    // One try with your saved login: a wrong password twice in a row can lock the account.
    if (typed) return signin("Your saved login didn't get in. Sign in in its tab.");
    // Create Account first, or a choice of ways to sign in: go to the email form. Never the other way round.
    const form = await inTab(tabId, openEmailSignIn).catch(() => null);
    const ls = await inTab(tabId, loginState).catch(() => null);
    if (ls?.kind === "verify") return signin("Verify your email (check your inbox), then sign in in its tab.");
    if (ls?.kind === "signup" && switched++ < 1) {
      await inTab(tabId, switchToSignIn);
      await settled(tabId, { max: 4000 });
      continue;
    }
    if (!form?.form || ls?.kind !== "signin") return signin("Sign in in its tab.");
    const s = await inTab(tabId, signIn, [cred.username, cred.password, new URL(url).origin]);
    typed = true;
    if (!s?.clicked) return signin("Press Sign in in its tab.");
    await pastLogin(tabId, "signin");
  }
  return { state: "error", note: "Their portal kept changing pages. Open it yourself this time." };
}

/** Reports what a portal said to the tab that asked. */
const portalResult = (tell, p, r, open = false) =>
  r.state === "read" ? tell("portalRows", { key: p.key, rows: r.rows, expected: r.expected, lang: r.lang }) : tell("portalStatus", { key: p.key, state: r.state, note: r.note, open });

/** The portal tabs waiting for you to sign in: [tabId, portal]. */
async function waitingPortals() {
  const all = await chrome.storage.session.get(null);
  return Object.entries(all).flatMap(([k, v]) => (k.startsWith("portal:") ? [[Number(k.slice(7)), v]] : []));
}
async function closePortalTab(tabId) {
  await chrome.storage.session.remove(portalKey(tabId));
  await detachDebugger(tabId);
  await chrome.tabs.remove(tabId).catch(() => {});
}

async function checkPortals({ portals, quiet, home, runId }) {
  if (!(await portalsOn())) throw new Error("Turn on “Check my application portals” in the extension's Options first (test build only).");
  if (portalRun) {
    if (quiet) return { started: false };
    throw new Error("Your portals are being checked already.");
  }
  if (!portals.length) throw new Error("No Workday portal to check.");
  portalRun = runId;
  portalStop = false;
  const waiting = await waitingPortals();
  // A new check starts over: sign-in tabs an earlier one left open are closed (the daily one leaves them to you).
  if (!quiet) for (const [id] of waiting) await closePortalTab(id);
  const list = quiet ? portals.filter((p) => !waiting.some(([, w]) => w.key === p.key)) : portals;
  const tell = homeOf(home, runId, PORTAL_GONE);
  (async () => {
    let win = null;
    let free = null; // the tab to use for the next portal
    let left = 0;
    let read = 0;
    let why = "";
    try {
      for (const [i, p] of list.entries()) {
        if (portalStop) {
          why = "Stopped.";
          break;
        }
        await tell("portalStatus", { key: p.key, state: "reading", pos: i + 1, total: list.length });
        if (!(await hasAccess(p.url))) {
          await tell("portalStatus", { key: p.key, state: "access", note: `Allow ${new URL(p.url).hostname} in the extension's Options.` });
          continue;
        }
        let r;
        try {
          if (free === null) {
            if (win === null || !(await chrome.windows.get(win).catch(() => null))) {
              const w = await chrome.windows.create({ url: p.url, focused: false, state: "normal", width: 1280, height: 900 });
              win = w.id;
              free = w.tabs[0].id;
              await chrome.storage.session.set({ portalWin: win });
            } else free = (await chrome.tabs.create({ windowId: win, url: p.url })).id;
          } else await goTo(free, p.url);
          r = await readPortal(free, p, { quiet });
        } catch {
          // Its tab or window was closed under it: that's you saying enough.
          why = "You closed the window it was reading in.";
          await tell("portalStatus", { key: p.key, state: "stopped", note: why });
          free = null;
          break;
        }
        await detachDebugger(free);
        if (r.state === "read") read++;
        const keep = r.state === "signin" && !quiet && left < PORTAL_TABS;
        if (keep) {
          left++;
          await chrome.storage.session.set({ [portalKey(free)]: { ...p, home, runId } });
          free = null;
        }
        await portalResult(tell, p, r, keep);
      }
      await tell("portalStatus", { done: true, read, waiting: left, note: why });
    } catch (e) {
      // The Coverage tab is gone: nobody to show the rest to, or to sign in for.
      if (win !== null) await chrome.windows.remove(win).catch(() => {});
      for (const [id] of await waitingPortals()) await chrome.storage.session.remove(portalKey(id));
      console.warn("Portal check stopped:", e instanceof Error ? e.message : String(e));
    } finally {
      if (free !== null) await chrome.tabs.remove(free).catch(() => {});
      if (!left) await chrome.storage.session.remove("portalWin").catch(() => {});
      portalRun = null;
    }
  })();
  return { started: true, total: list.length };
}

// A portal waiting for you to sign in is read as soon as its page says you're in, then closed.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if ((info.status !== "complete" && !info.url) || portalBusy.has(tabId)) return;
  portalBusy.add(tabId);
  try {
    const k = portalKey(tabId);
    const p = (await chrome.storage.session.get(k))[k];
    if (!p || !(await portalsOn())) return;
    const r = await readPortal(tabId, p, { hands: true });
    if (r.state === "waiting" || r.state === "signin") return;
    await portalResult(homeOf(p.home, p.runId, PORTAL_GONE), p, r);
    await closePortalTab(tabId);
  } catch (e) {
    console.warn("Portal not read:", e instanceof Error ? e.message : String(e));
  } finally {
    portalBusy.delete(tabId);
  }
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const k = portalKey(tabId);
  const p = (await chrome.storage.session.get(k))[k];
  if (!p) return;
  await chrome.storage.session.remove(k);
  await homeOf(p.home, p.runId, PORTAL_GONE)("portalStatus", { key: p.key, state: "signin", note: "Its sign-in tab was closed.", open: false }).catch(() => {});
});

/** "Sign in" on the Status tab: brings that portal's waiting tab to the front. */
async function showPortal(key) {
  const hit = (await waitingPortals()).find(([, p]) => p.key === key);
  const tab = hit && (await chrome.tabs.get(hit[0]).catch(() => null));
  if (!tab) return { found: false };
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  return { found: true };
}

// A new worker means no check is running: close what an interrupted one left behind, except tabs waiting for you.
(async () => {
  const { portalWin } = await chrome.storage.session.get("portalWin").catch(() => ({}));
  if (typeof portalWin !== "number" || portalRun) return;
  const waiting = new Set((await waitingPortals()).map(([id]) => id));
  const tabs = await chrome.tabs.query({ windowId: portalWin }).catch(() => []);
  for (const t of tabs) if (!waiting.has(t.id) && /^https:\/\/[^/]+\.(myworkdayjobs|myworkdaysite)\.com\//.test(t.url ?? "")) await chrome.tabs.remove(t.id).catch(() => {});
  if (!waiting.size) await chrome.storage.session.remove("portalWin").catch(() => {});
})();

/* ---------------- The general AI agent (owner, 2026-12-02: "an actual Claude in Chrome harness") ----------------
 * Your Coverage tab (Agent page) sends a task; the agent works in a window of its own, step by step (agent/task.js),
 * reporting every step (what it saw, thought and did) back to that tab, and asking you there before any click that
 * changes something outside the page. Test build only (the store build has no agent). */
const agentRuns = new Map();
const PROVIDER_IDS = /^(anthropic|openai|google|deepseek|qwen|glm|compatible)$/;
const cdpShot = async (id) => `data:image/jpeg;base64,${(await cdp(id, "Page.captureScreenshot", { format: "jpeg", quality: 55, optimizeForSpeed: true })).data}`;
const agentKey = async (id, k) => {
  if (!canDebug() || !KEYS[k]) return false;
  await trustedKey(id, k);
  return true;
};

async function modelFrom(ref) {
  if (!ref || !PROVIDER_IDS.test(String(ref.provider)) || typeof ref.model !== "string" || !ref.model) return null;
  const S = await chrome.storage.local.get({ keys: {}, bases: {} });
  const key = S.keys[ref.provider];
  return key ? { provider: ref.provider, model: ref.model.slice(0, 120), key, baseURL: S.bases[ref.provider] } : null;
}

function cleanAgentTask(p) {
  const runId = String(p.runId ?? "");
  if (!/^[a-z0-9_-]{4,40}$/i.test(runId)) throw new Error("Bad run id.");
  const task = String(p.task ?? "").trim().slice(0, 4000);
  if (!task) throw new Error("Tell the agent what to do.");
  const startUrl = /^https?:\/\//i.test(String(p.startUrl ?? "")) ? String(p.startUrl).slice(0, 2000) : "https://www.google.com/";
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.length <= 200).slice(0, 20) : []);
  for (const r of [...list(p.rules?.allow), ...list(p.rules?.block)]) new RegExp(r, "i"); // throws on a bad pattern
  return {
    runId,
    task,
    startUrl,
    model: p.model,
    vision: p.vision,
    see: p.see === "always" ? "always" : "auto",
    maxSteps: Math.min(Math.max(Number(p.maxSteps) || 25, 1), 60),
    watch: p.watch === true,
    keepOpen: p.keepOpen === true,
    allowLinkedIn: p.allowLinkedIn === true,
    rules: { allow: list(p.rules?.allow), block: list(p.rules?.block) },
  };
}

async function agentTask(p) {
  if (typeof runTask !== "function") throw new Error("This copy of the extension has no AI agent (it's the store build). Load the test build from the repo's extension folder.");
  const model = await modelFrom(p.model);
  if (!model) throw new Error(`The extension has no ${p.model?.provider ?? "AI"} key yet. Reload this Coverage tab once (it hands the extension your keys from Settings → Data), then try again.`);
  if (!(await chrome.permissions.contains({ origins: ["<all_urls>"] }).catch(() => false)))
    throw new Error('Let the agent open websites first: extension Options → "Fill applications on any site" (Chrome asks you to allow access to all sites).');
  const vision = (await modelFrom(p.vision)) ?? (await visionModel());
  const yours = await chrome.windows.getLastFocused().catch(() => null);
  const win = await chrome.windows.create({ url: p.startUrl, focused: p.watch, state: "normal", width: 1280, height: 900 });
  const tabId = win.tabs?.[0]?.id ?? (await chrome.tabs.query({ windowId: win.id }))[0]?.id;
  if (!tabId) throw new Error("Couldn't open a window for the agent.");
  await chrome.tabs.update(tabId, { autoDiscardable: false }).catch(() => {});
  const ctrl = new AbortController();
  agentRuns.set(p.runId, { ctrl, windowId: win.id, tabId });
  const { agentWins = [] } = await chrome.storage.session.get("agentWins").catch(() => ({}));
  await chrome.storage.session.set({ agentWins: [...agentWins, win.id] }).catch(() => {});
  const send = (type, payload) => askDashboard(type, { runId: p.runId, ...payload }, { create: false });

  (async () => {
    let result;
    let focusedIt = false;
    try {
      await loadedWithin(tabId, 30_000);
      if (canDebug()) {
        // Attach before anything is measured (the "started debugging" bar resizes the page), and keep menus open.
        await cdp(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
        await sleep(800);
      }
      const [{ result: shown } = {}] = await chrome.scripting.executeScript({ target: { tabId }, func: () => document.visibilityState }).catch(() => []);
      if (shown !== "visible" && !p.watch) {
        await chrome.windows.update(win.id, { focused: true }).catch(() => {});
        focusedIt = true;
      }
      result = await runTask({
        tabId,
        task: p.task,
        model,
        vision,
        canSee: canSee(model),
        see: p.see,
        maxSteps: p.maxSteps,
        shot: canDebug() ? cdpShot : undefined,
        gate: gateOf(p.rules),
        ask: (text) => send("agentAsk", { text }).then((v) => (["approve", "skip", "stop"].includes(v) ? v : "stop")),
        onStep: (s) => void send("agentStep", { step: s }).catch(() => {}),
        onWait: (msg) => void send("agentStep", { wait: msg }).catch(() => {}),
        signal: ctrl.signal,
        allowLinkedIn: p.allowLinkedIn,
        pace: paced,
        pressKey: agentKey,
      });
    } catch (e) {
      result = { outcome: "error", answer: e instanceof Error ? e.message : String(e) };
    } finally {
      agentRuns.delete(p.runId);
      await Promise.race([detachDebugger(tabId), sleep(3000)]);
      if (!p.keepOpen) await chrome.windows.remove(win.id).catch(() => {});
      const { agentWins: now = [] } = await chrome.storage.session.get("agentWins").catch(() => ({}));
      await chrome.storage.session.set({ agentWins: now.filter((w) => w !== win.id) }).catch(() => {});
      if (focusedIt && yours?.id) await chrome.windows.update(yours.id, { focused: true }).catch(() => {});
    }
    const { task: _t, ...summary } = result ?? {};
    await send("agentDone", { result: summary }).catch(() => {});
  })();
  return { started: true };
}

/** Windows of agent runs a stopped worker left open (not kept open on purpose): closed by the next worker. */
(async () => {
  const { agentWins = [] } = await chrome.storage.session.get("agentWins").catch(() => ({}));
  for (const w of agentWins) await chrome.windows.remove(w).catch(() => {});
  if (agentWins.length) await chrome.storage.session.set({ agentWins: [] }).catch(() => {});
})();
// lab:end

/** Commands from your Coverage tab (through content/dashboard.js), only from the dashboard address you set. */
async function fromDashboard(msg, sender) {
  const dashboard = await getDashboard();
  if (sender.frameId !== 0 || !sender.url || new URL(sender.url).origin !== dashboard) throw new Error("Not your Coverage dashboard.");
  // Nothing is read, filled or synced before you agreed to what Coverage does (consent.js).
  if (!(await consentGiven())) {
    if (msg.type === "vaultSync") return { synced: false };
    throw new Error("Click the Coverage icon in Chrome's toolbar once and read what it does with your data. Fill selected works after you agree.");
  }
  const p = msg.payload ?? {};
  if (msg.type === "vaultSync") {
    // lab:start
    syncAiKeys().catch(() => {});
    // lab:end
    // gmail-track:start
    syncPixelKey(askQuiet).then(() => flushOutbox(askQuiet)).catch(() => {});
    // gmail-track:end
    return syncVault();
  }
  if (msg.type === "fillJobs") return fillJobs({ jobs: cleanJobs(p.jobs), watch: p.watch === true });
  // lab:start
  if (msg.type === "scheduleInGmail") return scheduleInGmail(cleanSchedule(p.items), { agent: p.agent, vision: p.vision, onlyAgent: p.onlyAgent === true });
  if (msg.type === "warmGmail") return warmGmail(p.off === true);
  if (msg.type === "agentTask") return agentTask(cleanAgentTask(p));
  if (msg.type === "agentStop") {
    const r = agentRuns.get(String(p.runId ?? ""));
    r?.ctrl.abort();
    return { stopped: !!r };
  }
  // lab:end
  if (msg.type === "focusJob" && ID.test(String(p.jobId))) return focusJob(String(p.jobId));
  // lab:start
  const runId = String(p.runId ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  if (msg.type === "findPeople") return findPeople({ searches: cleanSearches(p.searches), perSearch: Math.min(Math.max(Number(p.perSearch) || 10, 1), 20), watch: p.watch === true, home: sender.tab.id, runId });
  if (msg.type === "readProfiles") {
    const people = (Array.isArray(p.people) ? p.people : []).slice(0, PROFILES_PER_DAY).flatMap((x) => {
      const slug = String(x?.slug ?? "");
      const id = String(x?.id ?? "");
      return /^[A-Za-z0-9_%-]{2,120}$/.test(slug) && id.length < 200 ? [{ id, slug }] : [];
    });
    return readProfiles(people, p.watch === true, sender.tab.id, runId);
  }
  if (msg.type === "checkPortals") return checkPortals({ portals: cleanPortals(p.portals), quiet: p.quiet === true, home: sender.tab.id, runId });
  if (msg.type === "stopPortals") {
    portalStop = true;
    return { stopping: !!portalRun };
  }
  if (msg.type === "showPortal") return showPortal(String(p.key ?? ""));
  if (msg.type === "stopPeople") {
    peopleStop = true;
    return { stopping: peopleRunning };
  }
  const known = (Array.isArray(p.known) ? p.known : []).map(String).filter((x) => /^\d{3,15}$/.test(x)).slice(-3000);
  const max = Math.min(Number(p.max) || PER_RUN, PER_RUN);
  if (msg.type === "linkedinJobs") {
    const where = String(p.location ?? "").slice(0, 80);
    const terms = (Array.isArray(p.variants) && p.variants.length ? p.variants : [p.terms]).slice(0, 5).map((t) => String(t ?? "").slice(0, 120));
    return readJobs("linkedin", { urls: terms.map((t) => linkedinJobsUrl(t, where)), max, watch: p.watch === true, known });
  }
  if (msg.type === "handshakeJobs") {
    // Only Handshake job search addresses (the dashboard builds them from your words).
    const urls = (Array.isArray(p.urls) && p.urls.length ? p.urls : [p.url]).slice(0, 5).map((u) => String(u ?? "").slice(0, 600));
    if (!urls.every((u) => /^https:\/\/app\.joinhandshake\.com\/(job-search|stu\/postings|jobs)\b/.test(u))) throw new Error("Not a Handshake job search.");
    return readJobs("handshake", { urls, max, watch: p.watch === true, known });
  }
  // lab:end
  throw new Error("Unknown command.");
}

// gmail-track:start
// Gmail open tracking (opt-in): registers / unregisters sites/gmail.js.
watchGmailScript();
// gmail-track:end

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  // A wait for the page scripts Coverage injects (sites/*.js): the worker's timers aren't throttled in hidden tabs.
  if (msg?.type === "cov-sleep") {
    setTimeout(() => sendResponse(true), Math.min(Math.max(Number(msg.ms) || 0, 0), 10_000));
    return true;
  }
  // lab:start
  // Real clicks / typing for the page scripts Coverage injects (test build; false = use dispatched events).
  if (msg?.type === "cov-click" || msg?.type === "cov-type" || msg?.type === "cov-key") {
    trustedInput(msg, sender).then(sendResponse, () => sendResponse(false));
    return true;
  }
  // lab:end
  // A page script's dropdowns, through the page's own component (sites/apply.js#reactList), in the frame that asked.
  if (msg?.type === "cov-list") {
    const ids = (Array.isArray(msg.id) ? msg.id : [msg.id]).map(String);
    if (!sender.tab?.id || !["read", "pick"].includes(msg.op) || !ids.every((x) => /^(cf)?\d{1,5}$/.test(x))) return false;
    const q = { want: msg.want, value: msg.value, alts: msg.alts, search: msg.search, strict: msg.strict };
    chrome.scripting
      .executeScript({ target: { tabId: sender.tab.id, frameIds: [sender.frameId ?? 0] }, world: "MAIN", func: reactList, args: [msg.op, msg.op === "read" ? ids : ids[0], JSON.parse(JSON.stringify(q)), msg.agent ? "data-cov-i" : "data-coverage-field"] })
      .then(([r]) => sendResponse(r?.result ?? null), () => sendResponse(null));
    return true;
  }
  const reply = (p) => {
    p.then(
      (result) => sendResponse({ ok: true, result }),
      (e) => sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) }),
    );
    return true;
  };
  // The dashboard bridge (a content script on the dashboard's own pages only).
  if (sender.tab && msg?.from === "dashboard") return reply(fromDashboard(msg, sender));
  // gmail-track:start
  // Open tracking, from the Gmail content script: top frame of mail.google.com only (see tracking.js).
  if (sender.tab && TRACKING_TYPES.has(msg?.type) && sender.frameId === 0 && sender.url && new URL(sender.url).origin === GMAIL_ORIGIN) return reply(fromGmail(msg, askQuiet));
  // gmail-track:end
  // lab:start
  // The stopwatch you started from the popup (sites/stopwatch.js): numbers only, checked again by the dashboard.
  if (sender.tab && msg?.type === "timing" && sender.frameId === 0)
    return reply(askDashboard("timing", { tool: msg.tool, kind: msg.kind, ms: msg.ms, firstMs: msg.firstMs, done: msg.done, total: msg.total, site: new URL(sender.url).hostname }));
  // lab:end
  // Everything else: only the popup / options (extension pages, not a content script in some tab).
  if (sender.tab || !sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
  if (msg?.type === "autofill" && Number.isInteger(msg.tabId)) return reply(consentGiven().then((ok) => (ok ? autofill(msg.tabId, msg.confirmed === true) : Promise.reject(new Error("Agree to what Coverage does with your data first.")))));
  if (msg?.type === "continue" && Number.isInteger(msg.tabId)) return reply(continuePages(msg.tabId));
  if (msg?.type === "submitted" && typeof msg.url === "string") return reply(askDashboard("submitted", { url: msg.url }));
  return false;
});

// On install, and once after an update that changes what Coverage does with your data: the page that explains it.
watchConsent();
