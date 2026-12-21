/**
 * The 7 stages per bank (lib/bankStages.ts; Process → By bank): each stage's state from made-up people, the vertical
 * tweaks (VC has no Apply step to do), the step opened first and the next action.
 *   npm run check:bankstages
 */
import { todoItems } from "../src/lib/todoList";
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { bankActivity, bankStages, focusStep, nextAction, type BankStagesInput } from "../src/lib/bankStages";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok && d ? `\n       got: ${d}` : ""}`);
};

const now = new Date("2026-12-18T15:00:00").getTime();
const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString();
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

const base = (contacts: Contact[], extra: Partial<BankStagesInput> = {}): BankStagesInput => ({
  key: "madeup",
  name: "Made Up Partners",
  type: "Elite Boutique",
  column: "networking",
  contacts,
  items: todoItems(contacts, {}, DEFAULT_SETTINGS.followUp, undefined, now),
  tally: { emailed: contacts.filter((c) => c.sentAt).length, outstanding: 0, live: 0, capacity: 4 },
  health: { replies: contacts.filter((c) => c.repliedAt).length, chats: 0, referrals: contacts.filter((c) => c.referral).length },
  now,
  ...extra,
});
const state = (steps: ReturnType<typeof bankStages>) => steps.map((s) => `${s.stage}:${s.state}`).join(" ");

// Nothing yet: every step not started, Outreach first.
{
  const s = bankStages(base([], { column: "watching" }));
  check("empty bank: openings / outreach not started", s[0].state === "todo" && s[1].state === "todo", state(s));
  check("empty bank: outreach offers Find people", s[1].items.some((i) => i.href.startsWith("/find")), s[1].items);
  check("empty bank: focus = step 1", focusStep(s) === 1, focusStep(s));
}

// A reply owed + a follow-up due + a fresh person with an email.
{
  const reply = person("Riley Reply", { status: "replied", sentAt: daysAgo(17), lastEmailedAt: daysAgo(8), repliedAt: daysAgo(2), lastHeardAt: daysAgo(2) });
  const due = person("Fran Follow", { status: "sent", sentAt: daysAgo(10) });
  const fresh = person("Nia New", {});
  const s = bankStages(base([reply, due, fresh], { tally: { emailed: 2, outstanding: 1, live: 1, capacity: 4 }, health: { replies: 1, chats: 0, referrals: 0 } }));
  check("reply owed → Inbox needs you", s[2].state === "now" && s[2].items.some((i) => i.who?.name === "Riley Reply"), s[2]);
  check("follow-up due → Follow-ups needs you", s[3].state === "now" && s[3].items.some((i) => i.who?.name === "Fran Follow"), s[3]);
  check("room left → Outreach needs you (Email Nia)", s[1].state === "now" && s[1].items.some((i) => i.who?.name === "Nia New"), s[1]);
  check("focus = first step that needs you (Outreach)", focusStep(s) === 2, focusStep(s));
  check("next action exists", !!nextAction(s), nextAction(s));
  check("activity lists the reply, newest first", bankActivity([reply, due], now)[0].text === "Riley Reply wrote back", bankActivity([reply, due], now));
}

// Referral = Outreach done; applied + first round = Openings / Apply done, Prep needs you.
{
  const ref = person("Rae Referral", { status: "done", sentAt: daysAgo(30), repliedAt: daysAgo(25), referral: { at: daysAgo(20) } });
  const s = bankStages(base([ref], { column: "first", app: "applied", health: { replies: 1, chats: 1, referrals: 1 } }));
  check("referral → Outreach done", s[1].state === "done", s[1]);
  check("first round → Openings + Apply done", s[0].state === "done" && s[5].state === "done", state(s));
  check("first round → Prep needs you", s[6].state === "now" && /first round/.test(s[6].items[0]?.text ?? ""), s[6]);
}

// Opened, not applied → Apply needs you; a call tomorrow → Prep.
{
  const call = person("Cal Call", { status: "call_scheduled", sentAt: daysAgo(12), repliedAt: daysAgo(9), call: { at: daysAhead(1), eventId: "e", link: "", invited: true } });
  const s = bankStages(base([call], { openedAt: daysAgo(3) }));
  check("opened → Openings done", s[0].state === "done" && /Opened/.test(s[0].headline), s[0]);
  check("opened, no application → Apply needs you", s[5].state === "now", s[5]);
  check("call booked → Prep lists it", s[6].items.some((i) => i.who?.name === "Cal Call"), s[6]);
}

// VC: Apply isn't used unless there's something to do; Openings is "Fund watch".
{
  const s = bankStages(base([], { type: "Venture Capital" }));
  check("VC: step 1 = Fund watch", s[0].label === "Fund watch", s[0].label);
  check("VC: Apply not used", s[5].state === "na", s[5]);
  const open = bankStages(base([], { type: "Venture Capital", app: "open" }));
  check("VC with a posted role: Apply needs you", open[5].state === "now", open[5]);
}

console.log(failed ? `\n${failed} failed` : "\nall ok");
process.exit(failed ? 1 : 0);
