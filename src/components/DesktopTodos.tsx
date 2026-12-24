"use client";

import { useState } from "react";
import { Laptop, X } from "lucide-react";
import { useTaste } from "@/lib/tasteActions";
import { TASTE_MAX } from "@/lib/taste";
import { usePhone } from "@/lib/usePhone";
import { useVerifyRows } from "./ToVerify";

const KEY = "coverage:desktopTodos";
const today = () => new Date().toLocaleDateString("en-CA");

/**
 * "On a computer" (owner, 2026-12-24: picking your top 10 banks and meetings to verify are desktop-only on the phone
 * website, "just make sure that some banner will pop up to remind ppl about it"). Under the header on a phone, one line
 * naming what's waiting for a computer; × hides it until tomorrow.
 */
export function DesktopTodos() {
  const phone = usePhone();
  const taste = useTaste();
  const [now] = useState(() => Date.now());
  const meetings = useVerifyRows(now).length;
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === today();
    } catch {
      return false;
    }
  });
  const items = [
    !taste?.confirmedAt && `${taste?.firms.length ? "confirm" : "pick"} your top ${TASTE_MAX} banks`,
    meetings > 0 && `check ${meetings} ${meetings === 1 ? "meeting" : "meetings"} (chat or interview?)`,
  ].filter(Boolean) as string[];
  if (!phone || hidden || !items.length) return null;
  const text = items.join(" and ");
  return (
    <div role="status" className="flex items-start gap-2.5 border-b border-line bg-blue-soft px-4 py-2.5 text-[13.5px] text-ink">
      <Laptop className="mt-0.5 size-4 shrink-0 text-blue" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Next time you&apos;re on a computer:</span> {text.charAt(0).toUpperCase() + text.slice(1)}.
      </p>
      <button
        type="button"
        aria-label="Hide until tomorrow"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(KEY, today());
          } catch {}
        }}
        className="-my-1.5 -mr-2 grid size-9 shrink-0 place-items-center text-muted"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
