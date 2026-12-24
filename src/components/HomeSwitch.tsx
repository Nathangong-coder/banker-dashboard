"use client";

import { useEffect, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useLandingHome } from "@/lib/homeGate";
import { useSession } from "@/lib/session";
import { HomePage } from "./HomePage";

/** "/": the landing page (rendered on the server, passed in) or your dashboard. See lib/homeGate.ts. */
export function HomeSwitch({ landing }: { landing: ReactNode }) {
  const showLanding = useLandingHome();
  const known = useSession((s) => s.mode !== "loading");
  // Once we know who this is, the page itself decides; the before-paint guess has done its job.
  useEffect(() => {
    if (known) delete document.documentElement.dataset.home;
  }, [known]);
  if (!showLanding) return <HomePage />;
  return (
    <>
      <div data-landing>{landing}</div>
      <div data-landing-wait className="h-screen items-center justify-center text-muted">
        <Loader2 className="size-5 animate-spin" aria-label="Loading" />
      </div>
    </>
  );
}
