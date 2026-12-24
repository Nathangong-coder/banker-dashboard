import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Re-approach",
  description: "Banks that aren't answering, what to change at each, and the times and wording that work best.",
  alternates: { canonical: "/reapproach" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
