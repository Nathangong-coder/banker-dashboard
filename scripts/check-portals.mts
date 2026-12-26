/**
 * npm run check:portals: application portals (extension/sites/workdayStatus.js + src/lib/portalRead.ts). Made-up
 * Candidate Home pages in three layouts go through the extension's real reader in a DOM (happy-dom), then status words,
 * which application a row is, and what the record says when the portal disagrees with you. No network, no real firms.
 */
import { Window } from "happy-dom";
import { buildRecords, type RecordInput } from "../src/lib/appRecords";
import { EMPTY_APPLY, type ApplyState, type JobApplication } from "../src/lib/apply";
import { applyPortalMiss, applyPortalRead, dailyTargets, matchRows, portalDate, portalRows, portalStage, portalTargets, type PortalRow, type PortalTarget } from "../src/lib/portalRead";
import { PORTAL_URL, readWorkdayStatus } from "../extension/sites/workdayStatus.js";

let failed = 0;
const ok = (cond: unknown, msg: string) => {
  if (!cond) failed++;
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
};
const eq = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) === JSON.stringify(b) ? msg : `${msg}\n    got  ${JSON.stringify(a)}\n    want ${JSON.stringify(b)}`);

// ---------------------------------------------------------------- the reader, on made-up pages

interface Raw {
  state: string;
  why?: string;
  rows: { title: string; req: string; status: string; date: string; href: string; inactive: boolean }[];
  expected: number | null;
  signedIn?: boolean;
}
const HOME = "https://harborpoint.wd5.myworkdayjobs.com/Campus/userHome";

/** Runs the extension's reader inside a page. `setup` makes the page live (tabs, pages); `danger` counts clicks it must never make. */
async function read(html: string, { url = HOME, setup, wait = 600 }: { url?: string; setup?: (doc: Document) => void; wait?: number } = {}) {
  const win = new Window({ url });
  const doc = win.document as unknown as Document;
  doc.body.innerHTML = html;
  let danger = 0;
  doc.addEventListener("click", (e) => {
    const el = e.target as Element;
    if (el.closest('[data-automation-id="actionMenuTarget"], [data-automation-id="withdrawApplication"], [data-automation-id="deleteApplication"], a, tr')) danger++;
  }, true);
  setup?.(doc);
  const g = globalThis as Record<string, unknown>;
  const names = ["document", "location", "MutationObserver", "window"];
  const before = names.map((n) => Object.getOwnPropertyDescriptor(g, n));
  for (const n of names) Object.defineProperty(g, n, { configurable: true, writable: true, value: n === "window" ? win : (win as unknown as Record<string, unknown>)[n] });
  try {
    const out = (await readWorkdayStatus(wait)) as Raw;
    return { ...out, danger };
  } finally {
    names.forEach((n, i) => (before[i] ? Object.defineProperty(g, n, before[i]!) : delete g[n]));
    await win.happyDOM.close();
  }
}

type App = { title: string; req: string; status: string; date: string; id: string; under?: string; agency?: string };
const app = (title: string, req: string, status: string, date: string, more: Partial<App> = {}): App => ({ title, req, status, date, id: req, ...more });
const menu = `<div><button data-automation-id="actionMenuTarget" aria-label="Actions">…</button><ul hidden><li data-automation-id="viewApplication">View Application</li><li data-automation-id="withdrawApplication">Withdraw Application</li></ul></div>`;
const titleCell = (a: App) => `<div data-automation-id="applicationTitle">${a.id ? `<div><a href="/Campus/job/New-York/${a.title.replace(/\W+/g, "-")}_${a.id}">${a.title}</a></div>` : a.title}${a.agency ? `<span>(Submitted by ${a.agency})</span>` : ""}</div>`;
const statusCell = (a: App) => `<div data-automation-id="applicationStatus">${a.status ? `<div><div><span>${a.status}</span></div></div>` : ""}${a.under ? `<span>${a.under}</span>` : ""}</div>`;

// Layout 1: today's wide table (Workday's public candidate-home script): five columns, four a page, Active / Inactive tabs.
const wideRow = (a: App) => `<tr data-automation-id="taskListRow"><th scope="row">${titleCell(a)}</th><td>${a.req}</td><td>${statusCell(a)}</td><td>${a.date}</td><td>${menu}</td></tr>`;
const pager = (page: number, total: number) => {
  const pages = Math.ceil(total / 4);
  if (pages < 2) return "";
  const b = (label: string, off: boolean, to: number) => `<button aria-label="${label}" data-to="${to}" ${off ? 'aria-disabled="true"' : ""}></button>`;
  return `<div><nav data-automation-id="pagination" aria-label="My Applications Pagination"><div>${page * 4 + 1} - ${Math.min(total, page * 4 + 4)} of ${total} applications</div><div>${b("First", !page, 0)}${b("Previous", !page, page - 1)}<ul>${Array.from({ length: pages }, (_, i) => `<li><button aria-label="Page ${i + 1}" data-to="${i}">${i + 1}</button></li>`).join("")}</ul>${b("Next", page === pages - 1, page + 1)}${b("Last", page === pages - 1, pages - 1)}</div></nav></div>`;
};
const heads = `<thead><tr data-automation-id="taskListHeader">${["Job Title", "Job Req", "My Application Status", "Date Submitted", "Action"].map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>`;
const empty = `<div data-automation-id="noApplications"><p>You have no applications.</p></div>`;
const table = (apps: App[], page: number, row: (a: App) => string, head = heads) => (apps.length ? `<table data-automation-id="taskListContainer" aria-labelledby="myApplicationsTitle">${head}<tbody>${apps.slice(page * 4, page * 4 + 4).map(row).join("")}</tbody></table>${pager(page, apps.length)}` : empty);
const shell = (inner: string) => `<main><section data-automation-id="tasksSectionHeading"><h3>My Tasks</h3><button data-automation-id="taskButton">Start</button></section><section data-automation-id="applicationsSectionHeading"><div><h3 id="myApplicationsTitle">My Applications</h3></div>${inner}</section></main>`;
/** Tabs + pages that work like Workday's: only the selected panel is filled, and a new page shows skeletons first. */
function live(active: App[], inactive: App[], row: (a: App) => string, head = heads) {
  const lists = [active, inactive];
  const html = shell(
    `<div role="tablist" aria-labelledby="myApplicationsTitle"><button role="tab" aria-selected="true" aria-controls="p0">Active (${active.length})</button><button role="tab" aria-selected="false" aria-controls="p1">Inactive (${inactive.length})</button></div><div role="tabpanel" id="p0">${table(active, 0, row, head)}</div><div role="tabpanel" id="p1" hidden></div>`,
  );
  const setup = (doc: Document) =>
    doc.addEventListener("click", (e) => {
      const el = e.target as Element;
      const tab = el.closest("[role=tab]");
      const to = el.closest("[data-to]");
      if (tab) {
        const i = [...doc.querySelectorAll("[role=tab]")].indexOf(tab);
        doc.querySelectorAll("[role=tab]").forEach((t, k) => t.setAttribute("aria-selected", String(k === i)));
        doc.querySelectorAll("[role=tabpanel]").forEach((p, k) => {
          p.toggleAttribute("hidden", k !== i);
          p.innerHTML = k === i ? table(lists[i], 0, row, head) : "";
        });
      } else if (to && to.getAttribute("aria-disabled") !== "true") {
        const panel = to.closest("[role=tabpanel]")!;
        const i = panel.id === "p1" ? 1 : 0;
        const page = Number(to.getAttribute("data-to"));
        const body = panel.querySelector("tbody")!;
        body.innerHTML = `<tr aria-label="Loading"><td aria-hidden="true"><div data-automation-id="skeletonSection"></div></td></tr>`;
        setTimeout(() => (panel.innerHTML = table(lists[i], page, row, head)), 30);
      }
    });
  return { html, setup };
}

const active = [
  app("2028 Investment Banking Summer Analyst - New York", "R-10418", "In Review", "11/03/2026"),
  app("2028 Sales & Trading Summer Analyst", "R-10422", "Interview", "11/03/2026"),
  app("2027 Sophomore Insight Day", "R-10377", "Submitted", "10/12/2026", { agency: "Brightwater Staffing" }),
  app("2028 Wealth Management Summer Analyst", "R-10430", "Not Submitted", "", { under: "11/20/2026" }),
  app("2028 Risk Summer Analyst", "R-10431", "Application Received", "11/21/2026"),
];
const inactive = [app("2027 Investment Banking Summer Analyst", "R-09001", "No Longer Under Consideration", "09/14/2025", { id: "" })];

let page = live(active, inactive, wideRow);
let r = await read(page.html, { setup: page.setup });
ok(r.state === "read" && r.rows.length === 6 && r.expected === 6, "wide table: both tabs and the second page read (6 of 6)");
eq(r.rows?.[0], { title: "2028 Investment Banking Summer Analyst - New York", req: "R-10418", status: "In Review", date: "11/03/2026", href: "https://harborpoint.wd5.myworkdayjobs.com/Campus/job/New-York/2028-Investment-Banking-Summer-Analyst-New-York_R-10418", inactive: false }, "wide table: title, req, status, date and link of a row");
ok(r.rows?.[2]?.title === "2027 Sophomore Insight Day", "the agency's “(Submitted by …)” isn't part of the title");
ok(r.rows?.[3]?.status === "Not Submitted" && r.rows[3].date === "", "a draft: only its label, not the day it was started");
ok(r.rows?.[4]?.req === "R-10431" && r.rows[5]?.inactive === true && r.rows[5].status === "No Longer Under Consideration", "page 2, then the one under Inactive");
ok(r.danger === 0, "nothing pressed in a row: no action menu, no Withdraw, no link");

// A second tab that still shows the first one's rows when it's read: one application, not two.
page = live(active.slice(0, 1), active.slice(0, 1), wideRow);
r = await read(page.html, { setup: page.setup });
ok(r.rows.length === 1 && r.rows[0].inactive === false, "the same row under both tabs is one application");

// Layout 2: the narrow one: no header row, title and status in one cell, no req and no date.
const narrowRow = (a: App) => `<tr data-automation-id="taskListRow"><th scope="row"><div>${titleCell(a)}${statusCell(a)}</div></th><td>${menu}</td></tr>`;
page = live(active.slice(0, 2), inactive, narrowRow, "<thead></thead>");
r = await read(page.html, { setup: page.setup });
eq(r.rows?.map((x) => [x.title, x.status, x.req, x.date, x.inactive]), [
  ["2028 Investment Banking Summer Analyst - New York", "In Review", "", "", false],
  ["2028 Sales & Trading Summer Analyst", "Interview", "", "", false],
  ["2027 Investment Banking Summer Analyst", "No Longer Under Consideration", "", "", true],
], "narrow layout: title and status, no req or date");
ok(r.danger === 0, "narrow layout: nothing pressed in a row");

// Layout 2b: folded section (small window): it opens by its own heading.
r = await read(`<section data-automation-id="applicationsSectionHeading"><div role="button" tabindex="0"><h3 id="myApplicationsTitle">My Applications</h3></div><div id="in"></div></section>`, {
  setup: (doc) => doc.querySelector("[role=button]")!.addEventListener("click", () => (doc.querySelector("#in")!.innerHTML = table(active.slice(0, 1), 0, narrowRow, ""))),
});
ok(r.state === "read" && r.rows.length === 1, "a folded My Applications is unfolded first");

// Layout 3: a grid of divs, no tabs or pages, columns in another order and named differently, no ids inside the rows.
const grid = (rows: string[][]) =>
  `<section data-automation-id="applicationsSectionHeading"><h2 id="myApplicationsTitle">Applications</h2><div role="grid"><div role="row">${["Requisition", "Position", "Submitted On", "Application Stage", "Actions"].map((h) => `<div role="columnheader">${h}</div>`).join("")}</div>${rows.map((c) => `<div role="row">${c.map((x) => `<div role="gridcell">${x}</div>`).join("")}<div role="gridcell"><button data-automation-id="actionMenuTarget">…</button></div></div>`).join("")}</div></section>`;
r = await read(grid([["26-0117", "Investment Banking Summer Analyst (2028)", "November 3, 2026", "Under Consideration"], ["26-0121", "Equity Research Summer Analyst (2028)", "November 9, 2026", "Offer Extended"]]));
eq(r.rows?.map((x) => [x.title, x.req, x.status, x.date]), [["Investment Banking Summer Analyst (2028)", "26-0117", "Under Consideration", "November 3, 2026"], ["Equity Research Summer Analyst (2028)", "26-0121", "Offer Extended", "November 9, 2026"]], "grid layout: columns found by their headings, whatever their order");
ok(r.danger === 0, "grid layout: nothing pressed");

r = await read(shell(empty));
ok(r.state === "read" && r.rows.length === 0 && r.expected === 0, "“You have no applications” is an answer, not a failure");
r = await read(`<main><input type="password" /></main>`, { url: "https://harborpoint.wd5.myworkdayjobs.com/Campus/login?redirect=%2FCampus%2FuserHome" });
ok(r.state === "signin", "signed out (/login) → sign in needed");
r = await read(`<div><button data-automation-id="SignInWithEmailButton">Sign in with email</button></div>`, { url: "https://harborpoint.wd5.myworkdayjobs.com/Campus/login" });
ok(r.state === "signin", "a choice of ways to sign in → sign in needed");
r = await read(`<header><button data-automation-id="utilityButtonAccountTasksMenu">Account</button></header>`, { url: "https://harborpoint.wd5.myworkdayjobs.com/Campus" });
ok(r.state === "elsewhere" && r.signedIn === true, "signed in on another page → says so (the worker goes to Candidate Home)");
r = await read(`<main><p>Scheduled maintenance</p></main>`);
ok(r.state === "unknown" && !!r.why, "a page without the list → “couldn't read it”, with why");
r = await read(shell(`<div data-automation-id="applicationsSkeleton"></div>`));
ok(r.state === "unknown" && /loading/.test(r.why ?? ""), "still loading when time's up → says so, no empty list");
page = live(active, [], wideRow);
r = await read(page.html); // pages that don't answer
ok(r.state === "read" && r.rows.length === 4 && (r.expected === null || r.expected > 4), "pages that don't turn: keeps what it read and knows it's short");

ok(PORTAL_URL.test(HOME) && !PORTAL_URL.test("https://harborpoint.wd5.myworkdayjobs.com/Campus/job/x/apply") && !PORTAL_URL.test("https://evil.example/Campus/userHome") && !PORTAL_URL.test("https://harborpoint.wd5.myworkdayjobs.com.evil.example/Campus/userHome") && !PORTAL_URL.test("http://harborpoint.wd5.myworkdayjobs.com/Campus/userHome"), "the extension only opens Workday Candidate Home addresses");

// ---------------------------------------------------------------- status words

const STATUS: [string, ReturnType<typeof portalStage>][] = [
  ["Submitted", "submitted"], ["Application Received", "submitted"], ["Application Submitted", "submitted"],
  ["In Review", "confirmed"], ["Under Consideration", "confirmed"], ["In Process", "confirmed"], ["In Progress", "confirmed"], ["Recruiter Screen", "confirmed"], ["Application not yet reviewed", "confirmed"], ["On Hold", "confirmed"],
  ["HireVue Assessment", "assessment"], ["Video Interview", "assessment"], ["Online Test", "assessment"],
  ["Interview", "interview"], ["First Round Interview", "interview"], ["Interview Scheduled", "interview"],
  ["Superday", "superday"], ["Final Round Interview", "superday"],
  ["Offer", "offer"], ["Offer Extended", "offer"], ["Background Check", "offer"], ["Hired", "offer"],
  ["No Longer Under Consideration", "rejected"], ["Not Selected", "rejected"], ["Not Selected for Interview", "rejected"], ["Not Being Considered", "rejected"], ["Not Moving Forward", "rejected"], ["Position Filled", "rejected"], ["Declined", "rejected"], ["Unsuccessful", "rejected"], ["No Offer", "rejected"], ["Not a Match", "rejected"],
  ["Withdrawn", "withdrawn"], ["Candidate Withdrew", "withdrawn"], ["Offer Declined", "withdrawn"],
  ["Not Submitted", "in_progress"], ["Draft", "in_progress"],
  ["Process Completed", "confirmed"], ["Phase 3B", null], ["", null],
];
const wrong = STATUS.filter(([t, s]) => portalStage(t) !== s).map(([t, s]) => `${t} → ${portalStage(t)} (want ${s})`);
ok(!wrong.length, wrong.length ? `status words: ${wrong.join("; ")}` : `${STATUS.length} status texts → our steps (unknown words stay unknown)`);

ok(portalDate("11/03/2026")?.startsWith("2026-11-03") && portalDate("03/11/2026", "en-GB")?.startsWith("2026-11-03") && portalDate("23/11/2026")?.startsWith("2026-11-23") && portalDate("November 3, 2026")?.startsWith("2026-11-03") && portalDate("2026-11-03")?.startsWith("2026-11-03") && !portalDate("13/32/2026") && !portalDate("soon"), "dates: US, day-first, spelled out, ISO; nonsense is no date");

const junk = portalRows([null, { title: "" }, { title: "X".repeat(500), status: 5, href: "javascript:alert(1)" }, { title: "Analyst", status: "Phase 3B", inactive: true }, { title: "Analyst", status: "Phase 3B" }]);
ok(junk.length === 3 && junk[0].title.length === 200 && !junk[0].url && junk[1].inactive === true && !junk[2].inactive && junk[2].stage === "submitted", "rows from the page are checked: capped, no odd links; unknown words claim only “submitted”");

// ---------------------------------------------------------------- which application a row is

const T: PortalTarget = { key: "harborpoint.wd5.myworkdayjobs.com/campus", url: HOME, firm: "Harborpoint Partners", bankKey: "" };
const NOW = "2026-12-26T18:00:00.000Z";
const job = (id: string, role: string, p: Partial<JobApplication> = {}): JobApplication => ({ id, company: "Harborpoint Partners", role, url: "", status: "submitted", createdAt: "2026-11-03T12:00:00Z", ...p });
const row = (title: string, statusText: string, p: Partial<PortalRow> = {}): PortalRow => ({ title, statusText, stage: portalStage(statusText) ?? "submitted", ...p });
const base: RecordInput = { jobs: [], sheetApps: [], board: {}, targetSummer: 2028 };
T.bankKey = buildRecords({ ...base, jobs: [job("k", "Summer Analyst")] })[0].bankKey;
const got = (rows: PortalRow[], jobs: JobApplication[]) => matchRows(rows, T.bankKey, jobs).map((m) => m.job?.id ?? null);

const IB = job("ib", "2028 Investment Banking Summer Analyst");
const DAY = job("day", "Sophomore Insight Day 2027");
eq(got([row("2027 Sophomore Insight Day", "No Longer Under Consideration"), row("2028 Investment Banking Summer Analyst", "In Review")], [IB, DAY]), ["day", "ib"], "the insight day's no lands on the insight day, not the Summer Analyst application");
eq(got([row("2027 Sophomore Insight Day", "No Longer Under Consideration")], [IB]), [null], "an insight day you don't track: no match, never the Summer Analyst one");
eq(got([row("2027 Investment Banking Summer Analyst", "Not Selected")], [IB]), [null], "last year's Summer Analyst application isn't this summer's");
eq(got([row("Investment Banking Summer Analyst - New York", "Interview"), row("Investment Banking Summer Analyst - San Francisco", "Not Selected")], [job("sf", "2028 IB Summer Analyst (San Francisco)"), job("ny", "2028 IB Summer Analyst (NY)")]), ["ny", "sf"], "two offices: each row to its own posting");
eq(got([row("Investment Banking Summer Analyst - Technology", "Not Selected")], [job("hc", "Investment Banking Summer Analyst - Healthcare")]), [null], "another group's posting isn't yours");
eq(got([row("Commercial Banking Summer Analyst", "Offer")], [IB]), [null], "commercial banking isn't investment banking");
eq(got([row("Global Markets Rotation, Class of 2029", "Interview", { req: "R-10418" })], [job("x", "Summer Analyst", { url: "https://harborpoint.wd5.myworkdayjobs.com/en-US/Campus/job/New-York/Some-Title_R-10418?source=x" })]), ["x"], "the req id in the job's link settles it, whatever the titles say");
eq(got([row("2028 Investment Banking Summer Analyst", "In Review")], [job("s", "Summer Analyst")]), ["s"], "“Summer Analyst” (a spreadsheet row's name) fits the one Summer Analyst row");
eq(got([row("Investment Banking Summer Analyst", "Not Submitted"), row("Investment Banking Summer Analyst", "In Review")], [IB]), [null, "ib"], "a draft left next to a submitted one: the submitted one counts");
eq(got([row("2028 Investment Banking Summer Analyst", "In Review")], [{ ...IB, company: "Quillmark Securities" }]), [null], "another firm's application never matches");
eq(got([row("2028 Investment Banking Summer Analyst", "In Review")], [{ ...IB, addedBy: "ai" }]), [null], "a job the AI added and you haven't kept isn't an application");

// ---------------------------------------------------------------- what lands on the application, and the record

const at = (jobs: JobApplication[], rows: PortalRow[], when = NOW) => applyPortalRead({ ...EMPTY_APPLY, jobs } as ApplyState, T, rows, when);
const a = at([IB, DAY], [row("2028 Investment Banking Summer Analyst", "In Review", { req: "R-1", submittedAt: "2026-11-03T12:00:00.000Z" }), row("2028 Treasury Summer Analyst", "Submitted")]);
eq(a.apply.jobs[0].portalRead, { at: NOW, stage: "confirmed", statusText: "In Review", title: "2028 Investment Banking Summer Analyst", req: "R-1", submittedAt: "2026-11-03T12:00:00.000Z" }, "job.portalRead: when, step, their words, submitted date");
ok(a.apply.jobs[0].status === "submitted" && a.apply.jobs[1] === DAY && a.matched === 1, "only portalRead changes: the job's own status and other jobs are untouched");
const st = a.apply.portals![T.key];
ok(st.at === NOW && st.state === "read" && st.count === 2 && st.others?.length === 1 && st.others[0].title === "2028 Treasury Summer Analyst", "the firm's last-checked time, and the application that isn't on your list");
const next = applyPortalRead(a.apply, T, [row("2028 Investment Banking Summer Analyst", "In Review", { req: "R-1" })], "2026-12-27T18:00:00.000Z");
ok(next.apply.jobs === a.apply.jobs && next.apply.portals![T.key].at === "2026-12-27T18:00:00.000Z", "same words the next day: the job isn't touched (nothing to sync), only the check time");
const miss = applyPortalMiss(a.apply, T, "signin", "Signed out.", "2026-12-27T18:00:00.000Z").portals![T.key];
ok(miss.state === "signin" && miss.at === NOW && miss.count === 2, "signed out later: says so and keeps the last read");

const rec = (jobs: JobApplication[], more: Partial<RecordInput> = {}) => buildRecords({ ...base, jobs, ...more })[0];
const withRead = (j: JobApplication, statusText: string, p: Partial<PortalRow> = {}) => at([j], [row(j.role, statusText, p)]).apply.jobs[0];

let x = rec([withRead(IB, "In Review", { submittedAt: "2026-11-03T12:00:00.000Z" })]);
ok(x.stage === "confirmed" && x.from?.source === "portal_read" && x.submittedAt === "2026-11-03T12:00:00.000Z" && !x.conflict, "“In Review” → Confirmed from the portal, submitted on their date");
x = rec([withRead(IB, "Submitted")]);
ok(x.stage === "submitted" && x.submittedAt === undefined && x.next === undefined, "no date in the portal: the day it was read is never shown as the day you submitted");
x = rec([withRead(IB, "No Longer Under Consideration")], { sheetApps: [{ firm: "Harborpoint Partners", apps: [{ program: "Summer Analyst", submitted: "11/3/2026", status: "IN PROCESS", location: "NY", sheet: "Apps", row: 9 }] }] });
ok(x.stage === "rejected" && !x.conflict, "a portal no ends it; a sheet still on “in process” is just behind");
x = rec([withRead(IB, "No Longer Under Consideration")], { board: { [T.bankKey]: "superday" } });
ok(x.stage === "rejected" && /Process board shows Superday, but their portal says/.test(x.conflict ?? ""), "you have them at Superday, the portal closed it → flagged");
x = rec([withRead({ ...IB, emails: [{ id: "1", kind: "rejection", at: "2026-12-01T12:00:00Z", subject: "Update" }] }, "In Review")]);
ok(x.stage === "rejected" && /email Dec 1 says rejected, but their portal says/.test(x.conflict ?? ""), "a portal still “In Review” doesn't undo a rejection email: flagged");
x = rec([withRead({ ...IB, emails: [{ id: "1", kind: "interview", at: "2026-12-10T12:00:00Z", subject: "First round" }] }, "In Review")]);
ok(x.stage === "interview" && !x.conflict, "portals lag: “In Review” during interviews changes nothing");

// Your own status.
const manual = (stage: NonNullable<JobApplication["manual"]>["stage"], when = "2026-12-20T12:00:00Z") => ({ ...IB, manual: { stage, at: when } });
x = rec([withRead(manual("interview"), "No Longer Under Consideration")]);
ok(x.stage === "interview" && x.from?.source === "you" && /You set First round on Dec 20, but their portal says “No Longer Under Consideration”/.test(x.conflict ?? ""), "you set First round, the portal says no longer considered: yours wins, shown as a conflict");
x = rec([withRead(manual("interview", "2026-12-30T12:00:00Z"), "No Longer Under Consideration")]);
ok(x.stage === "interview" && !!x.conflict, "…also when you set yours after the portal was read");
x = rec([withRead(manual("rejected"), "Interview")]);
ok(x.stage === "rejected" && !!x.conflict, "you set Rejected, the portal has you interviewing → conflict");
x = rec([withRead(manual("submitted"), "Not Submitted")]);
ok(x.stage === "submitted" && /“Not Submitted”/.test(x.conflict ?? ""), "you set Submitted, their portal only has a draft → conflict");
ok(!rec([withRead(manual("superday"), "In Review")]).conflict && !rec([withRead(manual("submitted"), "In Review")]).conflict && !rec([withRead(manual("withdrawn"), "No Longer Under Consideration")]).conflict, "no conflict when the portal is only behind, or says the same in other words");
x = rec([withRead(IB, "Not Submitted")]);
ok(x.stage === "submitted" && /My list shows Submitted, but their portal says “Not Submitted”/.test(x.conflict ?? ""), "My list says submitted, the portal only has a draft → flagged");
const odd = applyPortalRead({ ...EMPTY_APPLY, jobs: [IB] } as ApplyState, T, portalRows([{ title: IB.role, status: "Phase 3B", inactive: true }]), NOW).apply.jobs[0];
ok(/under Inactive/.test(rec([odd]).conflict ?? ""), "listed under Inactive in unknown words → asks you to look, claims nothing");

const two = [job("ny", "2028 IB Summer Analyst (NY)"), job("sf", "2028 IB Summer Analyst (San Francisco)")];
const both = at(two, [row("2028 Investment Banking Summer Analyst - New York", "Not Selected"), row("2028 Investment Banking Summer Analyst - San Francisco", "In Review")]).apply.jobs;
x = rec(both);
ok(both.every((j) => j.portalRead) && x.stage === "confirmed" && !x.conflict && x.evidence.some((e) => e.stage === "rejected"), "two offices in one record: New York's no doesn't end San Francisco (it's still listed)");

// ---------------------------------------------------------------- which portals get opened

const link = "https://quillmark.wd1.myworkdayjobs.com/en-US/Early_Careers/job/NY/Summer-Analyst_R1";
const jobs = [job("a", "2028 IB Summer Analyst", { company: "Quillmark Securities", url: link }), job("b", "Insight Day 2027", { company: "Quillmark Securities", url: link }), job("c", "2028 IB Summer Analyst", { company: "Saved Only", url: "https://savedonly.wd1.myworkdayjobs.com/Ext/job/x_R2", status: "saved" }), job("d", "2028 IB Summer Analyst", { company: "Oldpine", url: "https://boards.greenhouse.io/oldpine/jobs/1" }), job("e", "2028 IB Summer Analyst", { company: "Ferncliff" })];
const targets = portalTargets(buildRecords({ ...base, jobs }), jobs, [{ kind: "workday", host: "ferncliff.wd3.myworkdayjobs.com", tenant: "ferncliff", site: "Campus", company: "Ferncliff" }]);
eq(targets.map((t) => t.url).sort(), ["https://ferncliff.wd3.myworkdayjobs.com/Campus/userHome", "https://quillmark.wd1.myworkdayjobs.com/Early_Careers/userHome"], "portals: the job's own Workday site once, else Find jobs' board; not started / not Workday = none");
ok(targets.every((t) => PORTAL_URL.test(t.url)), "every address the dashboard builds is one the extension accepts");
ok(portalTargets(buildRecords({ ...base, jobs: [job("w", "Summer Analyst", { company: "Wells Fargo" })] }), [], []).length === 1, "a firm on Coverage's checked list needs no link");
const q = targets.find((t) => t.firm === "Quillmark Securities")!;
ok(dailyTargets(targets, undefined).length === 0 && dailyTargets(targets, { [q.key]: { firm: q.firm, state: "signin", at: NOW, triedAt: NOW } }).length === 1, "the daily check only opens portals that were read before");

console.log(failed ? `\n${failed} failed` : "\nAll portal checks passed.");
process.exit(failed ? 1 : 0);
