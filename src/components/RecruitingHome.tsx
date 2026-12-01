"use client";

import { Check, Puzzle, X } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { useExtension } from "@/lib/applyBridge";
import { aiReady, hasKey } from "@/lib/keys";
import { SITE } from "@/lib/site";
import { PHASE_LABEL, cycleName, monthLabel, phaseOf, sponsorWarning, type RecruitingCycle } from "@/lib/onboarding";
import { cn } from "@/lib/util";
import { Card, CardHeader } from "./ui";
import { startTour } from "./Tour";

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
  const items: { done: boolean; title: string; body: string; href: string; label: string; external?: boolean; onClick?: () => void }[] = [
    {
      done: !!ob?.doneAt,
      title: "Set up your recruiting",
      body: ob?.draft ? `Saved at step ${ob.draft.step + 1} of 7: pick up where you left off.` : "Your year, each cycle's firms and timeline.",
      href: "/start",
      label: ob?.draft ? "Continue" : "Start",
    },
    { done: !!ob?.tourAt, title: "Take the 1-minute tour", body: "Where everything is. Replay it any time from the ? button at the top.", href: "#", label: ob?.tourClosedAt ? "Finish it" : "Start the tour", onClick: startTour },
    { done: !!ext, title: "Add the Chrome extension", body: "Finds bankers on LinkedIn from your browser and schedules emails in Gmail.", href: SITE.extension.chromeUrl || "/extension", label: "Add to Chrome", external: true },
    { done: !!settings.server?.email, title: "Connect Google", body: "Gmail drafts, reply tracking and your calendar.", href: "/settings?tab=account", label: "Connect" },
    { done: aiReady(settings), title: "Add an AI key", body: "A free Gemini key is enough to start.", href: "/settings?tab=data", label: "Add key" },
    { done: hasKey(settings, "apollo") || hasKey(settings, "hunter"), title: "Add an email finder", body: "Apollo or Hunter (free plans) to find bankers' work emails.", href: "/settings?tab=data", label: "Add key" },
    { done: contacts.length > 0, title: "Find your first bankers", body: "Pick firms and who qualifies; Coverage searches LinkedIn.", href: "/find", label: "Find people" },
    { done: contacts.some((c) => c.draft || c.sentAt), title: "Draft and schedule your first emails", body: "Outreach home: find emails, draft, schedule in a few clicks.", href: "/outreach", label: "Open" },
  ];
  const left = items.filter((i) => !i.done).length;
  if (!left) return null;
  return (
    <Card id="get-started" className="scroll-mt-28">
      <CardHeader
        title={`Get set up · ${items.length - left} of ${items.length} done`}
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
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", i.done ? "border-green bg-green text-white" : "border-line-2")}>{i.done && <Check className="size-3" />}</span>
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
