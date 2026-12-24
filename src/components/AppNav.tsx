"use client";

import Link from "@/components/Link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Compass, LogOut, Menu as MenuIcon, Moon, Settings2, ShieldCheck, Sparkles, Sun, UserRound, X } from "lucide-react";
import { cn } from "@/lib/util";
import { EMAIL_PAGES, NAV, PROFILE_PAGES, STAGES, categoryOf, isActive, stepHref, type NavPage } from "./navData";
import { countName } from "./NavBar";

export { ALL_PAGES, EMAIL_PAGES, IceCube, MORE, NAV, STAGES, PROFILE_PAGES, TRACKING_PAGES, categoryOf, isActive, type NavCategory, type NavPage } from "./navData";
import { useSession } from "@/lib/session";
import { isDark, toggleDark } from "./ThemePicker";
import { SignInButton, signOut } from "./Account";
import { startTour } from "./Tour";
import { LayoutPicker } from "./NavViews";
import { useEmailFlow } from "@/lib/emailFlow";

const Count = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="num rounded bg-brass-strong px-1.5 text-[11px] leading-[18px] font-semibold text-white" aria-hidden="true">
      {n}
    </span>
  ) : null;

/** The current category's pages, down the left (only when it has more than one). */
export function SideNav({ path, badge }: { path: string; badge: (href: string) => number }) {
  const c = categoryOf(path);
  if (!c || (!c.stage && c.pages.length < 2)) return null;
  return (
    <aside className="sticky top-[92px] hidden h-[calc(100vh-92px)] w-[208px] shrink-0 overflow-y-auto border-r border-top-line bg-side px-2 py-3 text-side-ink md:block">
      {c.stage ? <StepRail current={c.stage} path={path} /> : <div className="px-2.5 pb-2 text-[12px] text-side-muted">{c.label}</div>}
      <nav aria-label={c.label} className="grid gap-0.5">
        {c.pages.map((p) => {
          const on = !p.shortcut && isActive(p.href, path);
          return (
            <Link
              key={p.href}
              href={p.href}
              aria-current={on ? "page" : undefined}
              aria-label={countName(p.label, p.href, badge(p.href))}
              className={cn("relative flex items-center gap-2.5 rounded px-2.5 py-2 text-[13px]", on ? "bg-side-active font-semibold" : "hover:bg-side-hover")}
            >
              {on && <span className="absolute top-1.5 bottom-1.5 -left-2 w-[3px] rounded-r bg-side-mark" />}
              <p.icon className="size-4 shrink-0 opacity-80" />
              <span className="flex-1">{p.label}</span>
              <Count n={badge(p.href)} />
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

/**
 * Inside a step (owner, 2026-12-22: "a vertical navbar will pop up so you can navigate directly through the section"):
 * the 6 steps down the side, each opening its dashboard, the one you're in marked, with that step's tools below.
 */
function StepRail({ current, path }: { current: number; path: string }) {
  return (
    <nav aria-label="Steps" className="mb-3 border-b border-top-line pb-3">
      <div className="px-2.5 pb-1.5 text-[12px] text-side-muted">Process</div>
      <ol className="relative grid gap-0.5">
        {STAGES.map((st) => {
          const on = st.stage === current;
          // The step's name IS its overview link (owner, 2026-12-24: no separate "Overview" entry).
          const here = isActive(stepHref(st), path);
          return (
            <li key={st.label}>
              <Link
                href={stepHref(st)}
                title={`${st.job} (overview)`}
                aria-current={here ? "page" : on ? "step" : undefined}
                className={cn("relative flex items-center gap-2.5 rounded px-2.5 py-1.5 text-[13px]", on ? "bg-side-active font-semibold" : "text-side-ink hover:bg-side-hover")}
              >
                <span className={cn("num grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold", on ? "bg-brass-strong text-white" : "bg-top-line text-side-ink")} aria-hidden="true">
                  {st.stage}
                </span>
                {here && <span className="absolute top-1.5 bottom-1.5 -left-2 w-[3px] rounded-r bg-side-mark" />}
                <span className="truncate">{st.label}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

const subscribeTheme = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
export const useDarkMode = () => useSyncExternalStore(subscribeTheme, isDark, () => false);

/** Sun / moon: all-light ↔ all-dark. */
export function ThemeToggle() {
  const dark = useDarkMode();
  return (
    <button
      type="button"
      onClick={toggleDark}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className="grid size-9 place-items-center rounded text-top-muted hover:bg-hover hover:text-top-ink"
    >
      {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", esc);
    };
  }, [open, close]);
  return ref;
}

/** The profile menu: you, Settings / Corrections / Applications, light or dark, sign in / out. */
export function ProfileMenu({ path }: { path: string }) {
  const user = useSession((s) => s.user);
  const mode = useSession((s) => s.mode);
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const dark = useDarkMode();
  const signedOut = mode === "demo" || mode === "legacy" || mode === "blocked" || !user;
  const onProfilePage = [...PROFILE_PAGES, ...EMAIL_PAGES].some((p) => isActive(p.href, path));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-tour="profile"
        aria-label="Profile and settings"
        aria-expanded={open}
        title={user?.email ?? "Profile and settings"}
        className={cn("grid size-9 place-items-center overflow-hidden rounded-full hover:bg-hover", onProfilePage && "ring-2 ring-brass-strong")}
      >
        {user?.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full" />
        ) : (
          <UserRound className="size-[18px] text-top-muted" />
        )}
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-50 mt-1 w-64 rounded-lg border border-line bg-panel py-1 text-ink shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]">
          <div className="border-b border-line px-3 py-2 text-[13px]">
            {user && !signedOut ? (
              <>
                <div className="font-semibold">{user.name ?? user.email}</div>
                <div className="truncate text-[12px] text-muted">{user.email}</div>
              </>
            ) : (
              <SignInButton label="Sign in with Google" className="h-8 w-full text-[13px]" />
            )}
          </div>
          {PROFILE_PAGES.map((p) => (
            <Link key={p.href} role="menuitem" href={p.href} onClick={() => setOpen(false)} className={cn("flex items-center gap-2.5 px-3 py-2 text-[13px] hover:bg-hover", isActive(p.href, path) && "font-semibold")}>
              <p.icon className="size-4 text-muted" />
              {p.label}
            </Link>
          ))}
          <Link role="menuitem" href="/start" onClick={() => setOpen(false)} className={cn("flex items-center gap-2.5 px-3 py-2 text-[13px] hover:bg-hover", isActive("/start", path) && "font-semibold")}>
            <Sparkles className="size-4 text-muted" />
            Recruiting setup
          </Link>
          <button type="button" role="menuitem" onClick={() => (setOpen(false), startTour())} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-hover">
            <Compass className="size-4 text-muted" />
            Take the tour
          </button>
          {user?.role && !signedOut && (
            <Link role="menuitem" href="/admin" onClick={() => setOpen(false)} className={cn("flex items-center gap-2.5 px-3 py-2 text-[13px] hover:bg-hover", isActive("/admin", path) && "font-semibold")}>
              <ShieldCheck className="size-4 text-muted" />
              Admin
            </Link>
          )}
          <div className="border-t border-line px-3 pt-2 pb-0.5 text-[12px] text-muted">Email settings</div>
          {EMAIL_PAGES.map((p) => (
            <Link key={p.href} role="menuitem" href={p.href} onClick={() => setOpen(false)} className={cn("flex items-center gap-2.5 py-1.5 pr-3 pl-5 text-[13px] hover:bg-hover", isActive(p.href, path) && "font-semibold")}>
              <p.icon className="size-4 text-muted" />
              {p.label}
            </Link>
          ))}
          <div className="border-t border-line px-3 pt-2 pb-2">
            <div className="pb-1.5 text-[12px] text-muted">Layout</div>
            <LayoutPicker compact />
          </div>
          <button type="button" role="menuitem" onClick={toggleDark} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-hover">
            {dark ? <Sun className="size-4 text-muted" /> : <Moon className="size-4 text-muted" />}
            {dark ? "Light mode" : "Dark mode"}
          </button>
          {user && !signedOut && (
            <button type="button" role="menuitem" onClick={() => void signOut()} className="flex w-full items-center gap-2.5 border-t border-line px-3 py-2 text-left text-[13px] hover:bg-hover">
              <LogOut className="size-4 text-muted" /> Sign out
            </button>
          )}
          <div className="flex gap-3 border-t border-line px-3 pt-2 pb-1 text-[12px] text-muted">
            <Link href="/privacy" onClick={() => setOpen(false)} className="hover:text-ink">
              Privacy
            </Link>
            <Link href="/terms" onClick={() => setOpen(false)} className="hover:text-ink">
              Terms
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Phones: a menu button in the header (DESIGN.md §8). Owner, 2026-12-24: the phone website is the app, simplified:
 * Home, Pipeline, the 6 steps (a step's name opens its overview; under it only the pages it needs on a phone,
 * `NavPage.phone`), then ONE link to Settings & more (everything else, best edited on a computer), and light / dark.
 */
export function MobileMenu({ path, badge, footer }: { path: string; badge: (href: string) => number; footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const dark = useDarkMode();
  const user = useSession((s) => s.user);
  const mode = useSession((s) => s.mode);
  const signedIn = !!user && mode === "account";
  // The Together email view (lib/emailFlow.ts) folds the info-session email into "Write a thank-you".
  const together = useEmailFlow() === "together";
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  // Close when a link changes the page.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }
  const close = () => setOpen(false);
  const row = (on: boolean) => cn("flex min-h-11 items-center gap-3 px-4 text-[15px]", on ? "bg-brass-soft font-semibold text-brass-ink" : "text-ink hover:bg-hover");
  const pageLink = (p: NavPage, indent = false) => {
    const on = !p.shortcut && isActive(p.href, path);
    return (
      <Link key={p.href} href={p.href} onClick={close} aria-current={on ? "page" : undefined} aria-label={countName(p.label, p.href, badge(p.href))} className={cn(row(on), indent && "pl-12 text-[14px]")}>
        {!indent && <p.icon className="size-[18px] text-muted" />}
        <span className="flex-1">{p.label}</span>
        <Count n={badge(p.href)} />
      </Link>
    );
  };
  return (
    <>
      <button type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)} className="grid size-11 shrink-0 place-items-center text-top-ink md:hidden">
        <MenuIcon className="size-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={close} />
          <div className="absolute inset-y-0 left-0 flex w-[min(320px,86vw)] flex-col overflow-y-auto bg-panel text-ink shadow-xl">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
              <span className="text-[15px] font-semibold">Coverage</span>
              <button type="button" aria-label="Close menu" onClick={close} className="grid size-11 place-items-center text-muted">
                <X className="size-5" />
              </button>
            </div>
            <nav aria-label="Main" className="border-b border-line py-1">
              {NAV.filter((c) => !c.stage).map((c) => pageLink(c.pages[0]))}
            </nav>
            <nav aria-label="Process" className="border-b border-line py-1">
              <div className="px-4 pt-2 pb-1 text-[12px] text-muted">Process</div>
              {STAGES.map((st) => {
                const onStep = isActive(stepHref(st), path);
                return (
                  <div key={st.label}>
                    <Link href={stepHref(st)} onClick={close} aria-current={onStep ? "page" : undefined} className={row(onStep)}>
                      <span className="num grid size-[22px] shrink-0 place-items-center rounded-full bg-navy text-[12px] font-semibold text-white" aria-hidden="true">
                        {st.stage}
                      </span>
                      <span className="flex-1 font-medium">{st.label}</span>
                    </Link>
                    {st.pages.filter((p) => p.phone && !(together && p.href === "/session-email")).map((p) => pageLink(p, true))}
                  </div>
                );
              })}
            </nav>
            <div className="py-1">
              <Link href="/settings" onClick={close} aria-current={isActive("/settings", path) ? "page" : undefined} className={row(isActive("/settings", path))}>
                <Settings2 className="size-[18px] text-muted" />
                <span className="flex-1">Settings &amp; more</span>
              </Link>
              <button type="button" onClick={toggleDark} className={cn(row(false), "w-full text-left")}>
                {dark ? <Sun className="size-[18px] text-muted" /> : <Moon className="size-[18px] text-muted" />}
                <span className="flex-1">{dark ? "Light mode" : "Dark mode"}</span>
              </button>
              {signedIn ? (
                <button type="button" onClick={() => void signOut()} className={cn(row(false), "w-full text-left")}>
                  <LogOut className="size-[18px] text-muted" />
                  <span className="flex-1">Sign out</span>
                </button>
              ) : (
                <div className="px-4 py-2">
                  <SignInButton label="Sign in with Google" className="h-11 w-full text-[14px]" />
                </div>
              )}
            </div>
            <div className="mt-auto p-3">{footer}</div>
          </div>
        </div>
      )}
    </>
  );
}
