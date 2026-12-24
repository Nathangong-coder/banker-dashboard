"use client";

import { usePhone } from "@/lib/usePhone";

import { Check, Puzzle, X } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { useExtension } from "@/lib/applyBridge";
import { SITE } from "@/lib/site";
import { PHASE_LABEL, SETUP_STEPS, cycleName, monthLabel, phaseOf, sponsorWarning, type RecruitingCycle } from "@/lib/onboarding";
import { cn } from "@/lib/util";
import { Button, Card, CardHeader } from "./ui";
import { saveTaste, useTaste } from "@/lib/tasteActions";
import { TASTE_MAX } from "@/lib/taste";
import { SECTION_TOURS, TOURS, startTour, type TourDef, type TourId } from "./Tour";

/**
 * Home's recruiting cards (owner, 2026-11-30): each cycle from setup kept apart (its own firms, timeline, board), the
 * one you're focused on first; and the "get set up" checklist a new user works down.
 */
export function RecruitingCycles() {
  const rp = useStore((s) => s.settings.recruiting);
  const setSettings = useStore((s) => s.setSettings);
  if (!rp?.cycles.length) return null;
  const cycles = [...rp.cycles].sort((a, b) => (a.summer === rp.focus ? -1 : b.summer === rp.focus ? 1 : a.summer - b.summer));
  return (
    <Card>
      <CardHeader
        title="Your recruiting"
        right={
          <Link href="/start" className="text-[12.5px] text-brass-ink hover:underline">
            Edit
          </Link>
        }
      />
      <ul className="divide-y divide-line">
        {cycles.map((c) => (
          <CycleRow key={`${c.kind}${c.summer}`} c={c} focus={c.summer === rp.focus} flagged={c.firms.filter((f) => sponsorWarning(f, rp)).length} onFocus={() => setSettings((s) => (s.recruiting ? { ...s, recruiting: { ...s.recruiting, focus: c.summer } } : s))} />
        ))}
      </ul>
    </Card>
  );
}

function CycleRow({ c, focus, flagged, onFocus }: { c: RecruitingCycle; focus: boolean; flagged: number; onFocus: () => void }) {
  const ph = phaseOf(c);
  const steps: [string, string | undefined][] = [
    ["Networking", c.timeline.network],
    ["Applications", c.timeline.apps],
    ["Interviews", c.timeline.interviews],
  ];
  const order = ["early", "networking", "applications", "interviews", "summer", "past"];
  const at = order.indexOf(ph.phase);
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13.5px] font-semibold text-ink">{cycleName(c)}</span>
        {focus ? (
          <span className="rounded bg-brass-soft px-1.5 py-0.5 text-[11px] text-brass-ink">Focus now</span>
        ) : (
          <button type="button" onClick={onFocus} className="text-[11.5px] text-muted hover:text-ink hover:underline">
            Make this my focus
          </button>
        )}
        <span className="ml-auto text-[12px] text-muted">
          {PHASE_LABEL[ph.phase]}
          {ph.next && ` · ${ph.next.label} ${monthLabel(ph.next.month)}`}
        </span>
      </div>
      <ol className="mt-2 grid grid-cols-3 gap-1" aria-label="Timeline">
        {steps.map(([label, m], i) => (
          <li key={label}>
            <div className={cn("h-1.5 rounded-full", i + 1 < at ? "bg-brass-strong" : i + 1 === at ? "bg-brass-strong/60" : "bg-track")} />
            <div className={cn("mt-1 text-[11.5px]", i + 1 === at ? "font-semibold text-ink" : "text-muted")}>
              {label} · {monthLabel(m) || "—"}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
        <span>
          {c.firms.length} firm{c.firms.length === 1 ? "" : "s"}
          {c.offices.length ? ` · ${c.offices.join(", ")}` : ""}
          {c.teams.length ? ` · ${c.teams.join(", ")}` : ""}
        </span>
        {flagged > 0 && <span className="text-amber">{flagged} may not sponsor</span>}
        <Link href={`/process?cycle=${c.summer}`} className="ml-auto font-medium text-brass-ink hover:underline">
          Board →
        </Link>
      </div>
    </li>
  );
}

export function GetStarted() {
  const settings = useStore((s) => s.settings);
  const contacts = useStore((s) => s.contacts);
  const setSettings = useStore((s) => s.setSettings);
  const ext = useExtension((s) => s.version);
  if (settings.onboarding?.checklistHidden) return null;
  const ob = settings.onboarding;
  // Owner, 2026-11-30: each section has a tour that sets it up with you, and the checklist prompts you to test it.
  const tested: Partial<Record<TourId, boolean>> = { email: !!ob?.tests?.draft, texts: !!ob?.tests?.text, find: contacts.length > 0 };
  const tourItem = (id: TourId) => {
    const t = TOURS[id];
    const finished = !!ob?.tours?.[id];
    const at = ob?.tourStep?.[id] ?? 0;
    const testDone = t.test ? !!tested[id] : true;
    return {
      done: finished && testDone,
      title: t.title,
      body: finished && !testDone ? `Try it: ${t.test!.toLowerCase()}.` : `${t.blurb}${t.test ? ` Then try it: ${t.test.toLowerCase()}.` : ""}`,
      href: "#",
      label: finished ? (testDone ? "Replay" : "Try it") : at > 0 ? `Continue (step ${at + 1})` : "Start the tour",
      onClick: () => startTour(id, finished ? 0 : undefined),
      icon: t.icon,
    };
  };
  const items: { done: boolean; title: string; body: string; href: string; label: string; external?: boolean; onClick?: () => void; icon?: TourDef["icon"] }[] = [
    {
      done: !!ob?.doneAt,
      title: "Set up your recruiting",
      body: ob?.draft ? `Saved at step ${ob.draft.step + 1} of ${SETUP_STEPS.length}: pick up where you left off.` : "Your year, each cycle's firms and timeline.",
      href: "/start",
      label: ob?.draft ? "Continue" : "Start",
    },
    { done: !!ob?.tourAt, title: "The basics", body: "Where everything is, in a minute. Replay it any time from the ? button at the top.", href: "#", label: ob?.tourClosedAt ? "Continue" : "Start the tour", onClick: () => startTour() },
    ...SECTION_TOURS.map(tourItem),
    { done: !!ext, title: "Add the Chrome extension", body: "Finds bankers on LinkedIn from your browser and schedules emails in Gmail. (Finding bankers sets it up with you.)", href: SITE.extension.chromeUrl || "/extension", label: "Add to Chrome", external: true },
    { done: contacts.some((c) => c.draft || c.sentAt), title: "Draft and schedule your first real emails", body: "Outreach home: find emails, draft, schedule in a few clicks.", href: "/outreach", label: "Open" },
  ];
  const left = items.filter((i) => !i.done).length;
  if (!left) return null;
  return (
    <Card id="get-started" data-tour="learn" className="scroll-mt-28">
      <CardHeader
        title={`Learn each section · ${items.length - left} of ${items.length} done`}
        right={
          <button type="button" aria-label="Hide the checklist" title="Hide the checklist" onClick={() => setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, checklistHidden: true } }))} className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
            <X className="size-3.5" />
          </button>
        }
      />
      <div className="h-1 bg-track" aria-hidden="true">
        <div className="h-1 bg-brass-strong" style={{ width: `${((items.length - left) / items.length) * 100}%` }} />
      </div>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.title} className="flex items-center gap-3 px-4 py-2.5">
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", i.done ? "border-green bg-green text-white" : "border-line-2")}>
              {i.done ? <Check className="size-3" /> : i.icon && <i.icon className="size-3 text-muted" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[13px]", i.done ? "text-muted line-through" : "font-medium text-ink")}>{i.title}</span>
              {!i.done && <span className="block text-[12px] text-muted">{i.body}</span>}
            </span>
            {!i.done &&
              (i.onClick ? (
                <button type="button" onClick={i.onClick} className="text-[12.5px] font-medium text-brass-ink hover:underline">
                  {i.label} →
                </button>
              ) : i.external ? (
                <a href={i.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brass-ink hover:underline">
                  <Puzzle className="size-3.5" /> {i.label}
                </a>
              ) : (
                <Link href={i.href} className="text-[12.5px] font-medium text-brass-ink hover:underline">
                  {i.label} →
                </Link>
              ))}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * "Confirm your top 10" (owner, 2026-12-13): an account that had stars before recruiting taste existed starts from
 * them (bulge brackets first); this asks you to check the list once. No stars and no list = "Pick your top 10".
 */
export function ConfirmTopBanks() {
  const taste = useTaste();
  // A computer job (owner, 2026-12-24): on a phone the "On a computer" banner reminds instead.
  const phone = usePhone();
  if (taste?.confirmedAt || phone) return null;
  const names = taste?.firms.map((f) => f.name) ?? [];
  return (
    <Card className="mb-3">
      <CardHeader
        title={names.length ? `Confirm your top ${TASTE_MAX} banks` : `Pick your top ${TASTE_MAX} banks`}
        right={
          <span className="flex items-center gap-2">
            <Link href="/settings?tab=profile#top-banks" className="text-[12.5px] text-brass-ink hover:underline">
              {names.length ? "Edit" : "Pick them"}
            </Link>
            {names.length > 0 && taste && (
              <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => saveTaste({ ...taste, confirmedAt: new Date().toISOString(), seeded: false })}>
                Looks right
              </Button>
            )}
          </span>
        }
      />
      <p className="px-4 pb-3 text-[13px] text-ink-2">
        {names.length ? (
          <>
            From your stars: <span className="text-ink">{names.join(", ")}</span>. They lead every list and your notifications; set the teams you want at each under Edit.
          </>
        ) : (
          "The banks you want most lead every list and your notifications; every other bank stays on your lists."
        )}
      </p>
    </Card>
  );
}
