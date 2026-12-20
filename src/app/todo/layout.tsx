import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Today",
  description: "What you owe people already talking to you: replies, thank-yous, check-ins, chats to confirm, referral steps and reminders.",
  alternates: { canonical: "/todo" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
