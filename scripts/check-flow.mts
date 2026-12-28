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
import { bankSearchPlan, currentJobLocation, defaultSearchHooks, keywordPrompt, locationSkip, officeForLocation, parsePeopleCard, profileLocation, rewordSearches, searchName } from "../src/lib/peopleSearch";
import { abroad, detectRegion } from "../src/lib/region";
import { officesFor } from "../src/lib/bankWork";
import { DESK_PRESETS, deskStatus } from "../src/lib/desks";
import { officeKey, setOfficeOverrides } from "../src/lib/offices";
import { parseCapture } from "../src/lib/linkedinCapture";
import { trackingHealth } from "../src/lib/trackingView";
import { DEFAULT_OUTREACH_RULES } from "../src/lib/outreach";
import type { Contact } from "../src/lib/types";
import type { TrackedMessage } from "../src/lib/opens";
import { bankTally, deskChoices, deskStats, targetDesks } from "../src/lib/bankDesks";
import { nextAction, pendingSend, type PendingSend } from "../src/lib/followups";
import { coldDueCount } from "../src/lib/followupsOverview";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";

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
check("each office's own search comes first: tech investment banking Moelis San Francisco", plan[0]?.keywords === "tech investment banking Moelis San Francisco" && plan[1]?.keywords === "investment banking Moelis New York", plan.map((p) => p.keywords));
check("then the bank-wide team search as you'd type it: tech investment banking Moelis", plan.some((p) => p.keywords === "tech investment banking Moelis"), plan.map((p) => p.keywords));
check("a Generalist office searches plain investment banking Moelis", plan.some((p) => p.keywords === "investment banking Moelis"), plan.map((p) => p.keywords));
check("no Company or School filter in any search", plan.every((p) => !/[?&](company|school)=/.test(p.url)), plan.map((p) => p.url));
check("no quoted phrases", plan.every((p) => !p.keywords.includes('"')), plan.map((p) => p.keywords));
check("the office searches come before the bank-wide ones (a bank's big offices fill the pages otherwise)", plan.slice(0, 2).every((p) => p.hookId.startsWith("city:")) && !plan.slice(2).some((p) => p.hookId.startsWith("city:")), plan.map((p) => p.hookId));
check("Manhattan Beach, CA is LA, not New York", detectRegion("Manhattan Beach, California, United States") === "LA" && detectRegion("Manhattan, New York") === "NY");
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


/* ---------- 6. Follow-ups that are late stay due ---------- */
console.log("\n# Late follow-ups (owner, 2026-12-04: Owen Walker at Piper Sandler was owed #2 but hidden)");
const FU = DEFAULT_SETTINGS.followUp;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const owed2 = person("s:PIPR:19", { status: "followed_up", followUps: 1, sentAt: daysAgo(38), lastTouchAt: daysAgo(31), lastEmailedAt: daysAgo(31), region: "SF", team: "Tech", draft: { subject: "s", body: "b", gmailDraftId: "rOld", createdAt: daysAgo(40) } });
const a2 = nextAction(owed2, FU);
check("follow-up #2 owed 24 days → due, 24 days late (was hidden as 'went cold')", a2.kind === "follow_up" && a2.isDue && a2.label === "Follow-up #2" && a2.lateDays === 24, a2);
check("…and it's in the Cold outreach count", coldDueCount([owed2], {}, FU) === 1);

/* ---------- 7. A bank's desks: emailed, outstanding of 2 per desk, live ---------- */
console.log("\n# Desks at a bank (emailed · outstanding / cap × desks · live)");
const pip = [
  owed2,
  person("p2", { name: "Ready Person", status: "new", region: "SF", team: "Tech", emailStatus: "verified", emailSource: "apollo" }),
  person("p3", { status: "call_scheduled", followUps: 2, sentAt: daysAgo(60), lastTouchAt: daysAgo(50), repliedAt: daysAgo(50), call: { at: daysAgo(40) } as Contact["call"], region: "SF", team: "Tech" }),
  person("p4", { status: "ignored", sentAt: daysAgo(60), lastTouchAt: daysAgo(50), region: "SF", team: "Tech" }),
  person("p5", { status: "call_scheduled", followUps: 2, sentAt: daysAgo(38), repliedAt: daysAgo(20), call: { at: daysAgo(10) } as Contact["call"], region: "SF", team: "Tech" }),
  person("p6", { status: "followed_up", followUps: 1, sentAt: daysAgo(36), lastTouchAt: daysAgo(31), region: "NY", team: "" }),
  person("p7", { status: "followed_up", followUps: 1, sentAt: daysAgo(36), lastTouchAt: daysAgo(31), region: "NY", team: "" }),
  person("p8", { status: "ignored", region: "SF", team: "Consumer", draft: { subject: "s", body: "b", gmailDraftId: "rX", createdAt: daysAgo(60) } }),
];
const act = (c: Contact) => nextAction(c, FU);
const base = [{ office: "SF", team: "Tech" }, { office: "NY", team: "Generalist" }];
const all = bankTally(pip, targetDesks(base), 2, act);
const sf = all.desks[0];
check("SF Tech: 1 outstanding of 2, 2 live, 4 emailed ever", sf.outstanding.length === 1 && sf.live.length === 2 && sf.emailed.length === 4, { out: sf.outstanding.length, live: sf.live.length, emailed: sf.emailed.length });
check("SF Tech: the follow-up owed is listed, the found person is ready, moved-on drafts aren't", sf.due.length === 1 && sf.ready.length === 1 && sf.ready[0].id === "p2" && !sf.drafted.length, { due: sf.due.map((c) => c.id), ready: sf.ready.map((c) => c.id), drafted: sf.drafted.map((c) => c.id) });
check("bank: 6 emailed · 3/4 outstanding · 2 live · 3 follow-ups due", all.emailed === 6 && all.outstanding === 3 && all.capacity === 4 && all.live === 2 && all.due === 3, all);
const onlySF = bankTally(pip, targetDesks(base, undefined, { offices: ["SF"] }), 2, act);
check("focus 'only SF' → 1/2 and SF's numbers only", onlySF.outstanding === 1 && onlySF.capacity === 2 && onlySF.emailed === 4, onlySF);
const onlyTech = targetDesks([...base, { office: "LA", team: "Tech" }, { office: "Texas", team: "Energy" }], undefined, { teams: ["Tech"] });
check("focus 'only Tech' at a 4-desk bank → its 2 Tech desks (X/4, not X/8)", onlyTech.length === 2 && onlyTech.every((d) => d.team === "Tech"), onlyTech);
check("focus 'only LA' at a bank without LA → no desks (off the board)", targetDesks(base, undefined, { offices: ["LA"] }).length === 0);
check("your pick for one bank beats the plan", targetDesks(base, ["NY|Generalist"]).length === 1 && targetDesks(base, ["NY|Generalist"])[0].office === "NY");
// Owner, 2026-12-14: "see the follow-ups i need to do per-team on the bank page". Each desk lists its to-dos: replies,
// thank-yous and check-ins (warm, from the same rules as the 9 PM text) first, then cold follow-ups with how late.
const warm = (c: Contact) => (c.id === "p5" ? { kind: "reply" as const, what: "Reply owed" } : null);
const withWarm = bankTally(pip, targetDesks(base), 2, act, Date.now(), warm);
const sfTodo = withWarm.desks[0].todo;
check("SF Tech to-dos: the reply owed first, then follow-up #2 with how late", sfTodo.map((t) => t.c.id).join() === "p5,s:PIPR:19" && sfTodo[0].what === "Reply owed" && sfTodo[1].kind === "follow_up" && sfTodo[1].what === "Follow-up #2 · 24 days late", sfTodo);
check("bank: 4 to-dos over its desks (1 reply + 3 follow-ups)", withWarm.todo === 4, withWarm.todo);
check("without warm rules the to-dos are the follow-ups due", all.desks[0].todo.length === 1 && all.todo === 3, all.desks[0].todo);
check("desks you could pick include offices where you have people", deskChoices([{ office: "SF", team: "Tech" }], pip, ["SF", "LA", "NY"]).some((d) => d.office === "NY"));

/* ---------- 8. Scheduled from the person page = scheduled everywhere ---------- */
// Owner, 2026-12-04: "i was on thomas goomer's contact page and i created a new email & scheduled sent there (but it
// wants me to schedule send again via the 'jp morgan desk')". deskStats' "Drafted, not scheduled" only looked at
// status + draft, so a first email on the "To schedule in Gmail" list (or in Coverage's queue) was offered again.
console.log("\n# Scheduled from the person page (Thomas Goomer at JPM)");
const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
const gDraft = { subject: "UCLA Student Seeking to Connect", body: "Hi Thomas…", gmailDraftId: "rT", createdAt: daysAgo(0) };
const hand = (state: "waiting" | "scheduled" | "failed", when = soon) => ({ draftId: "rT", messageId: "19b", subject: gDraft.subject, step: 0, at: when, state, updatedAt: daysAgo(0) });
const tg = (id: string, p: Partial<Contact>) => person(id, { name: "Thomas Goomer", bank: "J.P. Morgan", status: "drafted", region: "SF", team: "Tech", emailStatus: "verified", emailSource: "apollo", draft: gDraft, ...p });
const variants: [string, Contact, PendingSend["how"]][] = [
  ["Gmail mode: on 'To schedule in Gmail'", tg("t1", { gmailSchedule: hand("waiting") }), "waiting"],
  ["Gmail mode: waiting, its time passed before the extension ran", tg("t2", { gmailSchedule: hand("waiting", daysAgo(0.1)) }), "waiting"],
  ["Gmail mode: confirmed in Gmail's Scheduled folder", tg("t3", { gmailSchedule: hand("scheduled"), scheduledAt: soon }), "gmail"],
  ["Gmail's own Schedule send (scheduledAt only)", tg("t4", { scheduledAt: soon }), "gmail"],
  ["Coverage mode: in Coverage's queue", tg("t5", { serverSend: { draftId: "rT", step: 0, sendAt: soon, queuedAt: daysAgo(0) } }), "coverage"],
];
for (const [what, c, how] of variants) {
  const d = deskStats([c], { office: "SF", team: "Tech" }, [{ office: "SF", team: "Tech" }], 2, act);
  const p = pendingSend(c);
  check(`${what} → not 'Drafted, not scheduled', not 'Ready'`, !d.drafted.length && !d.ready.length, { drafted: d.drafted.map((x) => x.id), ready: d.ready.map((x) => x.id) });
  check(`${what} → listed under Scheduled (${how}) and counted outstanding`, d.scheduled.some((x) => x.id === c.id) && d.outstanding.some((x) => x.id === c.id) && p?.how === how, { scheduled: d.scheduled.map((x) => x.id), outstanding: d.outstanding.map((x) => x.id), p });
  check(`${what} → Follow-ups doesn't list it as a draft to send`, act(c).kind === "scheduled", act(c));
  check(`${what} → Outreach board doesn't list it as drafted`, !row([c]).drafted.length && !row([c]).ready.length, row([c]).drafted.map((x) => x.id));
}
const failedRun = tg("t6", { gmailSchedule: { ...hand("failed"), error: "the draft didn't open" } });
const dFail = deskStats([failedRun], { office: "SF", team: "Tech" }, [{ office: "SF", team: "Tech" }], 2, act);
check("Gmail scheduling failed → back under 'Drafted, not scheduled' (Try again)", dFail.drafted.length === 1 && !dFail.scheduled.length && !pendingSend(failedRun), { drafted: dFail.drafted.length, scheduled: dFail.scheduled.length });
const plain = tg("t7", {});
check("a plain Gmail draft (nothing scheduled) → still 'Drafted, not scheduled'", deskStats([plain], { office: "SF", team: "Tech" }, [{ office: "SF", team: "Tech" }], 2, act).drafted.length === 1);
const stale = person("t8", { status: "followed_up", followUps: 1, sentAt: daysAgo(20), lastTouchAt: daysAgo(10), lastEmailedAt: daysAgo(10), gmailSchedule: { draftId: "rF", messageId: "19c", subject: "", step: 1, at: daysAgo(10), state: "waiting", updatedAt: daysAgo(11) } });
check("a hand-off for an email that already went out (follow-up #1) doesn't hide follow-up #2", !pendingSend(stale) && act(stale).kind === "follow_up", { p: pendingSend(stale), a: act(stale) });


// --- Find people: people outside the US / your offices (owner, 2026-12-04: Houlihan Lokey run kept London, Hong
// Kong and New York bankers). Card + profile text as LinkedIn showed them on 2026-12-04.
console.log("\nFind people: locations");
const hlOffices = [{ office: "SF" }, { office: "LA" }];
for (const [place, why] of [
  ["London, England, United Kingdom", "UK"],
  ["London Area, United Kingdom", "UK area"],
  ["Hong Kong SAR", "Hong Kong (no comma)"],
  ["Singapore", "Singapore"],
  ["Toronto, Ontario, Canada", "Canada"],
  ["Mumbai, Maharashtra, India", "India"],
  ["Frankfurt Rhine-Main Metropolitan Area", "Germany"],
] as const) {
  const w = officeForLocation(place, hlOffices);
  check(`abroad is left out: ${why}`, !!w.abroad && !w.office && /outside the US/.test(locationSkip(w, place) ?? ""), w);
}
const charlotte = officeForLocation("Charlotte, North Carolina, United States", hlOffices);
check("another US city is left out (Charlotte, NC)", !!charlotte.elsewhere && !!locationSkip(charlotte, "Charlotte, North Carolina, United States"), charlotte);
const ny = officeForLocation("New York, United States", hlOffices);
check("New York when you're after SF / LA is left out", ny.region === "NY" && !ny.office && !!locationSkip(ny, "New York, United States"), ny);
check("plain 'United States' stays unknown (the profile decides)", !locationSkip(officeForLocation("United States", hlOffices), "United States"), officeForLocation("United States", hlOffices));
check("Beverly Hills → LA, kept", officeForLocation("Beverly Hills, California, United States", hlOffices).office === "LA");
check("Irvine, Scotland isn't Irvine CA", detectRegion("Irvine, Scotland, United Kingdom") === "Other" && !!abroad("Irvine, Scotland, United Kingdom"));
check("New York stays NY, not abroad", detectRegion("New York City Metropolitan Area") === "NY" && !abroad("New York City Metropolitan Area"));
check("a Hong Kong card's location is read (no comma)", parsePeopleCard({ slug: "x", lines: ["Jason C", "• 2nd", "Investment Banking Analyst at Moelis & Company", "Hong Kong SAR", "Knoton Fung is a mutual connection"] }).location === "Hong Kong SAR");
const andy = ["Andy L", "· 2nd", "Analyst at Houlihan Lokey", "United States", "·", "Contact info", "Houlihan Lokey", "Boston College", "Experience", "Investment Banking Analyst", "Houlihan Lokey · Full-time", "Aug 2025 - Present · 1 yr 5 mos", "Present", "New York, United States", "Secondaries Advisory", "Investment Banking Summer Analyst"].join("\n");
check("profile: the current job's place under 'Present' is read (New York)", currentJobLocation(andy) === "New York, United States", currentJobLocation(andy));
check("profile: the top card's location is read", profileLocation(andy) === "United States", profileLocation(andy));
const ldn = ["Sam P", "· 3rd", "Associate at Houlihan Lokey", "London, England, United Kingdom", "Contact info", "Experience", "Associate", "Houlihan Lokey", "Jan 2024 - Present · 2 yrs", "London, England, United Kingdom · On-site"].join("\n");
check("profile: a London job (with '· On-site') is read and left out", currentJobLocation(ldn) === "London, England, United Kingdom" && !!officeForLocation(currentJobLocation(ldn), hlOffices).abroad, currentJobLocation(ldn));

/* ---------------- desks of a top-10 bank: its teams × your offices (owner, 2026-12-13) ---------------- */
{
  const base = [{ office: "SF", team: "Generalist" }];
  const ids = (ds: { office: string; team: string }[]) => ds.map((d) => `${d.office}|${d.team}`).join(",");
  check("taste teams × taste offices replace the usual desks", ids(targetDesks(base, undefined, undefined, { teams: ["Tech"], offices: ["SF", "NY"] })) === "SF|Tech,NY|Tech", ids(targetDesks(base, undefined, undefined, { teams: ["Tech"], offices: ["SF", "NY"] })));
  check("no taste offices = the usual desks' offices", ids(targetDesks(base, undefined, undefined, { teams: ["Tech", "RX"], offices: [] })) === "SF|Tech,SF|RX");
  check("a bank's own desk pick still wins", ids(targetDesks(base, ["LA|Tech"], undefined, { teams: ["Tech"], offices: ["SF"] })) === "LA|Tech");
  check("no teams picked there = the usual desks", ids(targetDesks(base, undefined, undefined, { teams: [], offices: ["NY"] })) === "SF|Generalist");
  check("focus still narrows", ids(targetDesks(base, undefined, { offices: ["NY"] }, { teams: ["Tech"], offices: ["SF", "NY"] })) === "NY|Tech");
}

/* ---------------- a LinkedIn page you sent: the title is their headline, not their name (2026-12-28) ---------------- */
{
  const title = (text: string, name = "Jordan Ellery") => parseCapture(`#li=${encodeURIComponent(JSON.stringify({ people: [{ slug: "jordan-ellery", name, text }] }))}`, ["Moelis & Company"])[0]?.title;
  const want = "Investment Banking Analyst at Moelis & Company";
  check("a profile page starts with their name: not the title", title(`Jordan Ellery · ${want} · San Francisco`) === want, title(`Jordan Ellery · ${want} · San Francisco`));
  check("name twice, pronouns and the connection degree are skipped", title(`Jordan Ellery · Jordan Ellery · She/Her · 2nd degree connection · ${want}`) === want);
  check("a name with letters after it", title(`Jordan Ellery, CFA · (they/them) · 3rd+ · ${want}`, "Jordan Ellery, CFA") === want);
  check("a search card (no name first) is unchanged", title(`${want} · San Francisco Bay Area`) === want);
}

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll flow checks passed.");
process.exit(failed ? 1 : 0);
