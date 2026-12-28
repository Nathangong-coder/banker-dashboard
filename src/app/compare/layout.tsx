import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Comparison",
  description: "Your reply and open rates next to other students', and what explains the difference.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
