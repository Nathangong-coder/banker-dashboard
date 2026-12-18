import type { Metadata } from "next";
import Link from "@/components/Link";
import { LandingNav } from "@/components/landing/LandingNav";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "You're on the waitlist",
  description: `${SITE.name} is full for now. You're on the list and we'll let you in as spots open.`,
  robots: { index: false },
};

/**
 * Where a new Google sign-in lands when the sign-up cap is reached (owner, 2026-12-17; lib/server/admin.ts#admit).
 * Public and bare (Shell). Nothing here is secret: the place in line comes from the callback's redirect.
 */
export default async function WaitlistPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).pos;
  const pos = Number(Array.isArray(raw) ? raw[0] : raw);
  return (
    <div className="min-h-screen bg-paper text-ink">
      <LandingNav />
      <main className="mx-auto max-w-xl px-4 pt-16 pb-24">
        <div className="rounded-lg border border-line bg-panel p-6 shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
          <h1 className="text-[20px] font-bold">You&apos;re on the waitlist</h1>
          <p className="mt-2 text-[14px] text-ink-2">
            {SITE.name} is open to a small group while we make it solid, and every spot is taken right now. We saved your Google email, so you don&apos;t need
            to do anything else.
          </p>
          {Number.isFinite(pos) && pos > 0 && (
            <p className="mt-4 text-[14px]">
              Your place in line: <b className="num">#{Math.floor(pos)}</b>
            </p>
          )}
          <ul className="mt-4 list-disc space-y-1 pl-5 text-[13px] text-ink-2">
            <li>When a spot opens for you, sign in with the same Google account and you&apos;ll go straight in.</li>
            <li>Until then you can try everything on made-up data, nothing is saved.</li>
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/?demo=1" className="inline-flex h-9 items-center rounded bg-brass-strong px-4 text-[13px] font-semibold text-white hover:bg-brass-hover">
              Try the demo
            </Link>
            <a href={`mailto:${SITE.contact}?subject=${encodeURIComponent(`${SITE.name} waitlist`)}`} className="inline-flex h-9 items-center rounded border border-line-2 bg-panel px-4 text-[13px] font-semibold text-brass-ink hover:bg-hover">
              Email us
            </a>
          </div>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}
