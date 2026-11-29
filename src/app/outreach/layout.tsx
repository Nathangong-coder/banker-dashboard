import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Outreach",
  description: "Banks still missing people, ranked by prestige: find people, find emails, draft and schedule in a few clicks.",
  alternates: { canonical: "/outreach" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
