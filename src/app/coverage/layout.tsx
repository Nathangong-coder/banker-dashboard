import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Coverage map",
  description: "See which banks and desks you've reached, what's ready to email, and where you have no one yet.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
