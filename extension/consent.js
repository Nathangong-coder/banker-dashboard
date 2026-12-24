// What Coverage does with your data, said before it does any of it (Chrome Web Store: prominent disclosure + consent).
// Shown on install (welcome.html) and in the popup until you agree. Nothing is read, filled or synced before that:
// background.js#fromDashboard / autofill and the popup all check consentGiven(). Raise DISCLOSURE whenever what the
// extension collects, where it sends it or what it's used for changes: everyone is asked again. Keep this text, the
// privacy page (/extension/privacy) and the store listing's data answers (README.md) saying the same thing.

export const DISCLOSURE = 1;
const PRIVACY = "https://banker-dashboard-three.vercel.app/extension/privacy";

export async function consentGiven() {
  const { consent } = await chrome.storage.local.get("consent");
  return consent?.v === DISCLOSURE;
}
export const withdrawConsent = () => chrome.storage.local.remove("consent");

/** Each line: what it reads, when, and where it goes. */
const LINES = [
  ["LinkedIn, when you click", "The profile, search or job page you're on (names, titles, companies, the text you can see) goes to your Coverage dashboard, to save it to your tracker."],
  ["Job applications, when you click Autofill or Fill selected", "The form's questions and the page's job text go to your dashboard. Your saved details, resume and answers come back and are typed in. You submit."],
  ["Open questions", "If you added an AI key to Coverage, the question, the job text, and your background and resume text (without your email, phone or street address) are sent to that AI provider to draft an answer. Demographic, ID and salary questions never are."],
  ["Saved logins, only if you turn them on", "Encrypted with your PIN in this browser. The encrypted copy is kept in your Coverage account so your other browsers have it."],
  // gmail-track:start
  ["Gmail open tracking, only if you turn it on", "Adds a tracking image to emails you send from Gmail, and sends their recipients, subject and time to your dashboard. The email's own text isn't sent."],
  // gmail-track:end
];

/** The disclosure as a card with one Agree button. `done` runs after you agree. */
export function consentView(done) {
  const make = (tag, props = {}, ...children) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...children);
    return n;
  };
  const agree = make("button", { textContent: "I agree, turn Coverage on" });
  agree.addEventListener("click", async () => {
    agree.disabled = true;
    await chrome.storage.local.set({ consent: { v: DISCLOSURE, at: new Date().toISOString() } });
    await chrome.action.setBadgeText({ text: "" }).catch(() => {});
    done();
  });
  const no = make("p", { className: "muted", textContent: "Not agreeing? Close this. Coverage stays off and reads nothing." });
  no.style.marginTop = "8px";
  return make(
    "div",
    { className: "card" },
    make("h2", { textContent: "What Coverage reads, and where it goes" }),
    make("p", { className: "muted", textContent: "Coverage saves LinkedIn pages to your recruiting tracker and fills job applications from it. For that, it handles:" }),
    make("dl", { className: "disclosure" }, ...LINES.flatMap(([a, b]) => [make("dt", { textContent: a }), make("dd", { textContent: b })])),
    make(
      "p",
      { className: "muted" },
      "Your dashboard keeps this in your Coverage account, encrypted. It's never sold, never used for ads, and only used for the features above. ",
      make("a", { className: "link", href: PRIVACY, target: "_blank", rel: "noreferrer", textContent: "Privacy policy" }),
    ),
    agree,
    no,
  );
}

/** On install, or after an update that changed the disclosure: open the page once, and mark the icon until you agree. */
export function watchConsent() {
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== "install" && reason !== "update") return;
    if (await consentGiven()) return;
    await chrome.action.setBadgeText({ text: "!" }).catch(() => {});
    const { disclosureShown } = await chrome.storage.local.get("disclosureShown");
    if (disclosureShown === DISCLOSURE) return;
    await chrome.storage.local.set({ disclosureShown: DISCLOSURE });
    await chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  });
}
