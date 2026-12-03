/** npm run check:apprecords — one record per application from jobs, emails, the sheet and the Process board (lib/appRecords.ts). */
import { buildRecords, decide, sheetStage, stageCounts, type RecordInput } from "../src/lib/appRecords";
import type { JobApplication } from "../src/lib/apply";

let failed = 0;
const ok = (cond: unknown, msg: string) => {
  if (!cond) failed++;
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
};

const job = (p: Partial<JobApplication> & { company: string }): JobApplication => ({ id: p.company + (p.role ?? ""), role: "2028 Investment Banking Summer Analyst", url: "https://x.wd1.myworkdayjobs.com/a", status: "submitted", createdAt: "2026-10-01T12:00:00Z", ...p });
const base: RecordInput = { jobs: [], sheetApps: [], board: {}, targetSummer: 2028 };
const one = (p: Partial<RecordInput>) => buildRecords({ ...base, ...p });

let r = one({ jobs: [job({ company: "Evercore", emails: [{ id: "1", kind: "confirmation", at: "2026-10-02T12:00:00Z", subject: "Thank you for applying" }] })] });
ok(r.length === 1 && r[0].stage === "confirmed" && r[0].from?.source === "email" && r[0].submittedAt === "2026-10-02T12:00:00Z", "confirmation email → Confirmed, dated");

r = one({ jobs: [job({ company: "Evercore", emails: [{ id: "1", kind: "confirmation", at: "2026-10-02T12:00:00Z", subject: "Thanks" }, { id: "2", kind: "interview", at: "2026-11-02T12:00:00Z", subject: "Evercore Superday Invitation" }] })] });
ok(r[0].stage === "superday" && r[0].next === "Prep for the superday", "a superday invite reads as Superday, with the next step");

r = one({ jobs: [job({ company: "Lazard", status: "interview", emails: [{ id: "2", kind: "interview", at: "2026-11-02T12:00:00Z", subject: "First round" }, { id: "3", kind: "rejection", at: "2026-11-20T12:00:00Z", subject: "Update on your application" }] })] });
ok(r[0].stage === "rejected" && !r[0].conflict, "a rejection after the interview ends it");

r = one({ jobs: [job({ company: "Lazard", emails: [{ id: "3", kind: "rejection", at: "2026-11-20T12:00:00Z", subject: "Update" }] })], board: { lazard: "superday" } });
ok(r[0].stage === "rejected" && /Process board shows Superday/.test(r[0].conflict ?? ""), "board says Superday, email says rejected → flagged");

r = one({ jobs: [job({ company: "Moelis", manual: { stage: "interview", at: "2026-11-01T12:00:00Z" }, emails: [{ id: "3", kind: "rejection", at: "2026-11-20T12:00:00Z", subject: "Update" }] })] });
ok(r[0].stage === "interview" && r[0].from?.source === "you" && /since then email says rejected/.test(r[0].conflict ?? ""), "your status wins; newer news is pointed out");

r = one({ jobs: [job({ company: "Moelis", manual: { stage: "superday", at: "2026-11-25T12:00:00Z" }, emails: [{ id: "2", kind: "interview", at: "2026-11-02T12:00:00Z", subject: "First round" }] })] });
ok(r[0].stage === "superday" && !r[0].conflict, "older news doesn't flag your status");

r = one({ sheetApps: [{ firm: "Jefferies", apps: [{ program: "Summer Analyst", submitted: "10/15/2026", status: "IN PROCESS", location: "SF", sheet: "APP ('27)", row: 14 }] }] });
ok(r.length === 1 && r[0].stage === "submitted" && r[0].sheet?.row === 14 && r[0].submittedAt?.startsWith("2026-10-15"), "sheet row only → Submitted, date from the sheet");

r = one({ jobs: [job({ company: "Jefferies", status: "confirmed", sheetRef: { sheet: "APP ('27)", row: 14 } })], sheetApps: [{ firm: "Jefferies", apps: [{ program: "Summer Analyst", submitted: "10/15/2026", status: "IN PROCESS", location: "SF", sheet: "APP ('27)", row: 14 }] }] });
ok(r.length === 1 && r[0].jobIds.length === 1 && r[0].stage === "confirmed", "job and its sheet row are one record");

r = one({ jobs: [job({ company: "J.P. Morgan" }), job({ company: "JPMorgan Chase", role: "Sophomore Insight Day 2027", status: "confirmed" })] });
ok(r.length === 2 && r.some((x) => x.kind === "insight") && r.some((x) => x.kind === "sa"), "insight program is its own record (same bank)");

r = one({ board: { houlihanlokey: "first" }, bankNames: { houlihanlokey: "Houlihan Lokey" } });
ok(r.length === 1 && r[0].firm === "Houlihan Lokey" && r[0].stage === "interview", "board-only bank → a record");
r = one({ board: { "2027|ms": "first", ms: "networking" } });
ok(r.length === 0, "the other summer's board and Networking say nothing about an application");

r = one({ jobs: [job({ company: "Citi", addedBy: "ai" })] });
ok(r.length === 0, "AI-added jobs you haven't kept aren't applications");

const both = decide([
  { source: "email", stage: "offer", at: "2026-11-30T00:00:00Z", label: "Offer" },
  { source: "sheet", stage: "rejected", label: "REJECTED" },
]);
ok(!!both.conflict && /offer.*rejected/i.test(both.conflict), "offer and rejection both → flagged");

const again = decide([
  { source: "email", stage: "rejected", at: "2026-10-01T00:00:00Z", label: "No" },
  { source: "email", stage: "interview", at: "2026-11-01T00:00:00Z", label: "Interview for another program" },
]);
ok(again.stage === "interview", "an interview after an old rejection means it's going again");

ok(sheetStage("Rejected 11/2", "") === "rejected" && sheetStage("", "10/3/2026") === "submitted" && sheetStage("", "OOPS") === undefined && sheetStage("INTERVIEWING", "") === "interview", "sheet status words");

const c = stageCounts(one({ jobs: [job({ company: "A", status: "offer" }), job({ company: "B", status: "interview" }), job({ company: "C", status: "rejected" }), job({ company: "D", status: "submitted" })] }));
ok(c.offers === 1 && c.interviewing === 1 && c.closed === 1 && c.open === 2, "counts: open / interviewing / offers / closed");

console.log(failed ? `\n${failed} failed` : "\nAll application-record checks passed.");
process.exit(failed ? 1 : 0);
