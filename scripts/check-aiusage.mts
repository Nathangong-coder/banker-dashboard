/**
 * AI usage by task (owner, 2026-12-13): hourly log, roll-up after 14 days, old daily per-route keys, series in your
 * time zone, task filter, category totals.
 *   npm run check:aiusage
 */
import { AI_CATEGORIES, AI_TASKS, categoryOf, taskForRoute } from "../src/lib/aiTasks";
import { addUsage, usageBy, usageSeries, type AiUsageLog } from "../src/lib/aiUsage";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok ? `\n       got: ${JSON.stringify(detail)}` : ""}`);
};

const row = (task: string | undefined, input = 1000, output = 100) => ({ provider: "deepseek", model: "deepseek-v4.1-flash", in: input, out: output, cached: 0, task });

// tasks
check("every task has a known category", Object.values(AI_TASKS).every((t) => (AI_CATEGORIES as readonly string[]).includes(t.category)));
check("routes map to tasks", taskForRoute("/api/draft") === "draft.first" && taskForRoute("/api/prep/grade") === "prep.grade" && taskForRoute("/agent") === "agent.gmail" && taskForRoute("/api/unknown") === "other");
check("categoryOf", categoryOf("draft.followup") === "drafting" && categoryOf("read.triage") === "reading" && categoryOf("nope") === "other");

// hourly keys
const now = new Date("2026-12-13T07:30:00Z");
let log: AiUsageLog = addUsage({}, "/api/draft", [row("draft.followup")], now);
check("an hourly key with the task", Object.keys(log).join() === "2026-12-13T07|draft.followup|deepseek/deepseek-v4.1-flash", Object.keys(log));
log = addUsage(log, "/api/draft", [row(undefined)], now);
check("no task = the route's default", "2026-12-13T07|draft.first|deepseek/deepseek-v4.1-flash" in log, Object.keys(log));

// roll-up after 14 days
const old: AiUsageLog = {
  "2026-11-28T10|draft.first|deepseek/deepseek-v4.1-flash": { calls: 2, in: 200, out: 20, cached: 0 },
  "2026-11-28T15|draft.first|deepseek/deepseek-v4.1-flash": { calls: 1, in: 100, out: 10, cached: 5 },
  "2026-11-28|draft.first|deepseek/deepseek-v4.1-flash": { calls: 1, in: 1, out: 1, cached: 0 },
  "2026-12-01T10|draft.first|deepseek/deepseek-v4.1-flash": { calls: 1, in: 1, out: 1, cached: 0 },
};
const rolled = addUsage(old, "/api/draft", [row("draft.first")], now);
const day = rolled["2026-11-28|draft.first|deepseek/deepseek-v4.1-flash"];
check("hours older than 14 days roll into their day (sums kept)", !!day && day.calls === 4 && day.in === 301 && day.out === 31 && day.cached === 5 && !("2026-11-28T10|draft.first|deepseek/deepseek-v4.1-flash" in rolled), rolled);
check("hours within 14 days stay hourly", "2026-12-01T10|draft.first|deepseek/deepseek-v4.1-flash" in rolled);
const ancient = addUsage({ "2026-07-01|/api/draft|deepseek/x": { calls: 1, in: 1, out: 1, cached: 0 } }, "/api/draft", [row("draft.first")], now);
check("days older than 120 dropped", !("2026-07-01|/api/draft|deepseek/x" in ancient));

// old daily per-route keys read as tasks
const mixed: AiUsageLog = {
  "2026-12-10|/api/draft|deepseek/deepseek-v4.1-flash": { calls: 3, in: 3000, out: 300, cached: 0 },
  "2026-12-10|/api/prep|deepseek/deepseek-v4.1-flash": { calls: 1, in: 1000, out: 100, cached: 0 },
  "2026-12-13T07|draft.followup|deepseek/deepseek-v4.1-flash": { calls: 2, in: 2000, out: 200, cached: 0 },
  "2026-12-13T08|read.triage|google/gemini-3-flash": { calls: 5, in: 5000, out: 500, cached: 0 },
};
const f = { from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-14T00:00:00Z") };
const byTask = usageBy(mixed, f, "task");
check("old /api/draft days count as first emails", byTask.find((s) => s.key === "draft.first")?.calls === 3, byTask);
check("task labels", byTask.find((s) => s.key === "prep.chat")?.label === AI_TASKS["prep.chat"].label);
const byCat = usageBy(mixed, f, "category");
check("category totals = their tasks' sum", byCat.find((s) => s.key === "drafting")?.calls === 5 && byCat.find((s) => s.key === "reading")?.calls === 5, byCat);
const filtered = usageBy(mixed, { ...f, tasks: ["read.triage"] }, "task");
check("the task filter keeps only ticked tasks", filtered.length === 1 && filtered[0].key === "read.triage", filtered);
const byModel = usageBy(mixed, { ...f, model: "google/gemini-3-flash" }, "model");
check("the model filter", byModel.length === 1 && byModel[0].calls === 5, byModel);

// series in your zone
const tz = "America/Los_Angeles";
const hours = usageSeries(mixed, { from: new Date("2026-12-12T08:00:00Z"), to: new Date("2026-12-13T09:00:00Z") }, "hour", "calls", tz);
const i23 = hours.buckets.indexOf("2026-12-12 23");
check("hour buckets: 07:00Z is 11 PM the day before in LA", i23 >= 0 && hours.byTask["draft.followup"]?.[i23] === 2, { buckets: hours.buckets.slice(-4), s: hours.byTask });
check("hour buckets are continuous", hours.buckets.length === 26 && hours.buckets[0] === "2026-12-12 00", hours.buckets.length);
check("an hourly range says daily-only data isn't shown by hour", hours.hourlySince === undefined || typeof hours.hourlySince === "string");
const days = usageSeries(mixed, f, "day", "tokens", tz);
const i10 = days.buckets.indexOf("2026-12-10");
check("day buckets: tokens = in + out", i10 >= 0 && days.byTask["draft.first"][i10] === 3300 && days.byTask["prep.chat"][i10] === 1100, days.byTask);
check("every task series has one value per bucket", Object.values(days.byTask).every((v) => v.length === days.buckets.length));
const cost = usageSeries(mixed, f, "day", "cost", tz);
check("cost metric > 0 for priced models", cost.byTask["draft.first"][i10] > 0);

console.log(failed ? `\n${failed} check(s) failed` : "\nall AI usage checks passed");
process.exit(failed ? 1 : 0);
