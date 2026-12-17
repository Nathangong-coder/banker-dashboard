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
 * Navigation (owner, 2026-11-22): the header lists the categories only; a category's pages appear in the left
 * sidebar once you're in it (Salesforce's app navigation + a vertical sub-nav). Settings, Corrections and
 * Applications live in the profile menu.
 */
export type NavPage = { href: string; label: string; icon: ComponentType<{ className?: string }>; /** One line under it in the category menu. */ hint?: string };
export type NavCategory = { label: string; icon: NavPage["icon"]; pages: NavPage[]; /** Other paths that belong here (record pages). */ also?: string[] };

export const NAV: NavCategory[] = [
  {
    label: "Home",
    icon: Home,
    pages: [
      { href: "/", label: "Dashboard", icon: LayoutGrid, hint: "Tonight's list, this week's numbers" },
      { href: "/analytics", label: "Analytics", icon: BarChart3, hint: "What gets replies, email opens, AI usage and cost" },
    ],
  },
  {
    label: "Follow-ups",
    icon: IceCube,
    pages: [
      { href: "/todo", label: "To-do", icon: ListTodo, hint: "Everything that needs you, cold and warm, by when it's due" },
      { href: "/followups", label: "Cold outreach", icon: IceCube, hint: "Follow up on emails with no reply yet" },
      { href: "/think", label: "Warm follow-ups", icon: Flame, hint: "Replies, thank-yous and check-ins with people you've talked to" },
      { href: "/ongoing", label: "Conversations", icon: MessagesSquare, hint: "Every email thread with a banker, by who owes the next email" },
    ],
  },
  {
    label: "Banks",
    icon: Building2,
    pages: [
      { href: "/coverage", label: "Bank coverage", icon: Building2, hint: "Every bank by office: who you know, what's next" },
      { href: "/process", label: "Process", icon: Workflow, hint: "Each bank's recruiting step, Watching to Offer" },
      { href: "/sheet", label: "Spreadsheet", icon: Sheet, hint: "Your workbook, grid or contact list" },
    ],
    also: ["/bank", "/person"],
  },
  {
    label: "Outreach",
    icon: Mail,
    pages: [
      { href: "/outreach", label: "Outreach home", icon: Send, hint: "Banks missing people: find, draft and schedule in a few clicks" },
      { href: "/find", label: "Find people", icon: Search, hint: "Pick banks and who qualifies; Coverage searches LinkedIn in your browser" },
      { href: "/drafts", label: "Drafts", icon: Mail, hint: "Write, check and schedule first emails in bulk" },
    ],
  },
  {
    label: "Prep",
    icon: Coffee,
    pages: [
      { href: "/calendar", label: "Calendar", icon: CalendarDays, hint: "Coffee chats and info sessions on your calendar" },
      { href: "/prep", label: "Coffee chat prep", icon: Coffee, hint: "Brief, questions and grading for a chat" },
      { href: "/log", label: "Activity log", icon: NotebookPen, hint: "Every conversation you've logged" },
      { href: "/info-sessions", label: "Info sessions", icon: Presentation, hint: "Sessions, who you met, thank-yous" },
    ],
  },
  // On the bar since 2026-12-01 (owner: hidden pages were hard to find; it was only in the profile menu).
  {
    label: "Applications",
    icon: BriefcaseBusiness,
    pages: [{ href: "/applications", label: "Applications", icon: BriefcaseBusiness, hint: "Jobs you're applying to, autofill, and each firm's application status" }],
  },
  // No Agent tab (owner, 2026-12-03: "don't make an agent tab, make things use agents as a default"): the browser
  // agent backs up the fixed steps where they run; its settings are Settings → Data → AI backup.
];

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
export const TRACKING_PAGES: NavPage[] = [
  { href: "/outgoing", label: "Outgoing", icon: Inbox, hint: "Every email on its way out: drafts, scheduled in Gmail, sent" },
  { href: "/tracking", label: "Email tracking", icon: MailCheck, hint: "Who opened your emails, and when" },
  { href: "/rolodex", label: "Rolodex", icon: BookUser, hint: "Everyone who wrote back, met you or referred you" },
  { href: "/reminders", label: "Reminders", icon: BellRing, hint: "Your 9 PM text: what's in it, when it updates, where it goes" },
  { href: "/inbox", label: "Clean inbox", icon: Archive, hint: "Sort your Gmail inbox: keep what matters, archive the rest" },
];
export const TRACKING: NavCategory = { label: "Tracking", icon: MailCheck, pages: TRACKING_PAGES };

/** Every page once, for search and the phone menu. */
export const ALL_PAGES: NavPage[] = [...NAV.flatMap((c) => c.pages), ...PROFILE_PAGES, ...TRACKING_PAGES, ...EMAIL_PAGES.filter((p) => !p.href.startsWith("/settings"))];

export const isActive = (href: string, path: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
export const categoryOf = (path: string) =>
  [...NAV, TRACKING, EMAIL_SETTINGS].find((c) => c.pages.some((p) => isActive(p.href, path)) || c.also?.some((a) => isActive(a, path)));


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
