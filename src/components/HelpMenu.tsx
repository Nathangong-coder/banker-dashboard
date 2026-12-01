"use client";

import { usePathname, useRouter } from "next/navigation";
import { CircleHelp, Compass, ListChecks, Sparkles, X } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { useSession } from "@/lib/session";
import { SETUP_STEPS } from "@/lib/onboarding";
import { Menu } from "./ui";
import { SECTION_TOURS, TOURS, startTour, useTour } from "./Tour";

/**
 * Finding the tour and setup again (owner, 2026-11-30: "some users might just skip the tour; have an easier way for them
 * to recognize and do it"): a ? button in the header (always), and a reminder pill in the corner until the tour is
 * finished and setup is done (or you hide it).
 */
const STEP_COUNT = SETUP_STEPS.length;

export function HelpButton() {
  const draft = useStore((s) => s.settings.onboarding?.draft);
  const done = useStore((s) => !!s.settings.onboarding?.doneAt);
  const tours = useStore((s) => s.settings.onboarding?.tours);
  const router = useRouter();
  // In-app navigation (a full load would wipe the demo).
  const checklist = () => {
    useStore.getState().setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, checklistHidden: false } }));
    router.push("/#get-started");
    setTimeout(() => document.getElementById("get-started")?.scrollIntoView({ behavior: "smooth" }), 300);
  };
  return (
    <Menu
      label="Help"
      trigger={(toggle, open) => (
        <button type="button" data-tour="help" onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label="Help: tour and setup" title="Help: take the tour, finish setup" className="grid size-8 place-items-center rounded text-top-muted hover:bg-hover hover:text-top-ink">
          <CircleHelp className="size-[18px]" />
        </button>
      )}
      items={[
        { label: "Take the tour", hint: "1 minute: where everything is", icon: <Compass />, onClick: () => startTour() },
        ...SECTION_TOURS.map((id) => {
          const t = TOURS[id];
          const Icon = t.icon;
          return { label: `${tours?.[id] ? "✓ " : ""}${t.title}`, hint: t.blurb, icon: <Icon />, onClick: () => startTour(id) };
        }),
        "divider" as const,
        {
          label: draft && !done ? `Finish setting up (step ${draft.step + 1} of ${STEP_COUNT})` : done ? "Recruiting setup" : "Set up Coverage",
          hint: draft && !done ? "Your answers are saved" : "Your year, cycles, firms and timeline",
          icon: <Sparkles />,
          onClick: () => router.push("/start"),
        },
        { label: "Setup checklist", hint: "Extension, Google, keys, first bankers", icon: <ListChecks />, onClick: checklist },
      ]}
    />
  );
}

/** Corner reminder: finish setup first (it's saved), then the tour. Hidden on /start, during the tour, or once hidden. */
export function SetupNudge() {
  const path = usePathname();
  const ob = useStore((s) => s.settings.onboarding);
  const setSettings = useStore((s) => s.setSettings);
  const touring = useTour((s) => s.tour !== null);
  const mode = useSession((s) => s.mode);
  if (path === "/start" || touring || ob?.nudgeHidden) return null;
  const unfinished = !!ob?.draft && !ob?.doneAt;
  // The demo always offers the tour; an account only once setup was done or put off.
  const wantsTour = !ob?.tourAt && (mode === "demo" || !!ob?.doneAt || !!ob?.skippedAt);
  if (!unfinished && !wantsTour) return null;
  const hide = () => setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, nudgeHidden: true } }));
  return (
    <div className="fixed bottom-4 left-4 z-40 flex max-w-[calc(100vw-32px)] items-center gap-1 rounded-full border border-line bg-panel py-1 pr-1 pl-1 shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]" role="status">
      {unfinished ? (
        <Link href="/start" className="flex items-center gap-2 rounded-full bg-brass-strong px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-brass-hover">
          <Sparkles className="size-3.5" /> Finish setting up · step {ob!.draft!.step + 1} of {STEP_COUNT}
        </Link>
      ) : (
        <button type="button" onClick={() => startTour()} className="flex items-center gap-2 rounded-full bg-brass-strong px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-brass-hover">
          <Compass className="size-3.5" /> {ob?.tourClosedAt ? "Finish the tour" : "Take the 1-minute tour"}
        </button>
      )}
      <button type="button" onClick={hide} aria-label="Hide this reminder (the ? button in the header still has it)" title="Hide (the ? button in the header still has it)" className="grid size-7 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink">
        <X className="size-3.5" />
      </button>
    </div>
  );
}
