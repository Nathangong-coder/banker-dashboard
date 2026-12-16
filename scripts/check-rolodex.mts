/**
 * Rolodex (owner, 2026-12-15: "take in data and create a rolodex of contacts for people that did respond to me (that
 * will be important later)"): everyone who wrote back, met you or referred you, strongest tie first.
 *   npm run check:rolodex
 */
import { filterRolodex, rolodex, rolodexCsv } from "../src/lib/rolodex";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const now = Date.parse("2026-12-15T18:00:00Z");
const p = (id: string, extra: Partial<Contact> = {}): Contact => ({
  id, name: `Person ${id}`, firstName: "Pat", lastName: id, bank: "Evercore", region: "SF", location: "SF", team: "Tech",
  position: "Analyst", email: `${id}@evercore.com`, linkedin: "", comment: "", status: "sent", source: "manual", followUps: 0, history: [],
  sentAt: "2026-11-01T17:00:00Z", lastEmailedAt: "2026-11-01T17:00:00Z", ...extra,
});

const people: Contact[] = [
  p("cold"), // emailed, never answered
  p("replied", { status: "replied", repliedAt: "2026-11-03T17:00:00Z", lastHeardAt: "2026-11-03T17:00:00Z", lastReply: { at: "2026-11-03T17:00:00Z", messageId: "m1", text: "Happy to chat next week.", summary: "Offered to chat next week" } }),
  p("talked", { bank: "Moelis", status: "call_scheduled", repliedAt: "2026-11-02T17:00:00Z", lastHeardAt: "2026-11-02T17:00:00Z", chats: [{ id: "k1", at: "2026-11-06T17:00:00Z", kind: "coffee_chat", notes: "Great chat about TMT" } as never] }),
  p("referrer", { bank: "Moelis", status: "done", repliedAt: "2026-10-20T17:00:00Z", lastHeardAt: "2026-12-01T17:00:00Z", referral: { at: "2026-12-05T17:00:00Z", to: [{ name: "Jamie Fox" }], source: "gmail" } }),
  p("ledger", { mail: { checkedAt: "2026-12-10T00:00:00Z", messages: [
    { id: "o1", threadId: "t", at: "2026-11-01T17:00:00Z", dir: "out", subject: "Hi", snippet: "" },
    { id: "i1", threadId: "t", at: "2026-11-04T17:00:00Z", dir: "in", subject: "Re: Hi", snippet: "Sure" },
  ] } }),
  p("someoneelse", { repliedAt: "2026-11-03T17:00:00Z", mail: { checkedAt: "2026-12-10T00:00:00Z", messages: [], otherPerson: "Jacob Zhang" } }),
  p("declined", { status: "ignored", repliedAt: "2026-11-05T17:00:00Z", lastHeardAt: "2026-11-05T17:00:00Z", outcome: { kind: "declined", confirmed: true } as never }),
  p("statusonly", { status: "replied" }),
];

const r = rolodex(people, now);
const ids = r.map((e) => e.c.id);
check("everyone who wrote back, met you or referred you; not the cold one or a mismatched address", ["replied", "talked", "referrer", "ledger", "declined", "statusonly"].every((x) => ids.includes(x)) && !ids.includes("cold") && !ids.includes("someoneelse"), ids);
check("strongest tie first: referred you, then talked, then replied", ids[0] === "referrer" && ids[1] === "talked" && r.slice(2).every((e) => e.tie === "replied"), r.map((e) => [e.c.id, e.tie]));
check("replied ones newest contact first", (() => { const rs = r.filter((e) => e.tie === "replied" && e.lastContact); return rs.every((e, i) => !i || rs[i - 1].lastContact! >= e.lastContact!); })(), r.map((e) => [e.c.id, e.lastContact]));
const ref = r.find((e) => e.c.id === "referrer")!;
check("referrer: who they referred you to", ref.referredTo.join() === "Jamie Fox", ref);
const talked = r.find((e) => e.c.id === "talked")!;
check("talked: one chat, its day, its note", talked.chats === 1 && !!talked.lastChat?.startsWith("2026-11-06") && talked.note === "Great chat about TMT", talked);
const led = r.find((e) => e.c.id === "ledger")!;
check("first reply from the conversation, emails both ways counted", !!led.firstReply?.startsWith("2026-11-04") && led.exchanges === 2, led);
check("replied: their last email's summary as the note", r.find((e) => e.c.id === "replied")!.note === "Offered to chat next week");
check("declined is listed and says so", r.find((e) => e.c.id === "declined")!.flags.includes("Declined"), r.find((e) => e.c.id === "declined"));
check("status Replied with no date is still listed (marked by hand)", r.find((e) => e.c.id === "statusonly")!.firstReply === undefined);

check("filter by text: name, bank, team", filterRolodex(r, { q: "moelis" }).length === 2 && filterRolodex(r, { q: "person replied" }).length === 1);
check("filter by tie", filterRolodex(r, { tie: "talked" }).map((e) => e.c.id).join() === "talked");
const csv = rolodexCsv(r);
const lines = csv.trim().split("\n");
check("CSV: header + one row each", lines.length === r.length + 1 && lines[0].startsWith("Name,Bank,"), lines.slice(0, 2));
check("CSV: a comma or quote inside a value doesn't break the row", rolodexCsv(rolodex([p("x", { name: 'Lee, "Al"', status: "replied" })], now)).includes('"Lee, ""Al"""'));

check("a referral counts as contact (last contact = the referral day)", ref.lastContact?.startsWith("2026-12-05") === true, ref.lastContact);
const booked = rolodex([p("booked", { status: "call_scheduled", repliedAt: "2026-11-30T17:00:00Z", call: { at: "2026-12-17T20:00:00Z", eventId: "e", link: "", invited: true } as never })], now)[0];
check("a call still ahead: listed as replied, with the call", booked?.tie === "replied" && booked.callAhead?.startsWith("2026-12-17") === true, booked);
check("their reply date counts as contact when the conversation wasn't read", booked?.lastContact?.startsWith("2026-11-30") === true, booked?.lastContact);

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
