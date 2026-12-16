import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Conversations",
  description: "Every email thread with a banker in the last year, by who owes the next email.",
  alternates: { canonical: "/ongoing" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
