// How fast Coverage works on a page (Options → Speed). "fast" (the default) waits only for the page itself; "careful"
// lets you follow it: the cursor travels to every click before it's pressed, and AI calls keep 3.5 s between them (for
// AI plans with a low rate limit).
let cached = null;
// Undefined outside the extension: the checks (check:agent, check:apply) import the agent with no browser.
const ext = globalThis.chrome;
export async function careful() {
  if (cached === null) cached = (await ext?.storage?.local.get("pace").catch(() => ({})))?.pace === "careful";
  return cached;
}
ext?.storage?.onChanged?.addListener((c, area) => {
  if (area === "local" && c.pace) cached = c.pace.newValue === "careful";
});
