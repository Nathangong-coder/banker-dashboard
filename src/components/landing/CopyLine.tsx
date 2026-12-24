"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** One line to copy (an address, a command), with its button. */
export function CopyLine({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded border border-line-2 bg-panel py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 font-mono text-[12.5px] break-all text-ink">{text}</code>
      <button
        type="button"
        onClick={() =>
          navigator.clipboard.writeText(text).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          })
        }
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded px-2.5 text-[12.5px] font-semibold text-brass-ink hover:bg-hover"
      >
        {done ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
        <span aria-live="polite">{done ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
