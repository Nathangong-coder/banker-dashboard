// Conversations (owner, 2026-12-16: "ongoing threads is completely inaccurate… it should have like 200 conversations of
// all my emails with any banker"): the rules that turn Gmail threads into rows. npm run check:threads
import { conversationRows, threadFromMessages, threadQueries, type BankerThread } from "../src/lib/bankerThreads";
import type { MailMsg } from "../src/lib/replyTracking";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` → ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
};

const me = ["me@ucla.edu"];
const banks = new Set(["gs.com", "evercore.com"]);
const t0 = Date.parse("2026-12-01T15:00:00Z");
const msg = (id: string, at: number, from: string, to: string[], extra: Partial<MailMsg> = {}): MailMsg => ({
  id,
  threadId: "th1",
  at,
  labels: from === me[0] ? ["SENT"] : ["INBOX"],
  from: { name: from === me[0] ? "Me" : "Jane Park", email: from },
  to: to.map((e) => ({ name: "", email: e })),
  cc: [],
  bcc: [],
  subject: "Fellow Bruin Seeking to Connect",
  snippet: `snippet ${id}`,
  ...extra,
});

// --- queries ---
{
  const qs = threadQueries(Array.from({ length: 45 }, (_, i) => `bank${i}.com`), "2025-12-16");
  check("queries: domains split into chunks of 20", qs.length === 3, qs.length);
  check("queries: each covers from / to / cc and the date", qs[0].includes("from:bank0.com") && qs[0].includes("to:bank0.com") && qs[0].includes("cc:bank0.com") && qs[0].includes("after:2025/12/16"), qs[0]);
  check("queries: no chats", qs.every((q) => q.includes("-in:chats")), qs[0]);
}

// --- one thread ---
{
  const t = threadFromMessages([msg("a", t0, me[0], ["jane.park@gs.com"]), msg("b", t0 + 86_400_000, "jane.park@gs.com", [me[0]])], me, banks)!;
  check("thread: counts both ways, last = theirs", t.count === 2 && t.inCount === 1 && t.outCount === 1 && t.lastDir === "in", t);
  check("thread: the banker is listed once, not you", t.people.length === 1 && t.people[0].email === "jane.park@gs.com", t.people);
  check("thread: dates", t.firstAt === new Date(t0).toISOString() && t.lastAt === new Date(t0 + 86_400_000).toISOString(), t);
  check("thread: last snippet", t.snippet === "snippet b", t.snippet);

  const noBanker = threadFromMessages([msg("a", t0, me[0], ["friend@gmail.com"])], me, banks);
  check("thread: nobody at a bank → not a banker conversation", noBanker === null, noBanker);

  const calendar = threadFromMessages([msg("a", t0, "jane.park@gs.com", [me[0]], { subject: "Accepted: Coffee chat @ Tue" })], me, banks);
  check("thread: only calendar responses → dropped", calendar === null, calendar);

  const ooo = threadFromMessages([msg("a", t0, me[0], ["jane.park@gs.com"]), msg("b", t0 + 1000, "jane.park@gs.com", [me[0]], { subject: "Automatic reply: Fellow Bruin" })], me, banks)!;
  check("thread: an out-of-office isn't them writing back", ooo.inCount === 0 && ooo.lastDir === "out", ooo);

  const sub = threadFromMessages([msg("a", t0, me[0], ["kim@us.evercore.com"])], me, banks);
  check("thread: a subdomain of a bank domain counts", sub?.people[0]?.email === "kim@us.evercore.com", sub);
}

// --- rows ---
{
  const base = { id: "c1", name: "Jane Park", bank: "Goldman Sachs", email: "jane.park@gs.com", region: "SF", status: "replied" } as Contact;
  const th = (id: string, lastDir: "in" | "out", inCount: number, lastAt: string, email = "jane.park@gs.com"): BankerThread => ({
    id,
    subject: "s",
    snippet: "",
    firstAt: "2026-11-01T00:00:00Z",
    lastAt,
    count: 2,
    inCount,
    outCount: 1,
    lastDir,
    people: [{ name: "Jane Park", email }],
  });
  const rows = conversationRows(
    [th("t1", "in", 1, "2026-12-10T00:00:00Z"), th("t2", "out", 1, "2026-12-12T00:00:00Z"), th("t3", "out", 0, "2026-12-14T00:00:00Z", "new.person@gs.com"), th("t4", "in", 1, "2026-12-09T00:00:00Z", "who@evercore.com")],
    [base, { ...base, id: "c2", name: "Eve Lee", email: "eve@evercore.com", bank: "Evercore", handledAt: "2026-12-11T00:00:00Z", aliases: ["who@evercore.com"] } as Contact],
    { "gs.com": "Goldman Sachs", "evercore.com": "Evercore" },
    {},
  );
  const g = Object.fromEntries(rows.map((r) => [r.t.id, r.group]));
  check("rows: they wrote last → your move", g.t1 === "yours", g);
  check("rows: you wrote last after they'd written → waiting on them", g.t2 === "waiting", g);
  check("rows: only you wrote → no reply yet", g.t3 === "cold", g);
  check("rows: they wrote last but you marked it done since → waiting", g.t4 === "waiting", g);
  const r1 = rows.find((r) => r.t.id === "t1")!;
  check("rows: matched to the tracker by address", r1.contact?.id === "c1" && r1.bank === "Goldman Sachs", r1.contact?.id);
  const r4 = rows.find((r) => r.t.id === "t4")!;
  check("rows: matched by an alias", r4.contact?.id === "c2", r4.contact?.id);
  const r3 = rows.find((r) => r.t.id === "t3")!;
  check("rows: not in the tracker → bank from the domain, name from Gmail", !r3.contact && r3.bank === "Goldman Sachs" && r3.name === "Jane Park", r3);
  check("rows: your move first, oldest first; then waiting; then no reply", rows.map((r) => r.t.id).join() === "t1,t2,t4,t3", rows.map((r) => r.t.id));
  const done = conversationRows([th("t1", "in", 1, "2026-12-10T00:00:00Z")], [base], { "gs.com": "Goldman Sachs" }, { t1: "2026-12-11T00:00:00Z" });
  check("rows: a thread you said needs no reply → waiting", done[0].group === "waiting", done[0].group);
}

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
