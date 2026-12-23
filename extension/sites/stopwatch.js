// The stopwatch (popup → "Time a tool here"; owner, 2026-12-22: "keep track with a benchmark and compare it with its
// leading competitor"). It times WHATEVER fills the page: Coverage, Simplify, Claude in Chrome, or you. Injected into
// the tab you clicked in; it only looks (which fields got a value, or Gmail's "Send scheduled" notes) and never types
// or clicks. What it reports to your dashboard: the tool you picked, the site, two times and two counts. No values.

/**
 * Runs in the page (self-contained: chrome.scripting sends its source).
 * - A form: from the last press that wasn't on a field (the tool's own button), or Start, to the last field that
 *   changed; finished when nothing has changed for 10 s.
 * - Gmail: from Start to the last "Send scheduled" note, one per email; you press Stop.
 */
export function stopwatch() {
  const ID = "coverage-stopwatch";
  document.getElementById(ID)?.remove();
  const gmail = location.hostname === "mail.google.com";
  const host = document.createElement("div");
  host.id = ID;
  const root = host.attachShadow({ mode: "open" });
  const css = document.createElement("style");
  css.textContent = `:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647}
.box{font:13px/1.4 system-ui,sans-serif;color:#181818;background:#fff;border:1px solid #c9c9c9;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,.2);padding:12px;width:260px;box-sizing:border-box}
b{font-size:14px}p{margin:6px 0;color:#5c5c5c}p.big{font-size:20px;font-weight:600;color:#181818;margin:4px 0;font-variant-numeric:tabular-nums}
select,button{font:inherit;height:32px;border-radius:4px;border:1px solid #c9c9c9;background:#fff;color:#181818;padding:0 10px}
select{width:100%;margin:4px 0 8px}button{cursor:pointer}button.main{background:#1f7a5c;border-color:#1f7a5c;color:#fff}.row{display:flex;gap:8px}
button:focus-visible,select:focus-visible{outline:2px solid #1f7a5c;outline-offset:2px}`;
  const box = document.createElement("div");
  box.className = "box";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Coverage stopwatch");
  root.append(css, box);
  document.documentElement.append(host);
  const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);

  // Every field you can see, by a name that survives the page redrawing it; its value never leaves this function.
  const FIELDS = 'input:not([type=hidden]):not([type=password]):not([type=submit]):not([type=button]):not([type=search]), select, textarea, [contenteditable="true"], button[aria-haspopup="listbox"]';
  const read = () => {
    const out = new Map();
    const seen = new Map();
    for (const f of document.querySelectorAll(FIELDS)) {
      // An upload's real input is usually hidden behind a styled button: count it anyway.
      if (f.type !== "file" && !f.getClientRects().length) continue;
      // Radio buttons with one name are one question. A react-select keeps its choice beside the input, not in it.
      const radio = f.type === "radio" && f.name;
      const base = radio ? `radio:${f.name}` : `${f.tagName}:${f.id || f.name || f.getAttribute("aria-label") || ""}`;
      const n = radio ? 0 : (seen.get(base) ?? 0);
      seen.set(base, n + 1);
      const key = `${base}:${n}`;
      const picked = f.getAttribute("role") === "combobox" ? f.closest('[class*="control"]')?.querySelector('[class*="singleValue"], [class*="single-value"], [class*="multiValue"], [class*="multi-value"]')?.textContent : "";
      const v =
        f.type === "checkbox" ? (f.checked ? "on" : "")
        : f.type === "radio" ? (f.checked ? f.value || "on" : out.get(key) || "")
        : f.type === "file" ? (f.files?.length ? "file" : "")
        : f.tagName === "BUTTON" || f.isContentEditable ? (f.textContent ?? "").trim()
        : picked || f.value || "";
      out.set(key, v);
    }
    return out;
  };

  let timer = 0;
  const stop = () => {
    clearInterval(timer);
    removeEventListener("pointerdown", press, true);
  };
  let pressed = 0;
  let filled = 0;
  const press = (e) => {
    const t = e.composedPath()[0];
    if (e.composedPath().includes(host) || filled || t?.closest?.(`${FIELDS}, label, [role=option], [role=listbox]`)) return;
    pressed = performance.now();
  };
  const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

  const finish = (tool, r) => {
    stop();
    const save = el("button", "Save to Coverage", { className: "main" });
    const close = el("button", "Close");
    const note = el("p", "");
    const what = gmail ? `${r.done} email${r.done === 1 ? "" : "s"} scheduled · ${secs(r.ms / Math.max(1, r.done))} each` : `${r.done} of ${r.total} fields filled · first after ${secs(r.firstMs)}`;
    const row = el("div", "", { className: "row" });
    row.append(save, close);
    box.replaceChildren(el("b", tool), el("p", r.done ? secs(r.ms) : "Nothing was filled", { className: "big" }), el("p", r.done ? what : "Start again, then press the tool's button."), row, note);
    save.hidden = !r.done;
    close.onclick = () => host.remove();
    save.onclick = async () => {
      save.disabled = true;
      const a = await chrome.runtime.sendMessage({ type: "timing", tool, kind: gmail ? "email" : "form", ...r }).catch((e) => ({ ok: false, error: e.message }));
      note.textContent = a?.ok ? "Saved: Applications → Speed & benchmark." : `Not saved: ${a?.error ?? "open your Coverage dashboard, then try again."}`;
      if (!a?.ok) save.disabled = false;
    };
  };

  const begin = (tool) => {
    const t0 = performance.now();
    pressed = 0;
    filled = 0;
    let first = 0;
    let last = 0;
    const start = read();
    let prev = start;
    const touched = new Set();
    const big = el("p", "0.0 s", { className: "big" });
    const info = el("p", gmail ? "Counting Gmail's \"Send scheduled\" notes. Press Stop when it's done." : `Now press ${tool}'s own button. It stops by itself.`);
    const end = el("button", "Stop");
    box.replaceChildren(el("b", tool), big, info, end);
    addEventListener("pointerdown", press, true);
    let noted = "";
    const result = () => {
      const from = pressed || t0;
      const now = read();
      const total = gmail ? filled : [...now.keys()].length;
      const done = gmail ? filled : [...touched].filter((k) => now.get(k)).length;
      return { ms: Math.max(0, Math.round(last - from)), firstMs: Math.max(0, Math.round(first - from)), done, total };
    };
    end.onclick = () => finish(tool, result());
    timer = setInterval(() => {
      const now = performance.now();
      big.textContent = secs((last || now) - (pressed || t0));
      if (gmail) {
        const n = [...document.querySelectorAll('[role="alert"], [aria-live]')].map((a) => a.textContent ?? "").find((t) => /send scheduled/i.test(t)) ?? "";
        if (n && n !== noted) {
          filled++;
          first ||= now;
          last = now;
          info.textContent = `${filled} scheduled so far. Press Stop when it's done.`;
        }
        noted = n;
        return;
      }
      const next = read();
      for (const [k, v] of next) {
        if (v === (prev.get(k) ?? start.get(k) ?? "") || (!prev.has(k) && !v)) continue;
        touched.add(k);
        filled = touched.size;
        first ||= now;
        last = now;
      }
      prev = next;
      if (last && now - last > 10_000) finish(tool, result());
    }, 100);
  };

  const pick = el("select", "");
  pick.setAttribute("aria-label", "Which tool");
  for (const t of ["Coverage", ...(gmail ? [] : ["Simplify"]), "Claude in Chrome", "By hand", "Another tool"]) pick.append(el("option", t));
  const go = el("button", "Start", { className: "main" });
  const no = el("button", "Close");
  go.onclick = () => begin(pick.value);
  no.onclick = () => host.remove();
  const row = el("div", "", { className: "row" });
  row.append(go, no);
  box.replaceChildren(el("b", "Time a tool on this page"), el("p", gmail ? "From Start to Gmail's last \"Send scheduled\"." : "Use a form nobody has filled yet, and the same form for each tool."), pick, row);
}
