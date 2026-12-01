import type { Metadata } from "next";
import Link from "@/components/Link";
import { ArrowRight, Bot, Check, Lock, PlayCircle } from "lucide-react";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/util";
import { FEATURES, PRODUCTS } from "@/components/landing/features";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNav } from "@/components/landing/LandingNav";
import { Mock } from "@/components/landing/mocks";
import { FullLoadLink, StartLink } from "@/components/landing/StartLink";
import { DemoVideo } from "@/components/landing/DemoVideo";
import { ProductTour } from "@/components/landing/ProductTour";

export const metadata: Metadata = {
  title: { absolute: `${SITE.name}: run your investment banking networking like a pipeline` },
  description: SITE.description,
  alternates: { canonical: "/welcome" },
};

/**
 * The landing page (owner, 2026-11-23: "a sign-up pitch like Salesforce and HubSpot, split into product categories,
 * room for a demo video"). HubSpot / Salesforce shape: a promise + two buttons (Get started free, Watch the demo),
 * the demo, the products as tiles (each opens its own page, app/welcome/[product]), how it works, Claude, what
 * happens to your data, and the sign-up button again. Products come from components/landing/features.ts (the same
 * four categories as the app's navigation). Server component, no store: renders for every visitor and crawler.
 * Shell renders /welcome and /welcome/* without the app chrome; any "Get started" click marks the visitor as started.
 */

const STEPS = [
  ["Sign in and answer 7 questions", "Your year, what you're recruiting for, your firms per cycle, where you can work. Saved as you go; a spreadsheet is optional."],
  ["Add the Chrome extension", "It finds bankers on LinkedIn from your own browser and schedules your emails with Gmail's own Schedule send."],
  ["Find, draft, schedule", "Coverage finds who's missing at each office, checks their emails, drafts in your words and schedules the sends."],
  ["Follow up and prep", "Follow-ups and thank-yous on time, a 9 PM text with tonight's list, and a brief before every call."],
];

/** Google sign-in, back to "/" (a new account then goes straight to the guided setup: Shell#useFirstRunSetup). */
const GET_STARTED = "/api/auth/google/start?returnTo=%2F";

const primary ="inline-flex h-12 items-center rounded-full bg-brass-strong px-8 text-[16px] font-medium text-white transition-colors hover:bg-brass-hover";
const secondary = "inline-flex h-12 items-center gap-2 rounded-full border border-line-2 bg-panel px-6 text-[16px] font-medium text-ink transition-colors hover:bg-hover";

export default function WelcomePage() {
  return (
    <div className="min-h-screen bg-panel text-ink">
      <LandingNav />

      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:py-20">
        {/* Hero: the promise, two buttons */}
        <section className="mx-auto max-w-3xl text-center" aria-labelledby="hero-title">
          <p className="text-[13px] font-medium text-brass-ink">For students recruiting for investment banking</p>
          <h1 id="hero-title" className="mx-auto mt-3 max-w-[22ch] text-[clamp(2.25rem,1.4rem+3.2vw,3.6rem)] leading-[1.08] font-semibold tracking-tight text-ink">
            Run your networking like a banker runs a pipeline.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-2">
            Find the right bankers, email them in your own words, never miss a follow-up, and walk into every coffee chat prepared. One place, built around
            the spreadsheet you already keep.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a href={GET_STARTED} className={primary}>
              Get started free
            </a>
            {/* A full page load, so the demo boots (even for someone signed in) and the tour starts. */}
            <FullLoadLink href="/?demo=1&tour=1" className={secondary}>
              <PlayCircle className="size-5 text-brass-ink" /> Try the live demo
            </FullLoadLink>
          </div>
          <p className="mt-4 text-[13px] text-muted">
            Free · Sign in with Google · The demo needs no sign-in ·{" "}
            <StartLink href="/" className="text-brass-ink underline-offset-4 hover:underline">
              Already set up? Open your dashboard
            </StartLink>
          </p>
        </section>

        {/* The demo (a video once there is one; until then, the product at a glance) */}
        <section id="demo" className="mt-14 scroll-mt-28" aria-label="See how it works">
          <ProductTour />
          {SITE.demoVideo && (
            <div className="mt-6">
              <DemoVideo />
            </div>
          )}
        </section>

        {/* Products */}
        <section id="products" className="mt-24 scroll-mt-28" aria-labelledby="products-title">
          <p className="text-[13px] font-medium text-brass-ink">Products</p>
          <h2 id="products-title" className="mt-2 text-[30px] leading-tight font-semibold tracking-tight text-ink sm:text-[36px]">
            Four tools, one recruiting season.
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {PRODUCTS.map((p) => {
              const tools = FEATURES.filter((f) => f.product === p.id);
              return (
                <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line">
                  <div className={cn("h-48 overflow-hidden px-5 pt-5", p.tint)}>
                    <div className="mx-auto max-w-sm origin-top scale-[0.92]">
                      <Mock id={p.mock} />
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-2">
                      <p.icon className="size-5 text-brass-ink" aria-hidden="true" />
                      <h3 className="text-[19px] font-semibold tracking-tight">{p.name}</h3>
                    </div>
                    <p className="mt-1 text-[15px] font-medium text-ink">{p.tagline}</p>
                    <ul className="mt-3 space-y-1.5 text-[13.5px] text-ink-2">
                      {tools.slice(0, 4).map((t) => (
                        <li key={t.slug} className="flex gap-2">
                          <Check className="mt-0.5 size-4 shrink-0 text-green" aria-hidden="true" />
                          <span>
                            <span className="font-medium text-ink">{t.label}:</span> {t.line}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <Link href={`/welcome/${p.id}`} className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[14px] font-medium text-brass-ink underline-offset-4 hover:underline">
                      Explore {p.name} <ArrowRight className="size-4" />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* How it works */}
        <section id="how" className="mt-24 scroll-mt-28" aria-labelledby="how-title">
          <p className="text-[13px] font-medium text-brass-ink">How it works</p>
          <h2 id="how-title" className="mt-2 text-[30px] font-semibold tracking-tight text-ink sm:text-[36px]">
            Set up in an evening. Runs all season.
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, b], i) => (
              <li key={t} className="rounded-2xl border border-line bg-subtle p-5">
                <span className="grid size-8 place-items-center rounded-full bg-brass-strong text-[14px] font-medium text-white">{i + 1}</span>
                <h3 className="mt-4 text-[16px] font-semibold text-ink">{t}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{b}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Claude */}
        <section id="claude" className="mt-24 grid scroll-mt-28 gap-6 rounded-2xl border border-line p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr]" aria-labelledby="claude-title">
          <div>
            <p className="inline-flex items-center gap-2 text-[13px] font-medium text-brass-ink">
              <Bot className="size-4" /> Coverage for Claude
            </p>
            <h2 id="claude-title" className="mt-2 text-[26px] font-semibold tracking-tight text-ink sm:text-[30px]">
              Ask Claude what&apos;s due tonight.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              Add the Coverage connector in Claude, or install the Recruitify plugin in Claude Code and Cowork. Claude can read your to-dos, replies and intros,
              update your tracker, log a chat and send a calendar invite, always asking before it changes anything.
            </p>
          </div>
          <div className="space-y-3 text-[13px]">
            <div className="rounded-xl bg-subtle p-4">
              <div className="mb-1 font-medium text-ink">Connector URL</div>
              <code className="block font-mono text-[12px] break-all text-ink-2">{SITE.url}/api/mcp</code>
            </div>
            <div className="rounded-xl bg-subtle p-4">
              <div className="mb-1 font-medium text-ink">Claude Code plugin</div>
              <code className="block font-mono text-[12px] break-all text-ink-2">/plugin marketplace add Nathangong-coder/banker-dashboard</code>
              <code className="mt-1 block font-mono text-[12px] break-all text-ink-2">/plugin install recruitify@recruitify</code>
            </div>
          </div>
        </section>

        {/* What happens to your data (accounts exist since 2026-10-25: keep this true) */}
        <section className="mt-16 grid gap-4 sm:grid-cols-3" aria-label="Your data">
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

        {/* Closing: the sign-up button again */}
        <section className="mt-24 rounded-2xl bg-brass-soft px-6 py-12 text-center sm:px-10" aria-labelledby="closing">
          <h2 id="closing" className="text-[26px] font-semibold tracking-tight text-balance text-ink sm:text-[32px]">
            Built by a student recruiting for banking. Ready for your tracker.
          </h2>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <a href={GET_STARTED} className={primary}>
              Get started free
            </a>
            <FullLoadLink href="/?demo=1&tour=1" className={secondary}>
              Try the live demo
            </FullLoadLink>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
