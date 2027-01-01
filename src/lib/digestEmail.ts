import { LABELS, isTodoLabel, linkedinLink, sectionRank, type CallPerson, type DigestItem, type NightProgress } from "./digestFormat";
import type { Settings } from "./types";

/**
 * The daily digest email (owner, 2027-01-01: "a daily digest of what needs to be done via an email (at like 9:30 PM)…
 * more cost-efficient than text"): the same list as the 9 PM text, from your own Gmail to you, every name a link to the
 * page that does it. Nothing to do = no email. Shared by the preview on Reminders and the server
 * (lib/server/digestMail.ts). Pure: `npm run check:digestemail`.
 */
export const DIGEST_MAIL_AT = "21:30";

/** "21:30" → 1290. Undefined when it isn't a time. */
export function minutesOf(hhmm: string): number | undefined {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}
/** What the sync tells the server: null = off. */
export const digestMailFor = (s: Pick<Settings, "digestEmail">): { at: number } | null =>
  s.digestEmail?.on ? { at: minutesOf(s.digestEmail.at) ?? minutesOf(DIGEST_MAIL_AT)! } : null;

/** The section's heading: what to do, without the text's abbreviations. */
const TITLE: Record<string, string> = {
  [LABELS.thankToday]: "Send a thank-you (you talked today)",
  [LABELS.infoSession]: "Email who you met at today's info session",
  [LABELS.thankOwed]: "Thank-yous still owed",
  [LABELS.replyOwed]: "They wrote back: reply",
  [LABELS.askReferral]: "You applied: tell someone and ask for a referral",
  [LABELS.confirmChat]: "Did these chats happen?",
  [LABELS.referral]: "Referrals to act on",
  [LABELS.quiet]: "Went quiet after replying: nudge",
  [LABELS.checkIn]: "Check in (a week since your last email)",
  [LABELS.prepTomorrow]: "Calls tomorrow: prep",
  [LABELS.fillOffices]: "Offices to fill",
};
const titleOf = (label: string) => TITLE[label] ?? (/^Follow-up #\d+$/.test(label) ? `${label} due` : label);

/** The page where that one gets done. */
function pathFor(i: DigestItem): string {
  const id = encodeURIComponent(i.contactId);
  // Ids that aren't a person: a calendar event, a reminder, a chat to confirm, someone you were referred to.
  const person = !/^(?:cal|rem|chat|ref|office):/.test(i.contactId);
  switch (i.label) {
    case LABELS.replyOwed:
      return `/smart-reply?id=${id}`;
    case LABELS.thankToday:
    case LABELS.thankOwed:
      return person ? `/thank-you?id=${id}` : "/owed";
    case LABELS.infoSession:
      return `/session-email?id=${id}`;
    case LABELS.askReferral:
      return `/application-emails?id=${id}`;
    case LABELS.prepTomorrow:
      return person ? `/prep?id=${id}` : "/calendar";
    case LABELS.fillOffices:
      return "/coverage";
    case LABELS.reminder:
    case LABELS.confirmChat:
      return "/owed";
    default:
      return person ? `/person?id=${id}` : "/followups";
  }
}
const sectionPath = (label: string) => (label === LABELS.fillOffices ? "/coverage" : label === LABELS.askReferral ? "/application-emails" : isTodoLabel(label) ? "/owed" : "/followups");

export interface DigestEmailInput {
  /** "2027-01-01", your day. */
  day: string;
  items: DigestItem[];
  /** Contact id → bank. */
  banks?: Record<string, string | undefined>;
  toLog?: CallPerson[];
  ahead?: number;
  /** Lines worth knowing: an old list, a calendar that couldn't be read. */
  notes?: string[];
  progress?: NightProgress;
  progressNote?: string;
  app: string;
  perSection?: number;
}
export interface DigestEmail {
  subject: string;
  html: string;
  text: string;
  /** To-dos / outreach listed. */
  todo: number;
  outreach: number;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;
const C = { ink: "#181818", body: "#2e2e2e", muted: "#5c5c5c", line: "#e5e5e5", link: "#175c45" };
const a = (href: string, label: string, style = "") => `<a href="${esc(href)}" style="color:${C.link};text-decoration:none;${style}">${esc(label)}</a>`;

/** The email, or null when there's nothing to do. */
export function buildDigestEmail(o: DigestEmailInput): DigestEmail | null {
  const per = o.perSection ?? 10;
  const by = new Map<string, DigestItem[]>();
  for (const i of o.items) by.set(i.label, [...(by.get(i.label) ?? []), i]);
  const toLog = o.toLog ?? [];
  if (!by.size && !toLog.length) return null;
  const sections = [...by.entries()].sort((x, y) => sectionRank(x[0]) - sectionRank(y[0]));
  const todo = o.items.filter((i) => isTodoLabel(i.label)).length;
  const offices = by.get(LABELS.fillOffices)?.length ?? 0;
  const follow = o.items.length - todo - offices;
  const when = new Date(`${o.day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  const head = [todo ? `${todo} to do` : "", follow ? n(follow, "follow-up") : "", !todo && !follow && offices ? n(offices, "office to fill", "offices to fill") : "", !o.items.length ? n(toLog.length, "chat to log", "chats to log") : ""].filter(Boolean).join(", ");

  const text: string[] = [];
  const html: string[] = [];
  const block = (title: string, count: number, rows: { name: string; href: string; sub?: string }[], more?: { count: number; href: string }) => {
    text.push(`${title} (${count})`, ...rows.map((r) => `- ${r.name}${r.sub ? ` · ${r.sub}` : ""}\n  ${r.href}`), ...(more ? [`  +${more.count} more: ${more.href}`] : []), "");
    html.push(
      `<h2 style="margin:22px 0 4px;font-size:14px;line-height:1.4;color:${C.ink}">${esc(title)} <span style="font-weight:400;color:${C.muted}">(${count})</span></h2>`,
      ...rows.map((r) => `<div style="padding:7px 0;border-top:1px solid ${C.line};font-size:14px;line-height:1.4">${a(r.href, r.name, "font-weight:600;")}${r.sub ? `<span style="color:${C.muted}"> · ${esc(r.sub)}</span>` : ""}</div>`),
      ...(more ? [`<div style="padding:7px 0;border-top:1px solid ${C.line};font-size:13px">${a(more.href, `${more.count} more`)}</div>`] : []),
    );
  };
  for (const [label, list] of sections) {
    const rows = list.slice(0, per).map((i) => {
      const bank = o.banks?.[i.contactId];
      return { name: i.name, href: `${o.app}${pathFor(i)}`, sub: bank && !i.name.includes("(") ? bank : undefined };
    });
    block(titleOf(label), list.length, rows, list.length > per ? { count: list.length - per, href: `${o.app}${sectionPath(label)}` } : undefined);
  }
  if (toLog.length) {
    block("Log today's chats", toLog.length, toLog.slice(0, per).map((p) => ({ name: p.name, href: `${o.app}/log?log=${encodeURIComponent(p.contactId)}&kind=coffee_chat&date=${o.day}`, sub: p.bank })));
    html.push(`<div style="padding:7px 0;border-top:1px solid ${C.line};font-size:13px;color:${C.muted}">Connect on LinkedIn: ${toLog.slice(0, per).map((p) => a(linkedinLink(p), p.name)).join(", ")}</div>`);
    text.push("Connect on LinkedIn:", ...toLog.slice(0, per).map((p) => `- ${p.name}: ${linkedinLink(p)}`), "");
  }
  const banks = o.progress?.banks.slice(0, 10) ?? [];
  if (banks.length) {
    const lines = banks.map((b) => ({ bank: b.bank, facts: [b.column, b.chats ? n(b.chats, "chat") : b.emailed ? `${b.emailed} emailed` : "nobody emailed", b.app === "applied" ? "applied" : ""].filter(Boolean).join(" · ") }));
    const title = `Your top banks${o.progressNote ? ` ${o.progressNote}` : ""}`;
    text.push(title, ...lines.map((l) => `- ${l.bank}: ${l.facts}`), "");
    html.push(`<h2 style="margin:22px 0 4px;font-size:14px;color:${C.ink}">${esc(title)}</h2>`, ...lines.map((l) => `<div style="padding:5px 0;border-top:1px solid ${C.line};font-size:13px;color:${C.muted}"><span style="color:${C.ink}">${esc(l.bank)}</span> · ${esc(l.facts)}</div>`));
  }
  const notes = [...(o.ahead ? [`${n(o.ahead, "email")} already scheduled before tomorrow night.`] : []), ...(o.notes ?? [])];
  if (notes.length) {
    text.push(...notes, "");
    html.push(...notes.map((x, k) => `<p style="margin:${k ? 6 : 22}px 0 0;font-size:13px;line-height:1.5;color:${C.body}">${esc(x)}</p>`));
  }
  const off = `${o.app}/reminders#digest-email`;
  text.push(`Open Coverage: ${o.app}/todo`, `Change the time or turn this off: ${off}`);
  return {
    subject: `${head} (${when})`,
    text: text.join("\n"),
    html: `<div style="max-width:600px;margin:0 auto;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:${C.body}"><h1 style="margin:0;font-size:18px;line-height:1.3;color:${C.ink}">${esc(`${head.charAt(0).toUpperCase()}${head.slice(1)}`)}</h1><div style="font-size:13px;color:${C.muted}">${esc(when)}, due by tomorrow night</div>${html.join("")}<p style="margin:26px 0 0;font-size:12px;color:${C.muted}">${a(`${o.app}/todo`, "Open Coverage")} · ${a(off, "Change the time or turn this off")}</p></div>`,
    todo,
    outreach: o.items.length - todo,
  };
}
