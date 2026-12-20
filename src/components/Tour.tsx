"use client";

import { useEffect, useLayoutEffect, useState, type ComponentType } from "react";
import { usePathname, useRouter } from "next/navigation";
import { create } from "zustand";
import { Bell, Building2, Coffee, Compass, Lock, Mail, Search, X } from "lucide-react";
import { IceCube } from "./navData";
import { useStore } from "@/lib/store";
import { cycleName } from "@/lib/onboarding";
import { Button, toast } from "./ui";
import { TourTask, useTaskDone, type TaskId } from "./TourTasks";

/**
 * Tours (owner, 2026-11-30: "the tour was too brief and a bit vague… explore each section… go through that part of the
 * settings… make sure the Gmail [connection] is set… WhatsApp key and tested"). "basics" walks the header; each section
 * tour goes page by page through that section (navigating for you), points at the real controls (`data-tour` anchors),
 * opens the settings behind it, and has hands-on tasks (TourTasks.tsx). A required task blocks Next until it works.
 * The page stays usable underneath (the dimming never catches clicks), so you can try things as you go.
 */
export type TourId = "basics" | "email" | "texts" | "find" | "banks" | "followups" | "prep";

interface Ctx {
  cycles: string[];
}
interface Stop {
  /** Go here first (in-app navigation). */
  path?: string;
  /** `data-tour` anchor to point at; none = a card docked on the right. */
  target?: string;
  title: string;
  body: string | ((c: Ctx) => string);
  task?: TaskId;
  /** Can't move on until the task is done. */
  required?: boolean;
}
export interface TourDef {
  title: string;
  blurb: string;
  icon: ComponentType<{ className?: string }>;
  /** What the Home checklist asks you to try once the tour is done. */
  test?: string;
  stops: Stop[];
}

export const TOURS: Record<TourId, TourDef> = {
  basics: {
    title: "The basics",
    blurb: "Where everything is, in a minute.",
    icon: Compass,
    stops: [
      { path: "/", title: "Welcome to Coverage", body: "A quick look at where things are. After this, each section has its own tour (Home → Learn each section) that sets it up with you and has you try it." },
      { path: "/", target: "cat-Today", title: "Today", body: ({ cycles }) => `Every stage at a glance: what needs you in each and how it's going. Home (under More) has your recruiting cycles${cycles.length ? ` (${cycles.join("; ")})` : ""} and the checklist of section tours.` },
      { target: "cat-Openings", title: "The 7 stages", body: "Recruiting in order: Openings (when firms open), Outreach (first emails), Inbox (answer people), Follow-ups, Updates (keep statuses right), Apply, Prep. Hover a stage for its tools." },
      { target: "cat-Outreach", title: "Outreach", body: "Find bankers and their emails, draft first emails in your words, schedule them in Gmail." },
      { target: "cat-Inbox", title: "Inbox", body: "Everyone talking to you: replies and thank-yous you owe, every conversation, info sessions." },
      { target: "cat-Follow-ups", title: "Follow-ups", body: "People who haven't replied: follow-ups to draft and schedule, and everything on its way out." },
      { target: "cat-More", title: "More", body: "Everything else: Home and analytics, the coverage map, Rolodex and spreadsheet, email tracking and reminders." },
      { target: "new", title: "+ New", body: "Add a person, a chat log, a reminder or a calendar invite from any page." },
      { target: "help", title: "Lost? Press ?", body: "Replays any tour, reopens your setup (it's saved) and shows the checklist." },
      { target: "profile", title: "Settings", body: "Profile, email settings (templates, signature, send times), keys and reminders." },
      { path: "/", target: "learn", title: "Next: each section's tour", body: "Start with Email: it sets up Gmail, shows exactly what your emails look like, and puts a test in your drafts." },
    ],
  },
  email: {
    title: "Drafting & sending emails",
    blurb: "What your emails look like, Gmail connected, a test draft.",
    icon: Mail,
    test: "A test email in your Gmail drafts",
    stops: [
      { path: "/outreach", target: "outreach-steps", title: "Outreach home: 4 steps", body: "Find people → find their emails → draft → schedule. Most days you run these four from here in a few clicks." },
      { path: "/outreach", target: "outreach-board", title: "The banks at that step", body: "Each office shows its seats: filled = emailed, outlined = found, empty = still to find. Open a bank to see its people, tick who to email, and Draft & schedule." },
      { path: "/templates", title: "Your templates", body: "The first email and two follow-ups. Blanks like {{first_name}} are filled per banker; [[AI: …]] lines are written only from facts on their LinkedIn. Edit the wording here any time." },
      { path: "/settings?tab=email&sub=writing", title: "What your emails look like", body: "Your real first email, filled for a made-up banker, in your font and signature. Change either and the preview follows.", task: "emailLook" },
      { title: "AI key", body: "Writes the one personal line per email and reads replies. Required for drafting.", task: "ai", required: true },
      { title: "Connect Google", body: "Drafts go straight into your Gmail, and Coverage sees replies so follow-ups stop by themselves. Required.", task: "google", required: true },
      { title: "Try it: a test draft", body: "Put your first email in your own Gmail drafts, addressed to you with your resume, and open it. Nothing is sent.", task: "testDraft", required: true },
      { path: "/outgoing", target: "outgoing-mode", title: "How emails go out", body: "Gmail schedules: drafts wait in Gmail's own Schedule send (the extension can press it for you). Coverage sends: Coverage's server sends at the time. Everything on its way out is listed here, with Cancel." },
      { path: "/settings?tab=email&sub=sending", title: "When they go out", body: "Your send window (default 9–11 AM their time, Tue–Thu) and follow-up rules (6–8 days apart, then move on). Coverage never sends outside it." },
    ],
  },
  texts: {
    title: "Your 9 PM text",
    blurb: "WhatsApp set up and tested; what's in tonight's list.",
    icon: Bell,
    test: "A test text on your phone",
    stops: [
      { path: "/reminders", title: "Every night at 9 PM", body: "One WhatsApp text with tonight's list: thank-yous owed, replies you owe, follow-ups due before the next text, and your big banks' progress." },
      { title: "Set up WhatsApp", body: "Free, through CallMeBot. Send yourself a test: the number and key are saved only once it arrives.", task: "whatsapp", required: true },
      { title: "Connect Google", body: "The text comes from Coverage's server, so it arrives even with this tab closed. That needs Google connected.", task: "google", required: true },
      { path: "/reminders", target: "text-builder", title: "Make the text yours", body: "Pick what's in it, how many names, which banks first. The preview is exactly what you'll get." },
      { path: "/owed", title: "The same list, here", body: "What you owe shows everything the text does, by when it's due. Tick things off and they leave tonight's text." },
    ],
  },
  find: {
    title: "Finding bankers",
    blurb: "The extension, an email finder, your first search.",
    icon: Search,
    test: "Find people at one firm",
    stops: [
      { title: "Add the Chrome extension", body: "Searches LinkedIn from your own browser (nothing runs on a server) and adds people in one click. Required for Find people.", task: "extension", required: true },
      { title: "Turn on LinkedIn people search", body: "Click the extension's icon → Options → switch on “Find people on LinkedIn”, then reload this tab. If the switch isn't there, you have the Web Store version: ask for the full build." },
      { title: "Add an email finder", body: "Finds each banker's verified work email. Required before drafting.", task: "finder", required: true },
      { path: "/find", title: "Find people", body: "Pick firms → who qualifies (levels, your hooks) → checks → run. The first time walks you through it; after that, “Use your last settings?”. Try one firm now." },
      { path: "/settings?tab=email&sub=search", title: "Your search hooks", body: "School, hometown, clubs… ranked. LinkedIn is searched for people who share the top ones first." },
    ],
  },
  banks: {
    title: "Banks & your cycles",
    blurb: "One board per cycle, coverage by office.",
    icon: Building2,
    stops: [
      { path: "/process", target: "process-cycles", title: "One board per cycle", body: ({ cycles }) => `Switch boards here${cycles.length > 1 ? ` (${cycles.join(" / ")})` : ""}. Each cycle keeps its own firms and steps.` },
      { path: "/process", title: "Drag firms along", body: "Watching → Networking → Applied → First round → Superday → Offer. Coverage guesses the step from your emails and applications; drag to correct it. Star the firms you care most about." },
      { path: "/coverage", title: "Banks", body: "Each firm by office: who you know there, emailed, talked to, referral. Click a firm for why it's ranked and what to do next." },
      { path: "/corrections", title: "Fix anything Coverage guessed", body: "Firms, tiers, offices, people's teams and addresses. Your fix always wins." },
    ],
  },
  followups: {
    title: "Follow-ups",
    blurb: "What you owe, cold follow-ups, warm thank-yous.",
    icon: IceCube,
    stops: [
      { path: "/owed", title: "What you owe", body: "Replies, thank-yous, check-ins and reminders for people already talking to you, by when they're due. Cold follow-ups are under Follow-ups." },
      { path: "/followups", title: "Follow-ups due", body: "Emails with no reply yet. Follow-up #1 after a week, #2 a week later, then they move on by themselves. Draft & schedule them all in a few clicks." },
      { path: "/think", title: "Replies & thank-yous", body: "People who replied or talked to you: thank-yous within a day, replies you owe, a check-in when someone goes quiet." },
    ],
  },
  prep: {
    title: "Coffee chats",
    blurb: "Calendar, a brief before, a log after.",
    icon: Coffee,
    stops: [
      { title: "Connect Google", body: "Your calendar's coffee chats are found by themselves, and invites go out from your calendar.", task: "google", required: true },
      { path: "/calendar", title: "Calendar", body: "Coffee chats and info sessions. Before: Prep. After: Log how it went (it reminds you to thank them)." },
      { path: "/prep", title: "Coffee chat prep", body: "Pick the person, press Prep me: their path, common ground, a 30-second intro and questions to ask." },
      { path: "/log", title: "Activity log", body: "Every chat and call, graded if you want. Notes feed later emails (“I just talked to Ben on your team…”)." },
    ],
  },
};
export const SECTION_TOURS: TourId[] = ["email", "texts", "find", "banks", "followups", "prep"];

export const useTour = create<{ tour: TourId | null; step: number }>(() => ({ tour: null, step: 0 }));
/** Start (or continue) a tour: from `step`, else where you left it. */
export function startTour(id: TourId = "basics", step?: number) {
  const saved = useStore.getState().settings.onboarding?.tourStep?.[id] ?? 0;
  const at = step ?? (saved < TOURS[id].stops.length ? saved : 0);
  useTour.setState({ tour: id, step: Math.max(0, Math.min(TOURS[id].stops.length - 1, at)) });
}

const pathOf = (p: string) => p.split("?")[0];
/** The page to come back to mid-tour (Google's screen, a reload after installing the extension). */
const resumeUrl = (id: TourId, step: number, path: string) => `${path}${path.includes("?") ? "&" : "?"}tour=${id}&tstep=${step + 1}`;

function useRect(selector: string | undefined, key: string) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!selector) return;
    let tries = 0;
    let scrolled = false;
    const read = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${selector}"]`);
      const r = el?.getBoundingClientRect();
      if (el && r && r.width > 0 && !scrolled && (r.top < 60 || r.bottom > window.innerHeight - 40)) {
        scrolled = true;
        el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      setRect(r && r.width > 0 && r.height > 0 ? r : null);
    };
    // The page may still be loading after a navigation: look again for a few seconds.
    const timer = setInterval(() => (++tries > 20 ? clearInterval(timer) : read()), 300);
    read();
    window.addEventListener("resize", read);
    window.addEventListener("scroll", read, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", read);
      window.removeEventListener("scroll", read, true);
    };
  }, [selector, key]);
  return selector ? rect : null;
}

export function Tour() {
  const { tour, step } = useTour();
  const router = useRouter();
  const path = usePathname();
  const recruiting = useStore((s) => s.settings.recruiting);
  const def = tour ? TOURS[tour] : undefined;
  const stop = def?.stops[step];
  // The page the tour wants: navigate there when the stop says so.
  useEffect(() => {
    if (!stop?.path) return;
    const query = stop.path.split("?")[1];
    if (pathOf(stop.path) !== path || (query && !window.location.search.includes(query))) router.push(stop.path);
  }, [stop, path, router]);
  const rect = useRect(stop?.target, `${tour}:${step}:${path}`);
  const done = useTaskDone(stop?.task);
  const remember = (id: TourId, at: number) => useStore.getState().setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, tourStep: { ...s.onboarding?.tourStep, [id]: at } } }));
  const go = (n: number) => {
    if (!tour) return;
    remember(tour, n);
    useTour.setState({ step: n });
  };
  // Finishing stamps the tour; closing early only remembers where you were (the checklist says "Continue").
  const end = (finished = false) => {
    if (!tour) return;
    const at = new Date().toISOString();
    useTour.setState({ tour: null, step: 0 });
    useStore.getState().setSettings((s) => ({
      ...s,
      onboarding: {
        ...s.onboarding,
        ...(tour === "basics" ? (finished ? { tourAt: at } : { tourClosedAt: at }) : {}),
        tours: finished ? { ...s.onboarding?.tours, [tour]: at } : s.onboarding?.tours,
        tourStep: { ...s.onboarding?.tourStep, [tour]: finished ? 0 : step },
      },
    }));
    if (finished && tour !== "basics" && def?.test) toast.ok(`${def.title}: done. Home's checklist has the next one.`);
    if (!finished) toast.info("Tour paused. Continue it from Home's checklist or the ? button at the top.");
  };
  useEffect(() => {
    if (!tour) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (e.key === "Escape") end();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!tour || !def || !stop) return null;
  const cycles = [...(recruiting?.cycles ?? [])].sort((a, b) => (a.summer === recruiting?.focus ? -1 : b.summer === recruiting?.focus ? 1 : a.summer - b.summer)).map(cycleName);
  const last = step === def.stops.length - 1;
  const blocked = !!stop.required && !done;
  const pad = 6;
  const W = stop.task ? 400 : 340;
  // Under the target when there's room, else above it, else docked bottom-right.
  let pos: React.CSSProperties = { right: 16, bottom: 16 };
  if (rect && !stop.task) {
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - W - 12);
    if (rect.bottom + pad + 230 < window.innerHeight) pos = { top: rect.bottom + pad + 10, left };
    else if (rect.top - 240 > 0) pos = { bottom: window.innerHeight - rect.top + pad + 10, left };
  }
  return (
    <div className="pointer-events-none fixed inset-0 z-[60]" aria-live="polite">
      {rect && (
        <div
          className="absolute rounded-md ring-2 ring-brass-strong transition-all duration-200"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 9999px rgba(0,0,0,0.35)" }}
        />
      )}
      <div
        role="dialog"
        aria-label={`${def.title}: ${stop.title}`}
        className="pointer-events-auto absolute flex max-h-[calc(100vh-32px)] flex-col rounded-lg border border-line bg-panel text-ink shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]"
        style={{ width: `min(${W}px, calc(100vw - 24px))`, ...pos }}
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-2">
          <def.icon className="size-4 text-brass-ink" />
          <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-muted">{def.title}</span>
          <span className="num text-[11.5px] text-muted">
            {step + 1}/{def.stops.length}
          </span>
          <button type="button" onClick={() => end()} aria-label="Pause the tour" title="Pause (continue later from Home or ?)" className="grid size-6 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
            <X className="size-3.5" />
          </button>
        </div>
        <div className="h-0.5 bg-track">
          <div className="h-0.5 bg-brass-strong transition-[width]" style={{ width: `${((step + 1) / def.stops.length) * 100}%` }} />
        </div>
        <div className="min-h-0 overflow-y-auto px-4 py-3">
          <h2 className="text-[15px] font-semibold">{stop.title}</h2>
          <p className="mt-1 text-[13px] text-ink-2">{typeof stop.body === "function" ? stop.body({ cycles }) : stop.body}</p>
          {stop.task && (
            <div className="mt-3 rounded-md border border-line bg-subtle p-3">
              <TourTask task={stop.task} resumeUrl={resumeUrl(tour, step, window.location.pathname + window.location.search)} />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-line px-4 py-2.5">
          {blocked && (
            <span className="inline-flex items-center gap-1 text-[11.5px] text-amber">
              <Lock className="size-3" /> Required to go on
            </span>
          )}
          <div className="ml-auto flex gap-1.5">
            {step > 0 && (
              <Button size="sm" onClick={() => go(step - 1)}>
                Back
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={blocked} onClick={() => (last ? end(true) : go(step + 1))}>
              {last ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** ?tour=<id>&tstep=<n> (back from Google's screen, a reload, the landing page's demo link): start that tour there. */
export function tourFromUrl(): { id: TourId; step?: number } | null {
  const q = new URLSearchParams(window.location.search);
  const t = q.get("tour");
  if (!t) return null;
  const id = (t === "1" ? "basics" : t) as TourId;
  if (!TOURS[id]) return null;
  const n = Number(q.get("tstep"));
  return { id, step: n > 0 ? n - 1 : undefined };
}

