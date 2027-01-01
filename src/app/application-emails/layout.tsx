import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Application emails",
  description: "You applied: tell someone you know at the firm and ask for a referral.",
  robots: { index: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
