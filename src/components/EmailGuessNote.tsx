"use client";

import { AlertTriangle } from "lucide-react";
import { emailUsable, emailWarning } from "@/lib/outreach";
import type { Contact } from "@/lib/types";
import { cn } from "@/lib/util";

/**
 * The one line every drafting / scheduling screen shows for an address nobody verified (owner, 2026-12-16: "you can
 * guess, just warn the user… make sure that for any way you draft an email the UI is the same"). lib/outreach.ts
 * #emailWarning decides the words; `compact` = a short amber line for lists, the full text in its tooltip.
 */
export function EmailGuessNote({ c, compact, className }: { c: Contact; compact?: boolean; className?: string }) {
  const text = emailWarning(c);
  if (!text) return null;
  const bad = !emailUsable(c);
  if (compact)
    return (
      <span className={cn("inline-flex items-center gap-1 text-[12px]", bad ? "text-red" : "text-amber", className)} title={text}>
        <AlertTriangle className="size-3" aria-hidden="true" />
        {bad ? "Email looks bad" : "Guessed email, not verified"}
      </span>
    );
  return (
    <div className={cn("flex items-start gap-2 rounded-md border px-3 py-2 text-[12.5px]", bad ? "border-red/40 bg-red-soft/40 text-red" : "border-amber/40 bg-amber-soft/40 text-ink-2", className)} role="status">
      <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", bad ? "text-red" : "text-amber")} aria-hidden="true" />
      <span>
        <span className="font-medium">{c.email}</span>: {text}
      </span>
    </div>
  );
}
