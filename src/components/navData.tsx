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
 * Navigation (owner, 2026-12-21: "the navbar gets overhauled … natively add each step into a section like 'more' …
 * an expandable title something like 'process' and label each step with a column title"): the bar is Home, Today,
 * Process (one wide menu, a column per step: Step 1 · Cold outreach … Step 6 · Interview prep), Overview (the tracking
 * hub that was stage 1 "Openings") and More. Menus open on hover; a click pins one open (NavBar.tsx#CategoryBar). Inside
 * a step the left sidebar lists its tools. No route was removed: global search (ALL_PAGES) and the phone menu list
 * every page. The steps: docs/product/seven-stages.md.
 */
export type NavPage = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** One line under it in the menu (and global search). */
  hint?: string;
  /** A shortcut into a page another stage owns (a tab of it): listed in this menu, never marks this stage active. */
  shortcut?: boolean;
};
export type NavCategory = {
  label: string;
  icon: NavPage["icon"];
  pages: NavPage[];
  /** Other paths that belong here (record pages). */
  also?: string[];
  /** 1–7 for the stages; none for Today / More. */
  stage?: number;
  /** The stage's job in one line (menu header, Today's card). */
  job?: string;
};

/** Home = the data dashboard (owner, 2026-12-21: "move this home out onto the actual navbar"): first on the bar. */
export const HOME: NavCategory = {
  label: "Home",
  icon: Home,
  pages: [{ href: "/", label: "Home", icon: Home, hint: "Your recruiting in charts: process, pies, weekly activity, top banks" }],
};

export const TODAY: NavCategory = {
  label: "Today",
  icon: LayoutGrid,
  pages: [{ href: "/todo", label: "Today", icon: LayoutGrid, hint: "Every stage at a glance: what needs you and how it's going" }],
};

/**
 * Overview (owner, 2026-12-21: "title 1 is more of a tracking/overview hub … should be its own, separate thing in the
 * navbar"): where every firm and application stands. Was stage 1 "Openings"; now its own menu next to Process.
 */
export const OVERVIEW: NavCategory = {
  label: "Overview",
  icon: Workflow,
  job: "Where every firm and application stands",
  pages: [
    { href: "/process", label: "Process tracker", icon: Workflow, hint: "Each firm's recruiting step, Watching to Offer, and each bank's steps" },
    { href: "/applications?tab=status", label: "Application status", icon: BriefcaseBusiness, hint: "Where each application stands, from your emails and portals", shortcut: true },
    { href: "/analytics", label: "Analytics", icon: BarChart3, hint: "What gets replies, email opens, AI usage and cost" },
  ],
};

/**
 * The 6 steps, in order (owner, 2026-12-21: Follow-ups before Replies, clearer titles; docs/product/seven-stages.md).
 * On the bar they're one "Process" menu with a column per step (PROCESS_MENU). Emails are split by the step they serve.
 */
export const STAGES: NavCategory[] = [
  {
    stage: 1,
    label: "Cold outreach",
    icon: IceCube,
    job: "Find bankers and send first emails",
    pages: [
      { href: "/outreach", label: "Outreach home", icon: Send, hint: "Firms missing people: find, draft and schedule first emails" },
      { href: "/find", label: "Find people", icon: Search, hint: "Pick firms and who qualifies; Coverage searches LinkedIn in your browser" },
      { href: "/drafts", label: "First-email drafts", icon: Mail, hint: "Write, check and put first emails in Gmail" },
      { href: "/templates", label: "Templates", icon: FileText, hint: "Your email templates, hooks and resume" },
    ],
  },
  {
    stage: 2,
    label: "Follow-ups",
    icon: Mail,
    job: "Nudge people who haven't replied",
    pages: [
      { href: "/followups", label: "Follow-ups due", icon: Mail, hint: "Follow-ups to draft and schedule, and who's waiting on a reply" },
      { href: "/outgoing", label: "Scheduled emails", icon: Inbox, hint: "Every email on its way: drafts, scheduled in Gmail, sent" },
    ],
  },
  {
    stage: 3,
    label: "Replies",
    icon: MessagesSquare,
    job: "Answer everyone who's talking to you",
    pages: [
      { href: "/owed", label: "What you owe", icon: ListTodo, hint: "Replies, thank-yous, check-ins and reminders, by when they're due" },
      { href: "/think", label: "Replies & thank-yous", icon: Flame, hint: "Everyone who wrote back or met you, and why they're on the list" },
      { href: "/ongoing", label: "Conversations", icon: MessagesSquare, hint: "Every email thread with a banker, by who owes the next email" },
      { href: "/info-sessions", label: "Info sessions", icon: Presentation, hint: "Sessions, who you met, thank-yous" },
    ],
  },
  {
    stage: 4,
    label: "Status updates",
    icon: Wrench,
    job: "Keep every firm's status right",
    pages: [
      { href: "/corrections", label: "Corrections", icon: Wrench, hint: "Fix anything Coverage guessed: firms, offices, people, chats" },
      { href: "/applications?tab=status", label: "Rejections & rounds", icon: BriefcaseBusiness, hint: "Set an application's step; Coverage reads your emails for it", shortcut: true },
    ],
  },
  {
    stage: 5,
    label: "Applications",
    icon: BriefcaseBusiness,
    job: "Find roles and apply",
    pages: [
      { href: "/applications", label: "Applications", icon: BriefcaseBusiness, hint: "Jobs you're applying to, autofill and resumes" },
      { href: "/applications?find=1", label: "Find jobs", icon: Search, hint: "New postings at your firms, reviewed for you", shortcut: true },
    ],
  },
  {
    stage: 6,
    label: "Interview prep",
    icon: Coffee,
    job: "Get ready for calls and interviews",
    pages: [
      { href: "/prep", label: "Coffee chat prep", icon: Coffee, hint: "Brief, questions and grading for a chat" },
      { href: "/calendar", label: "Calendar", icon: CalendarDays, hint: "Coffee chats and info sessions on your calendar" },
      { href: "/log", label: "Activity log", icon: NotebookPen, hint: "Every conversation you've logged" },
    ],
  },
];

/** The bar's Process menu: every step's tools, a column per step. */
export const PROCESS_MENU: NavCategory = { label: "Process", icon: Workflow, pages: STAGES.flatMap((c) => c.pages) };

/** More: everything that isn't one stage's work. */
export const MORE: NavCategory[] = [
  {
    label: "Banks",
    icon: Building2,
    also: ["/bank", "/person"],
    pages: [
      { href: "/coverage", label: "Coverage map", icon: Building2, hint: "Every firm by office: who you know there and what's next" },
      { href: "/rolodex", label: "Rolodex", icon: BookUser, hint: "Everyone who wrote back, met you or referred you" },
      { href: "/sheet", label: "Spreadsheet", icon: Sheet, hint: "Your workbook, grid or contact list" },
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
export const MORE_CATEGORY: NavCategory = { label: "More", icon: LayoutGrid, pages: MORE.flatMap((c) => c.pages) };

/** Every category with its own pages (search, the phone menu, the left sidebar): Home, Today, Overview, the 6 steps. */
export const NAV: NavCategory[] = [HOME, TODAY, OVERVIEW, ...STAGES];

/** In the profile menu, not the bar. */
export const PROFILE_PAGES: NavPage[] = [
  { href: "/settings", label: "Settings", icon: Settings2, hint: "Profile, email, keys, reminders, outreach rules, VP rule" },
  { href: "/extension", label: "Chrome extension", icon: Puzzle, hint: "Install or update the Coverage extension" },
];

/**
 * Email settings (owner, 2026-11-27): Gmail labels and the Email lab live in the profile menu, next to Settings →
 * Email. On these pages the sidebar lists them, so they're one click apart. (Templates moved to Outreach, 2026-12-19.)
 */
export const EMAIL_PAGES: NavPage[] = [
  { href: "/settings?tab=email", label: "Writing & sending", icon: Settings2, hint: "Hooks, signature, send window, search hooks" },
  { href: "/labels", label: "Gmail labels", icon: Tags, hint: "Label banker threads in Gmail to match your tracker" },
  { href: "/lab", label: "Email lab", icon: FlaskConical, hint: "What wording gets replies" },
];
export const EMAIL_SETTINGS: NavCategory = { label: "Email settings", icon: Mail, pages: EMAIL_PAGES };

export const TRACKING: NavCategory = MORE.find((c) => c.label === "Tracking")!;
export const TRACKING_PAGES: NavPage[] = TRACKING.pages;

/** Every page once (shortcuts left out), for search and the phone menu. */
export const NAV_PAGES: NavPage[] = [...NAV, ...MORE].flatMap((c) => c.pages).filter((p) => !p.shortcut);
export const ALL_PAGES: NavPage[] = [...NAV_PAGES, ...PROFILE_PAGES, ...EMAIL_PAGES.filter((p) => !p.href.startsWith("/settings"))];

export function isActive(href: string, path: string) {
  if (href.includes("?")) return false;
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}
const owns = (c: NavCategory, path: string) => c.pages.some((p) => !p.shortcut && isActive(p.href, path)) || !!c.also?.some((a) => isActive(a, path));
/** The bar category a page is in (a stage, Today, or one of More's groups); its sidebar lists that category. */
export const categoryOf = (path: string) => [...NAV, ...MORE, EMAIL_SETTINGS].find((c) => owns(c, path));
/** Whether a path is one of More's pages (the More tab is marked). */
export const inMore = (path: string) => MORE.some((c) => owns(c, path));

/**
 * Every settings section by what people call it (owner, 2026-12-01: "hard to edit settings… I can't navigate nor find
 * the link"): global search matches these words, so typing "VP", "signature" or "send window" lands on the right tab.
 */
export const SETTINGS_INDEX: { label: string; href: string; words: string }[] = [
  { label: "Offices & groups per bank", href: "/settings?tab=outreach#bank-desks", words: "office location group team desk per bank one office pick which office groups" },
  { label: "Your profile", href: "/settings?tab=profile", words: "name school year major phone linkedin pitch club hometown resume graduation" },
  { label: "Signature, font & hooks", href: "/settings?tab=email&sub=writing", words: "signature font logo hook pitch writing smart mentions" },
  {
    label: "Send window & follow-up rules",
    href: "/settings?tab=email&sub=sending",
    words: "send window times days sending mode gmail schedule send follow-up days max follow-ups move on live per desk cap tracking opens follow-up timing draft warn notify alerts notifications day 5 day 6 day 7",
  },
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
