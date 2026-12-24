"use client";

import Link from "@/components/Link";
import type { ReactNode } from "react";
import { markStarted } from "@/lib/homeGate";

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
    <Link
      href={href}
      className={className}
      onClick={() => {
        markStarted();
        // On "/" itself the landing just turns into the dashboard: start at its top.
        window.scrollTo(0, 0);
      }}
    >
      {children}
    </Link>
  );
}
