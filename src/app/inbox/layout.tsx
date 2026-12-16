import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Clean inbox",
  description: "Sort your Gmail inbox: keep what needs you or matters, archive the rest after you check it.",
  alternates: { canonical: "/inbox" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
