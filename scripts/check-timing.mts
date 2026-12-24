/**
 * Suggested follow-up times and what to change at a silent bank (owner, 2026-12-24: re-approach). Made-up people.
 *   npm run check:timing
 */
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATES, FOLLOW_UP_NEW } from "../src/lib/defaults";
import type { BankType } from "../src/lib/bankTypes";
import type { TrackedMessage } from "../src/lib/opens";
import { isHot, pickWording, silentBanks, wordingResults } from "../src/lib/reapproach";
import { bestSoFar, hourLabel, isQuietDay, learnTiming, nextGoodStart, slotAt, steady, suggester, touchesOf, type Touch } from "../src/lib/sendTiming";
import { DEFAULT_SEND_WINDOW, planBatch, planSends, zonedDate, type TimingPlan } from "../src/lib/sendWindow";
import { fillPlaceholders, followUpTemplate, missingPlaceholders } from "../src/lib/template";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const NY = "America/New_York";
const ny = (m: number, d: number, h: number, min = 7, y = 2026) => zonedDate(y, m, d, h, min, NY).toISOString();
let n = 0;
const p = (extra: Partial<Contact> = {}): Contact =>
  ({ id: `c${++n}`, name: `Person ${n}`, firstName: `P${n}`, lastName: `${n}`, bank: "Bank A", region: "NY", location: "NY", team: "Tech", position: "Analyst", email: `p${n}@bank.example`, linkedin: "", comment: "", status: "sent", source: "manual", followUps: 0, history: [], ...extra }) as Contact;
const out = (at: string, i = 0) => ({ id: `o${at}${i}`, threadId: "t", at, dir: "out" as const, subject: "Hi", snippet: "" });
const inn = (at: string) => ({ ...out(at), id: `i${at}`, dir: "in" as const });
const now = Date.parse(ny(11, 30, 12));
const MM: BankType = "Middle Market";
const touch = (c: Contact, extra: object = {}) => touchesOf(c, { bankKey: "bank a", type: MM, now, ...extra });

console.log("What was sent");
const read = p({ sentAt: ny(10, 6, 9), mail: { checkedAt: ny(11, 1, 9), messages: [out(ny(10, 6, 9)), out(ny(10, 13, 10)), inn(ny(10, 14, 8)), out(ny(10, 14, 9))] } });
const t1 = touch(read);
check("emails until they wrote back, with the local weekday and hour", t1.length === 2 && t1[0].wd === 2 && t1[0].hour === 9 && t1[1].hour === 10, t1);
check("only the last one before the reply gets the credit", !t1[0].replied && t1[1].replied);
const pt = p({ region: "SF", location: "SF", sentAt: zonedDate(2026, 10, 7, 9, 12, "America/Los_Angeles").toISOString() });
check("the hour is theirs, not yours", touch(pt)[0].hour === 9 && touch(pt)[0].wd === 3, touch(pt));
check("a date typed without a time has no hour", touch(p({ sentAt: new Date(2026, 9, 6).toISOString() }))[0].hour === undefined);
check("the sheet's date and Gmail's copy of the same email count once", touch(p({ sentAt: new Date(2026, 9, 6).toISOString(), mail: { checkedAt: ny(11, 1, 9), messages: [out(ny(10, 6, 9))] } })).length === 1);
check("bounced, met before, referred: not cold", [{ outcome: { kind: "bounced", at: "" } }, { metAt: [{ sessionId: "x", at: "" }] }, { referredBy: { name: "x", at: "" } }].every((x) => !touch(p({ sentAt: ny(10, 6, 9), ...x } as Partial<Contact>)).length));
check("sent yesterday, no answer yet: not counted as no answer", !touch(p({ sentAt: ny(11, 29, 9) }))[0].settled);
check("still scheduled: not sent", touch(p({ sentAt: ny(12, 8, 9) })).length === 0);
const G = "Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)";
const tracked = (c: Contact, sentAt: string, opensAt: string[]): TrackedMessage => ({ id: `m${c.id}${sentAt}`, to: [c.email], subject: "Hi", kind: "first", contactId: c.id, createdAt: sentAt, sentAt, source: "coverage", seen: [], hits: opensAt.map((at, i) => ({ id: `h${i}`, at, ua: G, city: "New York", country: "US", ipHash: "x", net: "google-proxy" as const })) });
const mx = { "bank.example": "google" as const };
const op = p({ sentAt: ny(10, 6, 9) });
check("tracked and opened", touch(op, { tracked: [tracked(op, ny(10, 6, 9), [ny(10, 6, 14)])], mx })[0].opened === true);
check("tracked, never opened", touch(op, { tracked: [tracked(op, ny(10, 6, 9), [])], mx })[0].opened === false);
check("not tracked = unknown", touch(op)[0].opened === undefined);

console.log("\nWhat worked");
const mk = (type: BankType, wd: number, hour: number, step: number, replied: boolean, i: number, bankKey = "x"): Touch => ({ contactId: `z${type}${wd}${hour}${step}${i}${bankKey}`, bankKey, type, step, at: ny(10, 6, 9), wd, hour, replied, opens: 0, settled: true });
const many = (type: BankType, wd: number, hour: number, sent: number, replies: number, step = 0) => Array.from({ length: sent }, (_, i) => mk(type, wd, hour, step, i < replies, i));
const hist = [...many(MM, 3, 10, 40, 8), ...many(MM, 2, 9, 40, 1), ...many(MM, 4, 9, 20, 0), ...many("Bulge Bracket", 2, 9, 40, 6), ...many("Bulge Bracket", 3, 10, 40, 1)];
const timing = learnTiming(hist);
check("best time so far is per bank type", bestSoFar(timing.byType.get(MM)).hour === 10 && bestSoFar(timing.byType.get("Bulge Bracket")).hour === 9, [bestSoFar(timing.byType.get(MM)), bestSoFar(timing.byType.get("Bulge Bracket"))]);
check("too few emails: no best time", Object.values(bestSoFar(learnTiming(many(MM, 3, 10, 8, 3)).byType.get(MM))).length === 0);
check("one or two answers never make a best time", bestSoFar(learnTiming([...many(MM, 3, 10, 21, 1), ...many(MM, 2, 9, 40, 2)]).byType.get(MM)).hour === undefined);
const one = learnTiming([...many(MM, 3, 10, 2, 1), ...many(MM, 2, 9, 60, 6)]).byType.get(MM)!;
check("1 reply out of 2 doesn't beat a lot of evidence by much", one.day[3].index < 1.5, one.day[3]);
const fair = learnTiming([...many(MM, 2, 9, 60, 9, 0), ...many(MM, 3, 9, 60, 2, 1)]).byType.get(MM)!;
check("a day of second emails isn't a bad day for getting fewer replies", fair.day[3].index > 0.75, fair.day[3]);

console.log("\nHolidays");
check("Dec 23 – Jan 3, Thanksgiving week, MLK and Labor Day are quiet", isQuietDay(2026, 12, 24) && isQuietDay(2027, 1, 3) && isQuietDay(2026, 11, 25) && isQuietDay(2026, 11, 26) && isQuietDay(2026, 11, 27) && isQuietDay(2027, 1, 18) && isQuietDay(2026, 9, 7));
check("ordinary days aren't", !isQuietDay(2027, 1, 5) && !isQuietDay(2026, 11, 24) && !isQuietDay(2026, 12, 22));
const start = nextGoodStart(new Date(2026, 11, 24, 12))!;
check("a new push started on Christmas Eve waits for Tuesday, January 5", slotAt(start.getTime(), NY).wd === 2 && start.toISOString().startsWith("2027-01-05"), start);
check("no hold on an ordinary day", nextGoodStart(new Date(2026, 9, 6, 12)) === undefined);

console.log("\nThe suggestion");
const w = DEFAULT_SEND_WINDOW;
const planFor = (all: Contact[], touches: Touch[], type = MM): TimingPlan<Contact> => {
  const by = new Map<string, Touch[]>(all.map((c) => [c.id, touchesOf(c, { bankKey: c.bank, type, now })]));
  const banks = new Map<string, Touch[]>();
  for (const [id, ts] of by) banks.set(all.find((c) => c.id === id)!.bank, [...(banks.get(all.find((c) => c.id === id)!.bank) ?? []), ...ts]);
  return { window: w, prefer: suggester({ timing: learnTiming(touches), touches: by, byBank: banks, typeOf: (c) => ({ bankKey: c.bank, type }) }), skip: (_c, y, m, d) => isQuietDay(y, m, d) };
};
const early = new Date(ny(10, 12, 6));
const nb = (days: number) => (c: Contact) => new Date(Date.parse(c.sentAt!) + days * 86_400_000);
const batch = Array.from({ length: 60 }, (_, i) => p({ bank: `Bank ${i}`, sentAt: ny(10, 7, 9) }));
const plan = planFor(batch, hist);
const why = new Map<string, string>();
const at = planSends(batch, w, { now: early, notBefore: nb(6), prefer: plan.prefer, skip: plan.skip, why });
const slots = batch.map((c) => slotAt(at.get(c.id)!.getTime(), NY));
check("everyone gets a time inside your days and hours", at.size === 60 && slots.every((s) => w.days.includes(s.wd) && s.hour >= w.start && s.hour < w.end), slots);
check("6 to 8 days after the last email", batch.every((c) => { const g = Math.round((Date.parse(new Date(at.get(c.id)!).toISOString().slice(0, 10)) - Date.parse(c.sentAt!.slice(0, 10))) / 86_400_000); return g >= 6 && g <= 8; }));
// One at a time, so nobody is moved because an hour is full.
const alone = batch.map((c) => slotAt(planSends([c], w, { now: early, notBefore: nb(6), prefer: planFor(batch, hist).prefer }).get(c.id)!.getTime(), NY));
const bestShare = alone.filter((s) => s.wd === 3 && s.hour === 10).length / 60;
check("most go at the best time so far, some test others", bestShare >= 0.5 && bestShare <= 0.9, bestShare);
const perHour = new Map<string, number>();
for (const d of planSends(batch.slice(0, 40), w, { now: early, notBefore: nb(6), prefer: planFor(batch, hist).prefer }).values()) perHour.set(d.toISOString().slice(0, 13), (perHour.get(d.toISOString().slice(0, 13)) ?? 0) + 1);
check("a full hour spills to the next best one", Math.max(...perHour.values()) <= 8, [...perHour]);
check("never on a round minute", [...at.values()].every((d) => d.getUTCMinutes() % 5 !== 0));
check("every one says why", [...why.values()].length === 60 && [...why.values()].every((x) => /answered|[Tt]esting|best open/.test(x)), [...why.values()].slice(0, 2));
const again = planSends(batch, w, { now: early, notBefore: nb(6), prefer: planFor(batch, hist).prefer, random: () => 0.4 });
check("the same day and hour every time (the preview doesn't reshuffle)", batch.slice(0, 40).every((c, i) => { const s = slotAt(again.get(c.id)!.getTime(), NY); return s.wd === slots[i].wd && s.hour === slots[i].hour; }));
const stuck = Array.from({ length: 20 }, (_, i) => p({ bank: `Solo ${i}`, sentAt: ny(10, 7, 10) }));
const why2 = new Map<string, string>();
const at2 = planSends(stuck, w, { now: early, notBefore: nb(6), prefer: planFor(stuck, hist).prefer, why: why2 });
check("never the slot they already ignored", stuck.every((c) => { const s = slotAt(at2.get(c.id)!.getTime(), NY); return !(s.wd === 3 && s.hour === 10); }), stuck.map((c) => { const s = slotAt(at2.get(c.id)!.getTime(), NY); return `${s.wd}|${s.hour} ${why2.get(c.id)}`; }));
const same = Array.from({ length: 6 }, () => p({ bank: "One Bank", sentAt: ny(10, 6, 9) }));
const at3 = planSends(same, w, { now: early, notBefore: nb(6), prefer: planFor(same, []).prefer });
// Emailed Tue Oct 6, 9 AM: days 6–8 are Mon–Wed, so Tue 10, Wed 9 and Wed 10 are what's open besides the slot they ignored.
const spread3 = same.map((c) => { const s = slotAt(at3.get(c.id)!.getTime(), NY); return `${s.wd}|${s.hour}`; });
check("six people at one bank are spread over every time still open", new Set(spread3).size === 3 && !spread3.includes("2|9"), spread3);
const whyNew = new Map<string, string>();
planSends([same[0]], w, { now: early, notBefore: nb(6), prefer: planFor(same, []).prefer, why: whyNew });
check("with no history it says it's a test, not a best time", /testing/i.test(whyNew.get(same[0].id)!) && /too few/.test(whyNew.get(same[0].id)!), whyNew.get(same[0].id));
const eve = new Date(ny(12, 24, 12));
const xmas = p({ sentAt: ny(12, 15, 9) });
const whyX = new Map<string, string>();
const atX = planSends([xmas], w, { now: eve, notBefore: nb(6), prefer: planFor([xmas], hist).prefer, skip: plan.skip, why: whyX }).get(xmas.id)!;
check("over Christmas it waits until January 5–7 and says so", atX.toISOString() >= "2027-01-05" && atX.toISOString() < "2027-01-08" && /holiday/.test(whyX.get(xmas.id)!), [atX, whyX.get(xmas.id)]);
const late = Array.from({ length: 30 }, (_, i) => p({ bank: `Late ${i}`, sentAt: ny(9, 15, 9) }));
const at4 = planSends(late, w, { now: early, notBefore: nb(6), prefer: planFor(late, hist).prefer });
check("overdue follow-ups use any of the next 3 send days", new Set(late.map((c) => slotAt(at4.get(c.id)!.getTime(), NY).wd)).size > 1 && [...at4.values()].every((d) => d.getTime() < early.getTime() + 5 * 86_400_000));
const flood = Array.from({ length: 120 }, (_, i) => p({ bank: `Flood ${i}`, sentAt: ny(9, 15, 9) }));
const at5 = [...planSends(flood, w, { now: early, notBefore: nb(6), prefer: planFor(flood, hist).prefer }).values()];
const perDay = new Map<string, number>();
for (const d of at5) perDay.set(d.toISOString().slice(0, 10), (perDay.get(d.toISOString().slice(0, 10)) ?? 0) + 1);
check("120 overdue follow-ups run on over the next send days, never two in the same minute", new Set(at5.map((d) => d.toISOString().slice(0, 16))).size === 120 && Math.max(...perDay.values()) <= 20 && perDay.size >= 6, [...perDay]);
const dlg = planBatch(batch.slice(0, 5), { day: { mode: "auto" }, time: { mode: "suggested" }, basis: "recipient", gap: 4 }, w, new Map(), early, nb(6), () => 0.3, planFor(batch, hist));
check("the Schedule dialog shows the same slots with the reason", batch.slice(0, 5).every((c, i) => { const x = dlg.get(c.id)!; const s = slotAt(x.at.getTime(), NY); return s.wd === slots[i].wd && s.hour === slots[i].hour && !!x.note && !x.warn; }), [...dlg.values()]);
const plain = planSends(batch, w, { now: early, notBefore: nb(6), jitter: () => 0 });
check("turned off: the planner works as before", batch.every((c) => slotAt(plain.get(c.id)!.getTime(), NY).wd === 2));
check("hour labels", hourLabel(9) === "9–10 AM" && hourLabel(11) === "11 AM–12 PM" && hourLabel(13) === "1–2 PM", [hourLabel(9), hourLabel(11), hourLabel(13)]);

console.log("\nWhat to change at a silent bank");
const diag = (banks: { bank: string; contacts: Contact[]; type?: BankType }[], opens: Map<string, string[]> = new Map(), hits: Map<string, { at: string }[]> = new Map()) => {
  const touches = new Map(banks.flatMap((b) => b.contacts.map((c) => [c.id, touchesOf(c, { bankKey: b.bank, type: b.type ?? MM, now, mx, tracked: opens.has(c.id) ? [tracked(c, c.sentAt!, opens.get(c.id)!)] : [] })] as const)));
  return new Map(
    silentBanks({ banks: banks.map((b) => ({ key: b.bank, bank: b.bank, type: b.type ?? MM, contacts: b.contacts })), touches, engaged: (c) => !!c.repliedAt, finished: (c) => c.status === "ignored" || c.followUps >= 2, opensOf: (c) => hits.get(c.id) ?? [], canEmail: (c) => c.status === "new", teamOf: (c) => c.team ?? "", now }).map((x) => [x.key, x]),
  );
};
const sent = (k: number, extra: Partial<Contact> = {}) => Array.from({ length: k }, () => p({ sentAt: ny(11, 10, 9), ...extra }));
const peers = sent(12);
const readers = sent(4);
const closed = sent(4);
const doneTeam = sent(3, { followUps: 2, status: "ignored", mail: { checkedAt: ny(11, 28, 9), messages: [out(ny(11, 3, 9)), out(ny(11, 10, 9)), out(ny(11, 17, 9))] } });
const newOther = p({ status: "new", team: "Healthcare" });
const newSame = p({ status: "new", team: "Tech" });
const answered = [p({ sentAt: ny(11, 3, 9), repliedAt: ny(11, 4, 9) }), ...sent(3)];
const opens = new Map<string, string[]>([
  ...peers.map((c, i): [string, string[]] => [c.id, i < 8 ? [ny(11, 10, 14)] : []]),
  ...readers.map((c): [string, string[]] => [c.id, [ny(11, 10, 15)]]),
  ...closed.map((c): [string, string[]] => [c.id, []]),
]);
const d = diag([{ bank: "Peers", contacts: peers }, { bank: "Readers", contacts: readers }, { bank: "Closed", contacts: closed }, { bank: "Done", contacts: [...doneTeam, newSame, newOther] }, { bank: "Answered", contacts: answered }, { bank: "Fresh", contacts: sent(1, { sentAt: ny(11, 29, 9) }) }], opens);
check("a bank where anyone answered isn't silent", !d.has("Answered"));
check("they open it but don't answer → change the wording", d.get("Readers")?.move === "content", d.get("Readers"));
check("far fewer opens than similar banks → another time and subject", d.get("Closed")?.move === "timing" && /0 of 4 opened/.test(d.get("Closed")!.why), d.get("Closed")?.why);
check("everyone had every follow-up → someone new, another team first", d.get("Done")?.move === "people" && d.get("Done")!.fresh[0].id === newOther.id && d.get("Done")!.fresh.length === 2, d.get("Done")?.why);
check("nobody who ignored every email is offered again", !d.get("Done")!.fresh.some((c) => doneTeam.includes(c)));
check("just sent → give it time", d.get("Fresh")?.move === "wait");
const noTrack = diag([{ bank: "A", contacts: sent(2) }, { bank: "B", contacts: sent(4, { followUps: 1, mail: { checkedAt: ny(11, 28, 9), messages: [out(ny(11, 10, 9)), out(ny(11, 17, 9))] } }) }]);
check("no open tracking: still says when to try someone new, and when to wait", noTrack.get("A")?.move === "wait" && noTrack.get("B")?.move === "people", [...noTrack.values()].map((x) => [x.key, x.move, x.why]));
const hotOne = sent(2);
const h = diag([{ bank: "Hot", contacts: hotOne }], new Map(), new Map([[hotOne[0].id, [{ at: ny(11, 11, 9) }, { at: ny(11, 11, 15) }, { at: ny(11, 13, 10) }]]]));
check("someone keeps opening it → follow up sooner, that person first", h.get("Hot")?.move === "sooner" && h.get("Hot")!.people[0].c.id === hotOne[0].id, h.get("Hot")?.why);
check("three opens in one afternoon aren't that", !isHot([{ at: ny(11, 11, 9) }, { at: ny(11, 11, 10) }, { at: ny(11, 11, 11) }]));

console.log("\nFollow-up wording");
const withNew = [...DEFAULT_TEMPLATES, ...FOLLOW_UP_NEW];
const c1 = p({ followUps: 0 });
const cur = followUpTemplate(c1, withNew);
check("the new wording is never your usual follow-up", cur?.id === "tpl_followup_1" && followUpTemplate(p({ followUps: 1 }), withNew)?.id === "tpl_followup_2" && followUpTemplate(p({ followUps: 5 }), withNew)?.id === "tpl_followup_2");
check("test off: always yours", pickWording(c1, cur, withNew, { on: false, opened: true }).template?.id === "tpl_followup_1");
const picks = Array.from({ length: 400 }, () => p()).map((c) => pickWording(c, cur, withNew, { on: true }).wording);
const share = picks.filter((x) => x === "new").length / 400;
check("test on: about half and half", share > 0.42 && share < 0.58, share);
check("opened without answering: always the new one, and not counted in the test", (() => { const x = pickWording(c1, cur, withNew, { on: true, opened: true }); return x.wording === "new" && !x.test; })());
for (const t of FOLLOW_UP_NEW) {
  const body = fillPlaceholders(t.body, p({ firstName: "Dana", bank: "Evercore" }), { ...DEFAULT_SETTINGS, profile: { ...DEFAULT_SETTINGS.profile, name: "Sam Doe" } });
  check(`${t.name}: nothing left blank`, missingPlaceholders(body).length === 0, body);
}
const r = [p({ followUpWording: [{ step: 1, wording: "new", test: true }] }), p({ followUpWording: [{ step: 1, wording: "current", test: true }] }), p({ followUpWording: [{ step: 1, wording: "new", test: false }] })];
const res = wordingResults(r, new Map(r.map((c, i) => [c.id, [mk(MM, 2, 9, 0, false, i), mk(MM, 3, 9, 1, i === 0, i)]])));
check("results count only the ones the 50/50 split picked", res.new.sent === 1 && res.new.replied === 1 && res.current.sent === 1 && res.current.replied === 0, res);
check("the split is steady", steady("a") === steady("a") && steady("a") !== steady("b"));

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll timing and re-approach checks passed.");
process.exit(failed ? 1 : 0);
