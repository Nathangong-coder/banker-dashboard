// The first-run page: what Coverage does with your data (consent.js), then how to use it.
import { consentGiven, consentView } from "./consent.js";
import { getDashboard } from "./settings.js";

const view = document.getElementById("view");
const p = (text) => Object.assign(document.createElement("p"), { textContent: text });

async function ready() {
  const card = Object.assign(document.createElement("div"), { className: "card" });
  const open = Object.assign(document.createElement("button"), { textContent: "Open my dashboard" });
  open.addEventListener("click", async () => chrome.tabs.update({ url: await getDashboard() }));
  card.append(
    Object.assign(document.createElement("h2"), { textContent: "Coverage is on" }),
    p("On LinkedIn: open a profile, a people search or a job, then click the Coverage icon."),
    p("On a job application: click the Coverage icon, then Autofill this page. Read every answer and submit it yourself."),
    p("To change your mind: Coverage icon → Settings → Your data."),
    open,
  );
  view.replaceChildren(card);
}

view.replaceChildren(consentView(ready));
if (await consentGiven()) {
  // Read again from Settings: the same text, with nothing left to agree to.
  view.querySelector("button")?.replaceWith(Object.assign(document.createElement("p"), { textContent: "You agreed to this. Take it back in Settings → Your data." }));
}
