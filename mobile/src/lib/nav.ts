import type { IconName } from "@/components/ui";

/**
 * The website's phone menu (navData.tsx#STAGES, pages with `phone: true`): Home, Pipeline, then the 6 steps and their
 * phone pages. `web` = a page that only lives on the website, opened in the browser.
 */
export interface NavPage {
  href: string;
  label: string;
  icon: IconName;
  badge?: "due" | "owed" | "sessions";
  web?: boolean;
  separateOnly?: boolean;
}
export interface NavStep {
  n: number;
  label: string;
  job: string;
  pages: NavPage[];
}
export const STEPS: NavStep[] = [
  { n: 1, label: "Cold outreach", job: "Find bankers and send first emails", pages: [{ href: "/outreach", label: "Outreach home", icon: "send-outline" }] },
  { n: 2, label: "Follow-ups", job: "Follow up with people who haven't replied", pages: [{ href: "/followups", label: "Follow-ups due", icon: "mail-outline", badge: "due" }] },
  {
    n: 3,
    label: "Replies",
    job: "Answer, thank and book chats",
    pages: [
      { href: "/smart-reply", label: "Smart reply", icon: "sparkles-outline" },
      { href: "/thank-you", label: "Write a thank-you", icon: "heart-outline" },
      { href: "/session-email", label: "Info session email", icon: "easel-outline", separateOnly: true },
      { href: "/invite", label: "Calendar invite", icon: "calendar-outline" },
      { href: "/owed", label: "What you owe", icon: "list-outline", badge: "owed" },
      { href: "/sessions", label: "Info sessions", icon: "easel-outline", badge: "sessions" },
    ],
  },
  { n: 4, label: "Status updates", job: "Rejections, rounds and offers", pages: [{ href: "/applications?tab=status", label: "Rejections & rounds", icon: "briefcase-outline", web: true }] },
  { n: 5, label: "Applications", job: "Where each firm's process stands", pages: [{ href: "/process", label: "Process tracker", icon: "git-network-outline" }] },
  {
    n: 6,
    label: "Interview prep",
    job: "Prep for chats and interviews",
    pages: [
      { href: "/prep", label: "Coffee chat prep", icon: "cafe-outline" },
      { href: "/practice", label: "Interview practice", icon: "layers-outline" },
      { href: "/calendar", label: "Calendar", icon: "calendar-number-outline" },
    ],
  },
];
