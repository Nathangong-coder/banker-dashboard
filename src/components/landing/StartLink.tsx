"use client";

import Link from "@/components/Link";
import type { ReactNode } from "react";

/** Set once a visitor chooses the dashboard, so "/" stops sending them to the landing page (app/page.tsx#useLandingRedirect). */
export const STARTED_KEY = "coverage:started";

export function markStarted() {
  try {
    localStorage.setItem(STARTED_KEY, "1");
  } catch {
    // Private window / storage blocked: "/" just shows the landing again next time.
  }
}

/**
 * A link that always does a full page load (the app boots again): `?demo=1` (the demo, even signed in) and leaving the
 * demo need it, since an in-app navigation keeps whatever the tab already loaded.
 */
export function FullLoadLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        markStarted();
        window.location.assign(href);
      }}
    >
      {children}
    </Link>
  );
}

export function StartLink({ href = "/", className, children }: { href?: string; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={className} onClick={markStarted}>
      {children}
    </Link>
  );
}
