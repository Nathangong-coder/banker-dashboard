import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Outreach home",
  description: "Get cold emails out: first emails (find people, find emails, draft, schedule) and the follow-ups that are due.",
  alternates: { canonical: "/outreach" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
