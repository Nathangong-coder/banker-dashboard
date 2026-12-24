"use client";

import Link from "@/components/Link";
import { ChevronRight, Laptop } from "lucide-react";
import { usePhone } from "@/lib/usePhone";
import { MORE, PROFILE_PAGES } from "./navData";

/**
 * Top of Settings on a phone (owner, 2026-12-24: "settings & other tertiary things are important - have a link to the
 * settings page in mobile but have it so it's all 1 link … and suggest the user to see it on desktop if they want to
 * edit it"). The phone menu's one "Settings & more" link lands here: a note that editing is easier on a computer,
 * then every page the phone menu leaves out.
 */
export function PhoneMore() {
  const phone = usePhone();
  if (!phone) return null;
  const pages = [...MORE.flatMap((c) => c.pages).filter((p) => !p.shortcut), ...PROFILE_PAGES.filter((p) => p.href !== "/settings")];
  return (
    <div className="mb-4 grid gap-3">
      <p className="flex items-start gap-2.5 rounded-xl border border-line bg-blue-soft px-4 py-3 text-[14px] text-ink">
        <Laptop className="mt-0.5 size-4 shrink-0 text-blue" aria-hidden="true" />
        <span>Settings have a lot to edit. You can change them here, but they&apos;re easier on a computer.</span>
      </p>
      <details className="overflow-hidden rounded-xl border border-line bg-panel">
        <summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 text-[15px] font-semibold text-ink">
          More pages
          <ChevronRight className="size-4 text-muted" aria-hidden="true" />
        </summary>
        <ul className="divide-y divide-line border-t border-line">
          {pages.map((p) => (
            <li key={p.href}>
              <Link href={p.href} className="flex min-h-12 items-center gap-3 px-4 text-[14.5px] text-ink active:bg-hover">
                <p.icon className="size-[18px] text-muted" />
                <span className="flex-1">{p.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
