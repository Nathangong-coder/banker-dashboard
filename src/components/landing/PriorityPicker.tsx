"use client";

import { useState } from "react";
import { ArrowRight, BriefcaseBusiness, Building2, Check, ChevronDown, Coffee, Mail, MessageCircle, Search, BellRing, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/util";
import type { DemoId } from "./demos";
import { DemoSlot } from "./DemoSlot";
import { FullLoadLink } from "./StartLink";

/**
 * "Your whole recruiting season. One platform." (owner, 2026-11-30: take heavy inspiration from HubSpot's get-started
 * page): pick a priority → the product for it, three points that open one at a time, its demo video (or the
 * placeholder), popular features, and a button into that page of the live demo.
 */
interface Priority {
  label: string;
  product: string;
  icon: LucideIcon;
  points: { title: string; body: string; bullets: string[] }[];
  features: string[];
  video: DemoId;
  demo: string;
}

const PRIORITIES: Priority[] = [
  {
    label: "Find bankers",
    product: "Find people",
    icon: Search,
    points: [
      { title: "Search LinkedIn from your own browser.", body: "The Chrome extension searches the firms you pick, as you, so nothing runs on a server.", bullets: ["Current employer and school filters, not guesses", "Each match checked against their profile"] },
      { title: "Only the people who qualify.", body: "You decide who counts: levels, offices, groups, and the hooks you share.", bullets: ["Analysts and associates first; VPs+ only with a real tie", "Already-emailed people never come back"] },
      { title: "Verified work emails.", body: "Apollo and Hunter look up each address; only verified ones are drafted.", bullets: ["A wrong-person match is thrown out, with why", "Every address shows where it came from"] },
    ],
    features: ["Search hooks", "Seniority rules", "Email lookup", "One-click add"],
    video: "find",
    demo: "/find?demo=1",
  },
  {
    label: "Write emails",
    product: "Outreach",
    icon: Mail,
    points: [
      { title: "Your template, word for word.", body: "Coverage fills in names, firms and your hooks; your wording stays yours.", bullets: ["One personal line, only from facts on their LinkedIn", "Resume attached to first emails only"] },
      { title: "Drafts land in your Gmail.", body: "Check them where you'd send them. Nothing goes out without you.", bullets: ["Your font, signature and sign-offs", "A test draft to yourself before the first real one"] },
      { title: "Scheduled for their morning.", body: "Random minutes in a 9–11 AM window in their time zone, Tuesday to Thursday.", bullets: ["At most 2 people waiting per desk", "Gmail's own Schedule send, or Coverage sends"] },
    ],
    features: ["Templates", "Personal lines", "Send window", "A/B tests"],
    video: "outreach",
    demo: "/outreach?demo=1",
  },
  {
    label: "Never miss a follow-up",
    product: "Follow-ups",
    icon: BellRing,
    points: [
      { title: "Follow-ups that stop when they reply.", body: "#1 a week later, #2 a week after that, then they move on by themselves.", bullets: ["Read from your Gmail, so nothing doubles up", "Draft all due in a few clicks"] },
      { title: "Thank-yous and replies you owe.", body: "Calls from your calendar, replies from Gmail: who to thank, who to answer.", bullets: ["A check-in when someone goes quiet", "Referrals tracked step by step"] },
      { title: "One to-do list.", body: "Everything due, by when: overdue, today, this week.", bullets: ["Your own reminders and checklists", "The same list in your 9 PM text"] },
    ],
    features: ["To-do", "Cold follow-ups", "Warm follow-ups", "Referrals"],
    video: "followups",
    demo: "/todo?demo=1",
  },
  {
    label: "Track every firm",
    product: "Bank coverage",
    icon: Building2,
    points: [
      { title: "One board per recruiting cycle.", body: "Sophomore programs and junior summer analyst roles kept apart, each with its own firms and timeline.", bullets: ["Watching → Networking → Applied → Superday → Offer", "Drag to correct; star the ones you care about"] },
      { title: "Who you know at each office.", body: "Every firm by office and group: nobody yet, emailed, talked to, referral.", bullets: ["Which offices still need someone", "Why each firm is ranked where it is"] },
      { title: "International? Sponsorship flagged.", body: "Firms reported not to sponsor are marked, and firms where you can work are suggested.", bullets: ["Canada's banks and PE when you can work there", "Your own call on any firm wins"] },
    ],
    features: ["Process boards", "Office grid", "Firm pages", "Your spreadsheet"],
    video: "coverage",
    demo: "/process?demo=1",
  },
  {
    label: "Prep for chats",
    product: "Coffee chat prep",
    icon: Coffee,
    points: [
      { title: "A brief before every call.", body: "Their path, common ground, a 30-second intro and questions worth asking.", bullets: ["Recent deals at their bank in your sectors", "Your notes on the firm, pulled in"] },
      { title: "Chats from your calendar.", body: "Coffee chats and info sessions are found by themselves.", bullets: ["Invites sent from your calendar", "Info session name tags → thank-yous that night"] },
      { title: "A log of how it went.", body: "Notes and an optional grade after each chat feed your next emails.", bullets: ["“I just talked to Ben on your team…”", "What they promised, remembered"] },
    ],
    features: ["Prep me", "Calendar", "Activity log", "Info sessions"],
    video: "prep",
    demo: "/prep?demo=1",
  },
  {
    label: "Apply faster",
    product: "Applications",
    icon: BriefcaseBusiness,
    points: [
      { title: "Find the postings.", body: "Career boards and job sites searched for your class year and programs.", bullets: ["Summer analyst vs insight programs told apart", "Added to your list, deadlines tracked"] },
      { title: "Fill applications with the extension.", body: "Your details typed in for you on Workday, Greenhouse and more.", bullets: ["Never presses Submit", "Sensitive answers only from your own rules"] },
      { title: "Every application in one list.", body: "Applied, interviewing, offer, read from your Gmail.", bullets: ["The networking you've done at that firm, next to it", "Synced to your spreadsheet"] },
    ],
    features: ["Find jobs", "Autofill", "Status from Gmail", "Resumes"],
    video: "applications",
    demo: "/applications?demo=1",
  },
  {
    label: "Stay on top of it",
    product: "The 9 PM text",
    icon: MessageCircle,
    points: [
      { title: "Tonight's list on WhatsApp.", body: "Thank-yous, replies you owe and follow-ups due before the next text.", bullets: ["Arrives even with Coverage closed", "Tested when you set it up"] },
      { title: "Your big banks at a glance.", body: "Each top firm's step, who you've talked to, and what to do next.", bullets: ["Color by how it's going", "Tips when something's stuck"] },
      { title: "Make it yours.", body: "Pick what's in it, how many names, which banks first.", bullets: ["Preview exactly what you'll get", "Send yourself a test any time"] },
    ],
    features: ["WhatsApp", "Text builder", "Big banks", "Reminders"],
    video: "text",
    demo: "/reminders?demo=1",
  },
];

export function PriorityPicker() {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(0);
  const p = PRIORITIES[i];
  return (
    <div>
      <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="Your priority">
        {PRIORITIES.map((x, j) => (
          <button
            key={x.label}
            type="button"
            role="tab"
            aria-selected={i === j}
            onClick={() => (setI(j), setOpen(0))}
            className={cn("h-10 rounded-full border px-4 text-[14px] font-medium transition-colors", i === j ? "border-ink bg-ink text-panel" : "border-line-2 bg-panel text-ink hover:bg-hover")}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-6 rounded-2xl border border-line bg-panel p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-3 border-b border-line pb-4">
          <p.icon className="size-8 text-brass-ink" aria-hidden="true" />
          <div>
            <p className="text-[13px] text-muted">Recommended</p>
            <h3 className="text-[22px] font-semibold tracking-tight text-ink">{p.product}</h3>
          </div>
          <FullLoadLink href={p.demo} className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-lg bg-brass-strong px-4 text-[14px] font-medium text-white hover:bg-brass-hover">
            Try it in the demo <ArrowRight className="size-4" />
          </FullLoadLink>
        </div>
        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="grid content-start gap-3">
            {p.points.map((pt, j) => (
              <div key={pt.title} className="rounded-xl border border-line">
                <button type="button" aria-expanded={open === j} onClick={() => setOpen(open === j ? -1 : j)} className="flex w-full items-start gap-2 px-4 py-3.5 text-left">
                  <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted transition-transform", open !== j && "-rotate-90")} />
                  <span className="text-[15.5px] font-semibold text-ink">{pt.title}</span>
                </button>
                {open === j && (
                  <div className="px-4 pb-4 pl-10 text-[14px] text-ink-2">
                    <p>{pt.body}</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      {pt.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div>
            <DemoSlot id={p.video} />
            <p className="mt-4 text-[13px] font-medium text-muted">Popular features</p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {p.features.map((f) => (
                <li key={f} className="flex items-center gap-1.5 text-[14px] font-medium text-ink">
                  <span className="grid size-4 place-items-center rounded-full bg-ink text-panel">
                    <Check className="size-2.5" />
                  </span>
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
