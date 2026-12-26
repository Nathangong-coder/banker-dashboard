/**
 * Build the Coverage browser extension for the Chrome Web Store / Edge Add-ons:
 *   npm run pack:extension
 * 1. Renders extension/icons/{16,32,48,128}.png from the app icon (src/app/icon.svg).
 * 2. Checks the manifest, then zips extension/ into dist/coverage-extension-<version>.zip (the file you upload).
 * The same zip works for both stores. Bump "version" in extension/manifest.json before every upload.
 *
 * Three builds, cut from the same folder by the markers in its files (`lab:start` … `lab:end`, `gmail-track:start` …):
 *   npm run pack:extension                 → the store build (upload this one): save LinkedIn pages, fill applications.
 *   npm run pack:extension -- --with-gmail → the store build + Gmail open tracking (a second purpose and a restricted
 *                                            kind of data for the reviewers: see extension/README.md before uploading).
 *   npm run pack:extension -- --with-agent → everything, for loading unpacked / testing only. Never upload it.
 * The store builds contain no test-only code at all (LinkedIn / Handshake readers, account creation, Auto mode, the AI
 * agent, chrome.debugger, Gmail scheduling, AI keys): reviewers read the code, and hidden features or unused access
 * are what gets extensions rejected. FORBIDDEN below fails the build if any of it comes back.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import JSZip from "jszip";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "extension");
const svg = fs.readFileSync(path.join(root, "src/app/icon.svg"));

fs.mkdirSync(path.join(src, "icons"), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(path.join(src, "icons", `${size}.png`));
}

const withAgent = process.argv.includes("--with-agent");
const withGmail = withAgent || process.argv.includes("--with-gmail");
const LINKEDIN = "https://www.linkedin.com/*";
const HANDSHAKE = "https://*.joinhandshake.com/*";
// Gmail open tracking (sites/gmail.js, registered at run time by tracking.js): only in --with-gmail and the test build.
const GMAIL = "https://mail.google.com/*";
const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
// The application sites autofill may be allowed on, one at a time (extension/sites/apply.js is the source).
const APPLICATION_SITES = [...fs.readFileSync(path.join(src, "sites/apply.js"), "utf8").match(/export const APPLICATION_SITES = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => `https://*.${m[1]}/*`);
if (!withAgent) {
  // The test build's real clicks (chrome.debugger) stay out of the store build too.
  manifest.permissions = manifest.permissions.filter((p) => p !== "sidePanel" && p !== "debugger");
  delete manifest.side_panel;
  // The agent's all-sites access stays out; the per-site application permissions stay in.
  // So does LinkedIn: the opt-in LinkedIn job search is for the test build only (owner, 2026-10-24).
  // Handshake too (owner, 2026-10-26: same opt-in reader, same test-build-only rule).
  manifest.optional_host_permissions = (manifest.optional_host_permissions ?? []).filter((p) => p !== "<all_urls>" && p !== LINKEDIN && p !== HANDSHAKE && (withGmail || p !== GMAIL));
  // Local development addresses only matter for an unpacked copy.
  for (const cs of manifest.content_scripts ?? []) cs.matches = cs.matches.filter((m) => !/^http:\/\/(localhost|127\.0\.0\.1)\//.test(m));
}
const problems = [];
if (manifest.manifest_version !== 3) problems.push("manifest_version must be 3");
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) problems.push(`version "${manifest.version}" must be 1-4 dot-separated numbers`);
if ((manifest.description ?? "").length > 132) problems.push("description must be 132 characters or fewer (store limit)");
if (manifest.host_permissions?.length) problems.push("host_permissions widen the store review; activeTab is enough so far");
// The only content script is the dashboard bridge (content/dashboard.js): it must never run on any other site.
const DASHBOARD_MATCHES = new Set(withAgent ? ["https://banker-dashboard-three.vercel.app/*", "http://localhost/*", "http://127.0.0.1/*"] : ["https://banker-dashboard-three.vercel.app/*"]);
for (const cs of manifest.content_scripts ?? []) {
  for (const m of cs.matches ?? []) if (!DASHBOARD_MATCHES.has(m)) problems.push(`content script matches ${m}: only the dashboard's own addresses are allowed`);
  if (cs.js?.some((f) => f !== "content/dashboard.js")) problems.push("only content/dashboard.js may run as a content script");
}
if (!withAgent && (manifest.permissions.includes("sidePanel") || manifest.permissions.includes("debugger"))) problems.push("the store build must not ask for the agent's permissions");
for (const p of manifest.optional_host_permissions ?? [])
  if (!APPLICATION_SITES.includes(p) && !(withGmail && p === GMAIL) && !(withAgent && (p === "<all_urls>" || p === LINKEDIN || p === HANDSHAKE))) problems.push(`optional host permission ${p} isn't one of APPLICATION_SITES (extension/sites/apply.js)`);
for (const p of APPLICATION_SITES) if (!manifest.optional_host_permissions?.includes(p)) problems.push(`APPLICATION_SITES has ${p} but the manifest doesn't ask for it`);
// sites/gmail.js is a classic content script (no imports): its copy of the pixel regex must match pixel.js's.
const pixelRe = fs.readFileSync(path.join(src, "pixel.js"), "utf8").match(/export const PIXEL_PATH_RE = (\/.*\/);/)?.[1];
if (!pixelRe || !fs.readFileSync(path.join(src, "sites/gmail.js"), "utf8").includes(`const PIXEL_PATH_RE = ${pixelRe};`)) problems.push("sites/gmail.js's PIXEL_PATH_RE must be the same as pixel.js's");
if (problems.length) {
  console.error("Manifest problems:\n- " + problems.join("\n- "));
  process.exit(1);
}

const stack = [];
/** Cuts the marked parts a build leaves out. Every start must have its end, and markers never nest. */
function cut(text, rel) {
  const drop = new Set(withAgent ? [] : ["lab", ...(withGmail ? [] : ["gmail-track", "extra"])]);
  const out = [];
  let inside = null;
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(?:\/\/|<!--) (lab|gmail-track|extra):(start|end)\b/);
    if (!m) {
      if (!inside || !drop.has(inside)) out.push(line);
      continue;
    }
    if (m[2] === "start") {
      // A lab part may sit inside an "extra" / "gmail-track" one; nothing else nests.
      if (inside && !(m[1] === "lab" && inside !== "lab")) throw new Error(`${rel}: ${m[1]}:start inside ${inside}`);
      stack.push(inside);
      inside = drop.has(inside) ? inside : m[1];
    } else {
      if (!stack.length) throw new Error(`${rel}: ${m[1]}:end without a start`);
      inside = stack.pop();
    }
  }
  if (stack.length) throw new Error(`${rel}: a marked part is never closed`);
  return out.join("\n");
}

/** Whole files only the test build (or Gmail tracking) uses. */
const LAB_FILES = new Set(["agent", "pace.js", "sites/gmailSchedule.js", "sites/handshake.js", "sites/stopwatch.js", "sites/workdayStatus.js"]);
const GMAIL_FILES = new Set(["tracking.js", "pixel.js", "sites/gmail.js"]);
const zip = new JSZip();
const add = (dir) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = path.relative(src, full).split(path.sep).join("/");
    if (name.startsWith(".") || name === "README.md" || (!withAgent && LAB_FILES.has(rel)) || (!withGmail && GMAIL_FILES.has(rel))) continue;
    if (fs.statSync(full).isDirectory()) add(full);
    else if (rel === "manifest.json") zip.file(rel, JSON.stringify(manifest, null, 2) + "\n");
    else if (/\.(js|html)$/.test(rel)) zip.file(rel, cut(fs.readFileSync(full, "utf8"), rel));
    else zip.file(rel, fs.readFileSync(full));
  }
};
add(src);

/** Checks on what is actually in the file you'd upload. */
const files = Object.fromEntries(await Promise.all(Object.keys(zip.files).filter((f) => /\.(js|html|json)$/.test(f)).map(async (f) => [f, await zip.file(f).async("string")])));
const bad = [];
const FORBIDDEN = [
  ["test-only code", /\b(chrome\.debugger|chrome\.sidePanel|linkedinAgent|linkedinPeople|handshakeAgent|joinhandshake|gmailSchedule|autoMode|autoAccounts|newPassword|makeAccount|createAccount|accountInfo|verifyLink|runFill|runTask|agentBrief|agentTask|aiKeys|vaultKeyDevice|readLinkedInJobs|readLinkedInPeople|readLinkedInProfile|findPeople|stopwatch|portalCheck|checkPortals|readPortal|readWorkdayStatus|workdayStatus|portalRows|openEmailSignIn)\b|application portals/],
  ["a leftover mention of the test build", /test build|test bench|store build/i],
  ["remote or built-up code", /\beval\(|new Function\(|<script[^>]+src="https?:/],
  ...(withGmail ? [] : [["Gmail tracking", /mail\.google\.com|pixelMint|gmailTrack/]]),
];
if (!withAgent)
  for (const [f, text] of Object.entries(files))
    for (const [what, re] of FORBIDDEN) {
      const m = text.match(re);
      if (m) bad.push(`${f} has ${what}: "${m[0]}" (line ${text.slice(0, m.index).split("\n").length})`);
    }
for (const [f, text] of Object.entries(files)) {
  // Every import and page file must be in the zip, and nothing may be used that a cut took away (TypeScript's
  // "cannot find name" on the packed files).
  for (const m of text.matchAll(/(?:from |import\()"(\.[^"]+)"/g)) if (!files[path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]))]) bad.push(`${f} imports ${m[1]}, which isn't in this build`);
  if (f.endsWith(".html")) for (const m of text.matchAll(/(?:src|href)="([^"#:]+\.(?:js|css|png))"/g)) if (!zip.file(path.posix.join(path.posix.dirname(f), m[1]).replace(/^\.\//, ""))) bad.push(`${f} uses ${m[1]}, which isn't in this build`);
}
const js = Object.keys(files).filter((f) => f.endsWith(".js"));
const program = ts.createProgram(
  js.map((f) => `/ext/${f}`),
  { allowJs: true, checkJs: true, noEmit: true, target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"], types: [], noUnusedLocals: true },
  (() => {
    const host = ts.createCompilerHost({});
    const read = (f) => (f.startsWith("/ext/") ? files[f.slice(5)] : undefined);
    const { fileExists, readFile, getSourceFile } = host;
    return {
      ...host,
      fileExists: (f) => read(f) !== undefined || fileExists(f),
      readFile: (f) => read(f) ?? readFile(f),
      getSourceFile: (f, v) => (read(f) !== undefined ? ts.createSourceFile(f, read(f), v, true) : getSourceFile(f, v)),
    };
  })(),
);
// 2304 / 2552 = a name that doesn't exist, 2305 / 2614 / 2459 = an import that doesn't, 1xxx = syntax. 6133 / 6192 = unused.
const NAMES = new Set([2304, 2552, 2305, 2614, 2459]);
for (const d of ts.getPreEmitDiagnostics(program)) {
  const text = ts.flattenDiagnosticMessageText(d.messageText, " ");
  if (!d.file?.fileName.startsWith("/ext/") || /'chrome'/.test(text)) continue;
  const unused = !withAgent && (d.code === 6133 || d.code === 6192);
  if (!NAMES.has(d.code) && !(d.code >= 1000 && d.code < 2000) && !unused) continue;
  bad.push(`${d.file.fileName.slice(5)}:${d.file.getLineAndCharacterOfPosition(d.start).line + 1} ${text}`);
}
if (withGmail && (!files["options.html"].includes('id="gmOn"') || !files["sites/gmail.js"] || !manifest.optional_host_permissions.includes(GMAIL))) bad.push("Gmail open tracking is missing (options switch, sites/gmail.js or the optional mail.google.com permission)");
for (const f of ["popup.js", "background.js"]) if (!files[f].includes("consentGiven()")) bad.push(`${f} doesn't check that you agreed to the data disclosure (consent.js)`);
if (bad.length) {
  console.error("This build isn't ready to upload:\n- " + bad.join("\n- "));
  process.exit(1);
}

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
const out = path.join(root, "dist", `coverage-extension-${manifest.version}${withAgent ? "-agent" : withGmail ? "-gmail" : ""}.zip`);
fs.writeFileSync(out, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
console.log(`Packed ${Object.keys(zip.files).length} files → ${path.relative(root, out)}${withAgent ? " (test build: never upload this one)" : withGmail ? " (store build + Gmail open tracking)" : " (store build: upload this one)"}`);
console.log(`Permissions: ${manifest.permissions.join(", ")} + optional ${manifest.optional_host_permissions.join(", ")}`);
