/**
 * Beginning-to-end checks for the outreach flow (owner, 2026-12-03: "test a feature from beginning to end"): finding
 * people on LinkedIn (search plan, rewording, office at the end), a bank's offices, drafting → scheduling → you
 * deleting a draft, scheduling runs that must never leave an email silently "waiting", and whether open tracking is
 * really on. Each case here is a real failure from 2026-12-03.
 *   npm run check:flow
 */
import { readFileSync } from "node:fs";
import { afterDraftDeleted, restoreDeletedDraft } from "../src/lib/deletedDraft";
import { afterScheduleRun, handoffItems } from "../src/lib/handoff";
import { outreachBoard } from "../src/lib/outreachBoard";
import { bankSearchPlan, currentJobLocation, defaultSearchHooks, keywordPrompt, officeForLocation, rewordSearches, searchName } from "../src/lib/peopleSearch";
import { officesFor } from "../src/lib/bankWork";
import { DESK_PRESETS, deskStatus } from "../src/lib/desks";
import { officeKey, setOfficeOverrides } from "../src/lib/offices";
import { trackingHealth } from "../src/lib/trackingView";
import { DEFAULT_OUTREACH_RULES } from "../src/lib/outreach";
import type { Contact } from "../src/lib/types";
import type { TrackedMessage } from "../src/lib/opens";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const person = (id: string, patch: Partial<Contact> = {}): Contact => ({
  id, name: `Person ${id}`, firstName: "P", lastName: id, bank: "Piper Sandler", region: "SF", location: "SF", position: "Analyst",
  email: `${id.replace(/\W/g, "")}@psc.com`, emailSource: "sheet", linkedin: "", comment: "", status: "new", source: "sheet", followUps: 0, history: [], ...patch,
});

/* ---------- 1. Finding people on LinkedIn ---------- */
console.log("\n# Finding people on LinkedIn");
check("searchName: Moelis & Company → Moelis", searchName("Moelis & Company") === "Moelis", searchName("Moelis & Company"));
check("searchName: Wells Fargo Securities → Wells Fargo", searchName("Wells Fargo Securities") === "Wells Fargo", searchName("Wells Fargo Securities"));
check("searchName: Stifel / KBW → Stifel", searchName("Stifel / KBW") === "Stifel", searchName("Stifel / KBW"));
const hooks = defaultSearchHooks(DEFAULT_OUTREACH_RULES);
const plan = bankSearchPlan("Moelis & Company", [{ office: "SF", team: "Tech" }, { office: "NY", team: "Generalist" }], hooks, ["analyst", "associate"]);
check("the first search is how you'd type it: tech investment banking Moelis", plan[0]?.keywords === "tech investment banking Moelis", plan.map((p) => p.keywords));
check("a Generalist office searches plain investment banking Moelis", plan.some((p) => p.keywords === "investment banking Moelis"), plan.map((p) => p.keywords));
check("no Company or School filter in any search", plan.every((p) => !/[?&](company|school)=/.test(p.url)), plan.map((p) => p.url));
check("no quoted phrases", plan.every((p) => !p.keywords.includes('"')), plan.map((p) => p.keywords));
const firstCity = plan.findIndex((p) => p.hookId.startsWith("city:"));
check("location is only a keyword, after the team / level / hook searches", firstCity > 0 && plan.slice(firstCity).every((p) => p.hookId.startsWith("city:")), plan.map((p) => p.hookId));
check("each search reads more than one page", plan.every((p) => p.pages >= 2), plan.map((p) => p.pages));
check("the extension only opens people-search URLs starting with ?keywords=", plan.every((p) => /^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=/.test(p.url)));
const reworded = rewordSearches("Moelis & Company", [{ office: "SF", team: "Tech" }], ["Moelis M&A analyst", "Moelis IBD"]);
check("fixed rewordings skip what was tried", reworded.length > 0 && reworded.every((r) => !["moelis m&a analyst", "moelis ibd"].includes(r.keywords.toLowerCase())), reworded.map((r) => r.keywords));
const prompt = keywordPrompt({ bank: "Moelis & Company", offices: [{ office: "SF", team: "Tech" }], levels: ["analyst"], hooks: ["UCLA"], tried: [{ keywords: "tech investment banking Moelis", page: 1, cards: 10, atBank: 0 }] });
check("the AI is told the problem, the keywords tried and how they did", /Moelis & Company/.test(prompt) && /tech investment banking Moelis/.test(prompt) && /0 of them work at/.test(prompt) && /What would you type instead/.test(prompt));
const offices = [{ office: "SF" }, { office: "NY" }];
check("office from location: Bay Area → SF", officeForLocation("San Francisco Bay Area", offices).office === "SF", officeForLocation("San Francisco Bay Area", offices));
check("office from location: Los Angeles = an office you're not after", (() => { const o = officeForLocation("Los Angeles, California, United States", offices); return !o.office && o.region === "LA"; })(), officeForLocation("Los Angeles, California, United States", offices));
check("office from location: a college town / blank = can't tell (decided on the profile)", !officeForLocation("Ann Arbor, Michigan", offices).office && !officeForLocation("", offices).office);
const profile = "Experience\nAnalyst\nMoelis & Company · Full-time\nJul 2025 - Present · 1 yr 5 mos\nSan Francisco, California, United States · On-site\nEducation\nUCLA";
check("their profile's current job location wins", currentJobLocation(profile) === "San Francisco, California, United States", currentJobLocation(profile));

/* ---------- 2. A bank's offices ---------- */
console.log("\n# A bank's offices");
setOfficeOverrides({ [officeKey("Moelis & Company", "SF")]: { hires: true, teams: "Generalist" } });
const desks = [{ location: "SF", team: "Tech" }, { location: "NY", team: "Generalist" }].map((t) => ({ target: t, state: deskStatus({ id: "x", location: t.location, team: t.team, scope: "all", tiers: [], banks: [], enabled: true }, [], "Moelis & Company").state }));
const mo = officesFor("Moelis & Company", desks, DESK_PRESETS);
check("Moelis SF stays (as Generalist) under an SF · Tech plan", mo.some((o) => o.office === "SF" && o.team === "Generalist") && mo.some((o) => o.office === "NY"), mo);
setOfficeOverrides({ [officeKey("Moelis & Company", "SF")]: { hires: false } });
const mo2 = officesFor("Moelis & Company", desks, DESK_PRESETS);
check("an office that doesn't hire stays out", !mo2.some((o) => o.office === "SF"), mo2);
setOfficeOverrides(undefined);

/* ---------- 3. Draft → schedule → you delete the draft ---------- */
console.log("\n# Drafting, scheduling, and a draft you delete");
const at = new Date(Date.now() + 3 * 86_400_000).toISOString();
const enrique = person("s:PIPER:19", {
  status: "drafted",
  draft: { subject: "UCLA Student Seeking to Connect", body: "Hi Enrique…", gmailDraftId: "r123", createdAt: "2026-09-29T04:25:00Z" },
  gmailSchedule: { draftId: "r123", messageId: "19a0b1c2d3e4f5a6", subject: "UCLA Student Seeking to Connect", step: 0, at, state: "waiting", updatedAt: at },
});
check("listed to schedule before the deletion", handoffItems([enrique]).length === 1);
const gone = afterDraftDeleted(enrique)!;
const after = { ...enrique, ...gone };
check("deleted in Gmail → off your drafts, back to new", !after.draft && after.status === "new", { draft: after.draft, status: after.status });
check("deleted in Gmail → off the to-schedule list", !after.gmailSchedule && handoffItems([after]).length === 0, after.gmailSchedule);
check("deleted in Gmail → the text is kept to bring back", after.deletedDraft?.body === "Hi Enrique…");
const row = (cs: Contact[]) => outreachBoard([{ key: "piper", name: "Piper Sandler", tier: "Middle Market", allContacts: cs, offices: [{ office: "SF", team: "Generalist" }] }], { cap: 2 })[0];
check("deleted in Gmail → not 'ready to draft' again", !row([after]).ready.some((c) => c.id === after.id) && !row([after]).drafted.some((c) => c.id === after.id), row([after]));
const back = { ...after, ...restoreDeletedDraft(after)! };
check("Bring it back → a dashboard draft again, not in Gmail yet", back.status === "drafted" && !!back.draft && !back.draft.gmailDraftId && !back.deletedDraft);
check("a draft already sent isn't 'deleted'", !afterDraftDeleted(person("c_x", { draft: { subject: "s", body: "b", createdAt: "2026-01-01" } })));

/* ---------- 4. Scheduling runs never leave an email silently waiting ---------- */
console.log("\n# Scheduling in Gmail");
const bg = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
const src = bg.match(/const CONTACT_ID = (\/.*\/);/)?.[1];
const CONTACT_ID = src ? (new Function(`return ${src}`)() as RegExp) : /^$/;
check("the extension accepts spreadsheet ids (s:<tab>:<row>, spaces and parentheses)", ["s:TIDAL:12", "s:EVR (NY):19", "s:Wells Fargo:7", "c_ab12cd"].every((id) => CONTACT_ID.test(id)), src);
check("…and still refuses markup / control characters", !CONTACT_ID.test("a<b") && !CONTACT_ID.test("a\u0001b"));
check("the Gmail schedule input uses CONTACT_ID, not the job id check", /cleanSchedule[\s\S]{0,300}CONTACT_ID\.test\(String\(i\.id\)\)/.test(bg));
const w = (id: string) => person(id, { status: "sent", sentAt: "2026-11-24", followUpDraft: { gmailDraftId: `d${id}`, messageId: "19a0b1c2d3e4f5a6", step: 1, createdAt: at }, gmailSchedule: { draftId: `d${id}`, messageId: "19a0b1c2d3e4f5a6", threadId: "1a205a8f68cc5f11", subject: "", step: 1, at, state: "waiting", updatedAt: at } });
const ian = w("s:TIDAL:3"), leo = w("s:CVP:8"), tom = w("c_thomas");
const run1 = afterScheduleRun([ian, leo, tom], [ian.id, leo.id, tom.id], [{ id: tom.id, ok: true }]);
check("an email the extension didn't report on → Not scheduled, with the reason", run1.length === 2 && run1.every((p) => p.patch.gmailSchedule?.state === "failed" && /didn't report/.test(p.patch.gmailSchedule.error ?? "")), run1);
const run2 = afterScheduleRun([tom], [tom.id], [{ id: tom.id, ok: true }], true);
check("'done' but not in Gmail's Scheduled folder → Not scheduled", run2.length === 1 && /isn't in Gmail's Scheduled folder/.test(run2[0].patch.gmailSchedule?.error ?? ""), run2);
check("'done' before Gmail was read → left for Gmail to confirm", afterScheduleRun([tom], [tom.id], [{ id: tom.id, ok: true }]).length === 0);
const run3 = afterScheduleRun([tom], [tom.id], [{ id: tom.id, ok: false, error: "the draft didn't open" }]);
check("a failure keeps the extension's reason", run3[0]?.patch.gmailSchedule?.error === "the draft didn't open", run3);
const page = readFileSync(new URL("../src/app/outreach/page.tsx", import.meta.url), "utf8");
check("Outreach's Schedule button never makes Gmail drafts", !/gmailDrafts\(/.test(page) && /const schedule = \(list: Contact\[\]\) => setBatch\(list\)/.test(page));
const gs = readFileSync(new URL("../extension/sites/gmailSchedule.js", import.meta.url), "utf8");
check("Gmail's 'Send scheduled' bar only counts when it appeared after this press", /const before = alerts\(\);/.test(gs) && /now !== before/.test(gs));

/* ---------- 5. Is open tracking really on? ---------- */
console.log("\n# Open tracking");
const off = trackingHealth({ tracking: { on: false } }, { messages: [], mx: {} }, []);
check("off = nothing tracked, no drafts flagged", !off.on && off.untrackedDrafts.length === 0);
const msg = (id: string, p: Partial<TrackedMessage> = {}): TrackedMessage => ({ id, to: ["a@b.com"], subject: "s", kind: "first", createdAt: "2026-12-01T00:00:00Z", source: "coverage", hits: [], seen: [], ...p });
const oldDraft = person("c_old", { status: "drafted", draft: { subject: "s", body: "b", gmailDraftId: "rOld", createdAt: "2026-11-01" } });
const newDraft = person("c_new", { status: "drafted", draft: { subject: "s", body: "b", gmailDraftId: "rNew", createdAt: "2026-12-02" } });
const h = trackingHealth(
  { tracking: { on: true, since: "2026-12-01T00:00:00Z", test: { id: "acct.t", at: "2026-12-03T00:00:00Z" } }, server: { id: "acct" } },
  { key: "k", account: "acct", mx: {}, messages: [msg("acct.1", { gmailDraftId: "rNew" }), msg("acct.t", { kind: "test", hits: [{ id: "acct.t", at: "2026-12-03T00:05:00Z", ua: "Mozilla", net: "other" } as never] })] },
  [oldDraft, newDraft],
);
check("on + key for this account = connected", h.on && h.ready);
check("a draft made before tracking was on is flagged (not tracked until redrafted)", h.untrackedDrafts.length === 1 && h.untrackedDrafts[0].id === "c_old", h.untrackedDrafts);
check("the test email's open = test passed; it isn't counted as outreach", h.test?.hits === 1 && h.tracked === 1, h);
const h2 = trackingHealth({ tracking: { on: true }, server: { id: "acct2" } }, { key: "k", account: "acct", mx: {}, messages: [] }, []);
check("a key from another account = not connected", !h2.ready);

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll flow checks passed.");
process.exit(failed ? 1 : 0);
