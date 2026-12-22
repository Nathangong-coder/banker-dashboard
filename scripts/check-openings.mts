/**
 * Opening alerts (src/lib/openings.ts, src/lib/openingsWatch.ts): Adventis emails and career boards → which banks
 * opened → the text. Made-up emails in the real layouts. No browser, no network.
 *   npm run check:openings
 */
import { boardDay, isOpeningRole, officeFits, officesIn, openingFor, openingsText, parseDigest, postingFromBoard, quietHour, record, wanted, type OpeningBook, type WatchedBank } from "../src/lib/openings";
import { openedPatch, openingsWatch } from "../src/lib/openingsWatch";
import { buildCoverage, type CoverageSettings } from "../src/lib/coverage";
import { programKind } from "../src/lib/programs";
import { SyncBody } from "../src/lib/serverSyncBody";
import type { Contact } from "../src/lib/types";
import type { JobApplication } from "../src/lib/apply";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const short = (body: string) => parseDigest(body).map((p) => `${p.key} ${p.summer} ${p.offices.join("+")}`);

// Layout 1: a section per class, one posting or a list per firm.
const BY_CLASS = `**In this issue**
Evercore may be next: students expect it to open in Summer 2028.
* **Student story:** How Sam landed a 2028 Summer Analyst offer at Lazard

## **NEW APPLICATIONS**
**Class of 2029**
Since our last update, **4 firms** have posted **7 applications.**

* **Stout** posted a 2028 Investment Banking Summer Analyst application – Chicago; NYC
* **Citibank** posted a 2028 Investment Banking Summer Analyst, Banking application (Toronto)
* **Barclays** posted the following 2028 applications:

  * 2028 Summer Analyst, Public Finance – NYC

* 2028 Summer Analyst, Investment Banking – SF
* 2028 Investment Banking Summer Analyst, Capital Structure Advisory (Restructuring) (4 Months) (Dallas)
* **Moelis & Company** posted a 2028 Investment Banking Summer Analyst application – Multiple Cities

--------------------
**Class of 2028**
* **Raymond James** posted a 2027 Summer Analyst application, Investment Banking – NYC
----------
## **THAT’S A WRAP**
* **Lazard** posted a 2028 Investment Banking Summer Analyst application – NYC`;
eq("by class: every posting, its firm, summer and office", short(BY_CLASS), ["stout 2028 NY+CHI", "citi 2028 toronto", "barclays 2028 NY", "barclays 2028 SF", "barclays 2028 TX", "moelis 2028 ?", "raymond james 2027 NY"]);
eq("by class: only your summer and roles", parseDigest(BY_CLASS).filter((p) => wanted(p, 2028, ["ib"])).map((p) => p.key), ["stout", "citi", "barclays", "barclays", "moelis"]);

// Layout 2: "Firm (n): … positions in …".
const RECAP = `Summer 2028 investment banking recruiting continues.
Two firms posted their first Summer 2028 applications since our last update:
* **Ducera Partners (3):** Investment Banking Summer Analyst positions in Los Angeles, New York, and San Francisco.
* **Lazard:** Added an Investment Banking Summer Analyst position in Houston, following its earlier postings in New York and Chicago.
* **Rothschild:** Added a Sales & Trading Summer Analyst position in New York. The firm previously opened its Investment Banking Summer Analyst application in Boston.
**What's Next?**
* **Barclays:** its Summer 2028 Investment Banking Summer Analyst application is expected on November 23.`;
eq("recap: offices from the sentence, only what's new, nothing expected", short(RECAP), ["ducera 2028 NY+SF+LA", "lazard 2028 TX", "rothschild 2028 NY"]);
eq("recap: a sales & trading posting isn't an opening", parseDigest(RECAP).filter((p) => wanted(p, 2028, ["ib"])).map((p) => p.key), ["ducera", "lazard"]);

// Layout 3: a sentence, then bare firm names.
const BARE = `The Summer 2028 recruiting cycle is gaining momentum.
Two firms have posted their Houston-only Investment Banking Summer Analyst positions:
* Baird
* PJT Partners`;
eq("bare names take the sentence above", short(BARE), ["baird 2028 TX", "pjt 2028 TX"]);
eq("an article lists nothing", short("What does an analyst do in 2028?\n* **Sell-side M&A:** How analysts support companies.\n* **Summer analysts:** What interns do."), []);
eq("no year anywhere = left out", short("* **Lazard** posted an Investment Banking Summer Analyst application – NYC"), []);

// Roles.
eq(
  "roles for investment banking",
  ["2028 Investment Banking Summer Analyst", "2028 Summer Analyst Program - M&A (Dallas)", "2028 Summer Financial Analyst - Power, Utilities & Renewables", "2028 Valuation Advisory Summer Analyst", "2028 Capital Markets, Global Markets Sales & Trading Summer Analyst", "2028 Corporate Banking Summer Analyst", "2028 Private Equity Summer Analyst", "2028 Corporate, Investment Banking and Markets (CIB&M) Summer Analyst Program - Global Markets"].map((t) => isOpeningRole(t)),
  [true, true, true, false, false, false, false, false],
);
eq("private equity counts when you recruit for it", isOpeningRole("2028 Private Equity Summer Analyst", ["pe"]), true);
eq("Early Careers in the title is still a summer analyst program", [programKind({ role: "2028 Investment Banking Summer Internship – Early Careers" }), programKind({ role: "2027 Early Careers Insight Day" })], ["sa", "insight"]);
eq("insight programs never count", wanted({ key: "x", firm: "X", title: "2028 Investment Banking Sophomore Summer Analyst", summer: 2028, offices: ["NY"] }, 2028, ["ib"]), false);

// Offices.
eq("offices", [officesIn("NYC, LA"), officesIn("Menlo Park, CA"), officesIn("2 Locations"), officesIn(""), officesIn("Boston")], [["NY", "LA"], ["SF"], ["?"], ["?"], ["boston"]]);
eq("your offices", [officeFits("TX", ["SF", "NY"]), officeFits("?", ["SF"]), officeFits("boston, ma", ["boston"]), officeFits("toronto", []), officeFits("boston", [])], [false, true, true, false, true]);

// Career boards.
const board = (title: string, location?: string) => postingFromBoard("wells fargo", "Wells Fargo", { title, location });
eq("board: city from the location, else the title, else unknown", [board("2028 IB Summer Analyst", "New York, NY")?.offices, board("Investment Banking, Summer Analyst, San Francisco Technology - US, 2028", "2 Locations")?.offices, board("2028 IB Summer Analyst Program – San Francisco", "UCM - San Francisco")?.offices, board("2028 IB Summer Analyst", "Madison Ave Corp")?.offices], [["NY"], ["SF"], ["SF"], ["?"]]);
eq("board: class year = the summer before; no year = skipped", [board("Summer 2028 Financial Analyst (Class of 2029)", "New York, NY")?.summer, board("Summer Analyst", "New York, NY")], [2028, undefined]);
eq("board days", [boardDay("Posted Today", "2026-12-22"), boardDay("Posted 6 Days Ago", "2026-12-22"), boardDay("Posted 30+ Days Ago", "2026-12-22"), boardDay(undefined, "2026-12-22")], [{ at: "2026-12-22" }, { at: "2026-12-16" }, { at: "2026-11-22", by: true }, { at: "2026-12-22", by: true }]);

// The book: earliest date per office; the bank's own link kept.
const book: OpeningBook = {};
const ny = { key: "citi", firm: "Citi", title: "2028 IB SA", summer: 2028, offices: ["NY"] };
eq("first sighting", record(book, ny, { at: "2026-12-05", source: "adventis" }), true);
eq("later sighting changes nothing", record(book, ny, { at: "2026-12-08", source: "adventis" }), false);
eq("the board's earlier date wins and brings the link", [record(book, ny, { at: "2026-12-03", source: "board", url: "https://x.example/1" }), book["2028|citi"].at.NY.at], [true, "2026-12-03"]);
record(book, { ...ny, offices: ["TX"] }, { at: "2026-11-10", source: "adventis" });
const citi: WatchedBank = { key: "citi", name: "Citi" };
eq("only your offices count", [openingFor(book, 2028, citi, ["NY", "SF"])?.at, openingFor(book, 2028, citi, ["SF"]), openingFor(book, 2028, { ...citi, offices: ["TX"] }, ["NY"])?.at, openingFor(book, 2027, citi, [])], ["2026-12-03", undefined, "2026-11-10", undefined]);

// The text.
const row = (name: string, at: string, more: Partial<WatchedBank> = {}, by?: boolean) => ({ bank: { key: name.toLowerCase(), name, ...more }, o: { at, by, title: "t", source: "adventis" as const, offices: ["NY"] } });
const t = openingsText([row("Piper Sandler", "2026-12-21", { people: ["Marlene (referred you)", "Kevin"] }), row("Citi", "2026-12-03"), row("BMO", "2026-11-22", {}, true)], { summer: 2028, today: "2026-12-22", app: "https://c.example" });
eq("title names who opened", t.title, "Coverage: Piper Sandler opened");
eq("text", t.text, "🔔 *Piper Sandler opened its Summer 2028 SA* (NY), 12/21: you haven't applied. You've talked to Marlene (referred you) and Kevin.\nhttps://c.example/bank?key=piper%20sandler\n\n📂 *Already open for Summer 2028, not applied yet:* Citi (12/3), BMO (by 11/22)\n\nhttps://c.example/process?view=bank");
const many = openingsText(Array.from({ length: 60 }, (_, i) => row(`Bank Number ${i}`, i % 2 ? "2026-12-22" : "2026-12-01")), { summer: 2028, today: "2026-12-22", app: "https://c.example" });
const shown = (many.text.match(/Bank Number \d+/g) ?? []).length;
eq("a long list stays under 1,400 characters and counts the rest", [many.text.length <= 1400, shown + Number(many.text.match(/\+(\d+) more/)?.[1])], [true, 60]);
eq("no texts at night", [7, 8, 21, 22].map(quietHour), [true, false, false, true]);

// What the dashboard pushes.
const contact = (id: string, name: string, bank: string, more: Partial<Contact> = {}) => ({ id, name, bank, email: "", position: "", location: "NY", region: "NY", team: "", linkedin: "", comment: "", status: "new", source: "manual", followUps: 0, history: [], ...more }) as unknown as Contact;
const contacts = [contact("1", "Kevin Zhu", "Piper Sandler", { status: "replied", sentAt: "2026-10-01T00:00:00Z", repliedAt: "2026-10-02T00:00:00Z" }), contact("2", "Ann Lee", "Citi"), contact("3", "Bo Ray", "Lazard"), contact("4", "Cy Fox", "Blackstone")];
const coverage = { hidden: [], added: [{ name: "Blackstone", tier: "Private Equity", source: "you" }], includeStarter: false, deskPick: { citi: ["SF|Tech"] } } as unknown as CoverageSettings;
const jobs = [{ id: "j", company: "Lazard", role: "2028 Investment Banking Summer Analyst", status: "submitted", url: "", summer: 2028 }] as unknown as JobApplication[];
const rows = buildCoverage({ contacts, tables: [], targets: [], coverage, banks: {}, followUp: { livePerBank: 2, firstAfterDays: 7, nextAfterDays: 7, maxFollowUps: 2, moveOnAfterDays: 7 } as never });
const args = { rows, coverage, contacts, jobs, boards: [{ kind: "greenhouse" as const, board: "lazard", company: "Lazard" }, { kind: "greenhouse" as const, board: "other", company: "Other" }], taste: null, sectors: ["ib" as const], summer: 2028 };
const w = openingsWatch(args);
const bank = (k: string) => w.banks.find((b) => b.key === k);
eq("your banks, no funds unless you recruit for them", [w.banks.map((b) => b.key).sort(), openingsWatch({ ...args, sectors: ["ib", "pe"] }).banks.some((b) => b.key === "blackstone")], [["citi", "lazard", "piper sandler"], true]);
eq("applied, people and the offices you picked", [bank("lazard")?.applied, bank("piper sandler")?.people, bank("citi")?.offices, bank("citi")?.applied], [true, ["Kevin"], ["SF"], undefined]);
eq("boards: the checked Workday site and the ones Find jobs learned, only for your banks", w.boards.map((b) => b.key).sort(), ["citi", "lazard"]);
eq("the server accepts it", SyncBody.safeParse({ tz: "America/Los_Angeles", sends: [], openings: w }).success, true);
eq("a board on another host is refused", SyncBody.safeParse({ tz: "x", sends: [], openings: { ...w, boards: [{ key: "citi", board: { kind: "workday", host: "evil.example.com", tenant: "a", site: "b" } }] } }).success, false);

// Back on the dashboard.
const found = [{ key: "citi", at: "2026-12-03", title: "2028 IB SA", source: "board" as const }];
eq("opened dates: earlier wins, yours stays", [openedPatch({}, found).citi?.at, openedPatch({ citi: { at: "2026-12-10", source: "manual" } }, found), openedPatch({ citi: { at: "2026-12-01", source: "posting" } }, found), openedPatch({ citi: { at: "2026-12-15", source: "applied", by: true } }, found).citi?.source], ["2026-12-03", {}, {}, "posting"]);

console.log(failed ? `\n${failed} failed` : "\nAll opening-alert checks passed.");
process.exit(failed ? 1 : 0);
