"use client";

import { Sparkles } from "lucide-react";
import { cn } from "@/lib/util";

/**
 * Smart reply (owner, 2026-12-24: "smart reply to emails that come in during info sessions / when i'm busy. have a
 * button for that (that doesn't work for now but will work in the future)"). A placeholder: shown, marked "Coming
 * soon", does nothing yet. When it's built it should draft replies only (never send), in the owner's words, from
 * the thread + what Coverage knows about the person, for the user to read first.
 */
export function SmartReplyButton({ big, className }: { big?: boolean; className?: string }) {
  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      title="Coming soon: drafts quick replies to emails that come in while you're busy"
      className={cn(
        "flex items-center gap-3 border border-dashed border-line-2 text-left text-ink-2",
        big ? "min-h-16 w-full rounded-2xl bg-panel px-4 py-3" : "h-8 rounded px-2.5 text-[12.5px]",
        className,
      )}
    >
      <Sparkles className={cn("shrink-0 text-muted", big ? "size-5" : "size-3.5")} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className={cn("block font-semibold", big ? "text-[15px]" : "")}>Smart reply</span>
        {big && <span className="block text-[12.5px] text-muted">Quick replies to emails that come in while you&apos;re busy</span>}
      </span>
      <span className="shrink-0 rounded bg-subtle px-1.5 text-[11px] leading-5 font-semibold text-muted">Coming soon</span>
    </button>
  );
}
