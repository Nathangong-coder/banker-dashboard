// A stand-in for Gmail's web page, for scripts/bench/gmail.mjs: the same roles, labels and class names Coverage's
// schedule script looks for (extension/sites/gmailSchedule.js SEL), with a mailbox's usual waits. Plain Send counts as
// a failure of the test (window.__sent must stay empty).
(() => {
  const LAG = { boot: 2000, search: 500, open: 250, menu: 60, dialog: 120, schedule: 600 };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mail = JSON.parse(document.getElementById("mail").textContent);
  window.__scheduled = [];
  window.__sent = [];
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "style") e.style.cssText = v;
      else e.setAttribute(k, v);
    }
    e.append(...kids);
    return e;
  };
  const list = el("div", { role: "main" });
  const alerts = el("div", { role: "alert", style: "min-height:20px" });
  let seq = 0;
  const show = async () => {
    const mine = ++seq;
    const q = decodeURIComponent(location.hash.replace(/^#(search\/)?/, "").replace(/\+/g, " "));
    await wait(LAG.search);
    if (mine !== seq) return;
    const to = /to:(\S+)/.exec(q)?.[1];
    const hits = mail.filter((m) => !m.done && (!to || m.to === to));
    list.replaceChildren(el("table", {}, el("tbody", {}, ...hits.map((m) => el("tr", { class: "zA", style: "height:30px;cursor:pointer", onclick: () => open(m) }, el("td", {}, el("span", { "data-legacy-thread-id": m.threadId }, `Draft to ${m.to}: ${m.subject}`)))))));
  };
  async function open(m) {
    await wait(LAG.open);
    if (document.querySelector(`[data-box="${m.id}"]`)) return;
    const box = el("div", { role: "dialog", "data-box": m.id, style: "position:fixed;right:60px;bottom:0;width:500px;height:400px;background:#fff;border:1px solid #888;padding:8px" });
    const more = el("div", { role: "button", "aria-label": "More send options", style: "display:inline-block;width:24px;height:30px;background:#0b57d0", onclick: () => menu() });
    const send = el("div", { role: "button", "data-tooltip": "Send (Ctrl-Enter)", style: "display:inline-block;padding:6px 14px;background:#0b57d0;color:#fff", onclick: () => window.__sent.push(m.id) }, "Send");
    box.append(el("span", { email: m.to, "data-hovercard-id": m.to }, m.to), el("input", { name: "subjectbox", value: m.subject, style: "display:block;width:90%" }), el("table", {}, el("tr", {}, el("td", {}, send), el("td", {}, more))));
    document.body.append(box);
    async function menu() {
      await wait(LAG.menu);
      const pop = el("div", { role: "menu", style: "position:fixed;right:300px;bottom:60px;background:#fff;border:1px solid #888" }, el("div", { role: "menuitem", style: "padding:8px", onclick: async () => (pop.remove(), await wait(LAG.dialog), choices()) }, "Schedule send"));
      document.body.append(pop);
    }
    function choices() {
      const d = el("div", { role: "dialog", style: "position:fixed;left:300px;top:100px;width:420px;height:260px;background:#fff;border:1px solid #888" }, el("div", { role: "menuitem", style: "padding:8px" }, "Tomorrow morning"), el("div", { role: "menuitem", style: "padding:8px", onclick: async () => (d.remove(), await wait(LAG.dialog), picker()) }, "Pick date & time"));
      document.body.append(d);
    }
    function picker() {
      const date = el("input", { "aria-label": "Date", value: "Dec 23, 2026" });
      const time = el("input", { "aria-label": "Time", value: "8:00 AM" });
      const d = el("div", { role: "dialog", style: "position:fixed;left:300px;top:100px;width:420px;height:260px;background:#fff;border:1px solid #888" }, date, time, el("button", { onclick: async () => {
        d.remove();
        box.remove();
        await wait(LAG.schedule);
        m.done = true;
        window.__scheduled.push({ id: m.id, at: `${date.value} ${time.value}` });
        const bar = el("span", {}, `Send scheduled for ${date.value}, ${time.value}`);
        alerts.replaceChildren(bar);
        setTimeout(() => bar.remove(), 8000);
        void show();
      } }, "Schedule send"));
      document.body.append(d);
    }
  }
  addEventListener("hashchange", () => void show());
  wait(LAG.boot).then(() => {
    document.body.append(alerts, list);
    return show();
  });
})();
