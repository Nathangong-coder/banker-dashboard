"use client";

import Link from "@/components/Link";
import { useMemo, useState } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import { pendingSend } from "@/lib/followups";
import { useStore } from "@/lib/store";
import { useTaste } from "@/lib/tasteActions";
import { todoRows, type TodoRow } from "@/lib/thinkAbout";
import { cn } from "@/lib/util";

/** People who wrote last and are owed an answer (the same rows as What you owe), without anyone already being answered. */
export function useOwedReplies(): TodoRow[] {
  const contacts = useStore((s) => s.contacts);
  const taste = useTaste();
  const [now] = useState(() => Date.now());
  return useMemo(() => todoRows(contacts, now, taste).filter((r) => r.kind === "reply" && !r.hidden && !pendingSend(r.c, now)), [contacts, now, taste]);
}

/** The way into Smart reply (/smart-reply): a tile on the phone home, a small button on What you owe. */
export function SmartReplyButton({ big, className }: { big?: boolean; className?: string }) {
  const n = useOwedReplies().length;
  if (!big)
    return (
      <Link href="/smart-reply" className={cn("inline-flex h-8 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover", className)}>
        <Sparkles className="size-3.5" aria-hidden="true" />
        Smart reply
        {n > 0 && <span className="num text-muted">{n}</span>}
      </Link>
    );
  return (
    <Link href="/smart-reply" className={cn("flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] active:bg-hover", className)}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brass-soft text-brass-ink" aria-hidden="true">
        <Sparkles className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">Smart reply</span>
        <span className="block text-[12.5px] text-muted">{n ? `${n} ${n === 1 ? "person is" : "people are"} waiting on your answer` : "A draft answer to someone who wrote back"}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
    </Link>
  );
}
