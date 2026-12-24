import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "First-email drafts",
  description: "Write first emails in bulk from your templates and each person's connection, check them, put them in Gmail and schedule them.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
