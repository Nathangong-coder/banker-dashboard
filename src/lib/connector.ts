import { targetSummer } from "./programs";
import { applyAsks, type Asks } from "./applyAsks";
import { STAGES, STAGE_LABEL, STAGE_TO_JOB, type AppStage } from "./appRecords";
import { fillScheduling, schedulingOf } from "./scheduling";
import { JOB_STATUSES, type JobApplication } from "./apply";
import { canonBank, properBankName } from "./banks";
import { chatPatch } from "./chatLog";
import { chatRecords } from "./chatEvidence";
import { editPatch, type ContactEdit } from "./contactEdit";
import { DEFAULT_SETTINGS } from "./defaults";
import { nextAction, pendingSend } from "./followups";
import { startFrom, whenLabel } from "./inviteCommand";
import { teamOf } from "./locationTeam";
import { buildContact } from "./newContact";
import { mayWrite } from "./oauthRules";
import { PROCESS_COLUMNS, type ProcessColumn } from "./processColumns";
import { detectRegion } from "./region";
import { vpPlusWarning } from "./seniority";
import { fromDocs, type Docs } from "./syncDocs";
import { tasteRank, type Taste } from "./taste";
import { setWarmAlerts, type Reminder } from "./thinkAbout";
import { todoItems, type TodoItem } from "./todoList";
import { STATUS_LABEL, type BankMeta, type Contact, type ConversationKind, type Settings, type Status } from "./types";
import { latestIso, uid } from "./util";

/**
 * The ChatGPT / Claude connector's tools (api/mcp; owner, 2026-12-24: "integrate directly with chatgpt and claude"),
 * over the user's own account data (the same sync docs every browser reads, lib/syncDocs.ts). Pure: the route passes in
 * how to read and write docs and the few things that need Google, so check:mcp runs every tool on made-up data.
 *
 * Rules (both directories' policies, and ours):
 * - No tool sends an email. The only thing that reaches someone else is a calendar invite.
 * - Nothing from the text of anyone's email is handed to the app: names, dates, statuses and the user's own notes only
 *   (Google's Limited Use rules for Gmail data; /privacy says so).
 * - Descriptions say what a tool does, never what the model should do elsewhere.
 * - Answers are small: lists are capped and say how many there are.
 */

export interface Book {
  contacts: Contact[];
  banks: Record<string, BankMeta | undefined>;
  jobs: JobApplication[];
  settings: Settings;
  taste: Taste | null;
  coverage: {
    reminders?: Record<string, Reminder>;
    processAt?: Record<string, string>;
    processColumns?: ProcessColumn[];
    tierOf?: Record<string, string>;
    asks?: Asks;
  };
}

/** Docs a tool needs: people, banks, applications, the coverage maps and settings (never saved keys: see `bookFrom`). */
export const wantedDoc = (k: string) => /^(c:|b:|aj:|cm:(reminders|processAt|tierOf|asks)\u0000|cov$|s:(settings|taste)$)/.test(k);

export function bookFrom(docs: Docs): Book {
  const s = fromDocs(docs) as { contacts?: Contact[]; banks?: Book["banks"]; apply?: { jobs?: JobApplication[] }; settings?: Partial<Settings>; taste?: Taste | null; coverage?: Book["coverage"] };
  // API keys and the server token are in the settings doc: drop them right here, no tool can see them.
  const settings = { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) } as Settings & Record<string, unknown>;
  for (const k of ["vault", "server", "ntfy", "twilio", "whatsapp", "telegram"]) delete settings[k];
  return { contacts: s.contacts ?? [], banks: s.banks ?? {}, jobs: s.apply?.jobs ?? [], settings, taste: s.taste ?? null, coverage: s.coverage ?? {} };
}

/** What the server's hourly Gmail check saw since the dashboard was last open. */
export type Live = Record<string, { lastEmailedAt?: string; lastHeardAt?: string; repliedAt?: string }>;

export interface ToolContext {
  now: number;
  tz: string;
  scope: string;
  book: () => Promise<Book>;
  live: () => Promise<Live>;
  /** Save docs to the account (the dashboard picks them up on its next sync). */
  write: (docs: Docs) => Promise<void>;
  account: { gmail: string | null; replyTracking: boolean; calendar: boolean };
  google: {
    invite: (e: { email: string; title: string; description?: string; start: Date; minutes: number; notify: boolean }) => Promise<{ link?: string }>;
    /** Coverage's own queue: cancels it, or throws when it has gone out. */
    cancel: (draftId: string) => Promise<void>;
    /** Drafts waiting for the user (or a browser agent) to put in Gmail's Schedule send. */
    handoff: () => Promise<Out>;
    checkScheduled: () => Promise<Out>;
  };
}

type Out = Record<string, unknown>;
type Args = Record<string, unknown>;
type Schema = Record<string, unknown>;

export interface ConnectorTool {
  name: string;
  title: string;
  description: string;
  input: Schema;
  output: Schema;
  /** Changes nothing. */
  readOnly: boolean;
  /** Replaces or cancels something, or can't be taken back. */
  destructive: boolean;
  idempotent: boolean;
  /** Reaches people outside the user's account. */
  openWorld: boolean;
  run: (ctx: ToolContext, args: Args) => Promise<Out>;
}

/* ---------------- helpers ---------------- */

const DAY = 86_400_000;
const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown, def: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v ?? def)) || def));
const clip = (s: string | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || undefined);

/** "2026-12-24" in the user's zone. */
export const dayIn = (tz: string, ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const when = (ctx: ToolContext, iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? new Intl.DateTimeFormat("en-US", { timeZone: ctx.tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : undefined);
const day = (ctx: ToolContext, iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : dayIn(ctx.tz, Date.parse(iso))) : undefined);

const EMAILED = new Set<Status>(["sent", "followed_up", "replied", "call_scheduled", "done"]);
const REPLIED = new Set<Status>(["replied", "call_scheduled", "done"]);
const emailed = (c: Contact) => !!c.sentAt || EMAILED.has(c.status);
const replied = (c: Contact) => !!c.repliedAt || REPLIED.has(c.status);
const chatted = (c: Contact, now: number) => chatRecords(c, now).some((r) => r.state === "confirmed" || r.state === "likely");
const waiting = (c: Contact) => c.status !== "ignored" && emailed(c) && !replied(c);

const withLive = (c: Contact, l?: Live[string]): Contact => {
  if (!l) return c;
  const heard = latestIso(c.lastHeardAt, l.lastHeardAt);
  const out = latestIso(c.lastEmailedAt, l.lastEmailedAt);
  return heard === c.lastHeardAt && out === c.lastEmailedAt ? c : { ...c, lastHeardAt: heard, lastEmailedAt: out, repliedAt: c.repliedAt ?? l.repliedAt };
};
async function people(ctx: ToolContext) {
  const [b, l] = await Promise.all([ctx.book(), ctx.live()]);
  return { b, contacts: b.contacts.map((c) => withLive(c, l[c.id])) };
}

const officeTeam = (c: Contact) => [c.location || (c.region === "Other" ? "" : c.region), teamOf(c)].filter(Boolean).join(" · ") || undefined;
const row = (ctx: ToolContext, c: Contact): Out => ({
  id: c.id,
  name: c.name,
  bank: c.bank,
  title: c.position || undefined,
  office: officeTeam(c),
  status: STATUS_LABEL[c.status],
  email: c.email || undefined,
  lastEmailed: day(ctx, latestIso(c.lastEmailedAt, c.lastTouchAt ?? c.sentAt)),
  lastHeard: day(ctx, latestIso(c.lastHeardAt, c.repliedAt)),
});

const words = (s: string) => s.toLowerCase().split(/[\s,]+/).filter(Boolean);
function matches(contacts: Contact[], q: string) {
  const w = words(q);
  return contacts.filter((c) => {
    const hay = `${c.name} ${c.bank} ${c.position} ${c.team ?? ""} ${c.location}`.toLowerCase();
    return w.every((x) => hay.includes(x)) || (!!c.email && c.email.toLowerCase() === q.toLowerCase());
  });
}
/** The one person meant by an id, an email or a name (+ bank). Throws with the choices when it isn't one. */
export function pickPerson(contacts: Contact[], who: string): Contact {
  const w = who.trim();
  if (!w) throw new Error("Say who: an id from search_people, an email address or a name.");
  const exact = contacts.find((c) => c.id === w) ?? contacts.find((c) => c.email && [c.email, ...(c.aliases ?? [])].some((e) => e.toLowerCase() === w.toLowerCase()));
  if (exact) return exact;
  const same = contacts.filter((c) => c.name.toLowerCase() === w.toLowerCase());
  const hits = same.length ? same : matches(contacts, w);
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new Error(`Nobody in Coverage matches "${clip(w, 60)}".`);
  throw new Error(`"${clip(w, 60)}" matches ${hits.length} people: ${hits.slice(0, 6).map((c) => `${c.name} (${c.bank}, id ${c.id})`).join("; ")}. Use the id.`);
}

const personDoc = (c: Contact): Docs => ({ [`c:${c.id}`]: c });
const change = (c: Contact, patch: Partial<Contact>, now: number, note: string, type: "note" | "status" = "note"): Contact => ({ ...c, ...patch, history: [...(c.history ?? []), { at: new Date(now).toISOString(), type, note }] });
const SAVED = "Saved to the user's Coverage account. An open Coverage tab shows it after its next sync.";

const columnsOf = (b: Book) => (b.coverage.processColumns?.length ? b.coverage.processColumns : PROCESS_COLUMNS);
const jobStage = (j: JobApplication) => (j.manual ? STAGE_LABEL[j.manual.stage] : (JOB_STATUSES.find((s) => s.id === j.status)?.label ?? j.status));
const jobRow = (ctx: ToolContext, j: JobApplication): Out => ({
  id: j.id,
  firm: j.company,
  role: j.role,
  stage: jobStage(j),
  deadline: j.deadline || undefined,
  submitted: day(ctx, j.submittedAt),
  location: j.location || undefined,
  notes: clip(j.notes, 300),
  link: /^https:/.test(j.url) ? j.url : undefined,
});

const TODO_KIND: Record<TodoItem["kind"], string> = { reply: "reply owed", thank: "thank-you owed", check_in: "check-in", quiet: "went quiet", follow_up: "follow-up", reminder: "reminder", chat: "confirm a chat", referral: "referral step", ask: "tell them you applied and ask for a referral" };
const KINDS: ConversationKind[] = ["coffee_chat", "call", "info_session", "in_person", "email", "other"];

function todos(ctx: ToolContext, b: Book, contacts: Contact[]) {
  // A module setting in the shared rules (each browser has one user; here it's set per request, with no await between).
  setWarmAlerts(b.settings.warmAlerts);
  // The workbook isn't here: application emails go by the tracked applications and the Process board.
  const asks = applyAsks({ contacts, jobs: b.jobs, targets: [], board: b.coverage.processAt, asks: b.coverage.asks, targetSummer: targetSummer(b.settings.profile?.year, new Date(ctx.now)) }, ctx.now);
  return todoItems(contacts, b.banks, b.settings.followUp, b.coverage.reminders, ctx.now, b.taste, undefined, asks);
}

/* ---------------- schemas ---------------- */

const S = (description: string, extra: Schema = {}): Schema => ({ type: "string", description, ...extra });
const N = (description: string, extra: Schema = {}): Schema => ({ type: "number", description, ...extra });
const B = (description: string): Schema => ({ type: "boolean", description });
const list = (items: Schema): Schema => ({ type: "array", items });
const obj = (properties: Record<string, Schema> = {}, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
const PERSON_ROW = obj(
  { id: S("Use this id with the other tools"), name: S("Full name"), bank: S("Bank or firm"), title: S("Job title"), office: S("Office and team"), status: S("Where outreach to them stands"), email: S("Work email"), lastEmailed: S("Day of the user's last email to them"), lastHeard: S("Day of their last email") },
  ["id", "name", "bank", "status"],
);
const JOB_ROW = obj(
  { id: S("Use this id with update_application"), firm: S("Firm"), role: S("Role"), stage: S("Where the application stands"), deadline: S("Deadline"), submitted: S("Day submitted"), location: S("Office"), notes: S("The user's notes"), link: S("Posting") },
  ["id", "firm", "role", "stage"],
);
const SAVED_OUT = (extra: Record<string, Schema> = {}) => obj({ saved: B("True once stored"), message: S("What happened, in words"), ...extra }, ["saved", "message"]);
const WHO = S("The person: an id from search_people (best), an email address, or a name.");
const ON = "YYYY-MM-DD in the user's time zone";

/* ---------------- tools ---------------- */

export const CONNECTOR_TOOLS: ConnectorTool[] = [
  {
    name: "account_overview",
    title: "Coverage account overview",
    description: "Totals for the user's networking and applications: people tracked, emailed, replied and talked to, to-dos due, open applications, and which Google features are connected.",
    input: obj(),
    output: obj({
      today: S("Today in the user's time zone"),
      timeZone: S("The user's time zone"),
      people: N("People tracked"),
      emailed: N("People emailed"),
      replied: N("People who replied"),
      talkedTo: N("People the user has talked to"),
      banks: N("Banks with at least one person"),
      dueNow: N("To-dos due today or overdue"),
      openApplications: N("Applications without a final answer"),
      gmailConnected: B("Coverage can create and send the user's drafts"),
      replyTracking: B("Coverage checks Gmail hourly for replies"),
      calendarConnected: B("Coverage can read the user's calendar"),
      topBanks: list(S("The user's top banks, in order")),
    }),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx) => {
      const { b, contacts } = await people(ctx);
      const today = dayIn(ctx.tz, ctx.now);
      return {
        today,
        timeZone: ctx.tz,
        people: contacts.length,
        emailed: contacts.filter(emailed).length,
        replied: contacts.filter(replied).length,
        talkedTo: contacts.filter((c) => chatted(c, ctx.now)).length,
        banks: new Set(contacts.map((c) => canonBank(c.bank))).size,
        dueNow: todos(ctx, b, contacts).filter((t) => !t.soon && (day(ctx, t.due) ?? "") <= today).length,
        openApplications: b.jobs.filter((j) => j.addedBy !== "ai" && !["offer", "rejected", "withdrawn"].includes(j.status)).length,
        gmailConnected: !!ctx.account.gmail,
        replyTracking: ctx.account.replyTracking,
        calendarConnected: ctx.account.calendar,
        topBanks: b.taste?.firms.map((f) => f.name) ?? [],
      };
    },
  },
  {
    name: "list_todos",
    title: "List networking to-dos",
    description: "The user's networking to-do list, most urgent first: replies and thank-yous they owe, check-ins, follow-ups due, reminders, and referral steps. Covers everything overdue or due within the next 7 days.",
    input: obj({ within_days: N("How many days ahead to include: 0 = today and overdue only (default 7).", { minimum: 0, maximum: 7 }), limit: N("Most items to return (default 25).", { minimum: 1, maximum: 60 }) }),
    output: obj({
      today: S("Today in the user's time zone"),
      total: N("Items in that range"),
      items: list(obj({ key: S("Use with complete_todo"), what: S("What to do"), type: S("Kind of to-do"), why: S("Why it's on the list"), due: S(ON), overdue: B("Due before today"), personId: S("The person's id"), bank: S("Their bank") }, ["key", "what", "type", "due", "overdue"])),
    }),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const { b, contacts } = await people(ctx);
      const today = dayIn(ctx.tz, ctx.now);
      const last = dayIn(ctx.tz, ctx.now + num(a.within_days ?? 7, 7, 0, 7) * DAY);
      const items = todos(ctx, b, contacts)
        .map((t) => ({ t, due: day(ctx, t.due) ?? today }))
        .filter((x) => x.due <= last);
      return {
        today,
        total: items.length,
        items: items.slice(0, num(a.limit, 25, 1, 60)).map(({ t, due }) => ({ key: t.key, what: clip(t.title, 200), type: TODO_KIND[t.kind], why: clip(t.why, 160), due, overdue: due < today, personId: t.c?.id, bank: t.c?.bank })),
      };
    },
  },
  {
    name: "search_people",
    title: "Search people",
    description: "Find bankers and other contacts in the user's tracker by name, bank, title, office or team, optionally by where outreach stands. Returns short records with ids.",
    input: obj({
      query: S("Words to match, e.g. \"Rohan BMO\", \"evercore tech\". Empty = everyone."),
      status: S("Only people at this point.", { enum: ["not_contacted", "drafted", "waiting", "replied", "talked", "referred", "moved_on"] }),
      limit: N("Most people to return (default 15).", { minimum: 1, maximum: 50 }),
    }),
    output: obj({ total: N("How many match"), people: list(PERSON_ROW) }),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const { contacts } = await people(ctx);
      const is: Record<string, (c: Contact) => boolean> = {
        not_contacted: (c) => c.status === "new",
        drafted: (c) => c.status === "drafted",
        waiting,
        replied,
        talked: (c) => chatted(c, ctx.now),
        referred: (c) => !!c.referral,
        moved_on: (c) => c.status === "ignored",
      };
      const f = is[str(a.status)] ?? (() => true);
      const q = str(a.query, 200);
      const hits = (q ? matches(contacts, q) : contacts).filter(f).sort((x, y) => (latestIso(y.lastHeardAt, y.lastEmailedAt ?? y.sentAt) ?? "").localeCompare(latestIso(x.lastHeardAt, x.lastEmailedAt ?? x.sentAt) ?? ""));
      return { total: hits.length, people: hits.slice(0, num(a.limit, 15, 1, 50)).map((c) => row(ctx, c)) };
    },
  },
  {
    name: "get_person",
    title: "Get one person",
    description: "Everything Coverage tracks about one contact: role, contact details, dates of emails in each direction, conversations with the user's own notes, referrals, any scheduled email, and the next step. Email text is not included.",
    input: obj({ person: WHO }, ["person"]),
    output: obj({
      person: PERSON_ROW,
      linkedin: S("LinkedIn profile"),
      phone: S("Phone"),
      school: S("School"),
      notes: S("The user's notes on them"),
      emails: obj({ first: S("Day of the first email"), followUps: N("Follow-ups sent"), replied: S("Day of their first reply"), scheduled: S("When the next email goes out") }),
      conversations: list(obj({ day: S(ON), kind: S("Kind of conversation"), notes: S("The user's notes"), grade: S("AI grade") }, ["day", "kind"])),
      upcomingCall: S("The next call on the calendar"),
      referredYou: B("They referred the user to someone"),
      referredBy: S("Who referred the user to them"),
      nextStep: S("What's next, and when"),
      caution: S("Why to think twice before emailing them"),
    }, ["person"]),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const { b, contacts } = await people(ctx);
      const c = pickPerson(contacts, str(a.person, 200));
      const next = nextAction(c, b.settings.followUp, b.banks[`${c.bank}|${c.region}`], new Date(ctx.now));
      const mine = todos(ctx, b, contacts).find((t) => t.c?.id === c.id);
      const queued = pendingSend(c, ctx.now);
      return {
        person: row(ctx, c),
        linkedin: c.linkedin || undefined,
        phone: c.phone,
        school: c.school,
        notes: clip(c.comment, 1500),
        emails: { first: day(ctx, c.sentAt), followUps: c.followUps ?? 0, replied: day(ctx, c.repliedAt), scheduled: when(ctx, queued?.at) },
        conversations: (c.chats ?? []).slice(0, 8).map((x) => ({ day: day(ctx, x.at) ?? "", kind: (x.kind ?? "coffee_chat").replace("_", " "), notes: clip(x.notes, 1200), grade: x.grade ? `${x.grade.letter} (${x.grade.score})` : undefined })),
        upcomingCall: c.call && Date.parse(c.call.at) > ctx.now ? when(ctx, c.call.at) : undefined,
        referredYou: !!c.referral,
        referredBy: c.referredBy?.name,
        nextStep: mine ? `${mine.title} (due ${day(ctx, mine.due)})` : next.label || undefined,
        caution: vpPlusWarning(c, b.settings.outreach)?.text,
      };
    },
  },
  {
    name: "recent_replies",
    title: "Recent replies",
    description: "Who has written back to the user lately, when, whether the user has answered since, and anyone new they introduced. Dates and names only; email text is not included.",
    input: obj({ days: N("How far back (default 14).", { minimum: 1, maximum: 90 }) }),
    output: obj({ days: N("Days covered"), total: N("People who wrote back"), replies: list(obj({ personId: S("The person's id"), name: S("Name"), bank: S("Bank"), heard: S("When they last wrote"), answered: B("The user has emailed them since"), introduced: list(S("Someone they introduced")) }, ["personId", "name", "bank", "heard", "answered"])) }),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const days = num(a.days, 14, 1, 90);
      const { contacts } = await people(ctx);
      const heard = (c: Contact) => latestIso(c.lastHeardAt, c.repliedAt);
      const hits = contacts.filter((c) => heard(c) && ctx.now - Date.parse(heard(c)!) < days * DAY).sort((x, y) => heard(y)!.localeCompare(heard(x)!));
      return {
        days,
        total: hits.length,
        replies: hits.slice(0, 40).map((c) => ({
          personId: c.id,
          name: c.name,
          bank: c.bank,
          heard: when(ctx, heard(c)),
          answered: [c.lastEmailedAt, c.handledAt].some((x) => !!x && x > heard(c)!),
          introduced: (c.signals ?? []).filter((s) => s.kind === "intro" && s.status !== "dismissed").flatMap((s) => (s.people ?? []).map((p) => p.name)).slice(0, 5),
        })),
      };
    },
  },
  {
    name: "bank_coverage",
    title: "Bank coverage",
    description: "Where the user stands at each bank: people found, emailed, waiting on, talked to and referrals, the recruiting step the bank is at, and applications there. Ask for one bank to also get its people.",
    input: obj({ bank: S("One bank's name. Empty = every bank."), limit: N("Most banks to return (default 30).", { minimum: 1, maximum: 80 }) }),
    output: obj({
      total: N("Banks tracked"),
      banks: list(obj({ bank: S("Bank"), topBankRank: N("Place in the user's top 10"), step: S("Recruiting step"), people: N("People found"), emailed: N("Emailed"), waitingOn: N("Emailed, no reply yet"), talkedTo: N("Talked to"), referrals: N("Referred the user"), applications: list(S("Role and stage")) }, ["bank", "people", "emailed", "waitingOn", "talkedTo", "referrals"])),
      people: list(PERSON_ROW),
    }, ["total", "banks"]),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const { b, contacts } = await people(ctx);
      const by = new Map<string, { name: string; list: Contact[]; jobs: JobApplication[] }>();
      const get = (name: string) => {
        const k = canonBank(name) || name.toLowerCase();
        if (!by.has(k)) by.set(k, { name: properBankName(name), list: [], jobs: [] });
        return by.get(k)!;
      };
      for (const f of b.taste?.firms ?? []) get(f.name);
      for (const c of contacts) if (c.bank) get(c.bank).list.push(c);
      for (const j of b.jobs) if (j.company && j.addedBy !== "ai") get(j.company).jobs.push(j);
      const label = new Map(columnsOf(b).map((c) => [c.id, c.label]));
      const asked = str(a.bank, 120);
      const keys = asked ? [...by.keys()].filter((k) => k === canonBank(asked) || by.get(k)!.name.toLowerCase().includes(asked.toLowerCase())) : [...by.keys()];
      if (asked && !keys.length) throw new Error(`No people or applications at "${asked}" in Coverage yet.`);
      const rows = keys
        .map((k) => {
          const g = by.get(k)!;
          const rank = tasteRank(b.taste, k);
          const at = b.coverage.processAt?.[k];
          return {
            k,
            rank,
            out: {
              bank: g.name,
              topBankRank: rank < 99 ? rank + 1 : undefined,
              step: at ? (label.get(at) ?? at) : g.list.some(emailed) ? "Networking" : "Watching",
              people: g.list.length,
              emailed: g.list.filter(emailed).length,
              waitingOn: g.list.filter(waiting).length,
              talkedTo: g.list.filter((c) => chatted(c, ctx.now)).length,
              referrals: g.list.filter((c) => c.referral).length,
              applications: g.jobs.slice(0, 5).map((j) => `${j.role}: ${jobStage(j)}`),
            },
          };
        })
        .sort((x, y) => x.rank - y.rank || y.out.people - x.out.people);
      return { total: by.size, banks: rows.slice(0, num(a.limit, 30, 1, 80)).map((r) => r.out), people: asked ? rows.flatMap((r) => by.get(r.k)!.list).slice(0, 40).map((c) => row(ctx, c)) : undefined };
    },
  },
  {
    name: "list_applications",
    title: "List applications",
    description: "Internship and job applications the user tracks: firm, role, stage, deadline and the day submitted.",
    input: obj({ firm: S("Only this firm."), open_only: B("Leave out offers, rejections and withdrawn ones (default false).") }),
    output: obj({ total: N("How many match"), applications: list(JOB_ROW) }),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const { jobs } = await ctx.book();
      const firm = str(a.firm, 120);
      const hits = jobs
        .filter((j) => j.addedBy !== "ai" && (!firm || canonBank(j.company) === canonBank(firm) || j.company.toLowerCase().includes(firm.toLowerCase())))
        .filter((j) => a.open_only !== true || !["offer", "rejected", "withdrawn"].includes(j.manual ? STAGE_TO_JOB[j.manual.stage] : j.status))
        .sort((x, y) => (x.deadline || "9999").localeCompare(y.deadline || "9999"));
      return { total: hits.length, applications: hits.slice(0, 60).map((j) => jobRow(ctx, j)) };
    },
  },
  {
    name: "scheduled_emails",
    title: "Scheduled emails",
    description: "Emails the user has already written and queued: who, which email, when it goes out (the user's time zone), and whether Coverage or Gmail's Schedule send will send it.",
    input: obj(),
    output: obj({ total: N("Emails queued"), emails: list(obj({ personId: S("The person's id"), name: S("Name"), bank: S("Bank"), email: S("Which email"), at: S("When"), sentBy: S("Who sends it"), draftId: S("Use with cancel_scheduled_email (Coverage's own queue only)") }, ["personId", "name", "email", "at", "sentBy"])) }),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: async (ctx) => {
      const { contacts } = await ctx.book();
      const step = (n?: number) => (n === undefined ? "Email" : n === 0 ? "First email" : n < 0 ? "Check-in" : `Follow-up #${n}`);
      const rows = contacts
        .map((c) => ({ c, p: pendingSend(c, ctx.now) }))
        .filter((x) => x.p)
        .sort((x, y) => x.p!.at.localeCompare(y.p!.at))
        .map(({ c, p }) => ({
          personId: c.id,
          name: c.name,
          bank: c.bank,
          email: step(p!.how === "coverage" ? c.serverSend?.step : c.gmailSchedule?.step),
          at: when(ctx, p!.at),
          sentBy: p!.how === "coverage" ? "Coverage" : p!.how === "gmail" ? "Gmail Schedule send" : "Not scheduled in Gmail yet",
          draftId: p!.how === "coverage" ? c.serverSend?.draftId : undefined,
        }));
      return { total: rows.length, emails: rows.slice(0, 60) };
    },
  },
  {
    name: "emails_to_schedule",
    title: "Drafts waiting for Gmail Schedule send",
    description: "Gmail drafts the user still has to put into Gmail's own Schedule send, each with the draft's link and the exact date and time chosen in Coverage. Read-only: nothing is scheduled or sent.",
    input: obj(),
    output: obj({
      count: N("Drafts waiting"),
      timeZone: S("Zone of the times"),
      items: list(obj({ name: S("Name"), to: S("Address"), email: S("Which email"), subject: S("Subject"), sendAt: S("When"), gmailDate: S("Date as Gmail writes it"), gmailTime: S("Time as Gmail writes it"), draftUrl: S("The draft in Gmail") }, ["name", "to", "sendAt", "draftUrl"])),
    }, ["count"]),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: (ctx) => ctx.google.handoff(),
  },
  {
    name: "confirm_scheduled",
    title: "Check Gmail's Scheduled folder",
    description: "Checks which drafts from emails_to_schedule are now in the user's Gmail Scheduled folder at the chosen time, and which are missing. Read-only.",
    input: obj(),
    output: obj({
      checked: B("Gmail could be read"),
      why: S("Why it couldn't"),
      found: list(obj({ name: S("Name"), sendAt: S("When") })),
      missing: list(obj({ name: S("Name"), sendAt: S("When"), draftUrl: S("The draft in Gmail") })),
    }, ["checked"]),
    readOnly: true,
    destructive: false,
    idempotent: true,
    openWorld: false,
    run: (ctx) => ctx.google.checkScheduled(),
  },
  {
    name: "add_person",
    title: "Add a person",
    description: "Add one new contact to the user's tracker. Refused when that person is already there (same email, LinkedIn, or name and bank). Doesn't email anyone.",
    input: obj(
      { name: S("Full name"), bank: S("Bank or firm"), title: S("Job title, e.g. \"Analyst\""), office: S("City, e.g. \"New York\""), team: S("Coverage group, e.g. \"Tech\", \"Healthcare\""), email: S("Work email, only when the user gave it"), linkedin: S("LinkedIn profile link"), note: S("The user's note") },
      ["name", "bank"],
    ),
    output: SAVED_OUT({ person: PERSON_ROW }),
    readOnly: false,
    destructive: false,
    idempotent: false,
    openWorld: false,
    run: async (ctx, a) => {
      const { contacts } = await ctx.book();
      const office = str(a.office, 80);
      const c = buildContact(
        { name: str(a.name, 120), bank: str(a.bank, 120), position: str(a.title, 160), location: office, region: office ? detectRegion(office) : "Other", team: str(a.team, 60), email: str(a.email, 200), linkedin: str(a.linkedin, 300), comment: str(a.note, 2000) },
        contacts,
        { note: "Added from a connected AI app", now: new Date(ctx.now).toISOString() },
      );
      await ctx.write(personDoc(c));
      return { saved: true, message: `Added ${c.name} at ${c.bank}. ${SAVED}`, person: row(ctx, c) };
    },
  },
  {
    name: "add_note",
    title: "Add a note about a person",
    description: "Append a dated note to a contact's notes. Existing notes stay.",
    input: obj({ person: WHO, note: S("The note, in the user's words") }, ["person", "note"]),
    output: SAVED_OUT({ personId: S("The person's id") }),
    readOnly: false,
    destructive: false,
    idempotent: false,
    openWorld: false,
    run: async (ctx, a) => {
      const c = pickPerson((await ctx.book()).contacts, str(a.person, 200));
      const note = str(a.note, 1500);
      if (!note) throw new Error("The note is empty.");
      const [, m, d] = dayIn(ctx.tz, ctx.now).split("-").map(Number);
      const comment = [c.comment?.trim(), `${m}/${d}: ${note}`].filter(Boolean).join("\n");
      await ctx.write(personDoc(change(c, { comment }, ctx.now, "Note added from a connected AI app")));
      return { saved: true, message: `Note added to ${c.name}. ${SAVED}`, personId: c.id };
    },
  },
  {
    name: "update_person",
    title: "Update a person",
    description: "Change where outreach to a contact stands, or correct their title, bank, office, team, email, phone or LinkedIn. Replaces the old value. Only the fields given change.",
    input: obj(
      {
        person: WHO,
        status: S("New status (moved_on = stop following up).", { enum: ["not_contacted", "sent", "followed_up", "replied", "call_scheduled", "done", "moved_on"] }),
        referred_user: B("True when they referred the user to someone"),
        title: S("Job title"),
        bank: S("Bank or firm"),
        office: S("City"),
        team: S("Coverage group"),
        email: S("Work email"),
        phone: S("Phone"),
        linkedin: S("LinkedIn profile link"),
      },
      ["person"],
    ),
    output: SAVED_OUT({ person: PERSON_ROW }),
    readOnly: false,
    destructive: true,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const c = pickPerson((await ctx.book()).contacts, str(a.person, 200));
      const edit: ContactEdit = {};
      const STATUS: Record<string, Status> = { not_contacted: "new", moved_on: "ignored" };
      if (str(a.status)) {
        const s = STATUS[str(a.status)] ?? (str(a.status) as Status);
        if (!(s in STATUS_LABEL)) throw new Error("Unknown status.");
        edit.status = s;
      }
      const map: [string, "position" | "bank" | "location" | "team" | "email" | "phone" | "linkedin"][] = [["title", "position"], ["bank", "bank"], ["office", "location"], ["team", "team"], ["email", "email"], ["phone", "phone"], ["linkedin", "linkedin"]];
      for (const [from, to] of map) if (str(a[from])) edit[to] = str(a[from], 300);
      if (edit.email && !/^\S+@\S+\.\S+$/.test(edit.email)) throw new Error("That email address doesn't look right.");
      if (edit.linkedin && !/linkedin\.com\/in\//i.test(edit.linkedin)) throw new Error("That LinkedIn link should look like linkedin.com/in/…");
      const at = new Date(ctx.now).toISOString();
      const { patch, event } = editPatch(c, edit, at);
      if (a.referred_user === true && !c.referral) patch.referral = { at, source: "manual" };
      if (a.referred_user === false && c.referral) patch.referral = undefined;
      if (!Object.keys(patch).length) return { saved: false, message: `Nothing to change: ${c.name} already looks like that.`, person: row(ctx, c) };
      const next = change(c, patch, ctx.now, `${event?.note ?? "Edited"} (from a connected AI app)`, event ? "status" : "note");
      await ctx.write(personDoc(next));
      return { saved: true, message: `Updated ${next.name}. ${SAVED}`, person: row(ctx, next) };
    },
  },
  {
    name: "log_conversation",
    title: "Log a conversation",
    description: "Record a coffee chat, call or meeting the user had with a contact, with their notes. Coverage then reminds them to send a thank-you.",
    input: obj({ person: WHO, kind: S("Kind of conversation (default coffee_chat).", { enum: KINDS }), day: S(`The day it happened, ${ON} (default today).`), notes: S("The user's notes"), rating: N("The user's own rating out of 10, only when they gave one.", { minimum: 0, maximum: 10 }) }, ["person"]),
    output: SAVED_OUT({ personId: S("The person's id") }),
    readOnly: false,
    destructive: false,
    idempotent: false,
    openWorld: false,
    run: async (ctx, a) => {
      const c = pickPerson((await ctx.book()).contacts, str(a.person, 200));
      const kind = (KINDS as string[]).includes(str(a.kind)) ? (str(a.kind) as ConversationKind) : "coffee_chat";
      const d = str(a.day, 10) || dayIn(ctx.tz, ctx.now);
      const at = startFrom(`${d}T12:00`, ctx.tz);
      if (!at) throw new Error("day must look like 2026-12-24.");
      if (at.getTime() > ctx.now + DAY) throw new Error("That day hasn't happened yet.");
      const rating = typeof a.rating === "number" ? `Your rating: ${num(a.rating, 5, 0, 10)}/10` : "";
      const notes = [rating, str(a.notes, 8000)].filter(Boolean).join("\n");
      const { patch, note } = chatPatch(c, { kind, at: at.toISOString(), notes, source: "connector" });
      await ctx.write(personDoc(change(c, patch, ctx.now, `${note} (from a connected AI app)`)));
      return { saved: true, message: `Logged the ${kind.replace("_", " ")} with ${c.name} on ${d}. ${SAVED}`, personId: c.id };
    },
  },
  {
    name: "add_reminder",
    title: "Add a reminder",
    description: "Put a dated reminder on the user's Coverage to-do list, optionally about a contact.",
    input: obj({ note: S("What to remember"), due: S(ON), person: S("Who it's about: an id, email or name (optional).") }, ["note", "due"]),
    output: SAVED_OUT({ key: S("Use with complete_todo") }),
    readOnly: false,
    destructive: false,
    idempotent: false,
    openWorld: false,
    run: async (ctx, a) => {
      const due = str(a.due, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due))) throw new Error("due must look like 2026-12-24.");
      const note = str(a.note, 500);
      if (!note) throw new Error("The reminder is empty.");
      const c = str(a.person) ? pickPerson((await ctx.book()).contacts, str(a.person, 200)) : undefined;
      const r: Reminder = { id: uid("rem"), due, note, contactId: c?.id, bank: c?.bank, createdAt: new Date(ctx.now).toISOString(), source: "manual" };
      await ctx.write({ [`cm:reminders\u0000${r.id}`]: r });
      return { saved: true, message: `Reminder set for ${due}. ${SAVED}`, key: `r:${r.id}` };
    },
  },
  {
    name: "complete_todo",
    title: "Mark a to-do done",
    description: "Take one item off the user's to-do list, by its key from list_todos. A reply, thank-you or check-in is recorded as handled; a follow-up is skipped for now. No email is sent.",
    input: obj({ key: S("The item's key from list_todos") }, ["key"]),
    output: SAVED_OUT(),
    readOnly: false,
    destructive: true,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const { b, contacts } = await people(ctx);
      const key = str(a.key, 300);
      const t = todos(ctx, b, contacts).find((x) => x.key === key);
      if (!t) throw new Error("That to-do isn't on the list anymore. Call list_todos again.");
      const at = new Date(ctx.now).toISOString();
      if (t.kind === "reminder" && t.reminderId) {
        const r = b.coverage.reminders?.[t.reminderId] ?? { id: t.reminderId, due: t.due.slice(0, 10), note: t.title, contactId: t.c?.id, bank: t.c?.bank, createdAt: at, source: "found" as const };
        await ctx.write({ [`cm:reminders\u0000${t.reminderId}`]: { ...r, done: at } });
      } else if (t.kind === "ask" && t.askKey && t.c) {
        const d = b.coverage.asks?.[t.askKey] ?? {};
        await ctx.write({ [`cm:asks\u0000${t.askKey}`]: { ...d, drafted: undefined, asked: [...(d.asked ?? []), { contactId: t.c.id, at }] } });
      } else {
        const c = t.c && b.contacts.find((x) => x.id === t.c!.id);
        if (!c || t.kind === "referral") throw new Error("That one is settled in Coverage itself (Follow-ups → Referrals).");
        const patch: Partial<Contact> =
          t.kind === "chat" && t.chatDay ? { chatVerdicts: { ...(c.chatVerdicts ?? {}), [t.chatDay]: "yes" } } : t.kind === "follow_up" && t.dismissKey ? { dismissed: [...(c.dismissed ?? []), t.dismissKey].slice(-40) } : { handledAt: at };
        await ctx.write(personDoc(change(c, patch, ctx.now, `Done: ${t.title} (from a connected AI app)`)));
      }
      return { saved: true, message: `Done: ${t.title}. ${SAVED}` };
    },
  },
  {
    name: "update_application",
    title: "Update an application",
    description: "Set where one of the user's applications stands, its deadline, or its notes. Replaces the old value. Doesn't submit or withdraw anything at the firm.",
    input: obj({ id: S("The application's id from list_applications"), stage: S("New stage.", { enum: STAGES.map((s) => s.id) }), deadline: S(ON), notes: S("The user's notes (replaces the old notes)") }, ["id"]),
    output: SAVED_OUT({ application: JOB_ROW }),
    readOnly: false,
    destructive: true,
    idempotent: true,
    openWorld: false,
    run: async (ctx, a) => {
      const j = (await ctx.book()).jobs.find((x) => x.id === str(a.id, 200));
      if (!j) throw new Error("No application with that id. Call list_applications first.");
      const next: JobApplication = { ...j };
      const at = new Date(ctx.now).toISOString();
      const stage = str(a.stage) as AppStage;
      if (stage) {
        if (!(stage in STAGE_TO_JOB)) throw new Error("Unknown stage.");
        next.manual = { stage, at };
        next.status = STAGE_TO_JOB[stage];
        if (stage === "submitted" && !next.submittedAt) next.submittedAt = at;
      }
      if (str(a.deadline)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(str(a.deadline))) throw new Error("deadline must look like 2026-12-24.");
        next.deadline = str(a.deadline);
      }
      if (typeof a.notes === "string") next.notes = str(a.notes, 4000) || undefined;
      await ctx.write({ [`aj:${j.id}`]: next });
      return { saved: true, message: `Updated ${j.company}, ${j.role}. ${SAVED}`, application: jobRow(ctx, next) };
    },
  },
  {
    name: "send_calendar_invite",
    title: "Send a calendar invite",
    description: "Create an event on the user's Google Calendar with a contact as the guest. By default Google emails the invite to the contact right away, which can't be undone. The contact needs an email address in Coverage.",
    input: obj(
      {
        person: WHO,
        start: S("Start time, e.g. 2026-12-30T15:00 (the user's time zone), or a full ISO time with an offset."),
        minutes: N("Length in minutes (default 30).", { minimum: 10, maximum: 180 }),
        title: S("Event title (default: the user's format, \"<their first name> <> <guest's first name> Coffee Chat\")."),
        description: S("Event description the guest will see (default: \"<user> (<phone>) to call <guest> (<phone>) at <time in the user's zone>\")."),
        notify: B("Email the guest the invite (default true). False = only on the user's own calendar."),
      },
      ["person", "start"],
    ),
    output: SAVED_OUT({ name: S("Guest"), email: S("Guest's address"), when: S("When"), minutes: N("Length"), invited: B("Google emailed the guest"), link: S("The event") }),
    readOnly: false,
    destructive: true,
    idempotent: false,
    openWorld: true,
    run: async (ctx, a) => {
      const c = pickPerson((await ctx.book()).contacts, str(a.person, 200));
      if (!c.email) throw new Error(`Coverage has no email address for ${c.name}.`);
      const start = startFrom(str(a.start, 40), ctx.tz);
      if (!start) throw new Error("start must look like 2026-12-30T15:00.");
      if (start.getTime() < ctx.now) throw new Error("That time has already passed.");
      const minutes = num(a.minutes, 30, 10, 180);
      const notify = a.notify !== false;
      // The user's own invite format (Settings → Email → Scheduling; default "Nathan <> Rohan Coffee Chat").
      const book = await ctx.book();
      const sch = schedulingOf(book.settings);
      const fill = (t: string) => fillScheduling(t, c, book.settings.profile, { theirTz: ctx.tz, at: start, myTz: ctx.tz });
      const ev = await ctx.google.invite({ email: c.email, title: str(a.title, 200) || fill(sch.inviteTitle), description: str(a.description) || fill(sch.inviteDescription), start, minutes, notify });
      const at = whenLabel(start, ctx.tz);
      return { saved: true, message: notify ? `Google emailed ${c.name} an invite for ${at}.` : `On the user's calendar for ${at}; ${c.name} wasn't emailed.`, name: c.name, email: c.email, when: at, minutes, invited: notify, link: ev.link };
    },
  },
  {
    name: "cancel_scheduled_email",
    title: "Cancel a scheduled email",
    description: "Stop one email in Coverage's own send queue, by its draftId from scheduled_emails. The draft stays in Gmail. Emails in Gmail's Schedule send can't be cancelled from here.",
    input: obj({ draftId: S("The draftId from scheduled_emails") }, ["draftId"]),
    output: SAVED_OUT(),
    readOnly: false,
    destructive: true,
    idempotent: false,
    openWorld: false,
    run: async (ctx, a) => {
      const id = str(a.draftId, 200);
      const c = (await ctx.book()).contacts.find((x) => x.serverSend?.draftId === id);
      await ctx.google.cancel(id);
      if (c) await ctx.write(personDoc(change(c, { serverSend: undefined }, ctx.now, "Scheduled email cancelled from a connected AI app")));
      return { saved: true, message: `Cancelled${c ? ` the email to ${c.name}` : ""}. The draft is still in Gmail.` };
    },
  },
];

/** What tools/list answers: read-only connections don't see the tools that change things. */
export function listTools(scope: string) {
  return CONNECTOR_TOOLS.filter((t) => t.readOnly || mayWrite(scope)).map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.input,
    outputSchema: t.output,
    annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: t.destructive, idempotentHint: t.idempotent, openWorldHint: t.openWorld },
  }));
}

export async function callTool(ctx: ToolContext, name: string, args: Args) {
  const tool = CONNECTOR_TOOLS.find((t) => t.name === name);
  if (!tool) throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  if (!tool.readOnly && !mayWrite(ctx.scope)) return { content: [{ type: "text", text: "This connection can only read. To allow changes, disconnect Coverage in this app, connect it again and leave \"Let it make changes\" on." }], isError: true };
  // JSON round trip: undefined fields go, and the answer matches the declared output schema.
  const out = JSON.parse(JSON.stringify(await tool.run(ctx, args))) as Out;
  return { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out };
}
