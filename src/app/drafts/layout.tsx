import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "First-email drafts",
  description: "Write first emails in bulk from your templates and each person's connection, check them, put them in Gmail and schedule them.",
  alternates: { canonical: "/drafts" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
