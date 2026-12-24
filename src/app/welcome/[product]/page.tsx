import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/util";
import { FEATURES, PRODUCTS, productOf } from "@/components/landing/features";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNav } from "@/components/landing/LandingNav";
import { Mock } from "@/components/landing/mocks";
import { FullLoadLink, StartLink } from "@/components/landing/StartLink";
import { DemoSlot } from "@/components/landing/DemoSlot";
import { DEMOS, type DemoId } from "@/components/landing/demos";
import { display, displayFont } from "@/components/landing/fonts";

/** Each product's page of the live demo. */
const DEMO_OF: Record<string, string> = Object.fromEntries((["outreach", "followups", "coverage", "prep"] as const).map((id) => [id, DEMOS[id].demo]));

/**
 * One product's page (HubSpot's "Sales Hub" shape): its promise and two buttons, then each tool in it as a zig-zag
 * row with its mock, then the other products and the sign-up button. Built at build time for every product in
 * components/landing/features.ts; anything else is a 404.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ product: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ product: string }> }): Promise<Metadata> {
  const p = productOf((await params).product);
  if (!p) return {};
  return { title: `${p.name}: ${p.tagline}`, description: p.pitch, alternates: { canonical: `/welcome/${p.id}` } };
}

const primary = "inline-flex h-12 items-center rounded-full bg-brass-strong px-8 text-[16px] font-medium text-white transition-colors hover:bg-brass-hover";
const secondary = "inline-flex h-12 items-center rounded-full border border-line-2 bg-panel px-6 text-[16px] font-medium text-ink transition-colors hover:bg-hover";

export default async function ProductPage({ params }: { params: Promise<{ product: string }> }) {
  const p = productOf((await params).product);
  if (!p) notFound();
  const tools = FEATURES.filter((f) => f.product === p.id);
  const others = PRODUCTS.filter((x) => x.id !== p.id);
  return (
    <div className={cn("min-h-screen bg-panel text-ink", display.variable)}>
      <LandingNav />
      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:py-16">
        <Link href="/welcome#products" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" /> All products
        </Link>

        <section className="mt-6 grid items-center gap-10 lg:grid-cols-2" aria-labelledby="product-title">
          <div>
            <p className="inline-flex items-center gap-2 text-[13px] font-medium text-brass-ink">
              <p.icon className="size-4" /> {SITE.name} {p.name}
            </p>
            <h1 id="product-title" className={cn("mt-3 text-[clamp(2.1rem,1.3rem+2.8vw,3.4rem)] leading-[1.08] font-medium tracking-tight text-balance", displayFont)}>
              {p.tagline}
            </h1>
            <p className="mt-4 text-[16.5px] leading-relaxed text-ink-2">{p.pitch}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <FullLoadLink href={DEMO_OF[p.id]} className={primary}>
                Try {p.name} in the demo
              </FullLoadLink>
              <a rel="nofollow" href="/api/auth/google/start?returnTo=%2F" className={secondary}>
                Get started free
              </a>
            </div>
          </div>
          <div className={cn("rounded-2xl p-4 sm:p-8", p.tint)}>
            <div className="mx-auto max-w-md">
              <Mock id={p.mock} />
            </div>
          </div>
        </section>

        {/* The demo video (a placeholder until it's recorded: components/landing/demos.ts). */}
        <section className="mx-auto mt-16 max-w-4xl" aria-label={`${p.name} demo`}>
          <DemoSlot id={p.id as DemoId} />
        </section>

        {tools.map((t, i) => (
          <section key={t.slug} className="mt-20 grid items-center gap-10 lg:grid-cols-2 lg:gap-16" aria-labelledby={`${t.slug}-title`}>
            <div className={cn(i % 2 === 1 && "lg:order-2")}>
              <t.icon className="size-6 text-brass-ink" aria-hidden="true" />
              <h2 id={`${t.slug}-title`} className="mt-3 text-[26px] leading-tight font-semibold tracking-tight sm:text-[30px]">
                {t.label}
              </h2>
              <p className="mt-3 text-[15.5px] leading-relaxed text-ink-2">{t.line}</p>
              <StartLink href={t.href} className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-brass-ink underline-offset-4 hover:underline">
                Open {t.label} <ArrowRight className="size-4" />
              </StartLink>
            </div>
            <div className={cn("rounded-2xl p-4 sm:p-8", t.slab, i % 2 === 1 && "lg:order-1")}>
              <div className="mx-auto max-w-md">
                <Mock id={t.mock} />
              </div>
            </div>
          </section>
        ))}

        <section className="mt-24" aria-labelledby="others-title">
          <h2 id="others-title" className="text-[22px] font-semibold tracking-tight">
            Works with the rest of {SITE.name}
          </h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-3">
            {others.map((o) => (
              <li key={o.id}>
                <Link href={`/welcome/${o.id}`} className="flex h-full flex-col rounded-2xl border border-line p-5 hover:bg-subtle">
                  <o.icon className="size-5 text-brass-ink" aria-hidden="true" />
                  <span className="mt-3 text-[16px] font-semibold">{o.name}</span>
                  <span className="mt-1 text-[13.5px] text-ink-2">{o.tagline}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-20 rounded-2xl bg-brass-soft px-6 py-12 text-center sm:px-10" aria-labelledby="closing">
          <h2 id="closing" className="text-[26px] font-semibold tracking-tight text-balance sm:text-[32px]">
            Free for students. Set up in five minutes.
          </h2>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a rel="nofollow" href="/api/auth/google/start?returnTo=%2F" className={primary}>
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
