import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Today",
  description: "Every recruiting stage at a glance: what needs you and how it is going.",
  alternates: { canonical: "/todo" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
