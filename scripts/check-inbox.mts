/**
 * Inbox cleanup (owner, 2026-12-16: "automatically clean/sort my inbox… archive past convos and leave space for only
 * things that are important/interesting either short-term or from the past"). `sortInbox` decides keep / archive
 * per thread with a reason; nothing is archived without your click.
 *   npm run check:inbox
 */
import { sortInbox, type InboxThread } from "../src/lib/inboxSort";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok ? `\n       got: ${JSON.stringify(detail)}` : ""}`);
};
const now = Date.parse("2026-12-16T18:00:00Z");
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
const t = (id: string, x: Partial<InboxThread>): InboxThread => ({ id, from: "someone@example.com", fromName: "Someone", subject: "Hello", snippet: "", at: ago(10), labels: ["INBOX"], count: 1, ...x });
const person = (id: string, email: string, x: Partial<Contact> = {}): Contact => ({ id, name: id, firstName: id, lastName: "", bank: "Evercore", region: "SF", location: "SF", team: "Tech", position: "Analyst", email, linkedin: "", comment: "", status: "sent", source: "manual", followUps: 0, history: [], ...x });
const contacts = [
  person("Rohan", "rohan.desai@bmo.com", { status: "replied", repliedAt: ago(60), chats: [{ id: "k", at: ago(50), kind: "coffee_chat", notes: "" } as never] }),
  person("Owe", "owe.reply@gs.com", { status: "replied", sentAt: ago(20), lastEmailedAt: ago(20), repliedAt: ago(5), lastHeardAt: ago(5) }),
  person("Cold", "cold.person@ms.com", { status: "ignored", sentAt: ago(40) }),
];
const r = sortInbox(
  [
    t("star", { labels: ["INBOX", "STARRED"], at: ago(90) }),
    t("talked", { from: "rohan.desai@bmo.com", at: ago(60), subject: "Re: coffee chat" }),
    t("owed", { from: "owe.reply@gs.com", at: ago(5), subject: "Re: Fellow Bruin" }),
    t("interview", { from: "lauren.falk@mizuhogroup.com", subject: "2028 San Francisco Second Round Interview", at: ago(2) }),
    t("oldinterview", { from: "x@hl.com", subject: "First Round Interview", at: ago(80) }),
    t("applied", { from: "no-reply@myworkday.com", subject: "Thank you for applying to Wells Fargo", at: ago(3) }),
    t("promo", { labels: ["INBOX", "CATEGORY_PROMOTIONS"], at: ago(1) }),
    t("notif", { from: "notifications@linkedin.com", fromName: "LinkedIn", subject: "You appeared in 9 searches", at: ago(4) }),
    t("new", { labels: ["INBOX", "UNREAD"], at: ago(1) }),
    t("week", { at: ago(4) }),
    t("old", { at: ago(20) }),
    t("cold", { from: "cold.person@ms.com", at: ago(35), subject: "Re: UCLA Student" }),
  ],
  contacts,
  now,
);
const v = Object.fromEntries(r.map((x) => [x.thread.id, x]));
const keep = (id: string) => v[id]?.keep === true;
check("starred stays (any age)", keep("star"), v.star);
check("someone you talked with / who referred you stays (from the past, interesting)", keep("talked"), v.talked);
check("a reply you owe stays", keep("owed") && /reply/i.test(v.owed.reason), v.owed);
check("a recent interview email stays (application next step)", keep("interview"), v.interview);
check("an old interview email is archived", !keep("oldinterview"), v.oldinterview);
check("'thank you for applying' is archived (Coverage tracks the application)", !keep("applied") && v.applied.group === "applied", v.applied);
check("promotions / social are archived even when new", !keep("promo"), v.promo);
check("notifications (LinkedIn, no-reply) are archived", !keep("notif") && v.notif.group === "notification", v.notif);
check("new and unread stays", keep("new"));
check("this week's other mail stays", keep("week"));
check("older than a week with nothing owed is archived", !keep("old") && v.old.group === "old", v.old);
check("a banker who moved on with no reply: archived as a finished conversation", !keep("cold") && v.cold.group === "finished", v.cold);
check("each thread has a reason", r.every((x) => x.reason.length > 3));
check("archive list is ordered: things to archive grouped, newest first inside", r.filter((x) => !x.keep).every((x, i, a) => !i || a[i - 1].group !== x.group || a[i - 1].thread.at >= x.thread.at));

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
