/**
 * Outreach home (owner, 2026-11-27): banks ranked by prestige × people missing, LinkedIn people search queries from
 * your ranked hooks, reading LinkedIn's result cards, and the "word for word your template" follow-up check.
 *   npm run check:outreachhome
 */
import { activeReferral, filterReason, outreachBoard, processState, shadeFor } from "../src/lib/outreachBoard";
import { cardToCandidate, currentEmployerFromProfile, defaultSearchHooks, parsePeopleCard, peopleQueries, peopleSearchUrl, seniorityOf, worksAtNow } from "../src/lib/peopleSearch";
import { templateCheck } from "../src/lib/templateCheck";
import { replyState } from "../src/lib/engagement";
import { DEFAULT_OUTREACH_RULES } from "../src/lib/outreach";
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATES } from "../src/lib/defaults";
import { fillPlaceholders, followUpTemplate } from "../src/lib/template";
import { withSignature } from "../src/lib/emailFormat";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

let n = 0;
const person = (bank: string, region: Contact["region"], patch: Partial<Contact> = {}): Contact => ({
  id: `c${++n}`, name: `Person ${n}`, firstName: `Person${n}`, lastName: "X", bank, region, location: region, position: "Analyst",
  email: "", linkedin: "", comment: "", status: "new", source: "sheet", followUps: 0, history: [], ...patch,
});
const sent = (bank: string, region: Contact["region"]) =>
  person(bank, region, { status: "sent", email: "a@b.com", sentAt: new Date().toISOString(), lastTouchAt: new Date().toISOString() });

/* ---- Board: prestige × missing ---- */
const offices = [{ office: "SF", team: "Tech" }, { office: "NY", team: "Generalist" }];
const row = (key: string, name: string, tier: string, contacts: Contact[]) => ({ key, name, tier, allContacts: contacts, offices });
const board = outreachBoard(
  [
    row("gs", "Goldman Sachs", "Bulge Bracket", []), // nobody: 4 missing
    row("hl", "Houlihan Lokey", "Middle Market", []), // nobody, lower tier
    row("evr", "Evercore", "Elite Boutique", [sent("Evercore", "SF"), sent("Evercore", "SF"), sent("Evercore", "NY"), sent("Evercore", "NY")]), // full
    row("ms", "Morgan Stanley", "Bulge Bracket", [sent("Morgan Stanley", "SF"), person("Morgan Stanley", "SF", { email: "x@ms.com", emailSource: "sheet" })]),
  ],
  { cap: 2 },
);
const by = Object.fromEntries(board.map((r) => [r.key, r]));
check("nobody at GS → 4 missing (2 offices × cap 2)", by.gs.missing === 4, by.gs);
check("Evercore full → 0 missing, last", by.evr.missing === 0 && board[board.length - 1].key === "evr", board.map((r) => r.key));
check("Morgan Stanley SF: 1 emailed + 1 found → SF has 0 missing; NY 2", by.ms.offices.find((o) => o.office === "SF")?.missing === 0 && by.ms.offices.find((o) => o.office === "NY")?.missing === 2, by.ms.offices);
check("found-but-not-emailed people are listed to draft", by.ms.found.length === 1, by.ms.found.map((c) => c.name));
check("bulge bracket with the same gap ranks above middle market", board.findIndex((r) => r.key === "gs") < board.findIndex((r) => r.key === "hl"), board.map((r) => r.key));
check("darker the more missing", shadeFor(4, 4) === 4 && shadeFor(0, 4) === 0 && shadeFor(1, 4) < shadeFor(3, 4));
const starred = outreachBoard([row("hl", "Houlihan Lokey", "Middle Market", []), row("gs", "Goldman Sachs", "Bulge Bracket", [])], { cap: 2, stars: { hl: 5 } });
check("your 5 stars beat the tier", starred[0].key === "hl", starred.map((r) => r.key));
const vp = person("Lazard", "NY", { position: "Vice President", email: "v@lazard.com", emailSource: "sheet" });
{
  // Your top 10 lead the board, in your order (recruiting taste, owner 2026-12-13).
  const taste = { version: 1 as const, updatedAt: "", offices: [], firms: [{ key: "hl", name: "Houlihan Lokey", teams: [] }] };
  const top = outreachBoard([row("gs", "Goldman Sachs", "Bulge Bracket", []), row("hl", "Houlihan Lokey", "Middle Market", [])], { cap: 2, taste });
  check("a top-10 bank leads the board even below a bulge bracket", top[0].key === "hl" && top[0].starred, top.map((r) => r.key));
}
const heldBoard = outreachBoard([row("laz", "Lazard", "Elite Boutique", [vp])], { cap: 2, held: (c) => c.id === vp.id });
check("VP+ without a tie is held, not 'ready to draft'", heldBoard[0].ready.length === 0 && heldBoard[0].held.length === 1, heldBoard[0]);

/* ---- Search hooks → LinkedIn queries ---- */
const hooks = defaultSearchHooks(DEFAULT_OUTREACH_RULES);
check("default hooks start with your school, end with a no-hook search", hooks[0].keywords.includes("UCLA") && hooks[hooks.length - 1].keywords === "", hooks);
check("no heritage hook by default (never searched by ethnicity)", !hooks.some((h) => /chinese|heritage/i.test(h.label + h.keywords)));
const qs = peopleQueries("Goldman Sachs", { office: "SF", team: "Tech" }, hooks.map((h, i) => ({ ...h, on: i !== 1 })));
check("one query per hook that's on, in your order", qs.length === hooks.length - 1 && qs[0].hookId === hooks[0].id, qs.map((q) => q.hookId));
check("bank goes in LinkedIn's Company filter (current employer), school hook in the School filter", qs[0].url.includes("company=Goldman%20Sachs") && qs[0].url.includes("school=UCLA") && /San%20Francisco/.test(qs[0].url), qs[0].url);
check("hometown hook stays a keyword", (() => { const h = hooks.find((x) => x.id === "hometown"); if (!h) return true; const q = peopleQueries("Evercore", { office: "NY", team: "Generalist" }, [h])[0]; return !q.url.includes("school=") && q.url.includes(encodeURIComponent(h.keywords.split(" ")[0])); })());
check("seniority: analyst / associate / VP / MD / associate director", seniorityOf("Investment Banking Analyst") === "analyst" && seniorityOf("Associate, TMT") === "associate" && seniorityOf("Vice President") === "vp" && seniorityOf("Managing Director") === "senior" && seniorityOf("Associate Director") === "associate" && seniorityOf("Summer Analyst") === "intern");
const gage = "Gage Weingart\nInvestment Banking Analyst at J.P. Morgan\nSan Francisco Bay Area\nAbout\nExperience\nInvestment Banking Analyst\nJ.P. Morgan · Full-time\nJul 2025 - Present · 5 mos\nSan Francisco, California\nSummer Analyst\nBaird · Internship\nJun 2024 - Aug 2024";
check("profile: current employer = J.P. Morgan (not Baird)", worksAtNow(gage, "JP Morgan").ok === true && worksAtNow(gage, "Baird").ok === false, currentEmployerFromProfile(gage));
const grouped = "Experience\nEvercore\nFull-time · 2 yrs 3 mos\nAssociate\nJan 2025 - Present\nAnalyst\nSep 2023 - Jan 2025";
check("profile: several roles at one firm → that firm", currentEmployerFromProfile(grouped)?.company === "Evercore" && currentEmployerFromProfile(grouped)?.current === true, currentEmployerFromProfile(grouped));
const left = "Experience\nFounder\nStealth Startup · Full-time\nMar 2026 - Present\nAnalyst\nLazard · Full-time\n2023 - 2026";
check("profile: left banking → not at Lazard now", worksAtNow(left, "Lazard").ok === false);
check("profile without Experience → can't tell (undefined, never a guess)", worksAtNow("Name\nHeadline", "Lazard").ok === undefined);
check("LinkedIn people search URL, page 2 = &page=2", peopleSearchUrl("a b").startsWith("https://www.linkedin.com/search/results/people/?keywords=a%20b") && peopleSearchUrl("a", 2).includes("page=2"));

/* ---- LinkedIn result cards (live layout checked 2026-11-27) ---- */
const card1 = parsePeopleCard({
  slug: "benjamin-rex",
  lines: ["Benjamin Rex 2nd", "Investment Banking Analyst at Evercore", "Los Angeles, California, United States", "Connect", "Investment Banking Analyst at Evercore since August 2024, with a BA in Business Economics from University of California, Los Angeles. You both went to UCLA.", "Danael Karlsson, Samuel Oh & 36 other mutual connections"],
});
check("card: name without the degree", card1.name === "Benjamin Rex", card1);
check("card: headline, location, summary", card1.headline === "Investment Banking Analyst at Evercore" && card1.location.startsWith("Los Angeles") && /since August 2024/.test(card1.summary), card1);
const card2 = parsePeopleCard({ slug: "jacob-zhang", lines: ["Jacob Zhang", "1st", "IB Analyst at Evercore", "New York City Metropolitan Area", "Message", "Investment Banking Analyst at Evercore since 2025."] });
check("card: degree on its own line, Message button dropped", card2.name === "Jacob Zhang" && card2.headline === "IB Analyst at Evercore" && card2.location === "New York City Metropolitan Area", card2);
const c1 = cardToCandidate(card1, "Evercore", "LA");
check("candidate: at the bank, LA office, school read → match", c1.verdict === "match" && c1.region === "LA" && /UCLA/.test(c1.school ?? "") && c1.linkedin === "https://www.linkedin.com/in/benjamin-rex/", c1);
const wrongOffice = cardToCandidate(card1, "Evercore", "NY");
check("candidate in another office → maybe, says why", wrongOffice.verdict === "maybe" && /office/i.test(wrongOffice.reasons ?? ""), wrongOffice);
const elsewhere = cardToCandidate(parsePeopleCard({ slug: "x", lines: ["Ann Lee", "Analyst at Lazard", "New York, New York, United States", "Previously at Evercore"] }), "Evercore", "NY");
check("candidate not at the bank now → no", elsewhere.verdict === "no", elsewhere);
const md = cardToCandidate(parsePeopleCard({ slug: "y", lines: ["Bob Stone", "Managing Director at Evercore", "New York, New York, United States"] }), "Evercore", "NY");
check("MD → not a match (your rule: VPs and below)", md.verdict !== "match", md);
const gs = cardToCandidate(parsePeopleCard({ slug: "z", lines: ["Cy Doe", "Investment Banking Associate at Goldman Sachs", "San Francisco Bay Area"] }), "Goldman Sachs", "SF");
check("Goldman Sachs SF associate → match", gs.verdict === "match" && gs.region === "SF", gs);

/* ---- Follow-ups: word for word your template ---- */
const settings = { ...DEFAULT_SETTINGS, profile: { ...DEFAULT_SETTINGS.profile, name: "Nathan Gong", school: "UCLA" } };
const c = person("JP Morgan", "SF", { name: "Varsha Raghu", firstName: "Varsha", status: "sent", email: "v@jpm.com", sentAt: "2026-11-10T16:00:00Z" });
const t = followUpTemplate(c, DEFAULT_TEMPLATES)!;
const exact = withSignature(fillPlaceholders(t.body, c, settings), settings.profile);
const ok = templateCheck(t.body, exact, c, settings);
check("unchanged follow-up → word for word", ok.exact, ok);
check("the filled-in parts are marked (their first name)", ok.parts.some((p) => p.filled && p.text.includes("Varsha")), ok.parts.filter((p) => p.filled));
const tweaked = templateCheck(t.body, exact.replace("Varsha", "Varsha, I loved your post on AI"), c, settings);
check("an edited follow-up → not word for word", !tweaked.exact, tweaked);

/* ---- Replies: engaged vs went quiet (TODO 000.1, lib/engagement.ts) ---- */
const D = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const replied = (patch: Partial<Contact>) => person("UBS", "SF", { status: "replied", email: "r@ubs.com", sentAt: D(30), repliedAt: D(25), ...patch });
check("they wrote last → engaged", replyState(replied({ lastHeardAt: D(25), lastEmailedAt: D(30) })) === "engaged");
check("you answered 10 days ago, nothing since → quiet", replyState(replied({ lastHeardAt: D(25), lastEmailedAt: D(10) })) === "quiet");
check("you answered 3 days ago → still engaged (not quiet yet)", replyState(replied({ lastHeardAt: D(25), lastEmailedAt: D(3) })) === "engaged");
check("a referral is engaged even if quiet since", replyState(replied({ lastHeardAt: D(25), lastEmailedAt: D(10), referral: { at: D(20) } as Contact["referral"] })) === "engaged");
check("a call scheduled is engaged", replyState(replied({ status: "call_scheduled", lastHeardAt: D(25), lastEmailedAt: D(10) })) === "engaged");
check("no reply → none", replyState(person("UBS", "SF", { status: "sent", sentAt: D(9) })) === "none");

/* ---- One office per bank, processes left out, people per step (owner, 2026-12-16) ---- */
const two = outreachBoard([row("jpm", "JP Morgan", "Bulge Bracket", [])], { cap: 2 })[0];
check("two offices, not picked → warned (several)", two.officeChoice === "several", two.officeChoice);
const pickedRow = outreachBoard([{ ...row("jpm", "JP Morgan", "Bulge Bracket", []), offices: [{ office: "SF", team: "Tech" }], picked: true }], { cap: 2 })[0];
check("your pick → no warning", pickedRow.officeChoice === "picked");
const oneRow = outreachBoard([{ ...row("jpm", "JP Morgan", "Bulge Bracket", []), offices: [{ office: "SF", team: "Tech" }] }], { cap: 2 })[0];
check("one office anyway → no warning", oneRow.officeChoice === "one");
const mitchell = person("JP Morgan", "SF", { name: "Mitchell Steimle" });
const ready1 = person("JP Morgan", "SF", { email: "r@jpm.com", emailSource: "sheet" });
const nyGuy = person("JP Morgan", "NY", { email: "n@jpm.com", emailSource: "sheet" });
const sfOnly = outreachBoard([{ ...row("jpm", "JP Morgan", "Bulge Bracket", [mitchell, ready1, nyGuy]), offices: [{ office: "SF", team: "Tech" }], picked: true }], { cap: 2 })[0];
check("Find emails at JPM lists only the person without an address", sfOnly.needEmail.length === 1 && sfOnly.needEmail[0].id === mitchell.id, sfOnly.needEmail.map((c) => c.name));
check("someone at an office you're not going for is kept off the steps", !sfOnly.ready.some((c) => c.id === nyGuy.id) && sfOnly.elsewhere.some((c) => c.id === nyGuy.id));
check("interviewing / offer = a strong process, left out", processState("first") === "running" && processState("superday") === "running" && processState("offer") === "running");
check("closed is left out too; applied / networking stay", processState("closed") === "closed" && processState("applied") === "active" && processState("networking") === "active" && processState(undefined) === "active");
const twoTeams = outreachBoard([{ ...row("ms", "Morgan Stanley", "Bulge Bracket", [person("Morgan Stanley", "SF", { team: "Tech" }), person("Morgan Stanley", "SF", { team: "Healthcare" })]), offices: [{ office: "SF", team: "Tech" }, { office: "SF", team: "Healthcare" }] }], { cap: 2 })[0];
check("two groups at one office split its people by team", twoTeams.offices.every((o) => o.found === 1), twoTeams.offices);

/* ---- Filtered banks (owner, 2026-12-17): dismissed, referred this week, first round or later, closed ---- */
const NOW = Date.parse("2026-12-17T12:00:00Z");
const refd = (days: number) => person("Lazard", "SF", { referral: { at: new Date(NOW - days * 86_400_000).toISOString(), source: "manual" } });
check("a referral 3 days ago → filtered as referred", filterReason({ key: "laz", column: "networking" }, [refd(3)], undefined, NOW) === "referred");
check("a referral 9 days ago → back in the steps", filterReason({ key: "laz", column: "networking" }, [refd(9)], undefined, NOW) === undefined);
check("the newest referral is the one named", activeReferral([refd(5), { ...refd(1), name: "Newest" }], NOW)?.name === "Newest");
check("first round → filtered as in a process", filterReason({ key: "laz", column: "first" }, [], undefined, NOW) === "running");
check("closed → filtered as closed", filterReason({ key: "laz", column: "closed" }, [], undefined, NOW) === "closed");
check("applied → stays in the steps", filterReason({ key: "laz", column: "applied" }, [], undefined, NOW) === undefined);
check("your dismissal wins over everything", filterReason({ key: "laz", column: "first" }, [refd(1)], { laz: "2026-12-16T00:00:00Z" }, NOW) === "dismissed");
check("another bank's dismissal doesn't filter this one", filterReason({ key: "laz", column: "networking" }, [], { gs: "2026-12-16T00:00:00Z" }, NOW) === undefined);

console.log(failed ? `\n${failed} failed` : "\nall outreach-home checks passed");
process.exit(failed ? 1 : 0);
