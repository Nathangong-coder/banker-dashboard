/**
 * How the bank page, Cold outreach and Outreach home sort people and firms into sections (owner, 2026-12-15:
 * "everyone emailed / added / found on the bank page … shown on the bank page (in different sections like awaiting
 * reply) — currently only 4 out of the 20 are shown"; Cold outreach "separates firms / individual teams by sections").
 *   npm run check:pageviews
 */
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { nextAction } from "../src/lib/followups";
import { bankTally, deskSections, deskStats, targetDesks } from "../src/lib/bankDesks";
import { coldSections } from "../src/lib/coldSections";
import { boardSection } from "../src/lib/outreachBoard";
import type { Contact, Settings } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const now = new Date();
const daysAgo = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12, 0).toISOString();
const ahead = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
const fu: Settings["followUp"] = { ...DEFAULT_SETTINGS.followUp };
const act = (c: Contact) => nextAction(c, fu, undefined, now);
let n = 0;
const p = (extra: Partial<Contact>): Contact => ({
  id: `c${++n}`, name: `Person ${n}`, firstName: "Pat", lastName: `${n}`, bank: "JP Morgan", region: "SF", location: "SF", team: "Tech",
  position: "Analyst", email: `p${n}@jpmorgan.com`, linkedin: "", comment: "", status: "new", source: "manual", followUps: 0, history: [],
  emailStatus: "verified", emailSource: "apollo", ...extra,
});
const sent = (days: number, extra: Partial<Contact> = {}) => p({ status: "sent", sentAt: daysAgo(days), lastTouchAt: daysAgo(days), lastEmailedAt: daysAgo(days), ...extra });

/* ---------- Bank page: everyone on a desk, each once ---------- */
console.log("# Bank page desks");
const due = sent(9, { name: "Due Follow-up" });
const early = sent(5, { name: "Day Five" });
const waiting = sent(2, { name: "Emailed Two Days Ago" });
const scheduled = p({ name: "Scheduled One", status: "drafted", draft: { subject: "s", body: "b", gmailDraftId: "r1", createdAt: daysAgo(0) }, scheduledAt: ahead(1) });
const drafted = p({ name: "Drafted One", status: "drafted", draft: { subject: "s", body: "b", gmailDraftId: "r2", createdAt: daysAgo(1) } });
const live = sent(10, { name: "Replied Recently", status: "replied", repliedAt: daysAgo(2), lastHeardAt: daysAgo(2) });
const oldReply = sent(40, { name: "Replied Long Ago", status: "replied", repliedAt: daysAgo(30), lastHeardAt: daysAgo(30) });
const ready = p({ name: "Ready One" });
const md = p({ name: "Senior One", position: "Managing Director" });
const noEmail = p({ name: "No Email", email: "", emailStatus: undefined, emailSource: undefined });
const deleted = p({ name: "Deleted Draft", deletedDraft: { subject: "s", body: "b", createdAt: daysAgo(2), deletedAt: daysAgo(1) } });
const passed = sent(40, { name: "Moved On", status: "ignored", outcome: { kind: "no_reply", at: daysAgo(3) } as Contact["outcome"] });
const desk = { office: "SF", team: "Tech" };
const people = [due, early, waiting, scheduled, drafted, live, oldReply, ready, md, noEmail, deleted, passed];
const held = (c: Contact) => /managing director/i.test(c.position);
const d = deskStats(people, desk, [desk], 2, act, now.getTime(), undefined, held);
const secs = deskSections(d, act, now.getTime());
const ids = secs.flatMap((s) => s.people.map((x) => x.c.id));
const where = (c: Contact) => secs.find((s) => s.people.some((x) => x.c.id === c.id))?.id;
check("every person on the desk shows up once (11 of 12; the one moved on is left out)", ids.length === 11 && new Set(ids).size === 11 && !ids.includes(passed.id), secs.map((s) => [s.id, s.people.map((x) => x.c.name)]));
check("moved-on people are counted as passed on, not shown", d.passedOn.length === 1 && d.passedOn[0].id === passed.id, d.passedOn.map((c) => c.name));
check("follow-up due and day-5 follow-up → To do", where(due) === "todo" && where(early) === "todo");
check("emailed 2 days ago → Waiting on a reply", where(waiting) === "waiting", where(waiting));
check("waiting row says when you emailed and when the follow-up is", /Emailed/.test(secs.find((s) => s.id === "waiting")!.people[0].note) && /follow-up/i.test(secs.find((s) => s.id === "waiting")!.people[0].note), secs.find((s) => s.id === "waiting")!.people[0].note);
check("scheduled → Scheduled, drafted → Drafted", where(scheduled) === "scheduled" && where(drafted) === "drafted");
check("replied 2 days ago → Talking", where(live) === "talking", where(live));
check("replied a month ago, nothing owed → Replied earlier", where(oldReply) === "replied", where(oldReply));
check("found with a checked email → Ready to email; an MD without a tie → Held (VP+)", where(ready) === "ready" && where(md) === "held" && !d.ready.some((c) => c.id === md.id), { ready: where(ready), md: where(md) });
check("no email → Need an email; a draft deleted in Gmail → Not emailed (still shown)", where(noEmail) === "noEmail" && where(deleted) === "other", { noEmail: where(noEmail), deleted: where(deleted) });
check("sections come in the order you act on them", secs.map((s) => s.id).join() === "todo,talking,scheduled,drafted,waiting,replied,ready,held,noEmail,other", secs.map((s) => s.id));

// Sanchit Joshi at JPM: emailed 12/10, office never set (region Other) → was on no desk, so not on the bank page.
console.log("\n# People on no desk");
const noOffice = sent(9, { name: "Sanchit Joshi", region: "Other", location: "", team: "" });
const nyPerson = sent(2, { name: "NY Person", region: "NY", location: "NY", team: "" });
const tally = bankTally([due, noOffice, nyPerson], targetDesks([desk]), 2, act, now.getTime());
check("someone with no office (or an office you don't target) is listed under 'No desk yet'", tally.unplaced.people.map((c) => c.name).sort().join() === "NY Person,Sanchit Joshi", tally.unplaced.people.map((c) => c.name));
check("…with their follow-up due as a to-do", deskSections(tally.unplaced, act, now.getTime()).find((s) => s.id === "todo")?.people[0]?.c.name === "Sanchit Joshi");
check("…and the bank's to-do count includes them", tally.todo === 2, tally.todo);

/* ---------- Cold outreach: firms · offices in sections ---------- */
console.log("\n# Cold outreach sections");
const at = (bank: string, region: Contact["region"], list: Contact[]) => list.map((c) => ({ ...c, bank, region, location: region === "Other" ? "" : region }));
const contacts = [
  ...at("Evercore", "SF", [sent(3), sent(4, { status: "replied", repliedAt: daysAgo(1), lastHeardAt: daysAgo(1) })]),
  ...at("Lazard", "NY", [sent(3), sent(9)]),
  ...at("Nomura", "SF", Array.from({ length: 8 }, (_, i) => sent(20 + i, i < 6 ? { status: "ignored", outcome: { kind: "no_reply", at: daysAgo(1) } as Contact["outcome"] } : {}))),
  ...at("Qatalyst", "SF", [sent(40, { status: "ignored", outcome: { kind: "no_reply", at: daysAgo(5) } as Contact["outcome"] }), sent(50, { status: "replied", repliedAt: daysAgo(45), lastHeardAt: daysAgo(45) })]),
  ...at("Lazard", "Other", [sent(2)]),
  ...at("Mizuho", "SF", [p({})]),
];
const cs = coldSections(contacts, now.getTime(), { isDue: (c) => { const a = act(c); return a.kind === "follow_up" && a.isDue; } });
const groupOf = (bank: string, office: string) => cs.find((s) => s.groups.some((g) => g.bank === bank && g.office === office))?.id;
check("a reply in the last week → Talking", groupOf("Evercore", "SF") === "talking", cs.map((s) => [s.id, s.groups.map((g) => `${g.bank}|${g.office}`)]));
check("emailed, nobody replied yet, few emails → Waiting on replies", groupOf("Lazard", "NY") === "waiting");
check("8 emailed at one office, no reply ever → Many emails, no replies", groupOf("Nomura", "SF") === "noReplies");
check("nobody waiting or talking (moved on, old reply) → Gone quiet", groupOf("Qatalyst", "SF") === "quiet");
check("same firm, office unknown = its own row", groupOf("Lazard", "") === "waiting");
check("never emailed → not on Cold outreach", !cs.some((s) => s.groups.some((g) => g.bank === "Mizuho")));
check("each emailed person is in exactly one row", cs.flatMap((s) => s.groups.flatMap((g) => g.people.map((x) => x.c.id))).length === contacts.length - 1);
const laz = cs.flatMap((s) => s.groups).find((g) => g.bank === "Lazard" && g.office === "NY")!;
check("row counts: emailed / waiting / follow-ups due", laz.emailed === 2 && laz.waiting === 2 && laz.due === 1, laz);
check("sections in order: talking, waiting, many emails no replies, gone quiet", cs.map((s) => s.id).join() === "talking,waiting,noReplies,quiet", cs.map((s) => s.id));
// Owner, 2026-12-16: a firm you're interviewing with (or closed) needs no cold outreach: its own section, last.
const csp = coldSections(contacts, now.getTime(), { inProcess: (key) => key === "evercore" || key === "nomura" });
const groupOfP = (bank: string, office: string) => csp.find((s) => s.groups.some((g) => g.bank === bank && g.office === office))?.id;
check("firms in a process → 'In a process' (even if talking or many emails)", groupOfP("Evercore", "SF") === "process" && groupOfP("Nomura", "SF") === "process", csp.map((s) => [s.id, s.groups.map((g) => g.bank)]));
check("the process section comes last; the rest are unchanged", csp.map((s) => s.id).join() === "waiting,quiet,process" && groupOfP("Lazard", "NY") === "waiting", csp.map((s) => s.id));

/* ---------- Outreach home: banks by what they need next ---------- */
console.log("\n# Outreach home sections");
const row = (x: Partial<{ ready: number; drafted: number; needEmail: number; missing: number }>) =>
  ({ ready: Array(x.ready ?? 0), drafted: Array(x.drafted ?? 0), needEmail: Array(x.needEmail ?? 0), missing: x.missing ?? 0 }) as unknown as Parameters<typeof boardSection>[0];
check("people ready (or drafted) → Ready to email", boardSection(row({ ready: 2, missing: 3 })) === "ready" && boardSection(row({ drafted: 1 })) === "ready");
check("found but no checked email → Need emails", boardSection(row({ needEmail: 1, missing: 2 })) === "emails");
check("nobody found, room left → Need people", boardSection(row({ missing: 2 })) === "people");
check("nothing missing, nothing to send → Enough people", boardSection(row({})) === "full");

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll page view checks passed.");
process.exit(failed ? 1 : 0);
