import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Gmail labels",
  description: "Keep Gmail labels on your banker threads in step with your tracker, with a preview and undo.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
