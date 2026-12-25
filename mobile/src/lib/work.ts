import type { Contact, InfoSession } from "./types";
import { owedThanks, sessionFollowUps } from "./compose";

/**
 * The website's lists, simplified for the phone (the full rules live in src/lib/followups.ts, coldSections.ts,
 * outreachBoard.ts, processTracker.ts on the website). Pure: the screens and the menu badges share them.
 */
const DAY = 86_400_000;
const t = (s?: string) => (s ? Date.parse(s) : NaN);
const lastEmail = (c: Contact) => Math.max(...[c.lastTouchAt, c.lastEmailedAt, c.sentAt].map(t).filter((x) => !Number.isNaN(x)), 0);
const replied = (c: Contact) => !!c.repliedAt || c.status === "replied" || c.status === "call_scheduled";

/** SF / NY / LA / CHI / Other, like the website's region. */
export const officeOf = (c: Contact) => (c.region && c.region !== "Other" ? c.region : c.location?.split(/[,·]/)[0]?.trim() || "Other");
export const deskOf = (c: Contact) => [officeOf(c), c.team].filter(Boolean).join(" · ");

/** Follow-up #n is due 7 days after your last email, up to 2 follow-ups (followups.ts#nextAction). */
export function followUpDue(c: Contact, now = Date.now()) {
  if (replied(c) || c.status === "ignored" || !(c.status === "sent" || c.status === "followed_up")) return null;
  const n = (c.followUps ?? 0) + 1;
  if (n > 2) return null;
  const last = lastEmail(c);
  if (!last) return null;
  const days = Math.floor((now - last) / DAY);
  if (days < 5) return null;
  return { step: n, days, due: days >= 7, late: Math.max(0, days - 7) };
}

export interface DeskGroup {
  key: string;
  bank: string;
  desk: string;
  people: Contact[];
  due: number;
}
function groups(list: Contact[], now: number): DeskGroup[] {
  const m = new Map<string, DeskGroup>();
  for (const c of list) {
    const key = `${c.bank}|${deskOf(c)}`;
    const g = m.get(key) ?? { key, bank: c.bank, desk: deskOf(c), people: [], due: 0 };
    g.people.push(c);
    if (followUpDue(c, now)?.due) g.due++;
    m.set(key, g);
  }
  return [...m.values()].sort((a, b) => b.due - a.due || a.bank.localeCompare(b.bank));
}

/** Follow-ups due's sections (coldSections.ts): Talking, Waiting on replies, Gone quiet. */
export function coldSections(contacts: Contact[], now = Date.now()) {
  const emailed = contacts.filter((c) => lastEmail(c) > 0 || replied(c));
  const talking = emailed.filter((c) => replied(c) && c.status !== "ignored");
  const waiting = emailed.filter((c) => !replied(c) && (c.status === "sent" || c.status === "followed_up"));
  const quiet = emailed.filter((c) => c.status === "ignored");
  return [
    { id: "talking", title: "Talking", tone: "green" as const, line: "Someone here replied, has a call, or referred you", groups: groups(talking, now) },
    { id: "waiting", title: "Waiting on replies", tone: "blue" as const, line: "Emailed, no answer yet: follow-ups go out on schedule", groups: groups(waiting, now) },
    { id: "quiet", title: "Gone quiet", tone: "muted" as const, line: "Every follow-up sent, no reply: moved on", groups: groups(quiet, now) },
  ];
}
export const dueCount = (contacts: Contact[], now = Date.now()) => contacts.filter((c) => followUpDue(c, now)?.due).length;

/** What you owe (/owed): thank-yous, replies (they wrote last), info-session emails. */
export function owedItems(contacts: Contact[], sessions: InfoSession[], now = Date.now()) {
  const thanks = owedThanks(contacts, now).map((c) => ({ key: `t:${c.id}`, c, what: "Send a thank-you", at: c.call!.at, href: { pathname: "/thank-you", params: { id: c.id } } }));
  const replies = contacts
    .filter((c) => t(c.lastHeardAt) > Math.max(t(c.lastEmailedAt) || 0, t(c.handledAt) || 0))
    .map((c) => ({ key: `r:${c.id}`, c, what: "Reply to their email", at: c.lastHeardAt!, href: { pathname: "/person/[id]", params: { id: c.id } } }));
  const met = sessionFollowUps(sessions, contacts, now).map(({ s, p, i }) => ({ key: `m:${s.id}:${i}`, c: { id: `${s.id}:${i}`, name: p.name, bank: p.firm || s.firm } as Contact, what: "Info session email", at: s.start, href: { pathname: "/thank-you", params: { session: s.id, person: String(i) } } }));
  const all = [...thanks, ...replies, ...met].sort((a, b) => t(a.at) - t(b.at));
  const age = (at: string) => (now - t(at)) / DAY;
  return { all, overdue: all.filter((x) => age(x.at) >= 2), today: all.filter((x) => age(x.at) < 2) };
}

/** Outreach home's sections (outreachBoard.ts#boardSection), per bank: who's found, emailed, missing an email. */
export function outreachBanks(contacts: Contact[]) {
  const m = new Map<string, { bank: string; found: number; emailed: number; noEmail: number; ready: number; desks: Set<string> }>();
  for (const c of contacts) {
    const r = m.get(c.bank) ?? { bank: c.bank, found: 0, emailed: 0, noEmail: 0, ready: 0, desks: new Set<string>() };
    r.found++;
    r.desks.add(officeOf(c));
    if (lastEmail(c) || replied(c)) r.emailed++;
    else if (!c.email) r.noEmail++;
    else r.ready++;
    m.set(c.bank, r);
  }
  const rows = [...m.values()].sort((a, b) => a.bank.localeCompare(b.bank));
  return [
    { id: "ready", title: "Ready to email", line: "People found with an address, not emailed yet", rows: rows.filter((r) => r.ready) },
    { id: "email", title: "Need email addresses", line: "Found, but no address yet", rows: rows.filter((r) => !r.ready && r.noEmail) },
    { id: "enough", title: "Everyone here is emailed", line: "Waiting on replies or talking", rows: rows.filter((r) => !r.ready && !r.noEmail) },
  ];
}

/** The Process tracker's steps (processColumns.ts); yours from the website, else a guess from your emails. */
export const PROCESS_STEPS = [
  { id: "watching", label: "Watching" },
  { id: "networking", label: "Networking" },
  { id: "applied", label: "Applied / HireVue" },
  { id: "first", label: "First round" },
  { id: "superday", label: "Superday" },
  { id: "offer", label: "Offer" },
  { id: "closed", label: "Closed" },
];
export const bankKey = (b: string) => b.toLowerCase().replace(/&/g, "and").replace(/\b(the|inc|llc|co|company|partners|group|securities|capital markets)\b/g, "").replace(/[^a-z0-9]/g, "");
export function processBoard(contacts: Contact[], placed: Record<string, string>) {
  const banks = new Map<string, { key: string; bank: string; people: number; emailed: number; talked: number }>();
  for (const c of contacts) {
    const key = bankKey(c.bank);
    const b = banks.get(key) ?? { key, bank: c.bank, people: 0, emailed: 0, talked: 0 };
    b.people++;
    if (lastEmail(c)) b.emailed++;
    if (replied(c) || c.call) b.talked++;
    banks.set(key, b);
  }
  for (const key of Object.keys(placed)) if (!banks.has(key)) banks.set(key, { key, bank: key, people: 0, emailed: 0, talked: 0 });
  const col = (b: { key: string; emailed: number }) => placed[b.key] ?? (b.emailed ? "networking" : "watching");
  return PROCESS_STEPS.map((s) => ({ ...s, banks: [...banks.values()].filter((b) => col(b) === s.id).sort((a, b) => b.talked - a.talked || a.bank.localeCompare(b.bank)) }));
}
