import {
  BellRing,
  Bot,
  Building2,
  CalendarDays,
  Coffee,
  FlaskConical,
  Mail,
  MessageCircle,
  Presentation,
  Search,
  Sheet,
  Sparkles,
  ListTodo,
  Send,
  Trophy,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { MockId } from "./mocks";

/**
 * What the landing page (/welcome) shows: every tool once, in the order a recruiting season runs. The nav's
 * Products menu, the tool gallery and the footer all read this list, so a new tool is added in one place.
 * Copy names WHAT a tool does for the student, never how it's built.
 */
export interface Feature {
  slug: string;
  label: string;
  line: string;
  href: string;
  icon: LucideIcon;
  product: ProductId;
  mock: MockId;
  /** Slab background: a soft theme token, dark text on it in every theme. */
  slab: string;
}

export const FEATURES: Feature[] = [
  { slug: "outreach", label: "Outreach home", line: "Banks ranked by who you're missing. Find, draft and schedule in a few clicks.", href: "/outreach", icon: Send, product: "outreach", mock: "coverage", slab: "bg-blue-soft" },
  { slug: "sheet", label: "Your spreadsheet, live", line: "Import your tracker. Edits sync both ways, formatting kept.", href: "/sheet", icon: Sheet, product: "coverage", mock: "sheet", slab: "bg-chart-soft" },
  { slug: "coverage", label: "Bank coverage", line: "Every desk you're recruiting for, and where you have no one yet.", href: "/coverage", icon: Building2, product: "coverage", mock: "coverage", slab: "bg-blue-soft" },
  { slug: "process", label: "Process tracker", line: "Each bank's recruiting step, from watching to offer.", href: "/process", icon: Workflow, product: "coverage", mock: "coverage", slab: "bg-green-soft" },
  { slug: "firms", label: "Firm scores", line: "Which banks reply, take calls and refer you.", href: "/coverage?tab=analytics", icon: Trophy, product: "coverage", mock: "firms", slab: "bg-amber-soft" },
  { slug: "find", label: "Find bankers", line: "Search by bank, office and team, with verified emails.", href: "/find", icon: Search, product: "outreach", mock: "find", slab: "bg-green-soft" },
  { slug: "drafts", label: "Personal emails", line: "Your own wording, the right hook for each banker.", href: "/drafts", icon: Mail, product: "outreach", mock: "draft", slab: "bg-brass-soft" },
  { slug: "smart", label: "Smart mentions", line: "\"I just talked to Ben…\" pulled from your chat notes.", href: "/drafts", icon: Sparkles, product: "outreach", mock: "smart", slab: "bg-red-soft" },
  { slug: "lab", label: "Email lab", line: "A/B test subjects, asks and send times on real replies.", href: "/lab", icon: FlaskConical, product: "outreach", mock: "lab", slab: "bg-chart-soft" },
  { slug: "followups", label: "Follow-ups that send", line: "Scheduled in their time zone, stopped the moment they reply.", href: "/followups", icon: BellRing, product: "followups", mock: "followups", slab: "bg-blue-soft" },
  { slug: "todo", label: "One to-do list", line: "Replies, thank-yous, check-ins and reminders, by when they're due.", href: "/todo", icon: ListTodo, product: "followups", mock: "followups", slab: "bg-amber-soft" },
  { slug: "text", label: "The 9 PM text", line: "Tonight's thank-yous and follow-ups, on WhatsApp.", href: "/reminders", icon: MessageCircle, product: "followups", mock: "text", slab: "bg-green-soft" },
  { slug: "prep", label: "Coffee chat prep", line: "A brief, common ground and questions before every call.", href: "/prep", icon: Coffee, product: "prep", mock: "prep", slab: "bg-amber-soft" },
  { slug: "calendar", label: "Calendar & chat log", line: "Calls from Google Calendar, graded notes after.", href: "/calendar", icon: CalendarDays, product: "prep", mock: "log", slab: "bg-brass-soft" },
  { slug: "info", label: "Info sessions", line: "Snap the name tags. Thank-yous drafted that night.", href: "/info-sessions", icon: Presentation, product: "prep", mock: "info", slab: "bg-red-soft" },
];

export const INTEGRATIONS: { label: string; line: string; href: string; icon: LucideIcon }[] = [
  { label: "Gmail", line: "Drafts, sends and reply tracking", href: "/reminders", icon: Mail },
  { label: "Google Calendar", line: "Coffee chats and info sessions", href: "/calendar", icon: CalendarDays },
  { label: "Excel", line: "Your .xlsx, saved in place", href: "/sheet", icon: Sheet },
  { label: "WhatsApp", line: "The 9 PM to-do text", href: "/reminders", icon: MessageCircle },
  { label: "ChatGPT & Claude", line: "Ask about your contacts in a chat", href: "/connectors", icon: Bot },
];

/**
 * The products (owner, 2026-11-22 "re-bundle by feature" + 2026-11-23 "landing page by product"): the same four
 * categories as the app's own navigation, so the site and the app tell one story. Each has a page at
 * /welcome/<id> (app/welcome/[product]); the nav, footer and landing read this list.
 */
export type ProductId = "outreach" | "followups" | "coverage" | "prep";
export interface Product {
  id: ProductId;
  name: string;
  icon: LucideIcon;
  /** The headline: what it does for you, in one line. */
  tagline: string;
  /** Two sentences under it. */
  pitch: string;
  /** Where it lives in the app. */
  href: string;
  mock: MockId;
  /** Soft theme token for its tile. */
  tint: string;
}

export const PRODUCTS: Product[] = [
  {
    id: "outreach",
    name: "Outreach",
    icon: Mail,
    tagline: "Find the right bankers and email them in a few clicks.",
    pitch:
      "Banks ranked by prestige and how many people you're still missing. Coverage finds analysts and associates from the hooks you pick, checks every email, and drafts in your own words, scheduled at random times in their morning.",
    href: "/outreach",
    mock: "draft",
    tint: "bg-blue-soft",
  },
  {
    id: "followups",
    name: "Follow-ups",
    icon: BellRing,
    tagline: "Every follow-up and thank-you, on time.",
    pitch:
      "Follow-ups that are your template word for word, stopped the moment someone replies. Replies, thank-yous and check-ins come from Gmail and your calendar, and a 9 PM text says what to send tonight.",
    href: "/todo",
    mock: "followups",
    tint: "bg-green-soft",
  },
  {
    id: "coverage",
    name: "Bank coverage",
    icon: Building2,
    tagline: "Every bank, office and team at a glance.",
    pitch:
      "Your spreadsheet, live, with formatting kept. See who you know at each office, where you have no one, which step each bank's process is at, and which firms actually reply and refer.",
    href: "/coverage",
    mock: "coverage",
    tint: "bg-amber-soft",
  },
  {
    id: "prep",
    name: "Coffee chat prep",
    icon: Coffee,
    tagline: "Walk into every call prepared.",
    pitch:
      "A 30-second brief, your intro, tailored questions and the bank's recent deals before the call; notes and a grade after it. Info session name tags become thank-yous that night.",
    href: "/prep",
    mock: "prep",
    tint: "bg-brass-soft",
  },
];

export const productOf = (id: string) => PRODUCTS.find((p) => p.id === id);
