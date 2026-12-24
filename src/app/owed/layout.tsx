import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "What you owe",
  description: "What you owe people already talking to you: replies, thank-yous, check-ins, chats to confirm, referral steps and reminders.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
