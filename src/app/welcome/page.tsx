import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";
import { SITE } from "@/lib/site";

/** The landing page, also for people whose "/" is their dashboard. "/" is the address search engines should show. */
export const metadata: Metadata = {
  title: { absolute: `${SITE.name}: recruiting, simplified` },
  description: SITE.description,
  alternates: { canonical: "/" },
};

export default function WelcomePage() {
  return <Landing />;
}
