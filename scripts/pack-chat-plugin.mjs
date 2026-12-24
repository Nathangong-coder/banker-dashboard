/**
 * Upload files for the ChatGPT plugin directory and Claude (plugin/coverage; docs/store-submissions.md):
 *   npm run pack:chat [-- --demo-url https://youtu.be/…]
 * → dist/coverage-chatgpt-<version>.zip (plugin.json, mcp.json, skills, assets) and dist/coverage-claude-<version>.zip.
 * Fails on anything the ChatGPT upload or review rejects (developers.openai.com/plugins/deploy/submission, read
 * 2026-12-24): lengths, missing listing links, icons, five + three review cases, secrets in the package.
 */
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "plugin/coverage");
const problems = [];
const ok = (cond, msg) => cond || problems.push(msg);
const json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));

const m = json("plugin.json");
const mcp = json("mcp.json");
const cm = json(".claude-plugin/plugin.json");
const cmcp = json(".mcp.json");
const ext = m.extensions["com.openai"];
const at = process.argv.indexOf("--demo-url");
if (at > 0) ext.review.demo_recording_url = process.argv[at + 1];

ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.name) && m.name.length <= 64, "name: lowercase letters, numbers and single hyphens, at most 64");
ok(/^\d+\.\d+\.\d+$/.test(m.version), "version must be x.y.z");
ok(m.version === cm.version && m.name === cm.name, "plugin.json and .claude-plugin/plugin.json must have the same name and version");
ok((m.keywords ?? []).length <= 25, "at most 25 keywords");

const i = ext.interface;
const max = { displayName: 30, shortDescription: 30, longDescription: 4000, developerName: 80 };
for (const [k, n] of Object.entries(max)) ok(i[k]?.trim() && i[k].length <= n, `${k}: required, at most ${n} characters (now ${i[k]?.length ?? 0})`);
ok(i.category, "category is required");
for (const k of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) ok(/^https:\/\//.test(i[k] ?? "") && i[k].length <= 1024, `${k}: an https address`);
ok(i.defaultPrompt.length <= 3 && i.defaultPrompt.every((p) => p.length <= 128) && new Set(i.defaultPrompt).size === i.defaultPrompt.length, "defaultPrompt: up to 3 different prompts of 128 characters");
ok(i.capabilities.length <= 20 && i.capabilities.every((c) => c.length <= 120), "capabilities: at most 20 of 120 characters");
for (const k of ["composerIcon", "logo"]) {
  const f = path.join(dir, i[k]);
  if (!fs.existsSync(f)) problems.push(`${k}: ${i[k]} is missing`);
  else {
    const x = await sharp(f).metadata();
    ok(x.width === x.height && x.width >= 48 && x.width <= 4096 && fs.statSync(f).size <= 5 * 1024 * 1024, `${k}: square, 48-4096 px, at most 5 MB`);
  }
}
const cases = ext.review.test_cases;
ok(cases.positive.length === 5 && cases.positive.every((c) => c.description && c.prompt && c.tools_triggered && c.expected_behavior), "five complete positive review cases");
ok(cases.negative.length === 3 && cases.negative.every((c) => c.description && c.prompt), "three negative review cases");
ok(!/test_credentials|reviewer_instructions/.test(JSON.stringify(m)), "reviewer logins go in the dashboard, never in the package");
if (ext.review.demo_recording_url !== undefined) ok(/^https:\/\//.test(ext.review.demo_recording_url ?? ""), "--demo-url needs an https address");

const servers = Object.values(mcp.mcpServers);
ok(servers.length === 1, "exactly one MCP server");
const auth = servers[0].extensions["com.openai"].auth;
for (const u of [servers[0].url, auth.authorizationUrl, auth.tokenUrl, auth.registrationUrl]) ok(/^https:\/\//.test(u ?? ""), `not an https address: ${u}`);
ok(Object.values(cmcp.mcpServers)[0].url === servers[0].url, ".mcp.json and mcp.json must name the same server");

const skills = fs.readdirSync(path.join(dir, "skills"));
for (const s of skills) {
  const text = fs.readFileSync(path.join(dir, "skills", s, "SKILL.md"), "utf8");
  const head = text.match(/^---\nname: ([a-z0-9-]+)\ndescription: (.+)\n---\n/);
  ok(head && head[1] === s && head[1].length <= 64 && head[2].length <= 1024, `skills/${s}: name (same as its folder) and a description of at most 1024 characters`);
}
ok(fs.existsSync(path.join(dir, ext.onboardingSkill)), "onboardingSkill points at a file that isn't there");

if (problems.length) {
  console.error(`Not packed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}

async function write(name, files) {
  const zip = new JSZip();
  for (const [f, data] of files) zip.file(f, data, { date: new Date("2026-01-01T00:00:00Z") });
  const out = path.join(root, "dist", name);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(`${path.relative(root, out)}  ${files.length} files, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
}
const read = (f) => [f, fs.readFileSync(path.join(dir, f))];
const skillFiles = skills.map((s) => read(`skills/${s}/SKILL.md`));
await write(`coverage-chatgpt-${m.version}.zip`, [["plugin.json", JSON.stringify(m, null, 2)], read("mcp.json"), read("assets/icon.png"), read("assets/logo.png"), ...skillFiles]);
await write(`coverage-claude-${m.version}.zip`, [read(".claude-plugin/plugin.json"), read(".mcp.json"), read("README.md"), ...skillFiles]);
if (ext.review.demo_recording_url === undefined) console.log("No demo video yet: ChatGPT's review needs one. Add it with -- --demo-url https://…, or in the dashboard.");
