import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Scheduled emails",
  description: "What's going out and when: change a time or cancel it.",
  alternates: { canonical: "/outgoing" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
