import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sophomore summer",
  description: "Sophomore internship programs, deadlines and bulk applications, kept apart from the junior summer analyst process.",
  alternates: { canonical: "/sophomore" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
