// Open tracking, extension side (the Gmail content script is sites/gmail.js; the dashboard side is src/lib/applyBridge.ts).
// - The dashboard hands over the account's pixel key; the worker mints pixel ids offline for emails written in Gmail.
// - Sends / "seen" times from Gmail wait in an outbox in chrome.storage.local until a dashboard tab can take them.
// No state lives in worker globals (the worker is stopped at will): everything is in chrome.storage.local.
// `ask` is background.js#askDashboard, passed in so this file stays free of the rest of the worker.
import { mintPixelId, ownPixelId, pixelUrl, PIXEL_ID_RE, PIXEL_PATH_RE } from "./pixel.js";

export const GMAIL_ORIGIN = "https://mail.google.com";
export const TRACKING_TYPES = new Set(["pixelMint", "pixelSent", "pixelSeen", "pixelStatus", "pixelIndex"]);
const OUTBOX_MAX = 500;
const MARKS_MAX = 2000;
// What the Sent list needs to find a row's pixel id: subject + recipients of each tracked send (newest last).
const INDEX_MAX = 1000;
const iso = (v) => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));

// Read-modify-write on the outbox arrays must not interleave (it only orders calls inside one worker run).
let chain = Promise.resolve();
const locked = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};

/** On each dashboard hello: copy the pixel key (or its absence) into storage. */
export async function syncPixelKey(ask) {
  const k = await ask("pixelKey", {});
  if (k && typeof k.key === "string" && typeof k.base === "string" && typeof k.accountId === "string" && /^https?:\/\//.test(k.base)) {
    await chrome.storage.local.set({ pixel: { key: k.key.slice(0, 200), base: k.base.slice(0, 300).replace(/\/+$/, ""), accountId: k.accountId.slice(0, 60), keyAt: Date.now() } });
  } else {
    await chrome.storage.local.remove("pixel");
  }
}

/**
 * A key the dashboard hasn't confirmed for two weeks isn't used: tracking may have been turned off since (the key is
 * removed on the next hello). It was one day, so a day without opening Coverage silently stopped tracking in Gmail
 * (2027-01-01); now a key older than a day is checked with an open dashboard first. `now` is for checks.
 */
const KEY_MAX_AGE_MS = 14 * 24 * 3600_000;
const KEY_RECHECK_MS = 24 * 3600_000;
export const keyFresh = (pixel, now = Date.now()) =>
  !!pixel && typeof pixel.keyAt === "number" && now - pixel.keyAt >= 0 && now - pixel.keyAt < KEY_MAX_AGE_MS;

const push = (arr, item) => [...(Array.isArray(arr) ? arr : []), item].slice(-OUTBOX_MAX);

const MAX_AGE_MS = 30 * 24 * 3600_000;
const fresh = (at) => Date.now() - Date.parse(at) < MAX_AGE_MS;

/**
 * Hand queued sends / seen times to the dashboard. The lock is held only for storage reads and writes, never across
 * dashboard calls. Items leave the outbox only when the dashboard took them (by id, seen by id+at), or when they fail
 * the extension's own checks (bad id, older than 30 days). Any dashboard error keeps them for the next try.
 * The dashboard side is idempotent (registerTrackedIn merges by id, addSeen skips known times).
 */
export async function flushOutbox(ask) {
  const snap = await locked(async () => {
    const S = await chrome.storage.local.get(["pixelOutbox", "pixelSeenOutbox"]);
    const sends = (S.pixelOutbox ?? []).filter((m) => m && PIXEL_ID_RE.test(String(m.id)) && iso(m.at) && fresh(m.at));
    const seen = (S.pixelSeenOutbox ?? []).filter((x) => x && PIXEL_ID_RE.test(String(x.id)) && iso(x.at) && fresh(x.at));
    await chrome.storage.local.set({ pixelOutbox: sends, pixelSeenOutbox: seen });
    return { sends, seen };
  });
  const sentIds = new Set();
  const seenKeys = new Set();
  let down = false;
  for (const m of snap.sends) {
    try {
      await ask("pixelSent", m);
      sentIds.add(m.id);
    } catch (e) {
      if (/reach|answer|Reload/i.test(String(e?.message))) {
        down = true;
        break;
      }
    }
  }
  // The dashboard keeps a stub for a seen time whose send isn't registered yet, so one rejected send never blocks these.
  if (!down) {
    for (let i = 0; i < snap.seen.length; i += 200) {
      const batch = snap.seen.slice(i, i + 200);
      try {
        await ask("pixelSeen", { items: batch });
        for (const x of batch) seenKeys.add(x.id + "|" + x.at);
      } catch {
        break;
      }
    }
  }
  await locked(async () => {
    const S = await chrome.storage.local.get(["pixelOutbox", "pixelSeenOutbox"]);
    await chrome.storage.local.set({
      pixelOutbox: (S.pixelOutbox ?? []).filter((m) => !sentIds.has(m.id)),
      pixelSeenOutbox: (S.pixelSeenOutbox ?? []).filter((x) => !seenKeys.has(x.id + "|" + x.at)),
    });
  });
}

/** Messages from the Gmail content script. `ask` talks to the dashboard tab; sender is checked by the caller. */
export async function fromGmail(msg, ask) {
  let { pixel } = await chrome.storage.local.get("pixel");
  if (msg.type === "pixelMint" && (!pixel || Date.now() - pixel.keyAt > KEY_RECHECK_MS)) {
    // No dashboard tab open = keep what we have.
    await syncPixelKey(ask).catch(() => {});
    ({ pixel } = await chrome.storage.local.get("pixel"));
  }
  // Turning the Options switch off (or removing the Gmail access) stops tracking at once, even in Gmail tabs that
  // still run the script until they're reloaded: no new ids, no new sends.
  const on = msg.type === "pixelMint" || msg.type === "pixelSent" ? await gmailTrackOn() : true;
  if (msg.type === "pixelMint") {
    if (!keyFresh(pixel) || !on) return { off: true };
    const id = await mintPixelId(pixel.accountId, pixel.key);
    return { url: pixelUrl(pixel.base, id), id };
  }
  if (msg.type === "pixelSent") {
    if (!on) return false;
    const to = (Array.isArray(msg.to) ? msg.to : []).filter((x) => typeof x === "string").map((x) => x.slice(0, 200));
    if (!PIXEL_ID_RE.test(String(msg.id)) || to.length > 20 || !iso(msg.at)) throw new Error("Bad message.");
    // Not this account's id (another Coverage user's image): nothing to record.
    if (pixel && !ownPixelId(msg.id, pixel.accountId)) return false;
    const item = { id: msg.id, to, subject: String(msg.subject ?? "").slice(0, 300), at: msg.at };
    if (iso(msg.scheduledFor)) item.scheduledFor = msg.scheduledFor;
    if (typeof msg.threadId === "string") item.threadId = msg.threadId.slice(0, 80);
    await locked(async () => {
      const { pixelOutbox, pixelIndex } = await chrome.storage.local.get(["pixelOutbox", "pixelIndex"]);
      const entry = { id: item.id, subject: item.subject, to: item.to.map((x) => x.toLowerCase()), at: item.scheduledFor ?? item.at };
      const index = [...(Array.isArray(pixelIndex) ? pixelIndex : []).filter((e) => e?.id !== item.id), entry].slice(-INDEX_MAX);
      await chrome.storage.local.set({ pixelOutbox: push(pixelOutbox, item), pixelIndex: index });
    });
    flushOutbox(ask).catch(() => {});
    return true;
  }
  if (msg.type === "pixelSeen") {
    // Views of someone else's tracked email (another Coverage user's image) are dropped when the account is known.
    const items = (Array.isArray(msg.items) ? msg.items : [])
      .slice(0, 200)
      .filter((x) => x && PIXEL_ID_RE.test(String(x.id)) && iso(x.at) && (!pixel || ownPixelId(x.id, pixel.accountId)))
      .map((x) => ({ id: x.id, at: x.at }));
    if (!items.length) return true;
    await locked(async () => {
      const { pixelSeenOutbox = [] } = await chrome.storage.local.get("pixelSeenOutbox");
      await chrome.storage.local.set({ pixelSeenOutbox: [...pixelSeenOutbox, ...items].slice(-OUTBOX_MAX) });
    });
    flushOutbox(ask).catch(() => {});
    return true;
  }
  if (msg.type === "pixelIndex") {
    const { pixelIndex } = await chrome.storage.local.get("pixelIndex");
    return Array.isArray(pixelIndex) ? pixelIndex : [];
  }
  if (msg.type === "pixelStatus") {
    const ids = (Array.isArray(msg.ids) ? msg.ids : []).slice(0, 500).filter((x) => typeof x === "string" && PIXEL_ID_RE.test(x));
    const { pixelMarks = {} } = await chrome.storage.local.get("pixelMarks");
    let fresh;
    try {
      fresh = await ask("pixelStatus", { ids });
    } catch {
      // No dashboard tab open: answer from what we last heard.
    }
    if (fresh && typeof fresh === "object") {
      const merged = { ...pixelMarks, ...fresh };
      const keys = Object.keys(merged);
      for (const k of keys.slice(0, Math.max(0, keys.length - MARKS_MAX))) delete merged[k];
      await chrome.storage.local.set({ pixelMarks: merged });
    }
    const src = fresh && typeof fresh === "object" ? fresh : pixelMarks;
    return Object.fromEntries(ids.filter((i) => src[i]).map((i) => [i, src[i]]));
  }
  throw new Error("Unknown message.");
}

export { PIXEL_PATH_RE };

// ---- Gmail content script (opt-in: Options → "Track opens of emails I send from Gmail") ----
// Registered dynamically, never in the manifest: it runs only when the optional mail.google.com access is granted AND
// the gmailTrack flag is on.
const GMAIL_MATCH = "https://mail.google.com/*";
const GMAIL_SCRIPT_ID = "gmail-track";

async function gmailTrackOn() {
  const allowed = await chrome.permissions.contains({ origins: [GMAIL_MATCH] }).catch(() => false);
  const { gmailTrack } = await chrome.storage.local.get("gmailTrack");
  return allowed && gmailTrack === true;
}

/** Register sites/gmail.js when allowed and turned on, otherwise make sure it isn't registered. Returns { on }. */
export async function ensureGmailScript() {
  const on = await gmailTrackOn();
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [GMAIL_SCRIPT_ID] }).catch(() => [])).length > 0;
  if (on && !registered) {
    try {
      await chrome.scripting.registerContentScripts([
        { id: GMAIL_SCRIPT_ID, matches: [GMAIL_MATCH], js: ["sites/gmail.js"], runAt: "document_idle", persistAcrossSessions: true },
      ]);
    } catch (e) {
      // Two calls at once (onAdded + the Options message): "Duplicate script ID" just means the other one won.
      const now = await chrome.scripting.getRegisteredContentScripts({ ids: [GMAIL_SCRIPT_ID] }).catch(() => []);
      if (!now.length) throw e;
    }
  } else if (!on && registered) {
    await chrome.scripting.unregisterContentScripts({ ids: [GMAIL_SCRIPT_ID] }).catch(async (e) => {
      const now = await chrome.scripting.getRegisteredContentScripts({ ids: [GMAIL_SCRIPT_ID] }).catch(() => []);
      if (now.length) throw e;
    });
  }
  return { on };
}

/**
 * Gmail tabs already open when the extension is installed, updated, reloaded or the switch is turned on: Chrome only
 * runs a registered script on the next page load, so those tabs sent untracked emails until they were reloaded.
 * sites/gmail.js does nothing when a working copy is already there.
 */
async function injectOpenTabs() {
  for (const tab of await chrome.tabs.query({ url: GMAIL_MATCH })) {
    if (tab.id !== undefined) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["sites/gmail.js"] }).catch(() => {});
  }
}

/** Call once at the worker's top level (listeners must be added synchronously on every start). */
export function watchGmailScript() {
  const run = () =>
    ensureGmailScript()
      .then(({ on }) => on && injectOpenTabs())
      .catch(() => {});
  chrome.runtime.onInstalled.addListener(run);
  chrome.runtime.onStartup.addListener(run);
  chrome.permissions.onAdded.addListener(run);
  chrome.permissions.onRemoved.addListener(run);
  // From the Options page (an extension page, here in its own tab) after the switch changes.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type !== "gmailScript" || sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
    ensureGmailScript().then(
      (result) => {
        if (result.on) injectOpenTabs().catch(() => {});
        sendResponse({ ok: true, result });
      },
      (e) => sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) }),
    );
    return true;
  });
}
