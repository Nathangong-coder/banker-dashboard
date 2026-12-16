/**
 * Follow-up timing (owner, 2026-12-15: "within 5 days it starts showing up to be able to draft, within 6 it warns and
 * within 7 it starts fully sending notifications"), smart follow-up lines and the follow-up alerts.
 *   npm run check:followtiming
 */
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { followUpStage, nextAction, stageDays } from "../src/lib/followups";
import { smartFollowUpLines, withSmartLines } from "../src/lib/followUpSmart";
import { alertText, newlyDue } from "../src/lib/followUpAlerts";
import { todoItems } from "../src/lib/todoList";
import { deskStats, targetDesks } from "../src/lib/bankDesks";
import type { Contact, Settings } from "../src/lib/types";
import type { JobApplication } from "../src/lib/apply";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const DAY = 86_400_000;
const now = new Date();
/** Local noon N days ago: whole days apart however late in the day the check runs. */
const daysAgo = (n: number) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12, 0);
  return d.toISOString();
};
const fu: Settings["followUp"] = { ...DEFAULT_SETTINGS.followUp };
const person = (id: string, days: number, extra: Partial<Contact> = {}): Contact => ({
  id, name: `Person ${id}`, firstName: "Pat", lastName: id, bank: "JP Morgan", region: "SF", location: "SF", team: "Tech",
  position: "Analyst", email: `${id}@jpmorgan.com`, linkedin: "", comment: "", status: "sent", source: "manual", followUps: 0, history: [],
  sentAt: daysAgo(days), lastTouchAt: daysAgo(days), lastEmailedAt: daysAgo(days), ...extra,
});

/* ---- Stages: days since your last email ---- */
check("defaults: draft from day 5, warn from day 6, due (notify) on day 7", JSON.stringify(stageDays(fu, 1)) === JSON.stringify({ draft: 5, warn: 6, due: 7 }), stageDays(fu, 1));
check("follow-up #2 keeps the same lead (nextAfterDays 9 → 7 / 8 / 9)", JSON.stringify(stageDays({ ...fu, nextAfterDays: 9 }, 2)) === JSON.stringify({ draft: 7, warn: 8, due: 9 }), stageDays({ ...fu, nextAfterDays: 9 }, 2));
check("your own numbers win (draft 3, warn 4)", JSON.stringify(stageDays({ ...fu, draftFromDays: 3, warnFromDays: 4 }, 1)) === JSON.stringify({ draft: 3, warn: 4, due: 7 }));
check("nonsense numbers are kept in order (warn never after due, draft never after warn)", (() => { const s = stageDays({ ...fu, draftFromDays: 9, warnFromDays: 12 }, 1); return s.draft <= s.warn && s.warn <= s.due; })(), stageDays({ ...fu, draftFromDays: 9, warnFromDays: 12 }, 1));
check("day 4: nothing yet", followUpStage(person("a", 4), fu, now) === null, followUpStage(person("a", 4), fu, now));
check("day 5: ready to draft", followUpStage(person("b", 5), fu, now)?.stage === "draft", followUpStage(person("b", 5), fu, now));
check("day 6: warn", followUpStage(person("c", 6), fu, now)?.stage === "warn", followUpStage(person("c", 6), fu, now));
check("day 7: due", followUpStage(person("d", 7), fu, now)?.stage === "due", followUpStage(person("d", 7), fu, now));
check("day 12: still due (late)", followUpStage(person("e", 12), fu, now)?.stage === "due");
check("nextAction marks the early ones but keeps them not due", (() => { const a = nextAction(person("b", 5), fu, undefined, now); return a.stage === "draft" && !a.isDue; })(), nextAction(person("b", 5), fu, undefined, now));
check("a reply stops it", followUpStage(person("f", 6, { status: "replied", repliedAt: daysAgo(1) }), fu, now) === null);
check("a follow-up already scheduled stops it", followUpStage(person("g", 6, { scheduledAt: new Date(now.getTime() + DAY).toISOString() }), fu, now) === null);
check("follow-ups used up: nothing to draft", followUpStage(person("h", 6, { followUps: 2 }), fu, now) === null);

/* ---- Where they show ---- */
const jpm = [person("b", 5), person("c", 6), person("d", 7), person("a", 4)];
const items = todoItems(jpm, {}, fu, undefined, now.getTime());
const fuItems = items.filter((i) => i.kind === "follow_up");
check("To-do lists day 5, 6 and 7 (not day 4)", fuItems.map((i) => i.c!.id).sort().join() === "b,c,d", fuItems.map((i) => [i.c!.id, i.why]));
check("To-do says why: 'ready to draft' on day 5, 'due tomorrow' on day 6", /ready to draft/i.test(fuItems.find((i) => i.c!.id === "b")!.why) && /due tomorrow/i.test(fuItems.find((i) => i.c!.id === "c")!.why), fuItems.map((i) => i.why));
const desks = targetDesks([{ office: "SF", team: "Tech" }]);
const ds = deskStats(jpm, desks[0], desks, 2, (c) => nextAction(c, fu, undefined, now), now.getTime());
check("bank desk To do: day 7 first, then day 6, then day 5", ds.todo.map((t) => t.c.id).join() === "d,c,b", ds.todo.map((t) => [t.c.id, t.what]));
check("bank desk To do marks the early ones", ds.todo.find((t) => t.c.id === "b")?.soon === "draft" && ds.todo.find((t) => t.c.id === "c")?.soon === "warn" && !ds.todo.find((t) => t.c.id === "d")?.soon, ds.todo);
check("desk 'due' list is still only the ones due", ds.due.map((c) => c.id).join() === "d", ds.due.map((c) => c.id));

/* ---- Smart lines: facts from your data only ---- */
const job = (extra: Partial<JobApplication>): JobApplication => ({ id: "j1", company: "J.P. Morgan", role: "2028 Investment Banking Summer Analyst", url: "", status: "submitted", createdAt: daysAgo(3), submittedAt: daysAgo(3), ...extra });
const david = person("david", 5);
const lines = smartFollowUpLines(david, { jobs: [job({})] });
check("applied to their firm since your last email → one line, with why", lines.length === 1 && lines[0].id === "applied" && /applied/i.test(lines[0].text) && /Summer Analyst/.test(lines[0].text) && !!lines[0].why, lines);
check("applied BEFORE your last email: nothing new to say", smartFollowUpLines(david, { jobs: [job({ submittedAt: daysAgo(9), createdAt: daysAgo(9) })] }).length === 0);
check("another firm's application: nothing", smartFollowUpLines(david, { jobs: [job({ company: "Goldman Sachs" })] }).length === 0);
check("only saved, not applied: nothing", smartFollowUpLines(david, { jobs: [job({ status: "saved", submittedAt: undefined })] }).length === 0);
check("an AI-added job you never kept: nothing", smartFollowUpLines(david, { jobs: [job({ addedBy: "ai" })] }).length === 0);
const tpl = "Hi David,\n\nI hope you're having a pleasant day! I just wanted to follow up on my last email.\n\nWould you be willing to chat?\n\nRegards,\nNathan";
const smart = withSmartLines(tpl, lines);
check("the line joins the follow-up paragraph; greeting, ask and sign-off untouched", smart.startsWith("Hi David,\n\nI hope you're having a pleasant day! I just wanted to follow up on my last email. Since") && smart.endsWith("\n\nWould you be willing to chat?\n\nRegards,\nNathan"), smart);
check("no lines = your template word for word", withSmartLines(tpl, []) === tpl);
check("a line is never added twice", withSmartLines(smart, lines) === smart, withSmartLines(smart, lines));

/* ---- Alerts: once per person per follow-up, on the day it's due ---- */
const fresh = newlyDue(jpm, {}, fu, {}, now);
check("alerts: only the day-7 one", fresh.map((x) => x.c.id).join() === "d", fresh.map((x) => x.c.id));
const sent = Object.fromEntries(fresh.map((x) => [x.key, now.toISOString()]));
check("alerts: not again once sent", newlyDue(jpm, {}, fu, sent, now).length === 0);
const again = newlyDue([person("d", 7, { followUps: 1, lastEmailedAt: daysAgo(7) })], {}, fu, sent, now);
check("alerts: the next follow-up is a new alert", again.length === 1 && again[0].key !== fresh[0].key, again.map((x) => x.key));
const t = alertText([...fresh, ...newlyDue([person("x", 9), person("y", 8)], {}, fu, {}, now)]);
check("alert text: count in the title, one line per person with bank", /3 follow-ups due/.test(t.title) && t.message.split("\n").length === 3 && t.message.includes("JP Morgan"), t);

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
