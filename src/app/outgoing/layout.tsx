import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Outgoing",
  description: "Every email on its way out: drafts, scheduled in Gmail, and recently sent.",
  alternates: { canonical: "/outgoing" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
