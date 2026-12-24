"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { STARTED_KEY } from "./homeScript";
import { useSession } from "./session";

/**
 * What "/" shows: the landing page to anyone new, the dashboard to everyone else (components/HomeSwitch.tsx).
 * "Everyone else" = this browser has opened the dashboard before (STARTED_KEY: set by the landing's buttons, the demo
 * link, and every time an account or older saved data loads), or is signed in.
 */
const EVENT = "coverage:started";

export function markStarted() {
  try {
    if (localStorage.getItem(STARTED_KEY)) return;
    localStorage.setItem(STARTED_KEY, "1");
  } catch {
    // Private window / storage blocked: "/" just shows the landing again next time.
  }
  window.dispatchEvent(new Event(EVENT));
}

const started = () => {
  try {
    return !!localStorage.getItem(STARTED_KEY);
  } catch {
    return false;
  }
};
const subscribe = (on: () => void) => {
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
};

/**
 * True while "/" is the landing page. The server and the first paint always answer yes, so the page's text is in the
 * HTML; someone coming back never sees it, because HOME_SCRIPT has already hidden it (globals.css [data-landing]).
 */
export function useLandingHome() {
  const path = usePathname();
  const mode = useSession((s) => s.mode);
  const been = useSyncExternalStore(subscribe, started, () => false);
  if (path !== "/") return false;
  return mode === "loading" || (mode === "demo" && !been);
}
