import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Spreadsheet",
  description: "Your recruiting tracker in an Excel-like grid: edit cells, follow tab links and save back to your .xlsx.",
  robots: { index: false }, // behind sign-in: nothing here for a search engine
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
