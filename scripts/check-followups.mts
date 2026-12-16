/**
 * Follow-ups overviews + Gmail scheduling hand-off (owner, 2026-11-23): Gmail links, Scheduled rows, overview numbers,
 * the calendar, the hand-off list.
 *   npm run check:followups
 */
import { dayLinks, gmailDraftUrl, gmailSearchUrl, gmailThreadUrl, personQuery } from "../src/lib/gmailLinks";
import { scheduledRows } from "../src/lib/scheduledRows";
import { calendarDays, coldBankPeople, coldByBank, coldDueCount, dayKey, warmByBank } from "../src/lib/followupsOverview";
import { followUpKey, todoBoard, todoGroup, todoItems } from "../src/lib/todoList";
import { canonBank } from "../src/lib/banks";
import { todoFor } from "../src/lib/thinkAbout";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { nextAction } from "../src/lib/followups";
import { confirmHandoff, handoffGroups, handoffItems, handoffsToCheck } from "../src/lib/handoff";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

export const base: Contact = {
  id: "s:JPM:20", name: "Varsha Raghu", firstName: "Varsha", lastName: "Raghu", bank: "JP Morgan", region: "SF", location: "",
  position: "Analyst", email: "varsha@jpmorgan.com", linkedin: "", comment: "", status: "sent", source: "sheet", followUps: 0, history: [],
};

/* ---- Task 1: Gmail links ---- */
const query = (url: string) => decodeURIComponent(url.split("#search/")[1] ?? "");
check("search URL opens Gmail search with the query", gmailSearchUrl("in:scheduled") === "https://mail.google.com/mail/u/0/#search/in%3Ascheduled", gmailSearchUrl("in:scheduled"));
check("thread URL", gmailThreadUrl("18c2a") === "https://mail.google.com/mail/u/0/#all/18c2a");
check("draft URL", gmailDraftUrl("18c2b") === "https://mail.google.com/mail/u/0/#drafts?compose=18c2b");
const pq = personQuery({ ...base, aliases: ["vr@jpmchase.com"] });
check("person query has every address both ways + the name", ["from:varsha@jpmorgan.com", "to:varsha@jpmorgan.com", "from:vr@jpmchase.com", "to:vr@jpmchase.com", '"Varsha Raghu"'].every((x) => pq.includes(x)), pq);
const day = new Date(2026, 10, 10, 15, 0);
const one = dayLinks(day, { to: ["a@gs.com"] });
const start = new Date(2026, 10, 10).getTime() / 1000;
const end = new Date(2026, 10, 11).getTime() / 1000;
check("one person → one link for that local day (epoch seconds)", one.length === 1 && query(one[0]).includes(`after:${start}`) && query(one[0]).includes(`before:${end}`) && query(one[0]).includes("to:a@gs.com"), one);
check("someone who wrote you → from:", query(dayLinks(day, { from: ["b@ms.com"] })[0]).includes("from:b@ms.com"));
const many = dayLinks(day, { to: Array.from({ length: 60 }, (_, i) => `banker.number${i}@goldmansachs.com`) });
check("60 people → several links, none over 1,800 chars", many.length >= 2 && many.every((u) => query(u).length <= 1800), many.map((u) => query(u).length));
check("every address lands in some link", Array.from({ length: 60 }, (_, i) => `banker.number${i}@goldmansachs.com`).every((a) => many.some((u) => query(u).includes(a))));
check("nobody → no link", dayLinks(day, {}).length === 0);

/* ---- Task 3: Scheduled = Gmail's Scheduled folder + Coverage's queue ---- */
const HOUR = 3_600_000;
const at = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
const gItem = (to: string, h: number, labels: string[] = []) => ({ at: at(h), to: [to], subject: "Re: Fellow Bruin", labels, threadId: `t${h}` });
const jane: Contact = { ...base, id: "s:GS:5", name: "Jane Park", email: "jane@gs.com", aliases: ["jpark@gs.com"], bank: "Goldman Sachs" };
const two = scheduledRows([gItem("jane@gs.com", 20), gItem("jane@gs.com", 50)], [jane]);
check("two scheduled emails to one person → two rows", two.length === 2 && two.every((r) => r.contact?.id === jane.id), two.map((r) => r.contact?.id));
check("an alias address still finds the person", scheduledRows([gItem("jpark@gs.com", 5)], [jane])[0]?.contact?.id === jane.id);
const stranger = scheduledRows([gItem("x@ms.com", 5)], [jane]);
check("someone not in the tracker is still a row", stranger.length === 1 && !stranger[0].contact && stranger[0].to === "x@ms.com", stranger);
check("an email already sent (past) is dropped", scheduledRows([gItem("jane@gs.com", -2)], [jane]).length === 0);
const both = scheduledRows([gItem("jane@gs.com", 20)], [{ ...jane, serverSend: { draftId: "d1", sendAt: new Date(Date.parse(at(20)) + 60_000).toISOString(), step: 1, queuedAt: at(-1) } }]);
check("a Coverage send that's the same email Gmail shows → one row", both.length === 1, both);
const cov = scheduledRows([], [{ ...jane, serverSend: { draftId: "d1", sendAt: at(30), step: 2, queuedAt: at(-1) } }]);
check("a Coverage send alone → its own row, via coverage", cov.length === 1 && cov[0].via === "coverage" && cov[0].step === 2, cov);
check("rows come soonest first", scheduledRows([gItem("jane@gs.com", 50), gItem("x@ms.com", 5)], [jane]).map((r) => r.to).join() === "x@ms.com,jane@gs.com");
const never = scheduledRows(undefined, [{ ...jane, scheduledAt: at(10) }]);
check("Gmail never read yet → contacts' own scheduledAt are the Gmail rows", never.length === 1 && never[0].via === "gmail" && never[0].contact?.id === jane.id, never);
check("a HOLD label is flagged", scheduledRows([gItem("jane@gs.com", 5, ["HOLD"])], [jane])[0]?.stop === true);

/* ---- Task 4: overview numbers + calendar ---- */
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const fu = DEFAULT_SETTINGS.followUp;
const mix: Contact[] = [
  { ...base, id: "a", name: "Due Person", bank: "Goldman Sachs", email: "a@gs.com", status: "sent", sentAt: ago(fu.firstAfterDays + 1), lastTouchAt: ago(fu.firstAfterDays + 1) },
  { ...base, id: "b", name: "Cold Person", bank: "Goldman Sachs & Co.", email: "b@gs.com", status: "sent", sentAt: ago(fu.firstAfterDays + 20), lastTouchAt: ago(fu.firstAfterDays + 20) },
  { ...base, id: "c", name: "Draft Person", bank: "Morgan Stanley", email: "c@ms.com", status: "drafted", draft: { subject: "s", body: "b", createdAt: ago(2) } as Contact["draft"] },
  { ...base, id: "d", name: "Fresh Person", bank: "Morgan Stanley", email: "d@ms.com", status: "sent", sentAt: ago(1), lastTouchAt: ago(1) },
];
const ov = coldByBank(mix, {}, fu, []);
check("overview's due total = the nav count, late ones included", ov.totals.due === coldDueCount(mix, {}, fu) && ov.totals.due === 2, { totals: ov.totals, nav: coldDueCount(mix, {}, fu) });
check("more than a week late flagged (still in due)", ov.totals.cold === 1, ov.totals);
check("'Goldman Sachs & Co.' and 'Goldman Sachs' are one bank row", ov.rows.filter((r) => /goldman/i.test(r.bank)).length === 1, ov.rows.map((r) => r.bank));
check("bank rows sorted by total, biggest first", ov.rows[0].total >= ov.rows[ov.rows.length - 1].total);
const schedOv = coldByBank(mix, {}, fu, [{ key: "g1", at: ago(-1), to: "d@ms.com", contact: mix[3], via: "gmail" }]);
check("scheduled emails counted on the person's bank", schedOv.rows.find((r) => /morgan/i.test(r.bank))?.scheduled === 1, schedOv.rows);

const month = new Date(); month.setDate(1);
const emailedDay = new Date(Date.now() - 3 * DAY);
const waiting: Contact = { ...base, id: "w", status: "sent", sentAt: emailedDay.toISOString(), lastTouchAt: emailedDay.toISOString() };
const cal = calendarDays([waiting], new Date(emailedDay.getFullYear(), emailedDay.getMonth(), 1));
check("an email with no reply → green on that day", cal.get(dayKey(emailedDay))?.green.some((c) => c.id === "w") === true, [...cal.keys()]);
const answered: Contact = { ...waiting, id: "r", status: "replied", repliedAt: ago(1), lastHeardAt: ago(1) };
const cal2 = calendarDays([answered], new Date(emailedDay.getFullYear(), emailedDay.getMonth(), 1));
check("they replied since → not green on the old day", !cal2.get(dayKey(emailedDay))?.green.length);
const heardDay = new Date(Date.now() - 2 * DAY);
const owe: Contact = { ...base, id: "o", status: "replied", sentAt: ago(6), lastTouchAt: ago(6), lastEmailedAt: ago(6), repliedAt: heardDay.toISOString(), lastHeardAt: heardDay.toISOString() };
const cal3 = calendarDays([owe], new Date(heardDay.getFullYear(), heardDay.getMonth(), 1));
check("they wrote and you didn't answer → red on that day", cal3.get(dayKey(heardDay))?.red.some((c) => c.id === "o") === true, [...cal3.entries()].map(([k, v]) => [k, v.red.length, v.green.length]));
const done = calendarDays([{ ...owe, handledAt: ago(0) }], new Date(heardDay.getFullYear(), heardDay.getMonth(), 1));
check("'No reply needed' (done by hand) → not red", !done.get(dayKey(heardDay))?.red.length);
const moved = calendarDays([{ ...waiting, status: "ignored" }], new Date(emailedDay.getFullYear(), emailedDay.getMonth(), 1));
check("moved on → not green", !moved.get(dayKey(emailedDay))?.green.length);

const warm = warmByBank([owe, { ...mix[0] }, { ...base, id: "x", name: "Chat Person", bank: "Goldman Sachs", chats: [{ id: "k", at: ago(30), notes: "" } as never], lastEmailedAt: ago(28) }]);
const gs = warm.find((g) => /goldman/i.test(g.bank));
check("warm: only people in a conversation (not cold ones)", warm.flatMap((g) => g.people).every((p) => p.c.id !== "a"), warm.map((g) => g.people.map((p) => p.c.id)));
check("warm: someone who wrote you is listed with what's owed", warm.flatMap((g) => g.people).find((p) => p.c.id === "o")?.owed === "reply");
check("warm: how you know them is said (chat)", /chat/i.test(gs?.people.find((p) => p.c.id === "x")?.how ?? ""), gs?.people);

/* ---- Task 6: the hand-off list (to schedule in Gmail) ---- */
const slot = at(30);
const hs = (state: "waiting" | "scheduled" | "failed", when = slot) => ({ draftId: "r-1", messageId: "m-1", subject: "Re: Fellow Bruin", step: 1, at: when, state, updatedAt: at(-1) });
const waitingJane: Contact = { ...jane, gmailSchedule: hs("waiting") };
const items = handoffItems([waitingJane, { ...jane, id: "y", gmailSchedule: hs("scheduled") }]);
check("only waiting ones are on the list", items.length === 1 && items[0].id === jane.id && items[0].to === "jane@gs.com" && items[0].messageId === "m-1", items);
check("someone queued for Coverage sending is never also handed to Gmail", handoffItems([{ ...waitingJane, serverSend: { draftId: "d", sendAt: slot, step: 1, queuedAt: at(-1) } }]).length === 0);
const near = { at: new Date(Date.parse(slot) + 60_000).toISOString(), to: ["jane@gs.com"], subject: "Re: Fellow Bruin", labels: [], threadId: "t" };
const far = { ...near, at: new Date(Date.parse(slot) + 10 * 60_000).toISOString() };
const ok1 = confirmHandoff([waitingJane], [near]);
check("in Gmail's Scheduled 1 minute off → confirmed", ok1.length === 1 && ok1[0].patch.gmailSchedule?.state === "scheduled", ok1);
check("10 minutes off → not confirmed", confirmHandoff([waitingJane], [far]).length === 0);
check("an alias address confirms too", confirmHandoff([waitingJane], [{ ...near, to: ["jpark@gs.com"] }]).length === 1);
const gone = confirmHandoff([{ ...jane, gmailSchedule: hs("scheduled") }], []);
check("confirmed, then gone from Gmail before its time → back to waiting", gone.length === 1 && gone[0].patch.gmailSchedule?.state === "waiting", gone);
const fixed = confirmHandoff([{ ...jane, gmailSchedule: hs("failed") }], [near]);
check("the extension failed, then you scheduled it in Gmail → confirmed", fixed.length === 1 && fixed[0].patch.gmailSchedule?.state === "scheduled", fixed);
check("failed and not in Gmail → stays failed", confirmHandoff([{ ...jane, gmailSchedule: hs("failed") }], []).length === 0);
check("confirmed and its time passed (it went out) → left alone", confirmHandoff([{ ...jane, gmailSchedule: hs("scheduled", at(-2)) }], []).length === 0);
// Owner, 2026-12-16: Outgoing said "Not scheduled" for emails already sent (Jed Daniels) or sitting in Gmail's
// Scheduled folder at another time than the one Coverage picked.
const sentAlready = confirmHandoff([{ ...jane, followUps: 1, gmailSchedule: hs("failed") }], []);
check("failed, but that follow-up went out since → cleared (no more 'Not scheduled')", sentAlready.length === 1 && sentAlready[0].patch.gmailSchedule === undefined, sentAlready);
const firstSent = confirmHandoff([{ ...jane, sentAt: at(-1), gmailSchedule: { ...hs("failed"), step: 0 } }], []);
check("failed first email that was sent since → cleared", firstSent.length === 1 && firstSent[0].patch.gmailSchedule === undefined, firstSent);
const otherTime = { ...near, at: new Date(Date.parse(slot) + 6 * 3_600_000).toISOString() };
const movedTime = confirmHandoff([{ ...jane, gmailSchedule: hs("failed") }], [otherTime]);
check("failed, but you scheduled it in Gmail at another time → confirmed at Gmail's time", movedTime.length === 1 && movedTime[0].patch.gmailSchedule?.state === "scheduled" && movedTime[0].patch.gmailSchedule?.at === otherTime.at, movedTime);

/* ---- Final review: a draft waiting on the Gmail list counts as handled ---- */
const dueWaiting: Contact = { ...mix[0], gmailSchedule: { draftId: "r", messageId: "m", subject: "", step: 1, at: at(20), state: "waiting", updatedAt: at(-1) } };
check("a follow-up waiting on the Gmail list isn't in Due or the nav count", coldDueCount([dueWaiting], {}, fu) === 0, nextAction(dueWaiting, fu));
check("…and it shows as scheduled", nextAction(dueWaiting, fu).kind === "scheduled");
check("a failed one is due again", coldDueCount([{ ...dueWaiting, gmailSchedule: { ...dueWaiting.gmailSchedule!, state: "failed" } }], {}, fu) === 1);

/* ---- Round 2 (owner, 2026-11-24) ---- */
// Cold calendar: only each person's most recent email.
const twoEmails: Contact = { ...base, id: "t2", status: "followed_up", followUps: 1, sentAt: ago(9), lastTouchAt: ago(2), lastEmailedAt: ago(2) };
const m2 = new Date(Date.now() - 2 * DAY);
const calCold = calendarDays([twoEmails], new Date(m2.getFullYear(), m2.getMonth(), 1), Date.now(), "cold");
const calColdPrev = calendarDays([twoEmails], new Date(new Date(Date.now() - 9 * DAY).getFullYear(), new Date(Date.now() - 9 * DAY).getMonth(), 1), Date.now(), "cold");
check("cold calendar: only the most recent email is green", calCold.get(dayKey(m2))?.green.length === 1 && !calColdPrev.get(dayKey(new Date(Date.now() - 9 * DAY)))?.green.length, [...calCold.keys()]);
// Warm calendar: chat days green; a chat with no follow-up red.
const chatDay = new Date(Date.now() - 3 * DAY);
const chatted: Contact = { ...base, id: "ch", status: "call_scheduled", repliedAt: ago(10), lastHeardAt: ago(10), lastEmailedAt: ago(11), chats: [{ id: "k1", at: chatDay.toISOString(), kind: "coffee_chat", notes: "" } as never] };
const warmCal = calendarDays([chatted], new Date(chatDay.getFullYear(), chatDay.getMonth(), 1), Date.now(), "warm");
check("warm calendar: a chat day is green", warmCal.get(dayKey(chatDay))?.green.some((c) => c.id === "ch") === true, [...warmCal.entries()].map(([k, v]) => [k, v.green.length, v.red.length]));
check("warm calendar: no thank-you since → red on the chat day", warmCal.get(dayKey(chatDay))?.red.some((c) => c.id === "ch") === true);
const thanked = calendarDays([{ ...chatted, lastEmailedAt: ago(2) }], new Date(chatDay.getFullYear(), chatDay.getMonth(), 1), Date.now(), "warm");
check("warm calendar: thanked → green only", thanked.get(dayKey(chatDay))?.green.length === 1 && !thanked.get(dayKey(chatDay))?.red.length);

// Dismissing a nudge.
const dueOne = mix[0];
const key = followUpKey(dueOne)!;
check("a follow-up nudge has a key", !!key && key.startsWith("fu:1:"), key);
check("dismissed follow-up → not due, not counted", coldDueCount([{ ...dueOne, dismissed: [key] }], {}, fu) === 0 && nextAction({ ...dueOne, dismissed: [key] }, fu).isDue === false);
const ownRow = todoFor(owe, Date.now());
check("dismissed reply nudge → gone from the warm list", !!ownRow && todoFor({ ...owe, dismissed: [ownRow.key] }, Date.now()) === null);
check("…until they write again (a new email = a new key)", !!todoFor({ ...owe, dismissed: [ownRow!.key], lastHeardAt: ago(0), repliedAt: ago(0) }, Date.now()));

// The master to-do list.
const tItems = todoItems([owe, dueOne, mix[3]], {}, fu, undefined);
check("to-do: a reply owed and a follow-up due, nothing for someone just emailed", tItems.some((i) => i.kind === "reply" && i.c?.id === "o") && tItems.some((i) => i.kind === "follow_up" && i.c?.id === "a") && !tItems.some((i) => i.c?.id === "d"), tItems.map((i) => `${i.kind}:${i.c?.id}`));
check("to-do: a dismissed follow-up is left out", !todoItems([{ ...dueOne, dismissed: [key] }], {}, fu, undefined).length);
{
  // Your top 10 first inside each group (recruiting taste, owner 2026-12-13).
  const atBank = (c: typeof owe, bank: string, id: string) => ({ ...c, id, bank });
  const a1 = atBank(dueOne, "Piper Sandler", "p1"), a2 = atBank(dueOne, "Goldman Sachs", "g1");
  const taste = { version: 1 as const, updatedAt: "", offices: [], firms: [{ key: "goldman sachs", name: "Goldman Sachs", teams: [] }] };
  const ord = todoItems([a1, a2], {}, fu, undefined, Date.now(), taste).map((i) => i.c?.id);
  check("to-do: a top-10 bank's item comes first in its group", ord[0] === "g1", ord);
}
{
  // To-do as a dashboard (owner, 2026-12-16: "a dashboard of cold & warm outreach to-do processes… make sure it is
  // clear what [a] 'to do' reminder is about"): cold (due / draft ahead), warm (replies / thank-yous / check-ins),
  // and the rest (reminders with where they came from, chats to confirm, referral steps).
  const soonOne = { ...dueOne, id: "soon", sentAt: ago(5), lastTouchAt: ago(5) };
  const found = { ...owe, id: "rem", lastReply: { at: ago(3), messageId: "m9", text: "Busy through December, so reach out in January." } };
  const mine = { r1: { id: "r1", due: new Date().toISOString().slice(0, 10), note: "Send Jane my updated resume", createdAt: ago(1), source: "manual" as const } };
  const items = todoItems([owe, dueOne, soonOne, found], {}, fu, mine, Date.now() + 40 * DAY);
  const b = todoBoard(todoItems([owe, dueOne, soonOne], {}, fu, mine));
  check("board: a follow-up due → cold, due", b.cold.due.some((i) => i.c?.id === "a"), b.cold.due.map((i) => i.c?.id));
  check("board: day 5 → cold, draft ahead", b.cold.soon.some((i) => i.c?.id === "soon"), b.cold.soon.map((i) => i.c?.id));
  check("board: a reply owed → warm, replies", b.warm.reply.some((i) => i.c?.id === "o"), b.warm.reply.map((i) => i.c?.id));
  check("board: your own reminder → reminders, says you added it", b.other.reminders.some((i) => i.source === "You added it"), b.other.reminders);
  const r = items.find((i) => i.kind === "reminder" && i.c?.id === "rem");
  check("board: a found reminder says whose email and quotes it", !!r && /email/.test(r.source ?? "") && /reach out in January/.test(r.quote ?? ""), r);
  check("board: counts", b.counts.cold === b.cold.due.length + b.cold.soon.length && b.counts.warm === b.warm.reply.length + b.warm.thank.length + b.warm.checkIn.length, b.counts);
}
check("to-do groups: yesterday → overdue, today → today, in 3 days → this week", todoGroup(ago(1)) === "overdue" && todoGroup(new Date().toISOString()) === "today" && todoGroup(ago(-3)) === "week");

// Cold by bank: teams and who you emailed.
const cb = coldBankPeople([{ ...mix[0], team: "Tech" }, { ...mix[1], team: "Tech", region: "NY" }, mix[2], owe]);
const gsb = cb.find((b) => /goldman/i.test(b.bank));
check("cold by bank: grouped by office · team, only people you emailed", !!gsb && gsb.teams.length === 2 && gsb.emailed === 2 && !cb.some((b) => b.teams.some((t) => t.people.some((p) => p.c.id === "c"))), gsb?.teams.map((t) => t.label));
{
  // Your top 10 first on the cold and warm overviews (recruiting taste, owner 2026-12-13).
  const last = (list: { bank: string }[]) => canonBank(list[list.length - 1].bank);
  const pick = (k: string) => ({ version: 1 as const, updatedAt: "", offices: [], firms: [{ key: k, name: k, teams: [] }] });
  const cbAll = coldBankPeople([{ ...mix[0], team: "Tech" }, { ...mix[1], team: "Tech", region: "NY" }, mix[2], owe]);
  if (cbAll.length > 1) check("cold overview: a top-10 bank comes first", canonBank(coldBankPeople([{ ...mix[0], team: "Tech" }, { ...mix[1], team: "Tech", region: "NY" }, mix[2], owe], Date.now(), pick(last(cbAll)))[0].bank) === last(cbAll));
  const wAll = warmByBank([owe, { ...base, id: "x", name: "Chat Person", bank: "Goldman Sachs", chats: [{ id: "k", at: ago(30), notes: "" } as never], lastEmailedAt: ago(28) }]);
  if (wAll.length > 1) check("warm overview: a top-10 bank comes first", canonBank(warmByBank([owe, { ...base, id: "x", name: "Chat Person", bank: "Goldman Sachs", chats: [{ id: "k", at: ago(30), notes: "" } as never], lastEmailedAt: ago(28) }], Date.now(), pick(last(wAll)))[0].bank) === last(wAll));
  else check("warm overview has 2 banks to order", false, wAll.map((g) => g.bank));
}
check("cold by bank: each person says where it stands", gsb?.teams.flatMap((t) => t.people).every((p) => /Emailed|Follow-up|Replied|Scheduled/.test(p.state)) === true, gsb?.teams.flatMap((t) => t.people.map((p) => p.state)));

// Editing a person by hand (lib/contactEdit.ts): only what changed, and what you set is marked as yours.
{
  const { editPatch } = await import("../src/lib/contactEdit");
  const { vpPlusWarning } = await import("../src/lib/seniority");
  const base = { ...mix[0], team: "Tech", teamSource: "position", email: "a@gs.com", emailSource: "apollo", emailStatus: "verified", region: "SF", location: "SF" } as Contact;
  check("edit: nothing changed = empty patch", Object.keys(editPatch(base, { name: base.name, email: base.email }).patch).length === 0);
  const t = editPatch(base, { team: "healthcare" }).patch;
  check("edit: a team you type is yours (manual) and normalized", t.teamSource === "manual" && /health/i.test(t.team ?? ""), t);
  const e = editPatch(base, { email: " new@gs.com " }).patch;
  check("edit: a new email is manual, trimmed, old verification cleared", e.email === "new@gs.com" && e.emailSource === "manual" && e.emailStatus === undefined, e);
  const l = editPatch(base, { location: "New York" }).patch;
  check("edit: an office typed moves the region and is yours", l.region === "NY" && l.regionSource === "manual", l);
  const n = editPatch(base, { name: "Smith, Jane" }).patch;
  check("edit: a full name re-splits first / last", n.name === "Jane Smith" && n.firstName === "Jane" && n.lastName === "Smith", n);
  const s = editPatch({ ...base, status: "new", sentAt: undefined, lastTouchAt: undefined }, { status: "sent" });
  check("edit: marking sent with no date dates it today + a history note", !!s.patch.sentAt && !!s.patch.lastTouchAt && s.event?.type === "status");
  const vp = { ...base, position: "Vice President" };
  check("VP rule: blocked without a tie", !vpPlusWarning(vp)?.tie);
  check("VP rule: 'Email them anyway' on the person lifts it", !!vpPlusWarning({ ...vp, seniorOk: new Date().toISOString() })?.tie);
  check("VP rule: the setting turned off lifts it for everyone", !!vpPlusWarning(vp, { ...(await import("../src/lib/outreach")).DEFAULT_OUTREACH_RULES, allowSenior: true })?.tie);
}

// Owner, 2026-12-16: Dhilan / Amanda / Sean Macsween went out from Gmail's Scheduled folder at 9 AM but stayed on
// Scheduled as "failed" (nothing re-read their conversation). A hand-off whose time passed with no sent email seen
// gets its conversation read.
{
  const now = Date.parse("2026-12-16T18:30:00Z");
  const g = (state: "waiting" | "failed" | "scheduled", at: string, step = 2) => ({ draftId: "d", messageId: "m", subject: "", step, at, state, updatedAt: "2026-12-16T06:01:00Z" });
  const people = [
    { ...base, id: "dhilan", status: "followed_up" as const, followUps: 1, gmailSchedule: g("failed", "2026-12-16T17:02:00Z") },
    { ...base, id: "sean", status: "drafted" as const, sentAt: undefined, followUps: 0, gmailSchedule: g("failed", "2026-12-16T17:01:00Z", 0) },
    { ...base, id: "goomer", status: "sent" as const, followUps: 0, gmailSchedule: g("scheduled", "2026-12-17T02:01:00Z", 1) },
    { ...base, id: "done", status: "followed_up" as const, followUps: 2, gmailSchedule: g("failed", "2026-12-16T17:03:00Z") },
    { ...base, id: "old", status: "followed_up" as const, followUps: 1, gmailSchedule: g("failed", "2026-11-20T17:03:00Z") },
  ] as Contact[];
  const ids = handoffsToCheck(people, now);
  check("hand-offs whose time passed with no sent email seen are re-read (failed first email + follow-up)", ids.includes("dhilan") && ids.includes("sean"), ids);
  check("…not one still ahead, one already counted as sent, or one weeks old", !ids.includes("goomer") && !ids.includes("done") && !ids.includes("old"), ids);
  const read = handoffsToCheck([{ ...people[0], mail: { checkedAt: "2026-12-16T18:00:00Z", messages: [] } } as Contact], now);
  check("…nor one whose conversation was already read after its time (no re-read on every refresh)", read.length === 0, read);
}

// Owner, 2026-12-16: "play around with scheduling 3 different batches": the Scheduled tab groups emails by batch
// (newest first), each with its status: needs attention / waiting for Gmail / in Gmail.
{
  const now = Date.parse("2026-12-16T18:40:00Z");
  const g = (state: "waiting" | "failed" | "scheduled", at: string) => ({ draftId: "d", messageId: "m", subject: "", step: 1, at, state, updatedAt: "2026-12-16T18:30:00Z" });
  const p = (id: string, x: Partial<Contact>) => ({ ...base, id, status: "sent" as const, followUps: 0, ...x }) as Contact;
  const people = [
    p("a", { gmailSchedule: g("waiting", "2026-12-16T18:50:00Z") }),
    p("b", { gmailSchedule: g("waiting", "2026-12-16T18:46:00Z") }),
    p("c", { gmailSchedule: g("scheduled", "2026-12-17T02:00:00Z") }),
    p("d", { gmailSchedule: g("failed", "2026-12-17T03:00:00Z") }),
    p("e", { gmailSchedule: g("waiting", "2026-12-18T17:00:00Z") }),
    p("gone", { gmailSchedule: g("scheduled", "2026-12-15T17:00:00Z") }),
  ];
  const batches = [
    { n: 2, at: "2026-12-16T18:35:00Z", kind: "follow_up" as const, items: [{ contactId: "a", step: 1, draftId: "d" }, { contactId: "b", step: 1, draftId: "d" }] },
    { n: 1, at: "2026-12-16T18:10:00Z", kind: "follow_up" as const, items: [{ contactId: "c", step: 1, draftId: "d" }, { contactId: "d", step: 1, draftId: "d" }] },
  ];
  const gs = handoffGroups(people, batches as never, now);
  check("groups: newest batch first, then emails in no batch", gs.map((x) => x.batch ?? 0).join() === "2,1,0", gs.map((x) => x.batch));
  check("inside a group: in send order", gs[0].rows.map((r) => r.c.id).join() === "b,a", gs[0].rows.map((r) => r.c.id));
  check("statuses: failed = attention, waiting, scheduled ahead = in Gmail", gs[1].rows.map((r) => r.status).join() === "in_gmail,attention", gs[1].rows.map((r) => r.status));
  check("a scheduled email whose time passed isn't listed", !gs.some((x) => x.rows.some((r) => r.c.id === "gone")));
}

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
