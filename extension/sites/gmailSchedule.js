// Schedule a Gmail draft with Gmail's own Schedule send (test build; owner, 2026-11-23). Google's API can't create a
// Schedule-send email, so the worker (background.js#scheduleInGmail) opens Gmail in a window of its own, searches
// `in:drafts to:<them>`, and runs this in the page: open the draft's row, check the recipient (and subject when
// given), open More send options → Schedule send → Pick date & time, type the date and time, check Gmail read them,
// press Schedule send, wait for Gmail's "Send scheduled for …". It never presses Send. Clicks and typing go through the
// worker as real input (cov-click / cov-type, which also draws the cursor you see); every click is checked for its
// effect and retried, last by dispatched pointer + mouse events (Gmail's menus answer those too, checked 2026-12-01).
// Self-contained (passed to chrome.scripting.executeScript as `func`): no imports, no outer variables.

export async function scheduleDraftInPage(item, when) {
  // Every Gmail selector / word in one place (checked on live Gmail 2026-12-01).
  const SEL = {
    rows: "tr.zA",
    moreSend: '[role="button"][aria-label="More send options"], [role="button"][data-tooltip="More send options"]',
    send: '[role="button"][data-tooltip^="Send"]',
    subject: 'input[name="subjectbox"]',
    recipients: "[data-hovercard-id], span[email], input[name='to']",
    menuItem: '[role="menuitem"], [role="button"], button, [role="menuitemradio"]',
    dateInput: 'input[aria-label="Date"], input[type="date"]',
    timeInput: 'input[aria-label="Time"], input[type="time"]',
  };
  const sleep = (ms) => chrome.runtime.sendMessage({ type: "cov-sleep", ms }).catch(() => new Promise((r) => setTimeout(r, ms)));
  const visible = (el) => {
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== "hidden";
  };
  // Looks right away, again on every change Gmail makes to the page, and every 100 ms (moves that aren't a page
  // change), so a menu that opens in 60 ms costs 60 ms (it was a look every 300 ms; owner, 2026-12-22).
  const waitFor = (find, ms = 12_000) =>
    new Promise((resolve) => {
      const first = find();
      if (first) return resolve(first);
      let over = false;
      let queued = false;
      const finish = (v) => {
        over = true;
        mo.disconnect();
        resolve(v);
      };
      const look = () => {
        queued = false;
        if (over) return;
        const el = find();
        if (el) finish(el);
      };
      // Gmail makes hundreds of changes in a burst: one look per burst.
      const mo = new MutationObserver(() => {
        if (queued || over) return;
        queued = true;
        queueMicrotask(look);
      });
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "aria-label", "aria-expanded"] });
      (async () => {
        const end = Date.now() + ms;
        while (!over && Date.now() < end) {
          await sleep(100);
          look();
        }
        if (!over) finish(null);
      })();
    });
  const textOf = (el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
  // Never "Send" by itself: only controls whose words say schedule / pick / date.
  const isPlainSend = (el) => /^send(\s*\(.*\))?$/i.test(textOf(el)) || (el.matches(SEL.send) && !/schedule/i.test(textOf(el)));
  /** A person's click in the page's own events: Gmail's menus act on the whole pointer + mouse sequence. */
  const dispatchClick = (el) => {
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    for (const type of ["pointerover", "mouseover", "pointermove", "mousemove", "pointerdown", "mousedown", "pointerup", "mouseup", "click"])
      el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, { ...at, pointerType: "mouse", isPrimary: true }) : new MouseEvent(type, at));
  };
  const realClick = async (el) => {
    el.scrollIntoView({ block: "center" });
    // Measured right before the click (the page can move: Chrome's debugging bar, Gmail re-laying out).
    const r = el.getBoundingClientRect();
    return window.top === window && (await chrome.runtime.sendMessage({ type: "cov-click", x: r.left + r.width / 2, y: r.top + r.height / 2 }).catch(() => false)) === true;
  };
  /**
   * Click `el` until `after()` finds what the click should open: a real click, then a re-measured real click, then
   * dispatched events. Stops as soon as `el` is gone (the click worked and Gmail closed it) or `after()` answers.
   */
  const press = async (el, after, ms = 4_000) => {
    if (isPlainSend(el)) throw new Error("refused to press Send");
    for (const how of ["real", "real", "dispatch"]) {
      const target = visible(el) ? el : null;
      if (!target) break;
      if (how === "dispatch" || !(await realClick(target))) dispatchClick(target);
      const got = await waitFor(after, ms);
      if (got) return got;
    }
    return after();
  };
  const type = async (input, text) => {
    input.focus();
    input.select?.();
    const real = window.top === window && (await chrome.runtime.sendMessage({ type: "cov-type", text }).catch(() => false)) === true;
    if (!real || input.value.trim() !== text) {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  };
  const byWords = (re, root = document) => [...root.querySelectorAll(SEL.menuItem)].filter(visible).find((el) => re.test(textOf(el)) && !isPlainSend(el));
  const fail = (step, error) => ({ ok: false, step, error });

  // 1. The worker opened Gmail's search for drafts to them: open this draft's row (its thread; a new email's thread id
  // is its message id). Several drafts to them and no thread id = don't guess.
  const to = item.to.toLowerCase();
  const rows = () => [...document.querySelectorAll(SEL.rows)].filter(visible);
  const want = item.threadId || item.messageId;
  // One draft only, and not a row left over from the previous email's search (the worker marked those).
  const t0 = Date.now();
  const sole = () => rows().length === 1 && (!rows()[0].hasAttribute("data-coverage-old") || Date.now() - t0 > 3000);
  const row = await waitFor(() => rows().find((r) => r.querySelector(`[data-legacy-thread-id="${want}"]`)) || (!item.threadId && sole() ? rows()[0] : null), 15_000);
  if (!row) return fail("find", rows().length ? "couldn't tell which of your drafts to them it is (open it in Gmail)" : "no draft to them in Gmail (deleted or already sent?)");

  // 2. The draft: a compose window (first email) or the reply box in its thread (follow-up). The send arrow sits in a
  // one-row <table>, so the draft box is the dialog / form / reply box around it; another draft left open can't be
  // picked: only a box addressed to this person counts.
  const scopeOf = (el) => el.closest('[role="dialog"]') || el.closest("form") || el.closest(".M9");
  const chipsOf = (root) => [...root.querySelectorAll(SEL.recipients)].map((el) => (el.getAttribute("email") || el.getAttribute("data-hovercard-id") || el.value || el.textContent || "").toLowerCase());
  const boxFor = () => [...document.querySelectorAll(SEL.moreSend)].filter(visible).map((el) => ({ el, scope: scopeOf(el) })).find((b) => b.scope && chipsOf(b.scope).some((c) => c.includes(to)));
  row.click();
  const box = (await waitFor(boxFor, 8_000)) || (await press(row, boxFor, 8_000));
  if (!box) return fail("open", "the draft didn't open (deleted or already sent?)");
  if (item.subject) {
    const subj = box.scope.querySelector(SEL.subject)?.value ?? "";
    if (subj && !subj.toLowerCase().includes(item.subject.toLowerCase().replace(/^re:\s*/, ""))) return fail("check", "draft changed (different subject)");
  }

  // 3. More send options → Schedule send → Pick date & time.
  const sched = await press(box.el, () => byWords(/^schedule send$/i));
  if (!sched) return fail("menu", "the arrow next to Send didn't open Gmail's menu");
  const pick = await press(sched, () => byWords(/pick date (&|and) time/i));
  if (!pick) return fail("schedule", "Gmail's \"Pick date & time\" wasn't there");
  const dateBox = () => [...document.querySelectorAll(SEL.dateInput)].filter(visible).pop();
  const date = await press(pick, dateBox);
  const time = [...document.querySelectorAll(SEL.timeInput)].filter(visible).pop();
  if (!date || !time) return fail("picker", "the date / time boxes weren't there");

  // 4. Date and time; check Gmail read them as that moment before pressing anything.
  await type(date, when.date);
  await type(time, when.time);
  date.focus();
  // Gmail tidies the boxes when they lose focus: read once both say the same thing twice in a row.
  let read = NaN;
  for (let i = 0, last = ""; i < 12; i++) {
    await sleep(60);
    const now = `${date.value} ${time.value}`.replace(/[\u00a0\u202f]/g, " ");
    read = Date.parse(now);
    if (now === last && Number.isFinite(read) && Math.abs(read - when.ms) <= 60_000) break;
    last = now;
  }
  if (!Number.isFinite(read) || Math.abs(read - when.ms) > 60_000) return fail("time", `Gmail's date / time boxes say "${date.value} ${time.value}", not ${when.date} ${when.time}`);
  const dialog = date.closest('[role="dialog"], [role="alertdialog"]') || document;
  const go = byWords(/^schedule send$/i, dialog);
  if (!go) return fail("confirm", "the dialog's Schedule send button wasn't there");

  // 5. Gmail confirms in its message bar ("Send scheduled for Tue, Dec 8, 9:54 AM  Undo  View message"). Only a bar
  // that appeared after THIS press counts: the previous email's bar can still be on screen (owner, 2026-12-03).
  const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((a) => (a.textContent || "").replace(/\s+/g, " ").trim()).join(" | ");
  const before = alerts();
  const confirmed = () => {
    const now = alerts();
    return (now !== before && /send scheduled/i.test(now)) || null;
  };
  const done = await press(go, confirmed, 8_000);
  // The next email starts once this one's box is gone.
  if (done) await waitFor(() => !visible(box.el), 1_500);
  return done ? { ok: true } : fail("confirm", "no \"Send scheduled\" from Gmail (check the draft)");
}
