"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Home, MoreHorizontal } from "lucide-react";
import Link from "@/components/Link";
import { cn } from "@/lib/util";
import { NAV_LAYOUTS, setNavLayout, useNavLayout } from "@/lib/navLayout";
import { HOME, MORE, STAGES, TODAY, categoryOf, inMore, isActive, stepHref, type NavCategory, type NavPage } from "./navData";
import { countName } from "./NavBar";

/**
 * The navigation layouts other than View 1 · A (owner, 2026-12-22; lib/navLayout.ts):
 * - View 1 · C = `RailNav`: a compact dark rail (icons and step numbers, names on hover) and, next to it, the section's
 *   pages. Less text than A: no hints, no repeated step names.
 * - View 2 = `MainNav` down the left (what View 1 puts in the top bar) + `SubBar` above the page (the 6 steps as a
 *   path, then the section's pages as small tabs).
 */
type Badge = (href: string) => number;
const sum = (c: NavCategory, badge: Badge) => c.pages.reduce((n, p) => n + (p.shortcut ? 0 : badge(p.href)), 0);
/** A section's pages. A step's overview has no tab of its own: the step's name links there (owner, 2026-12-24). */
const pagesOf = (c: NavCategory) => c.pages;

/* ---------------- View 1 · C ---------------- */

export function RailNav({ path, badge }: { path: string; badge: Badge }) {
  const current = categoryOf(path);
  const more = inMore(path);
  // Peeking at More's pages from the rail without leaving the page you're on.
  const [peek, setPeek] = useState<{ path: string } | null>(null);
  const peeking = peek?.path === path;
  const panel: NavCategory[] = peeking || more ? MORE : current && current.pages.length > 1 ? [current] : [];
  const item = (on: boolean) => cn("relative grid size-10 place-items-center rounded-md transition-colors", on ? "bg-brass-strong text-white" : "text-white/70 hover:bg-white/10 hover:text-white");
  const dot = (n: number) => n > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-amber ring-2 ring-navy" aria-hidden="true" />;
  return (
    <div className="sticky top-[92px] hidden h-[calc(100vh-92px)] shrink-0 md:flex">
      <nav aria-label="Sections" className="flex w-14 flex-col items-center gap-1 bg-navy py-2">
        {[HOME, TODAY].map((c) => {
          const on = !peeking && current === c;
          return (
            <Link key={c.label} href={c.pages[0].href} title={c.label} aria-label={c.label} aria-current={on ? "page" : undefined} className={item(on)}>
              {c === HOME ? <Home className="size-[18px]" /> : <c.icon className="size-[18px]" />}
            </Link>
          );
        })}
        <span className="my-1 h-px w-6 bg-white/15" aria-hidden="true" />
        {STAGES.map((st) => {
          const on = !peeking && current === st;
          const n = sum(st, badge);
          return (
            <Link
              key={st.id}
              href={`/steps/${st.id}`}
              title={`Step ${st.stage} · ${st.label}${n ? ` · ${n} to do` : ""}`}
              aria-label={countName(`Step ${st.stage}: ${st.label}`, `/steps/${st.id}`, n)}
              aria-current={on ? "page" : undefined}
              className={cn(item(on), "num text-[14px] font-semibold")}
            >
              {st.stage}
              {dot(n)}
            </Link>
          );
        })}
        <span className="my-1 h-px w-6 bg-white/15" aria-hidden="true" />
        <button type="button" title="More" aria-label="More" aria-expanded={peeking || more} onClick={() => setPeek(peeking ? null : { path })} className={item(peeking || more)}>
          <MoreHorizontal className="size-[18px]" />
        </button>
      </nav>
      {panel.length > 0 && (
        <nav aria-label={panel.length > 1 ? "More" : panel[0].label} className="w-[196px] overflow-y-auto border-r border-top-line bg-side px-2 py-3 text-side-ink">
          {panel.map((c) => (
            <div key={c.label} className="mb-3 last:mb-0">
              {c.stage ? (
                <Link
                  href={stepHref(c)}
                  title={`${c.job} (overview)`}
                  aria-current={isActive(stepHref(c), path) ? "page" : undefined}
                  className={cn("mb-1 flex items-center gap-2 rounded px-2.5 py-1.5 text-[12.5px] font-semibold", isActive(stepHref(c), path) ? "bg-side-active text-side-ink" : "text-side-muted hover:bg-side-hover hover:text-side-ink")}
                >
                  <span className="num grid size-5 place-items-center rounded-full bg-brass-strong text-[11px] text-white" aria-hidden="true">
                    {c.stage}
                  </span>
                  {c.label}
                </Link>
              ) : (
                <div className="px-2.5 pb-1.5 text-[12px] font-semibold text-side-muted">{c.label}</div>
              )}
              {pagesOf(c).map((p) => (
                <PanelLink key={p.href} p={p} path={path} badge={badge} />
              ))}
            </div>
          ))}
        </nav>
      )}
    </div>
  );
}

function PanelLink({ p, path, badge }: { p: NavPage; path: string; badge: Badge }) {
  const on = !p.shortcut && isActive(p.href, path);
  const n = badge(p.href);
  return (
    <Link
      href={p.href}
      title={p.hint}
      aria-current={on ? "page" : undefined}
      aria-label={countName(p.label, p.href, n)}
      className={cn("relative flex items-center gap-2.5 rounded px-2.5 py-1.5 text-[13px]", on ? "bg-side-active font-semibold" : "hover:bg-side-hover")}
    >
      {on && <span className="absolute top-1.5 bottom-1.5 -left-2 w-[3px] rounded-r bg-side-mark" />}
      <p.icon className="size-4 shrink-0 opacity-75" />
      <span className="flex-1 truncate">{p.label}</span>
      {n > 0 && <span className="num text-[11.5px] font-semibold text-brass-ink">{n}</span>}
    </Link>
  );
}

/* ---------------- View 2 ---------------- */

/** View 2's left side: what View 1 puts in the top bar, as one list. */
export function MainNav({ path, badge }: { path: string; badge: Badge }) {
  const current = categoryOf(path);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const row = (on: boolean) => cn("relative flex items-center gap-2.5 rounded px-2.5 py-1.5 text-[13px]", on ? "bg-side-active font-semibold" : "hover:bg-side-hover");
  return (
    <aside className="sticky top-12 hidden h-[calc(100vh-48px)] w-[216px] shrink-0 overflow-y-auto border-r border-top-line bg-side px-2 py-3 text-side-ink md:block">
      <nav aria-label="Main" className="grid gap-0.5">
        {[HOME, TODAY].map((c) => (
          <Link key={c.label} href={c.pages[0].href} aria-current={current === c ? "page" : undefined} className={row(current === c)}>
            <c.icon className="size-4 opacity-75" />
            {c.label}
          </Link>
        ))}
        <div className="px-2.5 pt-3 pb-1 text-[12px] text-side-muted">Process</div>
        {STAGES.map((st) => {
          const on = current === st;
          const n = sum(st, badge);
          return (
            <Link key={st.id} href={`/steps/${st.id}`} aria-current={on ? "page" : undefined} aria-label={countName(`Step ${st.stage}: ${st.label}`, `/steps/${st.id}`, n)} className={row(on)}>
              <span className={cn("num grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold", on ? "bg-brass-strong text-white" : "bg-top-line text-side-ink")} aria-hidden="true">
                {st.stage}
              </span>
              <span className="flex-1 truncate">{st.label}</span>
              {n > 0 && <span className="num text-[11.5px] font-semibold text-brass-ink">{n}</span>}
            </Link>
          );
        })}
        <div className="px-2.5 pt-3 pb-1 text-[12px] text-side-muted">More</div>
        {MORE.map((c) => {
          const here = current === c;
          const shown = open[c.label] ?? here;
          return (
            <div key={c.label}>
              <button type="button" aria-expanded={shown} onClick={() => setOpen((o) => ({ ...o, [c.label]: !shown }))} className={cn(row(false), "w-full text-left", here && "font-semibold")}>
                <c.icon className="size-4 opacity-75" />
                <span className="flex-1">{c.label}</span>
                {shown ? <ChevronDown className="size-3.5 text-side-muted" /> : <ChevronRight className="size-3.5 text-side-muted" />}
              </button>
              {shown && (
                <div className="ml-4 grid gap-0.5 border-l border-top-line pl-1">
                  {c.pages.map((p) => (
                    <Link key={p.href} href={p.href} aria-current={!p.shortcut && isActive(p.href, path) ? "page" : undefined} className={cn(row(!p.shortcut && isActive(p.href, path)), "py-1")}>
                      {p.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}

/**
 * View 2's top of the page: inside a step, the 6 steps as a path; then the section's pages as tabs. One tab is always
 * marked (owner, 2027-01-01: "really hard for me to know which step i'm on because it isn't underlined in green,
 * bolded"): a step's own page had no tab here, so nothing was. That's why this strip, unlike the side lists (where the
 * step's name is marked right above its pages), starts with "Overview".
 */
export function SubBar({ path, badge }: { path: string; badge: Badge }) {
  const c = categoryOf(path);
  if (!c) return null;
  const overview: NavPage[] = c.stage ? [{ href: stepHref(c), label: "Overview", icon: c.icon, hint: c.job }] : [];
  const pages = [...overview, ...pagesOf(c)];
  if (pages.length < 2) return null;
  return (
    <div className="hidden border-b border-line bg-panel px-3 md:block">
      {c.stage ? (
        <ol aria-label="Steps" className="flex gap-1 pt-2.5">
          {STAGES.map((st) => {
            const on = st === c;
            return (
              <li key={st.id} className="min-w-0 flex-1">
                <Link
                  href={`/steps/${st.id}`}
                  aria-current={on ? "step" : undefined}
                  className={cn(
                    "flex h-8 items-center justify-center gap-1.5 truncate rounded px-2 text-[12.5px]",
                    on ? "bg-brass-strong font-semibold text-white" : "border border-line text-ink-2 hover:bg-hover",
                  )}
                >
                  <span className="num font-semibold">{st.stage}</span>
                  <span className="hidden truncate lg:inline">{st.label}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : null}
      <nav aria-label={c.label} className={cn("flex flex-wrap gap-x-1", c.stage && "pt-1")}>
        {pages.map((p) => {
          const on = !p.shortcut && isActive(p.href, path);
          const n = badge(p.href);
          return (
            <Link
              key={p.href}
              href={p.href}
              title={p.hint}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-10 shrink-0 items-center gap-1.5 rounded-t border-b-[3px] px-3 text-[14px]",
                on ? "border-brass-strong bg-brass-soft font-bold text-brass-ink" : "border-transparent font-medium text-ink-2 hover:border-line-2 hover:bg-hover hover:text-ink",
              )}
            >
              {p.label}
              {n > 0 && <span className="num text-[12px] font-semibold text-brass-ink">{n}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/* ---------------- The switch ---------------- */

/** Pick a layout: in the profile menu and Settings → Appearance. */
export function LayoutPicker({ compact }: { compact?: boolean }) {
  const layout = useNavLayout();
  return (
    <div role="radiogroup" aria-label="Navigation layout" className={cn("grid gap-1", !compact && "sm:grid-cols-3")}>
      {NAV_LAYOUTS.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={layout === l.id}
          onClick={() => setNavLayout(l.id)}
          className={cn(
            "flex items-start gap-2 rounded border px-2.5 py-1.5 text-left text-[12.5px]",
            layout === l.id ? "border-brass-strong bg-brass-soft text-ink" : "border-line text-ink-2 hover:bg-hover",
          )}
        >
          <span className={cn("mt-1 size-2 shrink-0 rounded-full", layout === l.id ? "bg-brass-strong" : "border border-line-2")} aria-hidden="true" />
          <span>
            <span className="font-semibold">{l.label}</span>
            {!compact && <span className="block text-[12px] text-muted">{l.hint}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
