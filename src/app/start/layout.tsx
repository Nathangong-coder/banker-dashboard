import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Set up",
  description: "Your year, what you're recruiting for, each cycle's firms and timeline, and the tools to connect.",
  alternates: { canonical: "/start" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
