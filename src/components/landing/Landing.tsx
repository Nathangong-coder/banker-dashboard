import Link from "@/components/Link";
import { ArrowRight, Bot, BriefcaseBusiness, Check, Globe2, GraduationCap, Layers, Lock, MessageCircle, Play, Puzzle, type LucideIcon } from "lucide-react";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/util";
import { PRODUCTS } from "@/components/landing/features";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNav } from "@/components/landing/LandingNav";
import { Mock, type MockId } from "@/components/landing/mocks";
import { FullLoadLink, StartLink } from "@/components/landing/StartLink";
import { PriorityPicker } from "@/components/landing/PriorityPicker";
import { DemoSlot } from "@/components/landing/DemoSlot";
import type { DemoId } from "@/components/landing/demos";
import { display, displayFont } from "@/components/landing/fonts";

/**
 * The landing page (owner, 2026-11-30: "make it more like the HubSpot homepage… each part one of the products…
 * 'recruiting, simplified'… take heavy inspiration from the HubSpot CRM get-started page"). HubSpot's homepage shape:
 * the promise + two buttons, three showcase cards, "What is Coverage?", what it works with, the product grid next to
 * a sticky pitch, then the get-started page's "choose your priority" picker (recommended product, expandable points,
 * its demo video), who it's for, Claude, your data, and a dark closing band. No testimonials or customer logos: we
 * don't have them, and made-up ones would be fake. Demo videos are placeholders until recorded (landing/demos.ts).
 * Server component, no store. It is "/" for anyone new (components/HomeSwitch.tsx) and always /welcome; both bare.
 */

/** Google sign-in, back to "/" (a new account then goes straight to the guided setup: Shell#useFirstRunSetup). */
const GET_STARTED = "/api/auth/google/start?returnTo=%2F";
const DEMO = "/?demo=1&tour=1";

const primary = "inline-flex h-12 items-center justify-center rounded-lg bg-brass-strong px-7 text-[16px] font-semibold text-white transition-colors hover:bg-brass-hover";
const outline = "inline-flex h-12 items-center justify-center rounded-lg border-2 border-brass-strong bg-panel px-7 text-[16px] font-semibold text-brass-ink transition-colors hover:bg-brass-soft";
const eyebrow = "text-[12px] font-semibold tracking-[0.12em] text-muted uppercase";

const SHOWCASE: { caption: string; mock: MockId }[] = [
  { caption: "Know exactly who to email next.", mock: "find" },
  { caption: "Every follow-up on time, in your words.", mock: "followups" },
  { caption: "Each firm, each cycle, at a glance.", mock: "cycles" },
];

const PRODUCT_POINTS: Record<string, string[]> = {
  outreach: ["Find the right bankers at every firm you picked.", "Draft in your own words; schedule for their morning."],
  followups: ["Follow-ups that stop the moment they reply.", "Thank-yous, replies and check-ins, by when they're due."],
  coverage: ["One board per recruiting cycle, Watching to Offer.", "Who you know at each office, and where you have no one."],
  prep: ["A brief, your intro and questions before every call.", "Chats from your calendar; notes and thank-yous after."],
};

/** The product grid (HubSpot's hubs): the four products with pages, plus the pieces around them. */
const GRID: { name: string; icon: LucideIcon; points: string[]; href: string; demo: DemoId }[] = [
  ...PRODUCTS.map((p) => ({ name: p.name, icon: p.icon, points: PRODUCT_POINTS[p.id] ?? [], href: `/welcome/${p.id}`, demo: p.id as DemoId })),
  { name: "Applications", icon: BriefcaseBusiness, points: ["Find the postings for your class year.", "Fill forms with the extension; it never presses Submit."], href: "/applications?demo=1", demo: "applications" },
  { name: "The 9 PM text", icon: MessageCircle, points: ["Tonight's list on WhatsApp, even with Coverage closed.", "Your big banks, what's owed, what's due."], href: "/reminders?demo=1", demo: "text" },
  { name: "Chrome extension", icon: Puzzle, points: ["Search LinkedIn from your own browser.", "Add anyone to your tracker in one click."], href: "/extension", demo: "extension" },
  { name: "ChatGPT & Claude", icon: Bot, points: ["Ask who to follow up with.", "Log a chat or set a reminder from a sentence."], href: "#claude", demo: "claude" },
];

const AUDIENCE: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Layers, title: "Sophomores running two cycles", body: "Sophomore programs now, junior summer analyst roles in January: separate firms, timelines and boards, one place." },
  { icon: GraduationCap, title: "Juniors and seniors", body: "The summer analyst sprint, then full-time: every desk covered, every follow-up sent, every Superday prepped." },
  { icon: Globe2, title: "International students", body: "Firms reported not to sponsor are flagged, and firms where you can work (Canada's banks and PE…) are suggested." },
];

const VIDEOS: DemoId[] = ["overview", "outreach", "followups", "coverage", "prep", "applications", "text", "extension", "claude"];

export function Landing() {
  return (
    <div className={cn("min-h-screen bg-panel text-ink", display.variable)}>
      <LandingNav />

      <main>
        {/* Hero: the promise, two buttons (HubSpot: centered serif headline, filled + outline buttons). */}
        <section className="mx-auto w-full max-w-6xl px-4 pt-14 pb-10 text-center sm:pt-20" aria-labelledby="hero-title">
          <p className={eyebrow}>The recruiting platform for investment banking</p>
          <h1 id="hero-title" className={cn("mx-auto mt-4 max-w-[18ch] text-[clamp(2.6rem,1.6rem+4vw,4.6rem)] leading-[1.04] font-medium tracking-tight text-ink", displayFont)}>
            Recruiting, simplified<span className="text-brass-strong">.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-[17.5px] leading-relaxed text-ink-2">
            Find the right bankers, email them in your own words, never miss a follow-up, and walk into every coffee chat prepared. Every firm, every cycle,
            one place.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <FullLoadLink href={DEMO} className={primary}>
              Try the live demo
            </FullLoadLink>
            <a rel="nofollow" href={GET_STARTED} className={outline}>
              Get started free
            </a>
          </div>
          <p className="mt-4 text-[13px] text-muted">
            Free for students · Sign in with Google · The demo needs no sign-in ·{" "}
            <StartLink href="/" className="text-brass-ink underline-offset-4 hover:underline">
              Open your dashboard
            </StartLink>
          </p>
        </section>

        {/* Three showcase cards (HubSpot's three photo cards, with the product instead of stock photos). */}
        <section className="mx-auto grid w-full max-w-6xl gap-3 px-4 md:grid-cols-3" aria-label="What Coverage does">
          {SHOWCASE.map((s) => (
            <div key={s.caption} className="relative h-[360px] overflow-hidden rounded-2xl bg-slab">
              <div className="px-5 pt-6">
                <div className="mx-auto max-w-sm origin-top scale-[0.95]">
                  <Mock id={s.mock} />
                </div>
              </div>
              <p className={cn("absolute inset-x-0 bottom-0 bg-gradient-to-t from-slab from-55% to-transparent px-6 pt-14 pb-6 text-[22px] leading-snug text-white", displayFont)}>
                {s.caption}
              </p>
            </div>
          ))}
        </section>

        {/* What is Coverage? (HubSpot: title left, paragraph right) */}
        <section className="mx-auto mt-20 grid w-full max-w-6xl gap-6 px-4 md:grid-cols-2" aria-labelledby="what-title">
          <h2 id="what-title" className={cn("text-[clamp(2rem,1.5rem+2vw,3rem)] leading-tight tracking-tight text-ink", displayFont)}>
            What is {SITE.name}?
          </h2>
          <p className="text-[16px] leading-relaxed text-ink-2">
            {SITE.name} is the CRM for your recruiting season. It keeps every banker, email, chat and application in one place, does the busywork (finding
            people, checking emails, drafting, scheduling, reminding), and tells you what needs you tonight. Built by a student recruiting for banking, for
            students who&apos;d rather spend their time on the conversations.
          </p>
        </section>

        {/* Works with (HubSpot's customer logo strip; ours names the tools it connects to). */}
        <section className="mx-auto mt-14 w-full max-w-6xl px-4" aria-label="Works with">
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4 border-y border-line py-6">
            <p className="text-[13px] font-semibold tracking-wide text-ink uppercase">Works with the tools you already use</p>
            <ul className="flex flex-1 flex-wrap items-center justify-between gap-x-8 gap-y-2 text-[18px] font-semibold text-muted">
              {["Gmail", "Google Calendar", "LinkedIn", "Excel", "WhatsApp", "ChatGPT", "Claude"].map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Products: sticky pitch left, the grid right (HubSpot's "Growing a business is hard…"). */}
        <section id="products" className="mt-20 scroll-mt-28 bg-subtle py-16" aria-labelledby="products-title">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)]">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <p className="inline-flex items-center gap-1.5 rounded border border-line bg-panel px-2 py-1 text-[12.5px] font-medium text-ink">
                <Check className="size-3.5 text-brass-strong" /> Free for students
              </p>
              <h2 id="products-title" className={cn("mt-5 text-[clamp(2rem,1.5rem+2vw,2.9rem)] leading-[1.1] tracking-tight text-ink", displayFont)}>
                Recruiting is hard. {SITE.name} makes it easier.
              </h2>
              <p className="mt-4 text-[15.5px] leading-relaxed text-ink-2">
                A spreadsheet, a dozen tabs and a notes app slow you down. {SITE.name} connects your bankers, Gmail, calendar and applications, so every step
                of the season is one click from the next.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <FullLoadLink href={DEMO} className={primary}>
                  Try the live demo
                </FullLoadLink>
                <a rel="nofollow" href={GET_STARTED} className={outline}>
                  Get started free
                </a>
              </div>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {GRID.map((g) => (
                <li key={g.name} className="flex flex-col rounded-2xl border border-line bg-panel p-6">
                  <div className="flex items-center gap-2 border-b border-line pb-3">
                    <g.icon className="size-5 text-brass-strong" aria-hidden="true" />
                    <h3 className="text-[17px] font-semibold text-ink">{g.name}</h3>
                  </div>
                  <ul className="mt-3 flex-1 space-y-2 text-[14px] text-ink-2">
                    {g.points.map((p) => (
                      <li key={p} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-brass-strong" aria-hidden="true" />
                        {p}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[14px] font-medium">
                    {g.href.includes("demo=1") ? (
                      <FullLoadLink href={g.href} className="inline-flex items-center gap-1 text-ink hover:text-brass-ink">
                        Try it <ArrowRight className="size-4" />
                      </FullLoadLink>
                    ) : (
                      <Link href={g.href} className="inline-flex items-center gap-1 text-ink hover:text-brass-ink">
                        Learn more <ArrowRight className="size-4" />
                      </Link>
                    )}
                    <a href={`#demo-${g.demo}`} className="inline-flex items-center gap-1 text-muted hover:text-ink">
                      <Play className="size-3.5" /> Demo
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Choose your priority (HubSpot's get-started page). */}
        <section id="demo" className="mx-auto mt-20 w-full max-w-6xl scroll-mt-28 px-4" aria-labelledby="platform-title">
          <h2 id="platform-title" className={cn("text-center text-[clamp(1.9rem,1.4rem+2vw,2.8rem)] leading-tight tracking-tight text-ink", displayFont)}>
            Your whole recruiting season. One platform.
          </h2>
          <p className="mt-3 text-center text-[16px] text-ink-2">Choose your priority, and we&apos;ll show you the tool for it.</p>
          <div className="mt-6">
            <PriorityPicker />
          </div>
        </section>

        {/* Every demo video in one place (placeholders until recorded); the grid's "Demo" links land here. */}
        <section className="mx-auto mt-20 w-full max-w-6xl px-4" aria-labelledby="videos-title">
          <h2 id="videos-title" className={cn("text-[clamp(1.7rem,1.3rem+1.5vw,2.4rem)] tracking-tight text-ink", displayFont)}>
            See it in action
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {VIDEOS.map((id) => (
              <div key={id} id={`demo-${id}`} className="scroll-mt-28">
                <DemoSlot id={id} />
              </div>
            ))}
          </div>
        </section>

        {/* Who it's for (instead of case studies: no made-up testimonials). */}
        <section className="mx-auto mt-20 w-full max-w-6xl px-4" aria-labelledby="who-title">
          <p className={eyebrow}>Who it&apos;s for</p>
          <h2 id="who-title" className={cn("mt-2 text-[clamp(1.8rem,1.4rem+1.6vw,2.6rem)] tracking-tight text-ink", displayFont)}>
            Wherever you are in recruiting.
          </h2>
          <ul className="mt-6 grid gap-4 md:grid-cols-3">
            {AUDIENCE.map((a) => (
              <li key={a.title} className="rounded-2xl border border-line p-6">
                <a.icon className="size-6 text-brass-strong" aria-hidden="true" />
                <h3 className="mt-3 text-[17px] font-semibold text-ink">{a.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{a.body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Claude */}
        <section id="claude" className="mx-auto mt-20 grid w-full max-w-6xl scroll-mt-28 gap-6 px-4 lg:grid-cols-[1fr_1.1fr]" aria-labelledby="claude-title">
          <div>
            <p className="inline-flex items-center gap-2 text-[13px] font-medium text-brass-ink">
              <Bot className="size-4" /> {SITE.name} in ChatGPT and Claude
            </p>
            <h2 id="claude-title" className={cn("mt-2 text-[clamp(1.7rem,1.3rem+1.5vw,2.4rem)] tracking-tight text-ink", displayFont)}>
              Ask who to follow up with.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              Connect your account to ChatGPT or Claude, then ask what&apos;s due, prepare for a call, log a chat or check a deadline. You choose whether it can
              make changes, and you can disconnect it any time.
            </p>
            <Link href="/connectors" className="mt-4 inline-block text-[14px] font-semibold text-brass-ink underline underline-offset-4">
              How to connect
            </Link>
          </div>
          <div className="space-y-3 text-[13px]">
            <div className="rounded-xl bg-subtle p-4">
              <div className="mb-1 font-medium text-ink">Connector URL</div>
              <code className="block font-mono text-[12px] break-all text-ink-2">{SITE.url}/api/mcp</code>
            </div>
            <div className="rounded-xl bg-subtle p-4">
              <div className="mb-1 font-medium text-ink">Claude Code plugin</div>
              <code className="block font-mono text-[12px] break-all text-ink-2">/plugin marketplace add Nathangong-coder/banker-dashboard</code>
              <code className="mt-1 block font-mono text-[12px] break-all text-ink-2">/plugin install coverage@recruitify</code>
            </div>
          </div>
        </section>

        {/* What happens to your data (accounts exist since 2026-10-25: keep this true) */}
        <section className="mx-auto mt-16 grid w-full max-w-6xl gap-4 px-4 sm:grid-cols-3" aria-label="Your data">
          {[
            ["Encrypted in your account", "Your contacts, drafts and spreadsheet sync to your Coverage account, encrypted, so they're on every browser you sign in to."],
            ["Your own keys", "Bring your own AI and email-finder keys. Each is tested before it's saved, and only sent to the service that needs it."],
            ["You stay in control", "Nothing is sent without your say-so. Download everything or delete your account, and all of it, anytime."],
          ].map(([t, b], i) => (
            <div key={t} className="flex gap-3">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-green-soft text-green">{i === 0 ? <Lock className="size-3.5" /> : <Check className="size-3.5" />}</span>
              <div>
                <h3 className="text-[14.5px] font-semibold text-ink">{t}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{b}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Closing band (HubSpot's dark "Make impossible growth feel impossibly easy"). */}
        <section className="mt-24 bg-slab py-16 text-white" aria-labelledby="closing">
          <div className="mx-auto w-full max-w-6xl px-4">
            <h2 id="closing" className={cn("max-w-[24ch] text-[clamp(2rem,1.4rem+2.6vw,3.3rem)] leading-[1.1] tracking-tight", displayFont)}>
              Make recruiting season feel simple, with {SITE.name}
              <span className="text-brass">.</span>
            </h2>
            <div className="mt-8 flex flex-wrap gap-3">
              <FullLoadLink href={DEMO} className={primary}>
                Try the live demo
              </FullLoadLink>
              <a rel="nofollow" href={GET_STARTED} className="inline-flex h-12 items-center justify-center rounded-lg border-2 border-white/80 px-7 text-[16px] font-semibold text-white transition-colors hover:bg-white/10">
                Get started free
              </a>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
