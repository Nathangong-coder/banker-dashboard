"use client";

import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { cn } from "@/lib/util";
import { Mock, type MockId } from "./mocks";
import { FullLoadLink } from "./StartLink";

/**
 * The landing page's "see it" section (owner, 2026-11-30: "a better landing page that just shows it, and a way to click
 * into a demo"): the product in five steps, each a drawn panel with made-up data and a link straight into that page of
 * the live demo (`?demo=1` loads the demo even when signed in; a full page load, so the demo boots).
 */
const STEPS: { title: string; mock: MockId; points: string[]; href: string; cta: string }[] = [
  {
    title: "Tell it what you're recruiting for",
    mock: "setup",
    points: [
      "Your year decides your cycles: a sophomore gets the sophomore internship now and the junior summer analyst role next.",
      "Pick firms per cycle. International? Firms reported not to sponsor are flagged, and firms where you can work (Canada…) are suggested.",
      "Saved as you go: leave and pick up on the same step.",
    ],
    href: "/start?demo=1",
    cta: "Try the setup",
  },
  {
    title: "Keep each cycle apart",
    mock: "cycles",
    points: ["Each cycle has its own firms, timeline and board.", "Home shows where each one is: networking, applications open, interviews.", "Drag a firm from Watching to Offer on its board."],
    href: "/?demo=1&tour=1",
    cta: "Open the demo with the tour",
  },
  {
    title: "Find the right bankers",
    mock: "find",
    points: ["Search LinkedIn from your own browser with the Chrome extension.", "Who qualifies is yours: levels, schools, hometown, groups.", "Verified work emails before anything is drafted."],
    href: "/find?demo=1",
    cta: "See Find people",
  },
  {
    title: "Email them in your words",
    mock: "draft",
    points: ["Your template word for word, plus one personal line only from facts on their profile.", "Drafts go straight into Gmail; schedule them for their morning.", "Nothing is ever sent without you."],
    href: "/outreach?demo=1",
    cta: "See Outreach",
  },
  {
    title: "Never miss a follow-up",
    mock: "followups",
    points: ["Follow-ups, thank-yous and replies you owe, by when they're due.", "A 9 PM text with tonight's list.", "Prep and a thank-you reminder for every coffee chat."],
    href: "/todo?demo=1",
    cta: "See To-do",
  },
];

export function ProductTour() {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  return (
    <div className="grid gap-6 rounded-2xl border border-line bg-subtle p-4 sm:p-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible" role="tablist" aria-label="How Coverage works">
        {STEPS.map((x, j) => (
          <li key={x.title} className="shrink-0">
            <button
              type="button"
              role="tab"
              aria-selected={i === j}
              onClick={() => setI(j)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors",
                i === j ? "bg-panel font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:bg-panel/60",
              )}
            >
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-medium", i === j ? "bg-brass-strong text-white" : "bg-track text-ink-2")}>{j + 1}</span>
              <span className="whitespace-nowrap lg:whitespace-normal">{x.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <div role="tabpanel" className="grid items-start gap-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-md">
          <Mock id={s.mock} />
        </div>
        <div>
          <h3 className="text-[20px] font-semibold tracking-tight text-ink">{s.title}</h3>
          <ul className="mt-3 space-y-2 text-[14px] text-ink-2">
            {s.points.map((p) => (
              <li key={p} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-green" aria-hidden="true" />
                {p}
              </li>
            ))}
          </ul>
          <FullLoadLink href={s.href} className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-medium text-brass-ink underline-offset-4 hover:underline">
            {s.cta} <ArrowRight className="size-4" />
          </FullLoadLink>
          <p className="mt-1 text-[12px] text-muted">Made-up bankers, nothing saved, no sign-in.</p>
        </div>
      </div>
    </div>
  );
}
