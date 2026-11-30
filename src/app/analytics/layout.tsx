import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Analytics",
  description: "What gets replies, email opens, and what the AI costs you.",
  alternates: { canonical: "/analytics" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
