import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Follow-ups due",
  description: "Who's due for a follow-up, drafts waiting to send, scheduled emails, and daily reminders by WhatsApp or push.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
