import { DEFAULT_DASHBOARD, getDashboard, setDashboard } from "./settings.js";
import { APPLICATION_SITES } from "./sites/apply.js";
import { consentGiven, withdrawConsent } from "./consent.js";
import { createVault, deleteLogin, deleteVault, listLogins, lockVault, saveLogin, setVaultOn, unlockVault, vaultStatus } from "./vault.js";
// lab:start
import { keepUnlocked } from "./vault.js";
import { PORTAL_ORIGINS } from "./sites/workdayStatus.js";
// lab:end

const $ = (id) => document.getElementById(id);

/* Dashboard address */
const input = $("dashboard");
input.value = await getDashboard();
$("save").addEventListener("click", async () => {
  try {
    input.value = await setDashboard(input.value);
    $("status").textContent = "Saved.";
  } catch (e) {
    $("status").textContent = e.message;
  }
});
$("reset").addEventListener("click", async () => {
  input.value = await setDashboard(DEFAULT_DASHBOARD);
  $("status").textContent = "Back to the default.";
});

/* Application sites (optional host permissions; asked from this click) */
const PATTERNS = APPLICATION_SITES.map((s) => `https://*.${s}/*`);
async function showSites() {
  const allowed = [];
  for (const p of PATTERNS) if (await chrome.permissions.contains({ origins: [p] })) allowed.push(p);
  $("sitesStatus").textContent = allowed.length
    ? `Allowed on ${allowed.length} of ${PATTERNS.length}: ${allowed.map((p) => p.slice(10, -2)).join(", ")}.`
    : "Not allowed on any application site yet.";
}
$("allowSites").addEventListener("click", () => {
  chrome.permissions.request({ origins: PATTERNS }).then(showSites, (e) => ($("sitesStatus").textContent = e.message));
});
$("removeSites").addEventListener("click", () => {
  chrome.permissions.remove({ origins: PATTERNS }).then(showSites);
});
showSites();

/* Saved logins */
const say = (t) => ($("vaultStatus").textContent = t);
async function showVault() {
  const st = await vaultStatus();
  $("vaultOn").checked = st.on;
  $("vaultBody").hidden = !st.on;
  if (!st.on) return;
  $("pinBox").hidden = st.unlocked;
  $("logins").hidden = !st.unlocked;
  $("pinLabel").textContent = st.hasPin ? "PIN (unlocks your saved logins until the browser closes)" : "Choose a PIN (6+ characters; it can't be recovered)";
  $("pinGo").textContent = st.hasPin ? "Unlock" : "Set PIN";
  if (st.unlocked) {
    const list = await listLogins();
    $("loginList").replaceChildren(
      ...(list.length
        ? list.map((l) => {
            const li = document.createElement("li");
            const name = document.createElement("span");
            name.textContent = `${new URL(l.origin).hostname} · ${l.username}`;
            const del = document.createElement("button");
            del.className = "secondary";
            del.textContent = "Delete";
            del.addEventListener("click", async () => {
              await deleteLogin(l.origin, l.username);
              showVault();
            });
            li.append(name, del);
            return li;
          })
        : [Object.assign(document.createElement("li"), { textContent: "No saved logins yet.", className: "muted" })]),
    );
  }
}
$("vaultOn").addEventListener("change", async (e) => {
  await setVaultOn(e.target.checked);
  say(e.target.checked ? "" : "Off: Coverage won't sign in for you. Your saved logins stay encrypted until you delete them.");
  showVault();
});
$("pinGo").addEventListener("click", async () => {
  try {
    const st = await vaultStatus();
    if (st.hasPin) await unlockVault($("pin").value);
    else await createVault($("pin").value);
    $("pin").value = "";
    say("Unlocked until the browser closes.");
    showVault();
  } catch (e) {
    say(e.message);
  }
});
$("lAdd").addEventListener("click", async () => {
  try {
    const origin = await saveLogin($("lSite").value, $("lUser").value.trim(), $("lPass").value);
    $("lSite").value = $("lUser").value = $("lPass").value = "";
    say(`Saved for ${new URL(origin).hostname} only.`);
    showVault();
  } catch (e) {
    say(e.message);
  }
});
$("lock").addEventListener("click", async () => {
  await lockVault();
  say("Locked.");
  showVault();
});
$("wipe").addEventListener("click", async () => {
  if ($("wipe").dataset.armed !== "1") {
    $("wipe").dataset.armed = "1";
    $("wipe").textContent = "Click again to delete them all";
    return;
  }
  await deleteVault();
  say("Deleted every saved login and the PIN.");
  showVault();
});
showVault();

// extra:start
/* Optional switches that need access to one more site */
function siteToggle(box, status, origin, flag, button, after) {
  if (!box) return;
  const show = async () => {
    const flags = await chrome.storage.local.get(flag);
    box.checked = flags[flag] === true && (await chrome.permissions.contains({ origins: [origin] }).catch(() => false));
  };
  box.addEventListener("change", () => {
    if (box.checked) {
      // Asked straight from the click (permission requests need the gesture).
      chrome.permissions.request({ origins: [origin] }).then(async (ok) => {
        await chrome.storage.local.set({ [flag]: ok });
        status.textContent = ok ? (after ? "On." : `On. Reload your Coverage tab to see “${button}”.`) : "Not allowed.";
        show();
        if (after) after(ok);
      });
    } else {
      chrome.storage.local.set({ [flag]: false }).then(async () => {
        after?.(false, true);
        // Another switch may use the same site: keep the access while it's on.
        const others = Object.entries(SHARED).filter(([f, o]) => f !== flag && o === origin).map(([f]) => f);
        const on = others.length ? await chrome.storage.local.get(others) : {};
        if (!others.some((f) => on[f] === true)) chrome.permissions.remove({ origins: [origin] }).catch(() => {});
      });
      status.textContent = "Off.";
    }
  });
  show();
}
// Switches that share one site's access: turning one off keeps the access while another is on. (2026-11-30: Gmail
// scheduling and open tracking both use mail.google.com, and turning tracking off took Gmail scheduling's access away.)
const SHARED = { gmailTrack: "https://mail.google.com/*" };
// lab:start
Object.assign(SHARED, { linkedinAgent: "https://www.linkedin.com/*", linkedinPeople: "https://www.linkedin.com/*", gmailSchedule: "https://mail.google.com/*" });
// lab:end
// extra:end
// lab:start
siteToggle($("liOn"), $("liStatus"), "https://www.linkedin.com/*", "linkedinAgent", "Search LinkedIn");
siteToggle($("liPeopleOn"), $("liPeopleStatus"), "https://www.linkedin.com/*", "linkedinPeople", "Find people on LinkedIn");
siteToggle($("hsOn"), $("hsStatus"), "https://*.joinhandshake.com/*", "handshakeAgent", "Search Handshake");
siteToggle($("anySiteOn"), $("agentStatus"), "<all_urls>", "anySite", "Fill selected");
// Gmail Schedule send (background.js#scheduleInGmail): the same optional mail.google.com access.
siteToggle($("gsOn"), $("gsStatus"), "https://mail.google.com/*", "gmailSchedule", "", (ok) => {
  $("gsStatus").textContent = ok ? "On. Use “Schedule N in Gmail” on Cold outreach → Scheduled." : "Off.";
});
// lab:end
// gmail-track:start
// Gmail open tracking: the worker registers / unregisters sites/gmail.js (extension/tracking.js#ensureGmailScript).
siteToggle($("gmOn"), $("gmStatus"), "https://mail.google.com/*", "gmailTrack", "", (ok, turnedOff) => {
  chrome.runtime.sendMessage({ type: "gmailScript" }).then(
    (r) => {
      if (!r?.ok) $("gmStatus").textContent = `Couldn't turn it ${ok ? "on" : "off"}: ${r?.error ?? "no answer"}`;
      else if (r.result.on) $("gmStatus").textContent = "On. Reload your Gmail tab; emails you send from it now get the tracking image.";
      else if (turnedOff) $("gmStatus").textContent = "Off: new emails aren't tracked anymore. Reload any open Gmail tabs to remove the ✓ marks.";
    },
    (e) => ($("gmStatus").textContent = e.message),
  );
});
// gmail-track:end

// lab:start
/*
 * Check my application portals (background.js#checkPortals): access to Workday's sites, the same access "Application
 * sites" above asks for. Turning it off only stops the checks; the access itself is taken back up there, since filling
 * applications uses it too.
 */
const portalBox = $("pcOn");
if (portalBox) {
  const showPortals = async () => {
    const { portalCheck } = await chrome.storage.local.get("portalCheck");
    portalBox.checked = portalCheck === true && (await chrome.permissions.contains({ origins: PORTAL_ORIGINS }).catch(() => false));
  };
  portalBox.addEventListener("change", () => {
    if (portalBox.checked) {
      // Asked straight from the click (permission requests need the gesture).
      chrome.permissions.request({ origins: PORTAL_ORIGINS }).then(async (ok) => {
        await chrome.storage.local.set({ portalCheck: ok });
        $("pcStatus").textContent = ok ? "On. Reload your Coverage tab, then use “Check portals” on Applications → Status." : "Not allowed.";
        showPortals();
        showSites();
      });
    } else chrome.storage.local.set({ portalCheck: false }).then(() => ($("pcStatus").textContent = "Off. Access to Workday stays while “Application sites” uses it: remove it there."));
  });
  showPortals();
}

/* Benchmark mode + vision helper (test build): prefs.benchmark, prefs.vision { provider, model }. */
const benchBox = $("benchOn");
if (benchBox) {
  chrome.storage.local.get({ prefs: {} }).then(({ prefs }) => {
    benchBox.checked = prefs.benchmark === true;
    $("visionProvider").value = prefs.vision?.provider ?? "";
    $("visionModel").value = prefs.vision?.model ?? "";
  });
  const savePrefs = async (patch) => {
    const { prefs } = await chrome.storage.local.get({ prefs: {} });
    await chrome.storage.local.set({ prefs: { ...prefs, ...patch } });
  };
  const mixBox = $("mixOn");
  chrome.storage.local.get({ prefs: {} }).then(({ prefs }) => (mixBox.checked = prefs.mix === true));
  mixBox.addEventListener("change", () => savePrefs({ mix: mixBox.checked }).then(() => ($("agentStatus").textContent = mixBox.checked ? "Mix models on: tick 2+ models in the agent test bench's comparison list." : "Mix models off.")));
  benchBox.addEventListener("change", () => savePrefs({ benchmark: benchBox.checked }).then(() => ($("agentStatus").textContent = benchBox.checked ? "Benchmark mode on: tick 2+ models in the agent test bench's comparison list." : "Benchmark mode off.")));
  const saveVision = () => {
    const provider = $("visionProvider").value;
    const model = $("visionModel").value.trim();
    savePrefs({ vision: provider && model ? { provider, model } : null }).then(() => ($("agentStatus").textContent = provider && model ? `Vision helper: ${model}.` : "No vision helper."));
  };
  $("visionProvider").addEventListener("change", saveVision);
  $("visionModel").addEventListener("change", saveVision);
}

/* Create accounts for me (test build): autoAccounts, off unless turned on. */
const autoBox = $("autoAccountsOn");
if (autoBox) {
  chrome.storage.local.get("autoAccounts").then(({ autoAccounts }) => (autoBox.checked = autoAccounts === true));
  autoBox.addEventListener("change", async () => {
    await chrome.storage.local.set({ autoAccounts: autoBox.checked });
    $("agentStatus").textContent = autoBox.checked ? "Accounts: on. Turn on and unlock saved logins too, so the passwords are kept." : "Accounts: off.";
  });
}

/* The AI agent finishes applications (test build): prefs.fillAgent, on unless turned off. */
const fillAgentBox = $("fillAgentOn");
if (fillAgentBox) {
  chrome.storage.local.get({ prefs: {}, picked: {}, keys: {} }).then(({ prefs, picked, keys }) => {
    fillAgentBox.checked = prefs.fillAgent !== false;
    if (!picked?.model || !keys?.[picked?.provider]) $("agentStatus").textContent = "No model yet: open the agent test bench (popup) and pick a model with your API key.";
  });
  fillAgentBox.addEventListener("change", async () => {
    const { prefs } = await chrome.storage.local.get({ prefs: {} });
    await chrome.storage.local.set({ prefs: { ...prefs, fillAgent: fillAgentBox.checked } });
    $("agentStatus").textContent = fillAgentBox.checked ? "On." : "Off: Fill selected uses the rules only.";
  });
}

/* Speed (pace.js): fast unless you pick careful. */
const paceSel = $("pace");
chrome.storage.local.get("pace").then(({ pace }) => (paceSel.value = pace === "careful" ? "careful" : "fast"));
paceSel.addEventListener("change", () => chrome.storage.local.set({ pace: paceSel.value }));
// lab:end

/* Applications filled at once in the background (fillWidth, 1-4, default 2). */
const widthSel = $("fillWidth");
chrome.storage.local.get("fillWidth").then(({ fillWidth }) => (widthSel.value = [1, 2, 3, 4].includes(Number(fillWidth)) ? String(fillWidth) : "2"));
widthSel.addEventListener("change", () => chrome.storage.local.set({ fillWidth: Number(widthSel.value) }));

// lab:start
/*
 * Auto mode (test build): autoMode, off unless turned on. Turning it on asks for access to any site (the click is the
 * gesture Chrome needs), and keeps your saved logins unlocked on this device so new accounts' passwords are kept.
 */
const autoModeBox = $("autoModeOn");
if (autoModeBox) {
  const tell = (t) => ($("autoStatus").textContent = t);
  const showAuto = async () => {
    const { autoMode } = await chrome.storage.local.get("autoMode");
    autoModeBox.checked = autoMode === true;
    if (autoMode !== true) return tell("Off.");
    const st = await vaultStatus();
    const any = await chrome.permissions.contains({ origins: ["<all_urls>"] }).catch(() => false);
    tell(
      [
        "On.",
        any ? "" : "Allow any site (turn it off and on again) so careers pages outside the list work.",
        !st.on || !st.hasPin ? "Turn on saved logins above and choose a PIN, so the passwords of accounts it creates are kept." : !st.unlocked ? "Unlock your saved logins above once; they'll stay unlocked on this computer." : "Saved logins stay unlocked on this computer.",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };
  autoModeBox.addEventListener("change", () => {
    if (autoModeBox.checked) {
      // Asked straight from the click (permission requests need the gesture).
      chrome.permissions.request({ origins: ["<all_urls>"] }).then(async (any) => {
        await chrome.storage.local.set({ autoMode: true, ...(any ? { anySite: true } : {}) });
        await keepUnlocked(true);
        showAuto();
      });
    } else {
      chrome.storage.local.set({ autoMode: false }).then(() => keepUnlocked(false)).then(showAuto);
    }
  });
  // Unlocking (or making) the saved logins while Auto mode is on keeps them unlocked here too.
  chrome.storage.onChanged.addListener((c, area) => area === "local" && ("vault" in c || "vaultKeyDevice" in c) && showAuto());
  showAuto();
}
// lab:end

/* What Coverage does with your data: the agreement from the first run (consent.js) */
async function showConsent() {
  const ok = await consentGiven();
  $("consentStatus").textContent = ok ? "You agreed to it. Coverage reads a page only when you use it there." : "You haven't agreed yet, so Coverage reads and fills nothing.";
  $("consentOff").hidden = !ok;
}
$("consentReview").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") }));
$("consentOff").addEventListener("click", () => withdrawConsent().then(showConsent));
showConsent();
