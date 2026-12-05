/**
 * The Cold outreach accuracy pass (owner, 2026-11-23): offices from evidence, late follow-ups (stay due), Needs new
 * contact, Ongoing threads, Gmail labels, Corrections' "needs a look" list.
 *   npm run check:accuracy
 */
import { bestOffice, officePatch, ownText } from "../src/lib/officeEvidence";
import { nextAction } from "../src/lib/followups";
import { ongoingRows } from "../src/lib/ongoing";
import { ACTION, bankGmailUrl, bankLabel, draftActions, knownBankLabels, nextApplied, officeGmailUrl, placeLabels, planAppLabels, planDraftLabels, planLabels, stateLabel, wantedLabels, STATE } from "../src/lib/gmailLabels";
import { batchKind, batchLabel, batchUrl, fillBatch, KEEP_BATCHES, makeBatch, nextBatchNumber, shortBatch, withBatch } from "../src/lib/outreachBatches";
import type { JobApplication } from "../src/lib/apply";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import type { Contact } from "../src/lib/types";
import type { LedgerMsg } from "../src/lib/mailLedger";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const base: Contact = {
  id: "s:JPM:20", name: "Varsha Raghu", firstName: "Varsha", lastName: "Raghu", bank: "JP Morgan", region: "SF", location: "",
  position: "Analyst", email: "varsha@jpmorgan.com", linkedin: "", comment: "", status: "sent", source: "sheet", followUps: 0, history: [],
};
const DAY = 86_400_000;
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString();
const msg = (dir: "in" | "out", daysAgo: number, threadId = "t1", subject = "Fellow Bruin Seeking to Connect"): LedgerMsg => ({ id: `${dir}${daysAgo}${threadId}`, threadId, at: iso(daysAgo), dir, subject, snippet: "…" });

// Offices.
check("Location 'LA' beats an old SF office", officePatch({ ...base, location: "LA" })?.region === "LA", officePatch({ ...base, location: "LA" }));
check("no location anywhere → kept, marked a guess", bestOffice(base).source === "default" && bestOffice(base).region === "SF");
const sig = { ...base, mail: { checkedAt: iso(0), messages: [], lastIn: { id: "x", at: iso(1), text: "Happy to chat!\n\nBest,\nJane\n383 Madison Avenue\nNew York, NY 10179\n\nOn Mon, Oct 5, 2026 at 9:00 AM Nathan Gong <n@ucla.edu> wrote:\n> Los Angeles, CA" } } };
check("their signature (not the quoted thread) gives NY", bestOffice(sig).region === "NY" && bestOffice(sig).source === "signature", bestOffice(sig));
check("quoted text is cut", !ownText(sig.mail.lastIn.text).includes("Los Angeles"));
const phone = { ...base, mail: { checkedAt: iso(0), messages: [], lastIn: { id: "x", at: iso(1), text: "Thanks,\nJane\n(212) 555-0100" } } };
check("a 212 number gives NY", bestOffice(phone).region === "NY" && bestOffice(phone).source === "phone", bestOffice(phone));
check("your own number never counts", bestOffice({ ...base, phone: "425-394-3467" }, "425-394-3467").source === "default");
check("you set it → never changed", officePatch({ ...base, location: "NY", regionSource: "manual" }) === null);
const conflict = bestOffice({ ...base, location: "SF", mail: phone.mail });
check("a weaker clue that disagrees is shown, not applied", conflict.region === "SF" && conflict.conflict?.region === "NY", conflict);

// Late follow-ups stay due (owner, 2026-12-04: Owen Walker at Piper Sandler was owed #2 but hidden as "went cold").
const fu = DEFAULT_SETTINGS.followUp;
const late = nextAction({ ...base, sentAt: iso(26), lastTouchAt: iso(26) }, fu);
check("follow-up due 19 days ago → still Due, marked 19 days late", late.kind === "follow_up" && late.isDue && late.lateDays === 19, late);
const fresh = nextAction({ ...base, sentAt: iso(9), lastTouchAt: iso(9) }, fu);
check("follow-up due 2 days ago → Due, 2 days late", fresh.isDue && fresh.lateDays === 2, fresh);
const snoozed = nextAction({ ...base, sentAt: iso(26), lastTouchAt: iso(26), snoozeUntil: iso(-1) }, fu);
check("snoozed into tomorrow → not due, not late", !snoozed.isDue && !snoozed.lateDays, snoozed);
check("Gmail Schedule send ahead → scheduled, not due", nextAction({ ...base, sentAt: iso(26), lastTouchAt: iso(26), scheduledAt: new Date(Date.now() + DAY).toISOString() }, fu).kind === "scheduled");

// Ongoing threads.
const rows = ongoingRows([
  { ...base, id: "a", name: "Your Move", status: "replied", repliedAt: iso(3), mail: { checkedAt: iso(0), messages: [msg("out", 5), msg("in", 3)] } },
  { ...base, id: "b", name: "Waiting", status: "replied", repliedAt: iso(6), mail: { checkedAt: iso(0), messages: [msg("out", 8), msg("in", 6), msg("out", 2)] } },
  { ...base, id: "c", name: "Queued", status: "replied", repliedAt: iso(20), scheduledAt: new Date(Date.now() + DAY).toISOString(), mail: { checkedAt: iso(0), messages: [msg("out", 22), msg("in", 20)] } },
  { ...base, id: "d", name: "Cold one-way", mail: { checkedAt: iso(0), messages: [msg("out", 10)] } },
  { ...base, id: "e", name: "Handled", status: "replied", repliedAt: iso(3), handledAt: iso(1), mail: { checkedAt: iso(0), messages: [msg("out", 5), msg("in", 3)] } },
]);
const g = (n: string) => rows.find((r) => r.c.name === n)?.group ?? "(none)";
check("they wrote last → your move", g("Your Move") === "yours", g("Your Move"));
check("you wrote last → waiting on them", g("Waiting") === "waiting");
check("something queued → scheduled", g("Queued") === "scheduled");
check("a one-way cold email isn't an ongoing thread", g("Cold one-way") === "(none)");
check("marked handled → waiting, not your move", g("Handled") === "waiting");

// Gmail labels.
const rules = { state: true, office: true, auto: false };
const replied = { ...base, status: "replied" as const, repliedAt: iso(3), team: "Tech", bank: "Houlihan Lokey", mail: { checkedAt: iso(0), messages: [msg("out", 5), msg("in", 3)] } };
check("replied → Outreach/Replied", stateLabel(replied) === STATE.replied);
check("your own bank label is reused", wantedLabels(replied, rules, ["IB/SF/Bank/Houlihan"]).includes("IB/SF/Bank/Houlihan"), wantedLabels(replied, rules, ["IB/SF/Bank/Houlihan"]));
const plan = planLabels([replied], rules, new Map([["t1", ["INBOX", STATE.waiting, "Outreach/HOLD - desk full"]]]), []);
check("Sent - waiting comes off, Replied goes on", plan[0]?.remove.includes(STATE.waiting) && plan[0].add.includes(STATE.replied), plan);
check("your own labels are never removed", !plan[0]?.remove.includes("Outreach/HOLD - desk full"));
check("nothing to change → no row", planLabels([replied], rules, new Map([["t1", [STATE.replied, "IB/Bank/Houlihan Lokey", "IB/SF", "IB/SF/Bank/Houlihan Lokey", "IB/SF/Group/Tech"]]]), []).length === 0);

// Action labels on unsent drafts (SEND NOW / HOLD - desk full / CHECK - email or role).
const draft = (id: string, name: string, at: number, extra: Partial<Contact> = {}): Contact => ({
  ...base, id, name, status: "drafted", sentAt: undefined, team: "Tech", draft: { subject: "Hi", body: "…", gmailDraftId: `d-${id}`, createdAt: iso(at) }, ...extra,
});
const live1 = { ...base, id: "live1", team: "Tech", status: "sent" as const, sentAt: iso(4) };
const d1 = draft("a", "Oldest Draft", 3);
const d2 = draft("b", "Newer Draft", 2);
const d3 = draft("c", "Unverified", 1, { emailSource: "apollo", emailStatus: "extrapolated" });
const noCheck = (c: Contact) => (c.emailSource === "apollo" && c.emailStatus !== "verified" ? "email not verified" : undefined);
const acts = draftActions([live1, d1, d2, d3], 2, noCheck);
const lab = (id: string) => acts.find((a) => a.contactId === id)?.label;
check("cap 2, one waiting → oldest draft is SEND NOW", lab("a") === ACTION.sendNow, acts);
check("…the next one at that desk is HOLD - desk full", lab("b") === ACTION.hold, acts);
check("an unverified address is CHECK - email or role", lab("c") === ACTION.check, acts);
check("another desk has its own slots", draftActions([live1, d1, d2, { ...d3, team: "Healthcare", emailSource: "sheet" }], 2, noCheck).find((a) => a.contactId === "c")?.label === ACTION.sendNow);
const fuDraft = { ...base, id: "fu", followUps: 1, followUpDraft: { gmailDraftId: "d-fu", messageId: "m", step: 2, createdAt: iso(0), subject: "Re:" } };
check("a follow-up draft is SEND NOW (it never waits for a desk)", draftActions([fuDraft], 0, noCheck)[0]?.label === ACTION.sendNow);
const dp = planDraftLabels(acts, new Map([["d-a", ["DRAFT"]], ["d-b", ["DRAFT", ACTION.sendNow]], ["d-c", ["DRAFT", ACTION.hold]]]), { b: ACTION.sendNow });
check("a draft gets its label", dp.find((x) => x.draftId === "d-a")?.add[0] === ACTION.sendNow, dp);
check("Coverage's own old label comes off when it changes", dp.find((x) => x.draftId === "d-b")?.remove[0] === ACTION.sendNow, dp);
check("an action label you put on by hand stays", !dp.find((x) => x.draftId === "d-c")?.remove.length, dp);
check("a draft Gmail no longer has is left alone", planDraftLabels(acts, new Map(), {}).length === 0);
const sentNow = { ...replied, id: "sentNow" };
const off = planLabels([sentNow], { ...rules, applied: { sentNow: ACTION.sendNow } }, new Map([["t1", [STATE.replied, "IB/Bank/Houlihan Lokey", "IB/SF", "IB/SF/Bank/Houlihan Lokey", "IB/SF/Group/Tech", ACTION.sendNow]]]), []);
check("once sent, Coverage's SEND NOW comes off the thread", off[0]?.remove.includes(ACTION.sendNow), off);
check("…but not one you added yourself", planLabels([sentNow], rules, new Map([["t1", [STATE.replied, "IB/Bank/Houlihan Lokey", "IB/SF", "IB/SF/Bank/Houlihan Lokey", "IB/SF/Group/Tech", ACTION.sendNow]]]), []).length === 0);
const ap = nextApplied({}, [{ contactId: "a", add: [ACTION.sendNow], remove: [] }]);
check("Coverage remembers what it put on, and undo forgets it", ap.a === ACTION.sendNow && !nextApplied(ap, [{ contactId: "a", add: [ACTION.sendNow], remove: [] }], true).a);

// Bank / office labels on every email with a bank (owner, 2026-12-04).
const lRules = { state: true, office: true, auto: false };
check("bank label: IB/Bank/<bank>", bankLabel("Evercore", []) === "IB/Bank/Evercore");
check("bank label reuses your own name for the bank", bankLabel("Houlihan Lokey", ["IB/SF/Bank/Houlihan"]) === "IB/Bank/Houlihan" && bankLabel("Houlihan Lokey", ["IB/Bank/Houlihan"]) === "IB/Bank/Houlihan");
const want = wantedLabels({ ...replied, bank: "Evercore" }, lRules, []);
check("a banker's thread gets the bank, office, office+bank and group labels", ["IB/Bank/Evercore", "IB/SF", "IB/SF/Bank/Evercore", "IB/SF/Group/Tech"].every((l) => want.includes(l)), want);
check("bank label off → no IB/Bank", !wantedLabels(replied, { ...lRules, bank: false }, []).some((l) => l.startsWith("IB/Bank/")));
const tx = wantedLabels({ ...replied, bank: "Tudor Pickering", region: "Other", location: "Houston, TX", team: "Energy" }, lRules, []);
check("a Houston banker gets IB/TX labels (Texas desks)", tx.includes("IB/TX/Bank/Tudor Pickering") && tx.includes("IB/TX/Group/Energy"), tx);
check("an office we don't track → bank label only", wantedLabels({ ...replied, region: "Other", location: "London" }, lRules, []).filter((l) => l.startsWith("IB/")).join() === "IB/Bank/Houlihan Lokey");
const viaThread = planLabels([{ ...base, bank: "Evercore", threadId: "t9" }], lRules, new Map([["t9", ["SENT"]]]), []);
check("the thread on the contact (no conversation read yet) is labelled too", viaThread[0]?.threadId === "t9" && viaThread[0].add.includes("IB/Bank/Evercore"), viaThread);
const place = new Map([["a", placeLabels({ ...d1, bank: "Evercore" }, lRules, [])]]);
const dpl = planDraftLabels(acts.filter((a) => a.contactId === "a"), new Map([["d-a", ["DRAFT"]]]), {}, { more: place });
check("a draft gets its action label and its bank / office labels (no state label)", dpl[0]?.add.includes(ACTION.sendNow) && dpl[0].add.includes("IB/Bank/Evercore") && !dpl[0].add.some((l) => l.startsWith("Outreach/Sent")), dpl);
const dpOff = planDraftLabels(acts.filter((a) => a.contactId === "a"), new Map([["d-a", ["DRAFT"]]]), {}, { action: false, more: place });
check("action labels off → a draft still gets its bank label", !dpOff[0]?.add.includes(ACTION.sendNow) && dpOff[0]?.add.includes("IB/Bank/Evercore"), dpOff);
const job = { id: "j1", company: "Houlihan Lokey", role: "Summer Analyst", url: "", status: "submitted", createdAt: iso(5), emails: [{ id: "m1", kind: "confirmation", at: iso(5), subject: "Thanks for applying" }, { id: "m2", kind: "interview", at: iso(1), subject: "Interview" }, { id: "gone", kind: "x", at: iso(1), subject: "?" }] } as unknown as JobApplication;
const ap2 = planAppLabels([job], lRules, new Map([["m1", ["INBOX"]], ["m2", ["INBOX", "IB/Bank/Houlihan"]]]), ["IB/SF/Bank/Houlihan"]);
check("an application email gets the firm's bank label (your name for it)", ap2.length === 1 && ap2[0].messageId === "m1" && ap2[0].add[0] === "IB/Bank/Houlihan", ap2);
check("…not again, and not on a message Gmail no longer has", !ap2.some((x) => x.messageId === "m2" || x.messageId === "gone"));
check("bank labels off → application emails untouched", planAppLabels([job], { ...lRules, bank: false }, new Map([["m1", []]]), []).length === 0);
check("known bank labels: only IB bank labels", knownBankLabels(["IB/SF", "IB/SF/Bank/Houlihan", "IB/Bank/Evercore", "Outreach/Replied"]).join() === "IB/Bank/Evercore,IB/SF/Bank/Houlihan");
check("Open in Gmail = the label's view", bankGmailUrl("Houlihan Lokey", ["IB/SF/Bank/Houlihan"]) === "https://mail.google.com/mail/u/0/#label/IB%2FBank%2FHoulihan", bankGmailUrl("Houlihan Lokey", ["IB/SF/Bank/Houlihan"]));
check("a desk's link = its office + bank label (Texas → TX, spaces → +)", officeGmailUrl("Tudor Pickering", "Texas") === "https://mail.google.com/mail/u/0/#label/IB%2FTX%2FBank%2FTudor+Pickering", officeGmailUrl("Tudor Pickering", "Texas"));

// Outreach batches: numbers, which emails, the batches of 5 for first emails.
const item = (id: string, step = 0, bank = "JP Morgan") => ({ contactId: id, name: id, bank, draftId: `d-${id}`, step });
const b1 = makeBatch([item("a"), item("b"), item("b")], [], 0, iso(1));
check("first batch is Batch 1, one item per email", b1?.n === 1 && b1.items.length === 2 && b1.kind === "first", b1);
check("label name + link", batchLabel(3) === "Outreach/Batch 3" && batchUrl(3).endsWith("#label/Outreach%2FBatch+3"), batchUrl(3));
check("emails already in a batch don't make another (re-timing, retries)", makeBatch([item("a"), item("b")], [b1!], 1) === null);
const b2 = makeBatch([item("a"), item("c", 1)], [b1!], 1);
check("the next batch counts up and takes only the new emails", b2?.n === 2 && b2.items.length === 1 && b2.items[0].contactId === "c" && b2.kind === "follow_up", b2);
check("numbers never repeat after old batches drop off the list", nextBatchNumber([], 7) === 8 && nextBatchNumber([{ ...b1!, n: 9 }], 7) === 10);
check("mixed first emails and follow-ups", batchKind([{ step: 0 }, { step: 2 }]) === "mixed");
const many = Array.from({ length: KEEP_BATCHES + 3 }, (_, i) => ({ ...b1!, n: i + 1 })).reverse();
check(`the list keeps the newest ${KEEP_BATCHES}`, withBatch(many, { ...b1!, n: 99 }).length === KEEP_BATCHES && withBatch(many, { ...b1!, n: 99 })[0].n === 99);
check("1 first email → short batch (asks first)", shortBatch([0]) === 1);
check("4 first emails + follow-ups → short", shortBatch([0, 0, 0, 0, 1, 2]) === 4);
check("5 first emails → fine", shortBatch([0, 0, 0, 0, 0]) === 0);
check("follow-ups only → exempt", shortBatch([1, 2, 1]) === 0);
const picked = [{ ...base, id: "p1", bank: "JP Morgan", region: "SF" as const, team: "Tech" }];
const pool = [
  { ...base, id: "other", bank: "Evercore", region: "SF" as const, team: "Tech", draft: { subject: "", body: "", createdAt: iso(9) } },
  { ...base, id: "sameBankNY", bank: "JPMorgan Chase", region: "NY" as const, team: "Tech", draft: { subject: "", body: "", createdAt: iso(5) } },
  { ...base, id: "sameDeskNew", bank: "J.P. Morgan", region: "SF" as const, team: "Tech", draft: { subject: "", body: "", createdAt: iso(1) } },
  { ...base, id: "sameDeskOld", bank: "JP Morgan", region: "SF" as const, team: "Tech", draft: { subject: "", body: "", createdAt: iso(3) } },
  { ...base, id: "p1" },
];
const fill = fillBatch(picked, pool, 4).map((c) => c.id);
check("fill a short batch: same desk (oldest draft first), then same bank, then others", fill.join() === "sameDeskOld,sameDeskNew,sameBankNY,other", fill);
check("…never someone already in it, and only as many as needed", fillBatch(picked, pool, 1).length === 1 && !fill.includes("p1"));

console.log(failed ? `\n${failed} FAILED` : "\nall accuracy checks passed");
process.exit(failed ? 1 : 0);
