"use client";

import { create } from "zustand";
import { ArrowUpRight, Loader2, MoreHorizontal, X } from "lucide-react";
import Link from "./Link";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ALL_PAGES, isActive } from "./navData";
import { cn } from "@/lib/util";
import { STATUS_LABEL, type Status } from "@/lib/types";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "brass";

export function Button({
  variant = "secondary",
  size = "md",
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-strong whitespace-nowrap",
        size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]",
        // primary = the filled accent (one per view); brass = the accent outline next to it; secondary = neutral.
        variant === "primary" && "bg-brass-strong text-white hover:bg-brass-hover",
        variant === "brass" && "border border-brass-strong bg-panel text-brass-ink hover:bg-brass-soft",
        variant === "secondary" && "border border-line-2 bg-panel text-brass-ink hover:bg-hover",
        variant === "ghost" && "text-ink-2 hover:bg-hover",
        variant === "danger" && "border border-red/30 bg-panel text-red hover:bg-red-soft",
        className,
      )}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]", className)}>
      {children}
    </div>
  );
}

export function CardHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
      <div className="min-w-0 flex-1 basis-[220px]">
        <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
        {sub && <p className="mt-0.5 text-[12px] text-muted">{sub}</p>}
      </div>
      {/* On phones the actions wrap under the title instead of pushing the card wider than the screen. */}
      {right && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 md:shrink-0 [&>*]:max-w-full [&>*]:min-w-0">{right}</div>}
    </div>
  );
}

/**
 * The page header (docs/DESIGN.md L-1): one white bar with the page's icon tile, its category as the eyebrow (both from
 * the navigation, components/navData.tsx), the title, one muted line and the actions on the right.
 */
export function PageHeader({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  const path = usePathname() ?? "";
  const page = [...ALL_PAGES].sort((x, y) => y.href.length - x.href.length).find((p) => isActive(p.href, path));
  const Icon = page?.icon;
  return (
    // One row (owner, 2026-11-29): icon, title, actions. No category eyebrow, no sentence under the title (`sub` is
    // kept as the title's tooltip so nothing is lost).
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-panel px-4 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brass-soft text-brass-ink" aria-hidden="true">
            <Icon className="size-[18px]" />
          </span>
        )}
        <h1 className="truncate text-[18px] leading-tight font-bold text-ink" title={typeof sub === "string" ? sub : undefined}>
          {title}
        </h1>
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={cn(
        "h-8 w-full rounded border border-line-2 bg-panel px-2.5 text-[13px] text-ink placeholder:text-muted/70 focus:border-brass-strong focus:outline-none focus:ring-2 focus:ring-brass-strong/30",
        className,
      )}
    />
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...rest}
      className={cn(
        "w-full rounded border border-line-2 bg-panel px-2.5 py-2 text-[13px] leading-relaxed text-ink placeholder:text-muted/70 focus:border-brass-strong focus:outline-none focus:ring-2 focus:ring-brass-strong/30",
        className,
      )}
    />
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...rest}
      className={cn(
        "h-8 max-w-full min-w-0 rounded border border-line-2 bg-panel px-2 text-[13px] text-ink focus:border-brass-strong focus:outline-none",
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-muted">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="mt-1 block text-[11.5px] text-red">
          {error}
        </span>
      ) : (
        hint && <span className="mt-1 block text-[11.5px] text-muted">{hint}</span>
      )}
    </label>
  );
}

type Tone = "neutral" | "green" | "red" | "blue" | "amber" | "brass" | "navy";
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-px text-[12px] font-medium whitespace-nowrap",
        tone === "neutral" && "bg-hover text-ink-2",
        tone === "green" && "bg-green-soft text-green",
        tone === "red" && "bg-red-soft text-red",
        tone === "blue" && "bg-blue-soft text-blue",
        tone === "amber" && "bg-amber-soft text-amber",
        tone === "brass" && "bg-brass-soft text-brass-ink",
        tone === "navy" && "bg-navy text-white",
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUS_TONE: Record<Status, Tone> = {
  new: "neutral",
  drafted: "brass",
  sent: "blue",
  followed_up: "amber",
  replied: "green",
  call_scheduled: "green",
  done: "navy",
  ignored: "neutral",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge tone={STATUS_TONE[status]} className={status === "ignored" ? "line-through opacity-70" : ""}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "red" | "green" }) {
  return (
    <div className="px-5 py-4">
      <div className="text-[12.5px] text-muted">{label}</div>
      <div className={cn("num mt-1.5 text-[28px] leading-none font-medium tracking-tight", tone === "red" && "text-red", tone === "green" && "text-green")}>
        {value}
      </div>
      {sub && <div className="mt-1.5 text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <div className="text-[14px] font-medium text-ink">{title}</div>
      {children && <div className="mt-1.5 max-w-md text-[13px] text-muted">{children}</div>}
    </div>
  );
}

export function Progress({ value, max, label }: { value: number; max: number; label?: string }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full bg-brass transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <span className="num text-[12px] text-muted">
        {label ?? `${value}/${max}`}
      </span>
    </div>
  );
}

/** `titleHref` makes the title a link (a record's name opens its own page, like Salesforce's preview panels). */
export function Modal({ open, onClose, title, titleHref, children, wide }: { open: boolean; onClose: () => void; title: string; titleHref?: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 pt-[8vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn("w-full rounded-lg border border-line bg-panel shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]", wide ? "max-w-4xl" : "max-w-lg")}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[16px] font-semibold">
            {titleHref ? (
              <Link href={titleHref} onClick={onClose} className="inline-flex items-center gap-1 text-brass-ink hover:underline" title={`Open ${title}'s page`}>
                {title}
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              title
            )}
          </h2>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-hover" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="size-3.5 cursor-pointer accent-brass-strong"
    />
  );
}

/** Underline tabs between a few views ("All | Upcoming | Past"), docs/DESIGN.md B-2 (was a pill bar). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, ReactNode])[];
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("inline-flex max-w-full overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]", className)}>
      {options.map(([v, label]) => (
        <button
          key={v}
          role="tab"
          type="button"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "-mb-px h-8 border-b-[3px] px-3 text-[13px] whitespace-nowrap transition-colors",
            value === v ? "border-brass-strong font-semibold text-ink" : "border-transparent text-ink-2 hover:border-line-2 hover:text-ink",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export type MenuItem =
  | { label: ReactNode; hint?: ReactNode; icon?: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }
  | "divider";

/** The "⋯" overflow menu: secondary actions live here so a page shows one or two buttons. */
export function Menu({
  items,
  label = "More actions",
  trigger,
  align = "right",
  up,
}: {
  items: (MenuItem | false | null | undefined)[];
  label?: string;
  /** A custom trigger (its own onClick is replaced by the toggle). */
  trigger?: (toggle: () => void, open: boolean) => ReactNode;
  align?: "left" | "right";
  up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Where the menu goes (fixed, in a portal): a menu inside a scrolling board or table used to be cut off by it.
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left?: number; right?: number; maxH: number } | null>(null);
  // The wrapper as state (not a ref): the toggle measures it, and the React compiler forbids reading refs there.
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !anchor?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // Scrolling the page (not the menu itself) or resizing closes it, like a native menu.
    const away = (e: Event) => !panel.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", away);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", away);
    };
  }, [open, anchor]);
  const real = items.filter((it): it is MenuItem => !!it);
  // No leading, trailing or doubled dividers once conditional items drop out.
  const shown = real.filter((it, i) => it !== "divider" || (i > 0 && i < real.length - 1 && real[i - 1] !== "divider"));
  const toggle = () => {
    if (open) return setOpen(false);
    const r = anchor?.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom;
      const goUp = up || (below < 260 && r.top > below);
      const h = (goUp ? r.top : below) - 12;
      setPos({
        ...(goUp ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
        ...(align === "right" ? { right: Math.max(8, window.innerWidth - r.right) } : { left: Math.max(8, r.left) }),
        maxH: Math.max(160, h),
      });
    }
    setOpen(true);
  };
  return (
    <div ref={setAnchor} className="relative inline-flex">
      {trigger ? (
        trigger(toggle, open)
      ) : (
        <Button variant="ghost" aria-label={label} title={label} aria-expanded={open} onClick={toggle} className="px-2">
          <MoreHorizontal className="size-4" />
        </Button>
      )}
      {open &&
        pos &&
        createPortal(
        <div
          ref={panel}
          role="menu"
          style={{ position: "fixed", top: pos.top, bottom: pos.bottom, left: pos.left, right: pos.right, maxHeight: pos.maxH }}
          className="z-[70] w-[290px] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-line bg-panel py-1 shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]"
        >
          {shown.map((it, i) =>
            it === "divider" ? (
              <div key={i} className="my-1.5 border-t border-line" />
            ) : (
              <button
                key={i}
                role="menuitem"
                type="button"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50",
                  it.danger ? "text-red" : "text-ink",
                )}
              >
                {it.icon && <span className={cn("mt-0.5 shrink-0 [&>svg]:size-4", it.danger ? "text-red" : "text-muted")}>{it.icon}</span>}
                <span className="min-w-0">
                  {it.label}
                  {it.hint && <span className="mt-0.5 block text-[12px] text-muted">{it.hint}</span>}
                </span>
              </button>
            ),
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** A small ring chart for a share (0–1), with the percentage in the middle. */
export function Donut({ value, size = 60, label }: { value: number; size?: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, value || 0));
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full"
      style={{ width: size, height: size, background: `conic-gradient(var(--chart) ${pct * 360}deg, var(--chart-soft) 0)` }}
      role="img"
      aria-label={label ?? `${Math.round(pct * 100)}%`}
    >
      <div className="num grid place-items-center rounded-full bg-panel text-[12.5px] font-medium text-ink" style={{ width: size * 0.7, height: size * 0.7 }}>
        {Math.round(pct * 100)}%
      </div>
    </div>
  );
}

/**
 * One label-over-value pair (docs/DESIGN.md V-2): pages put them inside one `.kpi-strip` (globals.css), a single
 * highlights bar, instead of a row of four boxed tiles. `ring` is accepted for old callers and ignored.
 */
export function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad"; ring?: number }) {
  return (
    <div className="min-w-0 flex-1 px-4 py-2">
      <div className="truncate text-[12px] text-muted">{label}</div>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="num text-[18px] leading-tight font-semibold whitespace-nowrap text-ink">{value}</span>
        {sub && <span className={cn("min-w-0 truncate text-[12px]", tone === "good" ? "text-green" : tone === "bad" ? "text-red" : "text-muted")}>{sub}</span>}
      </div>
    </div>
  );
}

/* ---------------- toasts ---------------- */
/**
 * A button on a toast (owner, 2026-12-01: "I can't override the setting or get to the settings… it should be in the
 * error that pops up"): a link to where you fix it, or an action that fixes it here.
 */
export type ToastAction = { label: string; href?: string; onClick?: () => void };
type Toast = { id: number; kind: "ok" | "err" | "info"; text: string; actions: ToastAction[] };

/**
 * Places a message names ("Settings → Outreach rules", "Drafts", "Find people"…) become links on the toast, so
 * every existing message that says where to go also takes you there.
 */
const PLACES: [RegExp, string, string][] = [
  [/Settings → Outreach rules|senior exceptions|VP\+ rule/i, "/settings?tab=outreach#senior", "Outreach rules"],
  [/Settings → Email → Sending|send window/i, "/settings?tab=email&sub=sending", "Sending settings"],
  [/Settings → Email → Scheduling/i, "/settings?tab=email&sub=scheduling", "Scheduling settings"],
  [/Settings → Email(?! →)/i, "/settings?tab=email", "Email settings"],
  [/Settings → Profile|Your profile/i, "/settings?tab=profile", "Profile"],
  [/Settings → Data|AI key|Serper|Apollo key|Hunter key/i, "/settings?tab=data", "Data & AI keys"],
  [/Settings → Account|Connect Google|connect Gmail/i, "/settings?tab=account", "Account"],
  [/Settings → Reminders|WhatsApp|ntfy/i, "/settings?tab=reminders", "Reminders"],
  [/Settings → Backup/i, "/settings?tab=backup", "Backup"],
  // Capital-D "Drafts" names the page; "drafts" in a sentence doesn't.
  [/Include VP\+|Include VPs and above|\b(on|in|Open|Opening|open) Drafts\b|First-email drafts/, "/drafts", "First-email drafts"],
  [/Find people/i, "/find", "Find people"],
  [/Outgoing|\b(see|on|Open) Scheduled\b|Scheduled emails/, "/outgoing", "Scheduled emails"],
  [/Send emails|Outreach home/, "/outreach", "Outreach home"],
  [/Cold outreach|\b(on|Open|under) Follow-ups\b|Follow-ups due/, "/followups", "Follow-ups due"],
  [/chrome:\/\/extensions|the extension/i, "/extension", "Extension help"],
];
export function placeLinks(text: string): ToastAction[] {
  const out: ToastAction[] = [];
  for (const [re, href, label] of PLACES) if (re.test(text) && !out.some((a) => a.href === href)) out.push({ label, href });
  return out.slice(0, 2);
}

export const useToasts = create<{ list: Toast[]; push: (kind: Toast["kind"], text: string, actions?: ToastAction[]) => void; drop: (id: number) => void }>((set, get) => ({
  list: [],
  push: (kind, text, actions = []) => {
    const id = Date.now() + Math.random();
    // Errors and notes get links to the places they name; a success message doesn't need sending anywhere.
    const auto = kind === "ok" ? [] : placeLinks(text).filter((p) => !actions.some((a) => a.href === p.href) && (typeof window === "undefined" || p.href !== window.location.pathname + window.location.search));
    const all = [...actions, ...auto].slice(0, 3);
    set({ list: [...get().list, { id, kind, text, actions: all }] });
    // Something to click stays longer (and while the pointer is on it: see Toaster).
    setTimeout(() => get().drop(id), all.length ? 20_000 : kind === "err" ? 8000 : 4500);
  },
  drop: (id) => set({ list: get().list.filter((t) => t.id !== id) }),
}));
export const toast = {
  ok: (t: string, actions?: ToastAction[]) => useToasts.getState().push("ok", t, actions),
  err: (t: string, actions?: ToastAction[]) => useToasts.getState().push("err", t, actions),
  info: (t: string, actions?: ToastAction[]) => useToasts.getState().push("info", t, actions),
};

export function Toaster() {
  const { list, drop } = useToasts();
  return (
    <div className="fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.kind === "err" ? "alert" : "status"}
          className={cn(
            "rounded-lg border px-3.5 py-2.5 text-[13px] shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]",
            t.kind === "ok" && "border-green/20 bg-green-soft text-green",
            t.kind === "err" && "border-red/20 bg-red-soft text-red",
            t.kind === "info" && "border-line bg-panel text-ink",
          )}
        >
          <div className="flex items-start gap-2">
            <span className="flex-1">{t.text}</span>
            <button onClick={() => drop(t.id)} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
              <X className="size-3.5" />
            </button>
          </div>
          {t.actions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {t.actions.map((a) =>
                a.href ? (
                  <Link key={a.label} href={a.href} onClick={() => drop(t.id)} className="inline-flex h-7 items-center gap-1 rounded border border-line-2 bg-panel px-2.5 text-[12px] font-medium text-brass-ink hover:bg-hover">
                    {a.label} <ArrowUpRight className="size-3" />
                  </Link>
                ) : (
                  <button
                    key={a.label}
                    type="button"
                    onClick={() => {
                      drop(t.id);
                      a.onClick?.();
                    }}
                    className="inline-flex h-7 items-center rounded border border-line-2 bg-panel px-2.5 text-[12px] font-medium text-brass-ink hover:bg-hover"
                  >
                    {a.label}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** An on/off switch (role=switch): settings that are a yes/no, not a choice from a list. */
export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-3 py-1.5", disabled && "cursor-not-allowed opacity-50")}>
      <span className="min-w-0">
        <span className="block text-[13px] text-ink">{label}</span>
        {hint && <span className="block text-[12px] text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-strong",
          checked ? "bg-brass-strong" : "bg-line-2",
        )}
      >
        <span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", checked && "translate-x-4")} />
      </button>
    </label>
  );
}
