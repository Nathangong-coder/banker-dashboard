/**
 * One next step per person (docs/superpowers/specs/2026-12-18-one-job-per-page.md, R4): every to-do lands in exactly
 * one queue (Today / Send emails), anything on its way only on Scheduled, and first emails ready to write are none of
 * those. Made-up people, the real todoItems.
 *   npm run check:queues
 */
import { todoItems } from "../src/lib/todoList";
import { queueCounts, splitQueues, firstEmailsReady } from "../src/lib/queues";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { stageCards } from "../src/lib/stageDashboard";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const now = new Date("2026-12-18T15:00:00").getTime();
const daysAgo = (n: number, h = 10) => new Date(new Date(now - n * 86_400_000).setHours(h, 0, 0, 0)).toISOString();
const daysAhead = (n: number) => new Date(now + n * 86_400_000).toISOString();

let n = 0;
const person = (name: string, extra: Partial<Contact>): Contact => ({
  id: `m:${++n}`,
  name,
  firstName: name.split(" ")[0],
  lastName: name.split(" ")[1] ?? "",
  bank: "Made Up Partners",
  region: "SF",
  location: "SF",
  position: "Analyst",
  email: `${name.toLowerCase().replace(" ", ".")}@madeup.example`,
  emailSource: "apollo",
  emailStatus: "verified",
  linkedin: "",
  comment: "",
  status: "new",
  source: "manual",
  followUps: 0,
  history: [],
  ...extra,
});

const replyOwed = person("Riley Reply", { status: "replied", sentAt: daysAgo(17), lastEmailedAt: daysAgo(8), repliedAt: daysAgo(2), lastHeardAt: daysAgo(2) });
const followDue = person("Fran Follow", { status: "sent", sentAt: daysAgo(10) });
const followSoon = person("Sam Soon", { status: "sent", sentAt: daysAgo(5) });
const followScheduled = person("Gail Gmail", { status: "sent", sentAt: daysAgo(10), scheduledAt: daysAhead(1) });
const firstScheduled = person("Fay First", { status: "drafted", draft: { subject: "Hi", body: "Hi Fay", gmailDraftId: "d1", createdAt: daysAgo(1) }, scheduledAt: daysAhead(1) });
const fresh = person("Nia New", {});
const vp = person("Victor Vice", { position: "Vice President" });
const guessOnly = person("Gus Guess", { emailSource: undefined, emailStatus: undefined, email: "" });

const contacts = [replyOwed, followDue, followSoon, followScheduled, firstScheduled, fresh, vp, guessOnly];
const items = todoItems(contacts, {}, DEFAULT_SETTINGS.followUp, undefined, now);
const q = splitQueues(items, contacts, now);
const ready = firstEmailsReady(contacts, now, DEFAULT_SETTINGS);

const where = (c: Contact) => [
  ...q.today.filter((i) => i.c?.id === c.id).map(() => "today"),
  ...q.send.filter((i) => i.c?.id === c.id).map(() => "send"),
  ...q.scheduled.filter((x) => x.id === c.id).map(() => "scheduled"),
  ...ready.filter((x) => x.id === c.id).map(() => "ready"),
];
const expect: [Contact, string[]][] = [
  [replyOwed, ["today"]],
  [followDue, ["send"]],
  [followSoon, ["send"]],
  [followScheduled, ["scheduled"]],
  [firstScheduled, ["scheduled"]],
  [fresh, ["ready"]],
  [vp, []],
  [guessOnly, []],
];
for (const [c, want] of expect) check(`${c.name}: ${want.join(" + ") || "nowhere"}`, JSON.stringify(where(c)) === JSON.stringify(want), where(c));
check("nobody is in two places", contacts.every((c) => where(c).length <= 1), contacts.map((c) => `${c.name}: ${where(c).join("+")}`));

const counts = queueCounts(items, contacts, now, DEFAULT_SETTINGS);
const want = { today: 1, todayWeek: 1, followUpsDue: 1, followUpsSoon: 1, firstEmailsReady: 1, scheduled: 2 };
check("counts", JSON.stringify(counts) === JSON.stringify(want), counts);

// The VP rule off (Settings → Outreach rules) = they're ready too.
const loose = { outreach: { ...(DEFAULT_SETTINGS.outreach ?? {}), allowSenior: true } } as Pick<typeof DEFAULT_SETTINGS, "outreach">;
check("VP+ rule off → the VP is ready", firstEmailsReady(contacts, now, loose).some((c) => c.id === vp.id));

// A reply owed to someone who already has an email on its way to them waits on Scheduled.
const answering = { ...replyOwed, id: "m:answering", scheduledAt: daysAhead(1) };
const q2 = splitQueues(todoItems([answering], {}, DEFAULT_SETTINGS.followUp, undefined, now), [answering], now);
check("reply owed + an email on its way → only on Scheduled", q2.today.length === 0 && q2.scheduled.length === 1, { today: q2.today.map((i) => i.title), scheduled: q2.scheduled.length });

// Today's dashboard (2026-12-19): one card per stage, and its numbers are the queues' numbers (never its own rules).
const cards = stageCards({ items, contacts, jobs: [], jobsToReview: 0, steps: ["first", "applied", "applied", "networking", "watching"], top: [{ key: "gs", name: "Goldman Sachs", open: true }, { key: "ms", name: "Morgan Stanley", open: false }], infoSessions: [], now, settings: DEFAULT_SETTINGS });
check("dashboard: Overview + 6 steps in order", cards.map((c) => c.stage).join() === "0,1,2,3,4,5,6", cards.map((c) => c.stage));
check("dashboard: Overview counts the board's steps", cards[0].stats.map((x) => x.n).join() === "1,2,1" && !!cards[0].next?.text.startsWith("1 of your top 2 have opened"), cards[0]);
check("dashboard: Outreach headline = first emails ready", cards[1].stats[0].n === counts.firstEmailsReady, cards[1].stats[0]);
check("dashboard: Inbox counts the reply owed", cards[3].stats[0].n === 1 && !!cards[3].next?.text.startsWith("Reply to"), cards[3]);
check("dashboard: Follow-ups headline = follow-ups due (scheduled ones left out)", cards[2].stats[0].n === counts.followUpsDue && cards[2].stats[1].n === counts.scheduled, cards[2].stats);

console.log(failed ? `\n${failed} failed` : "\nall queue checks passed");
process.exit(failed ? 1 : 0);
