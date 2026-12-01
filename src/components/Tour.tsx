"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { create } from "zustand";
import { X } from "lucide-react";
import { useStore } from "@/lib/store";
import { cycleName } from "@/lib/onboarding";
import { Button, toast } from "./ui";

/**
 * The guided tour (owner, 2026-11-30): a few stops over the header, each pointing at the real thing
 * (`data-tour="…"` on the category tabs, + New, profile menu). On a phone (no category bar) the cards show centered.
 * Started after setup and from the profile menu → Take the tour. Finishing / closing stamps `onboarding.tourAt`.
 */
export const useTour = create<{ step: number | null }>(() => ({ step: null }));
export const startTour = () => useTour.setState({ step: 0 });

interface Stop {
  target?: string;
  title: string;
  body: (ctx: { cycles: string[] }) => string;
}

const STOPS: Stop[] = [
  {
    title: "Welcome to Coverage",
    body: () => "A 1-minute tour of where things are. Coverage tracks every banker you reach out to, writes and schedules your emails, and tells you who to follow up with.",
  },
  {
    target: "cat-Home",
    title: "Home",
    body: ({ cycles }) =>
      `Your day: what needs you tonight, your recruiting cycles${cycles.length ? ` (${cycles.join("; ")})` : ""} with where each one is, and a setup checklist.`,
  },
  {
    target: "cat-Banks",
    title: "Banks",
    body: ({ cycles }) =>
      `Every firm you picked. Process has one board per cycle${cycles.length > 1 ? `, so ${cycles[0].split(" · ")[1]} firms and ${cycles[1].split(" · ")[1]} firms stay apart` : ""}: drag a firm from Watching to Networking to Applied to Offer. Bank coverage shows who you know at each office.`,
  },
  {
    target: "cat-Outreach",
    title: "Outreach",
    body: () => "Find bankers at your firms (the Chrome extension searches LinkedIn from your own browser), find their emails, draft first emails, and schedule them in Gmail.",
  },
  {
    target: "cat-Follow-ups",
    title: "Follow-ups",
    body: () => "To-do lists everything due. Cold outreach = follow-ups for emails with no reply; Warm = thank-yous, replies and check-ins with people you've talked to.",
  },
  {
    target: "cat-Prep",
    title: "Prep",
    body: () => "Before a coffee chat: a brief on the person and good questions. After: log how it went, and Coverage reminds you to send the thank-you.",
  },
  {
    target: "new",
    title: "+ New",
    body: () => "Add a person, a chat log, a reminder or a calendar invite from anywhere.",
  },
  {
    target: "help",
    title: "Lost? Press ?",
    body: () => "This button replays the tour, reopens your setup (it's saved, so you pick up where you left off) and shows the setup checklist.",
  },
  {
    target: "profile",
    title: "Settings",
    body: () => "Connect Google and add your AI key in Settings. Recruiting setup changes your year, cycles and firms.",
  },
  {
    title: "Start with the checklist",
    body: () => "Home has a short checklist: add the Chrome extension, connect Google, then find your first bankers. Good luck!",
  },
];

function useRect(selector?: string, step?: number | null) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!selector) return;
    const read = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${selector}"]`);
      const r = el?.getBoundingClientRect();
      setRect(r && r.width > 0 && r.height > 0 ? r : null);
    };
    read();
    window.addEventListener("resize", read);
    window.addEventListener("scroll", read, true);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("scroll", read, true);
    };
  }, [selector, step]);
  return selector ? rect : null;
}

export function Tour() {
  const step = useTour((s) => s.step);
  const recruiting = useStore((s) => s.settings.recruiting);
  const stop = step === null ? undefined : STOPS[step];
  const rect = useRect(stop?.target, step);
  // Finishing stamps `tourAt`; closing early only `tourClosedAt`, so the corner reminder and ? button keep offering it.
  const end = (finished = false) => {
    useTour.setState({ step: null });
    const at = new Date().toISOString();
    useStore.getState().setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, ...(finished ? { tourAt: at } : { tourClosedAt: at }) } }));
    if (!finished) toast.info("Tour closed. Pick it up any time from the ? button at the top.");
  };
  useEffect(() => {
    if (step === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      if (e.key === "ArrowRight") useTour.setState({ step: Math.min(STOPS.length - 1, step + 1) });
      if (e.key === "ArrowLeft") useTour.setState({ step: Math.max(0, step - 1) });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (step === null || !stop) return null;
  const cycles = [...(recruiting?.cycles ?? [])].sort((a, b) => (a.summer === recruiting?.focus ? -1 : b.summer === recruiting?.focus ? 1 : a.summer - b.summer)).map(cycleName);
  const last = step === STOPS.length - 1;
  const pad = 6;
  const W = 340;
  const left = rect ? Math.min(Math.max(12, rect.left), window.innerWidth - W - 12) : undefined;
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Tour: ${stop.title}`}>
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-md ring-2 ring-brass-strong transition-all duration-200"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)" }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/45" />
      )}
      <div
        className="absolute w-[min(340px,calc(100vw-24px))] rounded-lg border border-line bg-panel p-4 text-ink shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]"
        style={rect ? { top: rect.bottom + pad + 10, left } : { top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
      >
        <div className="mb-1 flex items-start gap-2">
          <h2 className="flex-1 text-[15px] font-semibold">{stop.title}</h2>
          <button type="button" onClick={() => end()} aria-label="Close the tour" className="grid size-6 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
            <X className="size-3.5" />
          </button>
        </div>
        <p className="text-[13px] text-ink-2">{stop.body({ cycles })}</p>
        <div className="mt-3 flex items-center gap-2">
          <span className="text-[12px] text-muted">
            {step + 1} of {STOPS.length}
          </span>
          <div className="ml-auto flex gap-1.5">
            {step > 0 && (
              <Button size="sm" onClick={() => useTour.setState({ step: step - 1 })}>
                Back
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={() => (last ? end(true) : useTour.setState({ step: step + 1 }))}>
              {last ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
