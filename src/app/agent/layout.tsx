import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Agent",
  description: "An AI that uses your browser: it reads the screen and clicks, step by step, and asks before anything it can't undo.",
  alternates: { canonical: "/agent" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
