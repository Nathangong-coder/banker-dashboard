/**
 * The ChatGPT / Claude connector: OAuth rules, every tool on made-up data (the demo's), the directories' rules for tool
 * descriptions, and the packaged skills. No network, no keys.
 *   npm run check:mcp
 */
import fs from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import { CONNECTOR_TOOLS, bookFrom, callTool, dayIn, listTools, wantedDoc, type ToolContext } from "../src/lib/connector";
import { demoState } from "../src/lib/demo";
import { grantedScopes, matchRedirect, mayWrite, okRedirect, sameResource } from "../src/lib/oauthRules";
import { serialize, toDocs, validDocKey, type Docs } from "../src/lib/syncDocs";

let failed = 0;
const ok = (name: string, cond: unknown, more: unknown = "") => {
  if (!cond) failed++;
  if (!cond || process.argv.includes("-v")) console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : `  ${typeof more === "string" ? more : JSON.stringify(more)}`}`);
};

/* ---- OAuth rules ---- */
const claude = "https://claude.ai/api/mcp/auth_callback";
ok("exact redirect", matchRedirect([claude], claude));
ok("other path refused", !matchRedirect([claude], "https://claude.ai/api/mcp/other"));
ok("other host refused", !matchRedirect([claude], "https://claude.ai.evil.com/api/mcp/auth_callback"));
ok("loopback: any port", matchRedirect(["http://localhost/callback"], "http://localhost:51234/callback"));
ok("loopback: same path only", !matchRedirect(["http://localhost/callback"], "http://localhost:51234/other"));
ok("loopback: localhost isn't 127.0.0.1", !matchRedirect(["http://localhost/callback"], "http://127.0.0.1:5/callback"));
ok("https port must match", !matchRedirect(["https://a.com/cb"], "https://a.com:8443/cb"));
ok("no plain http, javascript or logins", !okRedirect("http://a.com/cb") && !okRedirect("javascript:alert(1)") && !okRedirect("https://u:p@a.com/cb") && !okRedirect("https://a.com/cb#x"));
const mcp = "https://cov.example/api/mcp";
ok("resource: same, slash, site, none", sameResource(mcp, mcp) && sameResource(`${mcp}/`, mcp) && sameResource("https://cov.example/", mcp) && sameResource(undefined, mcp));
ok("resource: another server refused", !sameResource("https://other.example/api/mcp", mcp) && !sameResource("https://cov.example/api/other", mcp));
ok("scope: write asked and left on", grantedScopes("coverage:read coverage:write", true) === "coverage:read coverage:write");
ok("scope: write turned off by the user", grantedScopes("coverage:read coverage:write", false) === "coverage:read");
ok("scope: only read asked", grantedScopes("coverage:read", true) === "coverage:read");
ok("scope: none named = both", mayWrite(grantedScopes(undefined, true)));

/* ---- tools on the demo's people ---- */
const state = demoState() as unknown as Record<string, unknown>;
(state.settings as Record<string, unknown>).vault = { ai: [{ id: "k", value: "sk-secret-value" }] };
(state.settings as Record<string, unknown>).server = { id: "acc", token: "server-secret-token" };
const store: Record<string, string> = serialize(toDocs(state));
const sent: string[] = [];
const cancelled: string[] = [];
const context = (scope = "coverage:read coverage:write"): ToolContext => ({
  now: Date.now(),
  tz: "America/Los_Angeles",
  scope,
  book: async () => bookFrom(Object.fromEntries(Object.entries(store).filter(([k]) => wantedDoc(k)).map(([k, v]) => [k, JSON.parse(v)])) as Docs),
  live: async () => ({}),
  write: async (docs) => {
    for (const [k, v] of Object.entries(docs)) {
      ok(`doc key the server accepts: ${k.replace("\0", "|")}`, validDocKey(k));
      store[k] = JSON.stringify(v);
    }
  },
  account: { gmail: null, replyTracking: false, calendar: false },
  google: {
    invite: async (e) => (sent.push(e.email), {}),
    cancel: async (id) => void cancelled.push(id),
    handoff: async () => ({ count: 0, items: [] }),
    checkScheduled: async () => ({ checked: false, why: "no" }),
  },
});
const ajv = new Ajv();
const everything: string[] = [];
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function run(name: string, args: Record<string, unknown> = {}, scope?: string) {
  const tool = CONNECTOR_TOOLS.find((t) => t.name === name)!;
  ok(`${name}: arguments fit its schema`, ajv.validate(tool.input, args), ajv.errors);
  const r = await callTool(context(scope), name, args);
  if ("isError" in r) return { error: r.content[0].text } as R;
  const text = r.content[0].text;
  everything.push(text);
  const out = (r as { structuredContent: R }).structuredContent;
  ok(`${name}: answer fits its output schema`, ajv.validate(tool.output, out), ajv.errors);
  ok(`${name}: answer is small (${text.length})`, text.length < 16_000);
  return out;
}
const fails = async (name: string, args: Record<string, unknown>, re: RegExp) => {
  const e = await callTool(context(), name, args).then(() => null, (x: Error) => x.message);
  ok(`${name} refuses ${JSON.stringify(args).slice(0, 60)}`, e && re.test(e), e ?? "it went through");
};

const today = dayIn("America/Los_Angeles", Date.now());
const o = await run("account_overview");
ok("overview counts people", o.people > 20 && o.today === today, o);
const t = await run("list_todos");
// Maya has to be on the first page (the store reviewers look for them); the sample has more than one page of to-dos.
const all = await run("list_todos", { limit: 60 });
ok("to-dos: a reply owed to Maya, a reminder, overdue marked", t.items.some((x: R) => /Maya/.test(x.what)) && all.items.length === t.total && all.items.some((x: R) => x.type === "reminder") && all.items.every((x: R) => x.overdue === x.due < today), t.items.slice(0, 4));
const t0 = await run("list_todos", { within_days: 0, limit: 3 });
ok("to-dos: today only, capped", t0.items.length === 3 && t0.items.every((x: R) => x.due <= today));
const s = await run("search_people", { query: "goldman" });
ok("search by bank", s.total === 2, s);
ok("search by point", (await run("search_people", { status: "not_contacted" })).people.every((p: R) => p.status === "Not contacted"));
const maya = await run("get_person", { person: "Maya Okafor" });
ok("one person", maya.person.bank === "Goldman Sachs" && maya.nextStep, maya);
await fails("get_person", { person: "Nobody Here" }, /Nobody in Coverage/);
await fails("get_person", { person: "goldman" }, /matches 2 people.*id demo_/);
ok("replies", (await run("recent_replies")).replies.some((r: R) => r.name === "Maya Okafor" && r.answered === false));
const b = await run("bank_coverage", { bank: "Morgan Stanley" });
ok("one bank: people + application", b.banks.length === 1 && b.people.length === 2 && b.banks[0].applications.length === 1, b);
ok("JP Morgan isn't Morgan Stanley", !b.people.some((p: R) => p.name === "Sofia Alvarez"));
ok("every bank", (await run("bank_coverage")).total > 15);
const jobs = await run("list_applications");
ok("applications", jobs.total === 4, jobs);
ok("scheduled", (await run("scheduled_emails")).total === 0);
await run("emails_to_schedule");
await run("confirm_scheduled");

ok("add a person", (await run("add_person", { name: "Dana Whitfield", bank: "Lazard", title: "Analyst", office: "San Francisco", team: "Tech" })).person.office === "SF · Tech");
const dana = await run("search_people", { query: "Dana Whitfield" });
ok("…and find them", dana.total === 1);
await fails("add_person", { name: "Dana Whitfield", bank: "Lazard" }, /already in your contacts/);
await run("add_note", { person: "Dana Whitfield", note: "Met at the fall panel" });
ok("note is kept", /Met at the fall panel/.test((await run("get_person", { person: "Dana Whitfield" })).notes));
await run("log_conversation", { person: "Marcus Chen", kind: "call", notes: "Restructuring group", rating: 8 });
const marcus = await run("get_person", { person: "Marcus Chen" });
ok("conversation logged on the right day", marcus.conversations[0].day === today && /8\/10/.test(marcus.conversations[0].notes) && marcus.person.status === "Call scheduled", marcus);
await fails("log_conversation", { person: "Marcus Chen", day: "2099-01-01" }, /hasn't happened/);
ok("status", (await run("update_person", { person: "Dana Whitfield", status: "sent", email: "dana.whitfield@example.com" })).person.status === "Sent");
await fails("update_person", { person: "Dana Whitfield", email: "nope" }, /doesn't look right/);
const rem = await run("add_reminder", { note: "Check back with Marcus", due: today, person: "Marcus Chen" });
ok("reminder shows up", (await run("list_todos", { limit: 60 })).items.some((x: R) => x.key === rem.key));
await run("complete_todo", { key: rem.key });
ok("…and goes when done", !(await run("list_todos", { limit: 60 })).items.some((x: R) => x.key === rem.key));
const fu = (await run("list_todos", { limit: 60 })).items.find((x: R) => x.type === "follow-up");
await run("complete_todo", { key: fu.key });
ok("a skipped follow-up goes", !(await run("list_todos", { limit: 60 })).items.some((x: R) => x.key === fu.key));
const ev = jobs.applications.find((j: R) => j.firm === "Evercore");
ok("application stage", (await run("update_application", { id: ev.id, stage: "submitted" })).application.stage === "Submitted");
ok("application keeps its other details", (await run("list_applications", { firm: "Evercore" })).applications[0].deadline === ev.deadline);
await fails("send_calendar_invite", { person: "Dana Whitfield", start: "2020-01-01T10:00" }, /already passed/);
ok("nobody invited by a refused call", sent.length === 0);
await run("send_calendar_invite", { person: "Dana Whitfield", start: `${new Date().getFullYear() + 1}-06-01T10:00` });
ok("invite goes to that person only", sent.join() === "dana.whitfield@example.com");
await run("cancel_scheduled_email", { draftId: "d1" });
ok("cancel", cancelled.join() === "d1");

/* ---- what never leaves ---- */
const said = everything.join("\n");
ok("no saved keys or tokens in any answer", !/sk-secret-value|server-secret-token/.test(said));
ok("no email text in any answer", !/heads-down on a deal|Send over a few times|Following up with a few times/.test(said));
const ro = "coverage:read";
ok("read-only: no tools that change things listed", listTools(ro).every((x) => x.annotations.readOnlyHint));
ok("read-only: calling one is refused", /can only read/.test((await run("add_note", { person: "Maya Okafor", note: "x" }, ro)).error ?? ""));

/* ---- the directories' rules ---- */
for (const x of CONNECTOR_TOOLS) {
  ok(`${x.name}: name`, /^[a-z][a-z_]{2,63}$/.test(x.name));
  ok(`${x.name}: title + description`, x.title && x.description.length > 40 && x.description.length < 500, x.description.length);
  ok(`${x.name}: doesn't steer the model to other tools or apps`, !/claude|chatgpt|chrome|connector|always|never press|you must/i.test(x.description), x.description);
  ok(`${x.name}: hints agree`, !(x.readOnly && (x.destructive || x.openWorld)));
}
const only = (f: (x: (typeof CONNECTOR_TOOLS)[number]) => boolean) => CONNECTOR_TOOLS.filter(f).map((x) => x.name).sort().join();
ok("only the invite reaches other people", only((x) => x.openWorld) === "send_calendar_invite");
ok("replacing, cancelling and inviting are marked destructive", only((x) => x.destructive) === "cancel_scheduled_email,complete_todo,send_calendar_invite,update_application,update_person");

/* ---- the packaged skills and review cases name real tools ---- */
const dir = path.resolve(import.meta.dirname, "../plugin/coverage");
const names = new Set(CONNECTOR_TOOLS.map((x) => x.name));
const fields = new Set(CONNECTOR_TOOLS.flatMap((x) => JSON.stringify([x.input, x.output]).match(/"([A-Za-z_]+)":/g) ?? []).map((k) => k.slice(1, -2)));
const values = new Set(["sent", "followed_up", "account_overview"]);
for (const skill of fs.readdirSync(path.join(dir, "skills"))) {
  const text = fs.readFileSync(path.join(dir, "skills", skill, "SKILL.md"), "utf8");
  for (const [, code] of text.matchAll(/`([^`]+)`/g)) {
    const word = code.split(/[.:]/)[0].trim();
    ok(`skill ${skill}: \`${code}\` exists`, names.has(word) || fields.has(word) || values.has(word));
  }
}
const plugin = JSON.parse(fs.readFileSync(path.join(dir, "plugin.json"), "utf8"));
for (const c of plugin.extensions["com.openai"].review.test_cases.positive) for (const n of c.tools_triggered.split(", ")) ok(`review case "${c.description}": ${n}`, names.has(n));

console.log(failed ? `${failed} failed` : `All connector checks passed (${CONNECTOR_TOOLS.length} tools).`);
process.exit(failed ? 1 : 0);
