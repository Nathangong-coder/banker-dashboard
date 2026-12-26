// Reads the applications on a Workday Candidate Home you're signed in to (owner, 2026-12-26; test build only, stripped
// from the store build like sites/handshake.js). Both functions run inside the portal's page, so they can't use anything
// outside themselves.
//
// READ ONLY. The page also has Withdraw, Delete, Continue and Upload, all behind each row's action menu: that menu is
// never opened. The only things ever pressed are the section's own fold, its Active / Inactive tabs and its page
// buttons (`press` refuses everything else), because Workday shows four applications at a time and keeps rejections under
// Inactive.
//
// What the page looks like (from Workday's public candidate-home script, 2026-12-26; ids are data-automation-id):
//   applicationsSectionHeading  the "My Applications" section · applicationsSkeleton  still loading · noApplications  none
//   [role=tab] ×2               "Active (3)" / "Inactive (5)", one panel each
//   taskListContainer           the table: Job Title | Job Req | My Application Status | Date Submitted | Action
//   applicationTitle, applicationStatus  in each row; on a narrow window both share one cell, with no req or date
//   utilityButtonAccountTasksMenu  the header's account menu, only there when you're signed in
//   pagination                  First · Previous · page numbers · Next · Last, only past four applications
// Signed out, /<site>/userHome sends you to /<site>/login.

/** Which Workday address is a Candidate Home (the dashboard sends these; anything else is refused). */
export const PORTAL_URL = /^https:\/\/[a-z0-9-]{1,63}\.wd\d{1,3}\.(myworkdayjobs|myworkdaysite)\.com\/[A-Za-z0-9_-]{1,80}\/userHome$/;
/** What the "Check my application portals" switch in Options asks access to. */
export const PORTAL_ORIGINS = ["https://*.myworkdayjobs.com/*", "https://*.myworkdaysite.com/*"];

/**
 * → { state: "read", rows, expected, lang } · { state: "signin" } (a sign-in page) · { state: "elsewhere", signedIn }
 * (another page of the site) · { state: "unknown", why } (the page isn't laid out like any we know).
 * A row: { title, req, status, date, href, inactive }: the page's own words, read by the dashboard (src/lib/portalRead.ts).
 */
export async function readWorkdayStatus(maxWait = 20_000) {
  const ID = "data-automation-id";
  const sleep = async (ms) => {
    try {
      await chrome.runtime.sendMessage({ type: "cov-sleep", ms });
    } catch {
      await new Promise((r) => setTimeout(r, ms));
    }
  };
  // Looked for right away and on every change to the page, never a fixed wait (the same helper as sites/apply.js).
  const until = (check, ms) =>
    new Promise((resolve) => {
      const first = check();
      if (first) return resolve(first);
      let over = false;
      const finish = (v) => {
        if (over) return;
        over = true;
        mo.disconnect();
        resolve(v);
      };
      const look = () => {
        if (over) return;
        const v = check();
        if (v) finish(v);
      };
      const mo = new MutationObserver(look);
      mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "aria-selected", "aria-busy", "aria-disabled"] });
      (async () => {
        const end = Date.now() + ms;
        while (!over && Date.now() < end) {
          await sleep(Math.min(150, ms));
          look();
        }
        finish(null);
      })();
    });
  const clean = (s, max = 200) => (s || "").replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  const byId = (id, root = document) => root.querySelector(`[${ID}="${id}"]`);

  const section = () => {
    const el = byId("applicationsSectionHeading") || document.getElementById("myApplicationsTitle");
    if (!el) return null;
    // Workday puts the id on the whole section; if it's only on the heading, the section is around it.
    return el.querySelector("table, [role=table], [role=grid], [role=tablist]") || el.tagName === "SECTION" ? el : el.closest("section") || el.parentElement;
  };
  const loginPage = () => /\/login\/?$/i.test(location.pathname) || !!byId("signInSubmitButton") || !!byId("SignInWithEmailButton") || !!document.querySelector("input[type=password]");
  const loading = (root) => !!byId("applicationsSkeleton", root) || !!byId("skeletonSection", root) || !!root.querySelector('[aria-busy="true"]');

  /** The only way this file presses anything. */
  const press = (el, home) => {
    const pager = el.closest(`[${ID}="pagination"], nav`);
    const ok = home.contains(el) && (el.getAttribute("role") === "tab" || (pager && home.contains(pager)) || (el.getAttribute("role") === "button" && !!el.querySelector("#myApplicationsTitle")));
    const name = `${el.getAttribute(ID) || ""} ${el.getAttribute("aria-label") || ""} ${el.textContent || ""}`;
    if (!ok || el.tagName === "A" || el.closest("tr, [role=row]") || /withdraw|delete|continue|upload|submit|remove|action ?menu/i.test(name)) return false;
    el.click();
    return true;
  };

  // 1. The section, the sign-in page, or some other page.
  const first = await until(() => {
    if (loginPage()) return "signin";
    const s = section();
    return s && !loading(s) ? "home" : null;
  }, /\/userHome\/?$/i.test(location.pathname) ? maxWait : Math.min(maxWait, 4000));
  if (first === "signin") return { state: "signin" };
  let home = section();
  if (!home) {
    if (!/\/userHome\/?$/i.test(location.pathname)) return { state: "elsewhere", signedIn: !!byId("utilityButtonAccountTasksMenu") || !!document.getElementById("accountSettingsButton") };
    return { state: "unknown", why: "The page opened, but it has no My Applications list Coverage recognizes." };
  }
  if (!first) return { state: "unknown", why: "My Applications was still loading after 20 seconds." };

  // On a narrow window the section starts folded.
  const list = () => home.querySelector("table, [role=table], [role=grid], [role=tablist]") || byId("noApplications", home) || byId("applicationTitle", home);
  if (!list()) {
    const fold = document.getElementById("myApplicationsTitle")?.closest("[role=button]");
    if (fold) press(fold, home);
    if (!(await until(list, 3000))) return { state: "unknown", why: "My Applications is there, but its list isn't laid out like any Coverage knows." };
  }

  // 2. The rows of one tab's panel (or of the whole section when there are no tabs).
  const kindOf = (h) => (/status|stage/i.test(h) ? "status" : /\breq|requisition|job id|\bid\b/i.test(h) ? "req" : /date|submitted|applied/i.test(h) ? "date" : /action/i.test(h) ? "action" : /title|job|position|role/i.test(h) ? "title" : "");
  const rowsIn = (panel, inactive) => {
    const heads = [...panel.querySelectorAll("thead th, [role=columnheader]")].map((h) => kindOf(clean(h.textContent)));
    const all = [...panel.querySelectorAll("tr, [role=row]")].filter((r) => !r.closest("thead") && !r.querySelector("[role=columnheader]") && !byId("skeletonSection", r));
    const out = [];
    for (const r of all) {
      const cells = [...r.children].filter((c) => /^(TD|TH)$/.test(c.tagName) || /^(cell|gridcell|rowheader)$/.test(c.getAttribute("role") || ""));
      const cell = (k) => (heads.length ? cells[heads.indexOf(k)] : undefined);
      const t = byId("applicationTitle", r) || cell("title");
      if (!t) continue;
      const link = t.querySelector("a[href]");
      // The title's own words: an agency's "(Submitted by …)" is a line of its own under it.
      const title = clean(link ? link.textContent : byId("applicationTitle", r) && t.firstChild ? t.firstChild.textContent : t.textContent);
      // The label only: under it Workday may add the agency's state or, for a draft, the day it was started.
      const s = byId("applicationStatus", r) || cell("status");
      const status = clean(s ? (s.firstElementChild && s.getAttribute(ID) === "applicationStatus" ? s.firstElementChild.textContent : s.textContent) : "", 120);
      if (!title) continue;
      out.push({ title, req: clean(cell("req")?.textContent, 40), status, date: clean(cell("date")?.textContent, 40), href: link ? new URL(link.getAttribute("href"), location.href).href.slice(0, 600) : "", inactive });
    }
    return out;
  };

  /** How many the page says there are: the pager's "1 - 4 of 9", else the tab's "Active (9)". */
  const saysCount = (panel, tab) => {
    const pager = byId("pagination", panel);
    const nums = clean(pager ? [...pager.querySelectorAll("*")].filter((e) => !e.children.length && !e.closest("button")).map((e) => e.textContent).join(" ") || pager.textContent : "").match(/\d+/g);
    const n = nums && nums.length >= 3 ? Number(nums[nums.length - 1]) : NaN;
    if (n > 0) return n;
    const m = clean(tab?.textContent).match(/\((\d+)\)\s*$/);
    return m ? Number(m[1]) : null;
  };
  /** The pager's Next: by its label in English, else the first button after the page numbers. Null on the last page. */
  const nextButton = (panel) => {
    const pager = byId("pagination", panel) || panel.querySelector('nav[aria-label*="agination"]');
    if (!pager) return null;
    const btns = [...pager.querySelectorAll("button")];
    const lastPage = btns.map((b) => !!b.closest("li")).lastIndexOf(true);
    const next = btns.find((b) => /^next\b/i.test(clean(b.getAttribute("aria-label")))) || (lastPage >= 0 ? btns[lastPage + 1] : null);
    return next && !next.disabled && next.getAttribute("aria-disabled") !== "true" ? next : null;
  };
  const readPanel = async (find, tab, inactive) => {
    const rows = [];
    let expected = null;
    for (let page = 0; page < 25; page++) {
      const panel = find();
      if (!panel) break;
      const got = rowsIn(panel, inactive);
      rows.push(...got);
      expected ??= saysCount(panel, tab);
      const next = nextButton(panel);
      if (!next || !got.length) break;
      const sig = JSON.stringify(got);
      if (!press(next, home)) break;
      // The next page: other rows, all of them loaded.
      const moved = await until(() => {
        const p = find();
        const now = p && !loading(p) ? rowsIn(p, inactive) : [];
        return now.length && JSON.stringify(now) !== sig;
      }, 10_000);
      if (!moved) break;
    }
    return { rows, expected };
  };

  // 3. Active, then Inactive.
  home = section();
  const rows = [];
  let expected = 0;
  let sure = true;
  const tabs = [...home.querySelectorAll("[role=tab]")];
  for (let i = 0; i < Math.max(tabs.length, 1); i++) {
    const tabNow = () => section()?.querySelectorAll("[role=tab]")[i];
    const tab = tabNow();
    if (tab && tab.getAttribute("aria-selected") !== "true") {
      press(tab, home);
      if (!(await until(() => tabNow()?.getAttribute("aria-selected") === "true", 4000))) {
        sure = false;
        continue;
      }
    }
    const find = () => {
      const t = tabNow();
      if (!t) return section();
      const id = t.getAttribute("aria-controls");
      return (id && document.getElementById(id)) || [...section().querySelectorAll("[role=tabpanel]")].find((p) => !p.hidden) || null;
    };
    await until(() => {
      const p = find();
      return p && !loading(p) && (rowsIn(p, false).length || byId("noApplications", p) || saysCount(p, tabNow()) === 0);
    }, 10_000);
    // Workday lists Active first; the English name is used when it's there.
    const inactive = tab ? /inactive|past|closed/i.test(tab.textContent) || (i === 1 && !/active|current|open/i.test(tab.textContent)) : false;
    const got = await readPanel(find, tab, inactive);
    // The same application again (a panel still showing the other tab's rows) is one application.
    const same = (a, b) => (a.req || a.href) && a.title === b.title && a.req === b.req && a.href === b.href && a.status === b.status && a.date === b.date;
    rows.push(...got.rows.filter((r) => !rows.some((x) => same(x, r))));
    if (got.expected === null) {
      if (!got.rows.length && !byId("noApplications", find() || home)) sure = false;
      expected += got.rows.length;
    } else expected += got.expected;
  }
  if (!rows.length && !byId("noApplications", section() || home) && expected !== 0) return { state: "unknown", why: "My Applications is there, but Coverage couldn't read any row of it." };
  if (!rows.length && !sure) return { state: "unknown", why: "My Applications is there, but Coverage couldn't read any row of it." };
  return { state: "read", rows: rows.slice(0, 200), expected: sure ? expected : null, lang: clean(document.documentElement.lang, 12) };
}

/**
 * Waits for the sign-in form (Workday draws it after the page has loaded). Some sites ask how to sign in first (email,
 * Google, Apple…): that opens the email form, so a saved login can be typed there. Never "Create Account".
 * → { form: true } once a password box is there.
 */
export function openEmailSignIn(ms = 8000) {
  const box = () => document.querySelector("input[type=password]");
  let pressed = false;
  return new Promise((resolve) => {
    const finish = (form) => {
      clearTimeout(timer);
      mo.disconnect();
      resolve({ form });
    };
    const look = () => {
      if (box()) return finish(true);
      const email = !pressed && document.querySelector('[data-automation-id="SignInWithEmailButton"]');
      if (!email) return;
      pressed = true;
      email.click();
    };
    const mo = new MutationObserver(look);
    const timer = setTimeout(() => finish(!!box()), ms);
    mo.observe(document.documentElement, { childList: true, subtree: true });
    look();
  });
}
