import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Settings",
  description: "Your profile, email writing and sending rules, outreach rules, connected services, reminders and backups.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
