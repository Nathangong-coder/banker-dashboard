"use client";

import { cn } from "@/lib/util";
import { EMAIL_FLOWS, setEmailFlow, useEmailFlow } from "@/lib/emailFlow";

/** Together / Separate for the on-the-go emails (lib/emailFlow.ts): on the phone home and Settings → Appearance. */
export function EmailFlowPicker({ compact }: { compact?: boolean }) {
  const flow = useEmailFlow();
  return (
    <div role="radiogroup" aria-label="Email screens" className={cn("grid gap-1", compact ? "grid-cols-2" : "sm:grid-cols-2")}>
      {EMAIL_FLOWS.map((f) => (
        <button
          key={f.id}
          type="button"
          role="radio"
          aria-checked={flow === f.id}
          onClick={() => setEmailFlow(f.id)}
          className={cn(
            "flex min-h-11 items-start gap-2 rounded-lg border px-3 py-2 text-left text-[13px]",
            flow === f.id ? "border-brass-strong bg-brass-soft text-ink" : "border-line bg-panel text-ink-2 hover:bg-hover",
          )}
        >
          <span className={cn("mt-1 size-2 shrink-0 rounded-full", flow === f.id ? "bg-brass-strong" : "border border-line-2")} aria-hidden="true" />
          <span>
            <span className="font-semibold">{f.label}</span>
            {!compact && <span className="block text-[12px] text-muted">{f.hint}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
