import type { ComponentType } from "react";
import { Archive, Puzzle, BarChart3, BellRing, BookUser, Inbox, ListTodo, MessagesSquare, Tags, BriefcaseBusiness, Building2, CalendarDays, Coffee, FileText, Flame, FlaskConical, Home, LayoutGrid, Mail, MailCheck, NotebookPen, Presentation, Search, Send, Settings2, Sheet, Workflow, Wrench } from "lucide-react";

/** An ice cube (owner, 2026-11-22: "cold outreach" with an ice-cube logo); lucide has none. Same API as a lucide icon. */
export function IceCube({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 3 4 7v10l8 4 8-4V7z" />
      <path d="m4 7 8 4 8-4" />
      <path d="M12 11v10" />
      <path d="M7.5 9.5 7 12.5M9.5 10.5l-.4 2" />
    </svg>
  );
}

/**
 * Navigation (owner + council of test users, 2026-12-18: "each page should only have 1 real job";
 * docs/superpowers/specs/2026-12-18-one-job-per-page.md). The bar lists the one-job pages, each named by its job;
 * every other page is a tool for one of those jobs and sits in ONE "More" menu, grouped with small headings. No route
 * was removed: global search (ALL_PAGES) and the phone menu still list every page. Settings, Corrections, Admin and
 * the email settings stay in the profile menu.
 */
export type NavPage = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** One line: the page's one job (the More menu, search). */
  hint?: string;
  /** Other paths that count as this page in the bar (record pages: /bank → Banks, /person → Rolodex). */
  also?: string[];
};
export type NavCategory = { label: string; icon: NavPage["icon"]; pages: NavPage[]; /** Other paths that belong here (record pages). */ also?: string[] };

/** The bar, in this order: each page has one job (R1). */
export const PRIMARY: NavPage[] = [
  { href: "/todo", label: "Today", icon: ListTodo, hint: "What you owe people already talking to you" },
  { href: "/outreach", label: "Send emails", icon: Send, hint: "Get cold emails out: first emails and follow-ups due" },
  { href: "/outgoing", label: "Scheduled", icon: Inbox, hint: "What's going out and when; change or cancel it" },
  { href: "/coverage", label: "Banks", icon: Building2, hint: "Where you stand with every firm", also: ["/bank"] },
  { href: "/rolodex", label: "Rolodex", icon: BookUser, hint: "Find anyone you know and how you know them", also: ["/person"] },
  { href: "/prep", label: "Prep", icon: Coffee, hint: "Get ready for your next call or interview" },
  // On the bar since 2026-12-01 (owner: hidden pages were hard to find; it was only in the profile menu).
  { href: "/applications", label: "Applications", icon: BriefcaseBusiness, hint: "Apply to roles and track each application" },
];

/**
 * "More": tools for one of the jobs above, one plain list under small headings. On these pages the left sidebar lists
 * the page's group, so related tools are one click apart.
 */
export const MORE: NavCategory[] = [
  {
    label: "Overview",
    icon: Home,
    pages: [
      { href: "/", label: "Dashboard", icon: LayoutGrid, hint: "Tonight's list, this week's numbers" },
      { href: "/analytics", label: "Analytics", icon: BarChart3, hint: "What gets replies, email opens, AI usage and cost" },
    ],
  },
  {
    label: "Emails",
    icon: Mail,
    pages: [
      { href: "/find", label: "Find people", icon: Search, hint: "Pick banks and who qualifies; Coverage searches LinkedIn in your browser" },
      { href: "/drafts", label: "Drafts", icon: Mail, hint: "Write, check and put first emails in Gmail in bulk" },
      { href: "/followups", label: "Follow-ups", icon: IceCube, hint: "Every follow-up: history, calendar, and who's waiting on a reply" },
      { href: "/think", label: "People who wrote back", icon: Flame, hint: "Who's on Today's list and why" },
      { href: "/ongoing", label: "Conversations", icon: MessagesSquare, hint: "Every email thread with a banker, by who owes the next email" },
    ],
  },
  {
    label: "Banks",
    icon: Building2,
    pages: [
      { href: "/process", label: "Process", icon: Workflow, hint: "Each bank's recruiting step, Watching to Offer" },
      { href: "/sheet", label: "Spreadsheet", icon: Sheet, hint: "Your workbook, grid or contact list" },
    ],
  },
  {
    label: "Calls & events",
    icon: CalendarDays,
    pages: [
      { href: "/calendar", label: "Calendar", icon: CalendarDays, hint: "Coffee chats and info sessions on your calendar" },
      { href: "/log", label: "Activity log", icon: NotebookPen, hint: "Every conversation you've logged" },
      { href: "/info-sessions", label: "Info sessions", icon: Presentation, hint: "Sessions, who you met, thank-yous" },
    ],
  },
  {
    label: "Tracking",
    icon: MailCheck,
    pages: [
      { href: "/tracking", label: "Email tracking", icon: MailCheck, hint: "Who opened your emails, and when" },
      { href: "/reminders", label: "Reminders", icon: BellRing, hint: "Your 9 PM text: what's in it, when it updates, where it goes" },
      { href: "/inbox", label: "Clean inbox", icon: Archive, hint: "Sort your Gmail inbox: keep what matters, archive the rest" },
    ],
  },
  // No Agent tab (owner, 2026-12-03: "don't make an agent tab, make things use agents as a default"): the browser
  // agent backs up the fixed steps where they run; its settings are Settings → Data → AI backup.
];

/** Every page in the bar and in More (the phone menu lists them flat). */
export const NAV_PAGES: NavPage[] = [...PRIMARY, ...MORE.flatMap((c) => c.pages)];

/** The bar link a path belongs to (a record page counts as its list: /bank → Banks). */
export const primaryOf = (path: string) => PRIMARY.find((p) => isActive(p.href, path) || p.also?.some((a) => isActive(a, path)));

/** In the profile menu, not the bar. */
export const PROFILE_PAGES: NavPage[] = [
  { href: "/settings", label: "Settings", icon: Settings2, hint: "Profile, email, keys, reminders, outreach rules, VP rule" },
  { href: "/corrections", label: "Corrections", icon: Wrench, hint: "Fix anything Coverage guessed" },
  { href: "/extension", label: "Chrome extension", icon: Puzzle, hint: "Install or update the Coverage extension" },
];

/**
 * Email settings (owner, 2026-11-27): templates, Gmail labels and the Email lab moved off the Outreach bar into the
 * profile menu, next to Settings → Email. On these pages the sidebar lists them, so they're one click apart.
 */
export const EMAIL_PAGES: NavPage[] = [
  { href: "/settings?tab=email", label: "Writing & sending", icon: Settings2, hint: "Hooks, signature, send window, search hooks" },
  { href: "/templates", label: "Templates", icon: FileText, hint: "Your email templates, hooks and resume" },
  { href: "/labels", label: "Gmail labels", icon: Tags, hint: "Label banker threads in Gmail to match your tracker" },
  { href: "/lab", label: "Email lab", icon: FlaskConical, hint: "What wording gets replies" },
];
export const EMAIL_SETTINGS: NavCategory = { label: "Email settings", icon: Mail, pages: EMAIL_PAGES };

/**
 * Tracking (owner, 2026-12-16: "clean inbox, rolodex and reminders should all be moved under the profile… along with
 * email tracking [and] outgoing… categorized under a section like analytics or tracking"): look-up and upkeep pages,
 * not daily work. In the profile menu; on these pages the sidebar lists them.
 */
// Since 2026-12-18 Outgoing (= Scheduled) and Rolodex are on the bar, and the rest of Tracking is a group in More.
export const TRACKING: NavCategory = MORE.find((c) => c.label === "Tracking")!;
export const TRACKING_PAGES: NavPage[] = TRACKING.pages;

/** Every page once, for search and the phone menu. */
export const ALL_PAGES: NavPage[] = [...NAV_PAGES, ...PROFILE_PAGES, ...EMAIL_PAGES.filter((p) => !p.href.startsWith("/settings"))];

export function isActive(href: string, path: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}
/** The More group (or email settings) a page is in: the left sidebar lists it. Bar pages have no sidebar. */
export const categoryOf = (path: string) => [...MORE, EMAIL_SETTINGS].find((c) => c.pages.some((p) => isActive(p.href, path)) || c.also?.some((a) => isActive(a, path)));


/**
 * Every settings section by what people call it (owner, 2026-12-01: "hard to edit settings… I can't navigate nor find
 * the link"): global search matches these words, so typing "VP", "signature" or "send window" lands on the right tab.
 */
export const SETTINGS_INDEX: { label: string; href: string; words: string }[] = [
  { label: "Offices & groups per bank", href: "/settings?tab=outreach#bank-desks", words: "office location group team desk per bank one office pick which office groups" },
  { label: "Your profile", href: "/settings?tab=profile", words: "name school year major phone linkedin pitch club hometown resume graduation" },
  { label: "Signature, font & hooks", href: "/settings?tab=email&sub=writing", words: "signature font logo hook pitch writing smart mentions" },
  { label: "Send window & follow-up rules", href: "/settings?tab=email&sub=sending", words: "send window times days sending mode gmail schedule send follow-up days max follow-ups move on live per desk cap tracking opens follow-up timing draft warn notify alerts notifications day 5 day 6 day 7" },
  { label: "Call availability & invites", href: "/settings?tab=email&sub=scheduling", words: "availability calendar invite call length scheduling reply times" },
  { label: "Experiments", href: "/settings?tab=email&sub=experiments", words: "experiments a/b test shared wording base generator" },
  { label: "Search hooks", href: "/settings?tab=email&sub=search", words: "search hooks find people linkedin tailored examples" },
  { label: "AI backup (browser agent)", href: "/settings?tab=data#agent", words: "agent ai backup browser agent model screenshots gmail scheduling fallback linkedin keywords reword" },
  { label: "Outreach rules: VP+ and ties", href: "/settings?tab=outreach#senior", words: "vp vice president md managing director senior seniority rule exceptions director partner head" },
  { label: "Outreach rules: shared ties", href: "/settings?tab=outreach", words: "outreach rules school hometown heritage volunteer sports subject affinity" },
  { label: "API keys & AI model", href: "/settings?tab=data", words: "api keys apollo hunter serper brave ai model gemini openai anthropic claude deepseek jev fallback quota" },
  { label: "Reminders & texts", href: "/settings?tab=reminders", words: "reminders whatsapp 9 pm text callmebot ntfy twilio sms digest automatic sending" },
  { label: "Account & Google", href: "/settings?tab=account", words: "account google gmail connect calendar sign out delete download everything" },
  { label: "Appearance", href: "/settings?tab=appearance", words: "appearance theme dark mode light colors" },
  { label: "Backup & admin", href: "/settings?tab=backup", words: "backup export import restore admin analytics consent" },
];
