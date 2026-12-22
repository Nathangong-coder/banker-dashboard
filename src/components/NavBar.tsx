"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, CalendarPlus, Check, ChevronDown, ChevronRight, Loader2, MailSearch, MessageSquareText, NotebookPen, Plus, RefreshCw, Search, UserPlus } from "lucide-react";
import Link from "./Link";
import { cn } from "@/lib/util";
import { useStore } from "@/lib/store";
import { SYNC_EVERY, lastRun, runBackgroundJobs, useBackground } from "@/lib/backgroundJobs";
import { HOME, MORE, MORE_CATEGORY, OVERVIEW, PROCESS_MENU, STAGES, TODAY, categoryOf, inMore, isActive, type NavCategory, type NavPage } from "./navData";
import { Input, Menu, Modal, toast } from "./ui";
import { AddContactModal } from "./AddContact";
import { openEmailFinder } from "./FindEmail";
import { CallInvite } from "./Scheduling";

const Count = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="num rounded bg-brass-strong px-1.5 text-[11px] leading-[18px] font-semibold text-white" aria-hidden="true">
      {n}
    </span>
  ) : null;

/** What a count means, for the link's accessible name ("Inbox, 3 due"). */
export const COUNT_WORD: Record<string, string> = { "/owed": "due", "/followups": "follow-ups due", "/info-sessions": "to review" };
export const countName = (label: string, href: string, n: number) => (n > 0 ? `${label}, ${n} ${COUNT_WORD[href] ?? "new"}` : undefined);

/**
 * The second header row (owner, 2026-11-23: "I liked the two layers"; 2026-12-21: "the navbar gets overhauled"): Home,
 * Today, then Process = one wide panel with a column per step (Step 1 · Cold outreach … Step 6 · Interview prep, each
 * step's tools with a line each, like More), Overview = the tracking hub (Process tracker, Application status,
 * Analytics), More = the potpourri. Menus open on hover and close when the pointer leaves; clicking a title pins its
 * menu open until you click the title again, pick a link, or press Escape. On the right, where you are and "+ New".
 */
export function CategoryBar({ path, badge }: { path: string; badge: (href: string) => number }) {
  const current = categoryOf(path);
  const page = current?.pages.find((p) => !p.shortcut && isActive(p.href, path));
  const [open, setOpen] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const close = () => {
    setOpen(null);
    setPinned(false);
  };
  const hover = (label: string | null) => {
    if (pinned) return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (label) setOpen(label);
    else closeTimer.current = setTimeout(() => setOpen(null), 140);
  };
  const click = (label: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (pinned && open === label) close();
    else {
      setOpen(label);
      setPinned(true);
    }
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(null);
      setPinned(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  // A link anywhere on the bar navigates and closes; the menu never outlives the page it was opened on.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(null);
    setPinned(false);
  }
  const more = inMore(path);
  const inStep = !!current?.stage;
  const where = more ? "More" : inStep ? `Step ${current!.stage} · ${current!.label}` : current?.label;

  return (
    <div className="sticky top-12 z-20 hidden h-11 shrink-0 items-stretch border-b border-top-line bg-top px-2 text-top-ink md:flex">
      <nav aria-label="Main" className="flex items-stretch">
        <BarLink c={HOME} on={current === HOME} badge={badge} onPick={close} />
        <BarLink c={TODAY} on={current === TODAY} badge={badge} onPick={close} />
        <BarMenu c={PROCESS_MENU} on={inStep} badge={badge} open={open === "Process"} pinned={pinned && open === "Process"} onHover={(v) => hover(v ? "Process" : null)} onClick={() => click("Process")}>
          <ProcessPanel path={path} badge={badge} onPick={close} />
        </BarMenu>
        <BarMenu c={OVERVIEW} on={current === OVERVIEW} badge={badge} open={open === "Overview"} pinned={pinned && open === "Overview"} onHover={(v) => hover(v ? "Overview" : null)} onClick={() => click("Overview")}>
          <div className="w-[340px] p-1.5">
            <div className="px-2.5 pt-1 pb-1.5 text-[12px] text-muted">{OVERVIEW.job}</div>
            {OVERVIEW.pages.map((p) => (
              <MenuLink key={p.href} p={p} path={path} badge={badge} onPick={close} />
            ))}
          </div>
        </BarMenu>
        <BarMenu c={MORE_CATEGORY} on={more} badge={badge} open={open === "More"} pinned={pinned && open === "More"} onHover={(v) => hover(v ? "More" : null)} onClick={() => click("More")}>
          <div className="grid w-[620px] max-w-[calc(100vw-24px)] gap-x-2 p-1.5 sm:grid-cols-2">
            {MORE.map((g) => (
              <div key={g.label} className="py-1">
                <div className="px-2.5 pt-1 pb-0.5 text-[12px] text-muted">{g.label}</div>
                {g.pages.map((p) => (
                  <MenuLink key={p.href} p={p} path={path} badge={badge} onPick={close} />
                ))}
              </div>
            ))}
          </div>
        </BarMenu>
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {current && page && current.pages.length > 1 && (
          <div className="hidden items-center gap-1 text-[12px] whitespace-nowrap text-top-muted 2xl:flex" aria-label="You are here">
            {where}
            <ChevronRight className="size-3.5" />
            <span className="font-semibold text-top-ink">{page.label}</span>
          </div>
        )}
        <NewMenu />
      </div>
    </div>
  );
}

const TAB = cn(
  "group relative flex items-center gap-1.5 px-2.5 text-[13px] whitespace-nowrap transition-colors",
  "after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:origin-center after:scale-x-0 after:rounded-t after:bg-brass-strong after:transition-transform after:duration-200",
);
const tabState = (on: boolean) => (on ? "font-semibold text-top-ink after:scale-x-100" : "text-top-muted hover:text-top-ink hover:after:scale-x-40");

/** A one-page category (Home, Today): a plain link. */
function BarLink({ c, on, badge, onPick }: { c: NavCategory; on: boolean; badge: (href: string) => number; onPick: () => void }) {
  const p = c.pages[0];
  const n = badge(p.href);
  return (
    <Link href={p.href} data-tour={`cat-${c.label}`} aria-current={on ? "page" : undefined} aria-label={countName(c.label, p.href, n)} title={p.hint} onClick={onPick} className={cn(TAB, tabState(on))}>
      <c.icon className={cn("hidden size-4 transition-colors xl:block", on ? "text-brass-strong" : "opacity-70 group-hover:opacity-100")} />
      {c.label}
      <Count n={n} />
    </Link>
  );
}

/**
 * Keeps a bar menu inside the window (owner, 2026-12-22: More's panel ran off the screen once More moved left): after
 * it opens, shift it sideways by however much it sticks out, 8 px from either edge.
 */
function keepOnScreen(el: HTMLDivElement | null) {
  if (!el) return;
  el.style.transform = "";
  const r = el.getBoundingClientRect();
  const over = r.right - (window.innerWidth - 8);
  const under = 8 - r.left;
  if (over > 0) el.style.transform = `translateX(${-Math.min(over, r.left - 8)}px)`;
  else if (under > 0) el.style.transform = `translateX(${under}px)`;
}

/** A menu on the bar: hover opens it, a click pins it (aria-pressed), the panel hangs under the bar. */
function BarMenu({
  c,
  on,
  open,
  pinned,
  badge,
  right,
  onHover,
  onClick,
  children,
}: {
  c: NavCategory;
  on: boolean;
  open: boolean;
  pinned: boolean;
  badge: (href: string) => number;
  right?: boolean;
  onHover: (v: boolean) => void;
  onClick: () => void;
  children: ReactNode;
}) {
  const n = c.pages.filter((p) => !p.shortcut).reduce((s, p) => s + badge(p.href), 0);
  const first = c.pages.find((p) => badge(p.href) > 0);
  return (
    <div className="relative flex" onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <button
        type="button"
        onClick={onClick}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={n && first ? countName(c.label, first.href, n) : undefined}
        title={pinned ? "Click to close" : "Click to keep it open"}
        data-tour={`cat-${c.label}`}
        className={cn(TAB, tabState(on), pinned && "bg-hover")}
      >
        <c.icon className={cn("hidden size-4 transition-colors xl:block", on ? "text-brass-strong" : "opacity-70 group-hover:opacity-100")} />
        {c.label}
        <Count n={n} />
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div ref={keepOnScreen} role="menu" aria-label={c.label} className={cn("absolute top-full z-50 max-w-[calc(100vw-16px)] rounded-b-lg border border-t-0 border-line bg-panel text-ink shadow-[0_8px_16px_rgba(0,0,0,0.14)]", right ? "right-0" : "left-0")}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Process: the 6 steps side by side, each a column titled "Step N" with its tools (owner, 2026-12-21). */
function ProcessPanel({ path, badge, onPick }: { path: string; badge: (href: string) => number; onPick: () => void }) {
  return (
    <div className="w-[min(1180px,calc(100vw-160px))]">
      <ol className="grid grid-cols-2 gap-px bg-line lg:grid-cols-3 xl:grid-cols-6">
        {STAGES.map((s) => (
          <li key={s.label} className="bg-panel px-1.5 pt-2.5 pb-2">
            <div className="px-2.5 pb-1.5">
              <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
                <span className="num grid size-4 place-items-center rounded-full bg-navy text-[10px] font-semibold text-white" aria-hidden="true">
                  {s.stage}
                </span>
                Step {s.stage}
              </div>
              <div className="mt-0.5 text-[14px] font-semibold text-ink">{s.label}</div>
              <div className="text-[12px] leading-snug text-muted">{s.job}</div>
            </div>
            {s.pages.map((p) => (
              <MenuLink key={p.href} p={p} path={path} badge={badge} onPick={onPick} compact />
            ))}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-[12.5px]">
        <Link href="/process?view=bank" onClick={onPick} className="font-medium text-brass-ink hover:underline">
          Every bank&apos;s steps
        </Link>
        <Link href="/todo" onClick={onPick} className="font-medium text-brass-ink hover:underline">
          Today: what needs you in each step
        </Link>
      </div>
    </div>
  );
}

function MenuLink({ p, path, badge, onPick, compact }: { p: NavPage; path: string; badge: (href: string) => number; onPick: () => void; compact?: boolean }) {
  const here = !p.shortcut && isActive(p.href, path);
  return (
    <Link role="menuitem" href={p.href} onClick={onPick} aria-current={here ? "page" : undefined} className={cn("flex items-start gap-2.5 rounded-md px-2.5 hover:bg-hover", compact ? "py-1.5" : "py-2", here && "bg-brass-soft")}>
      <span className={cn("mt-0.5 grid shrink-0 place-items-center rounded-md", compact ? "size-7" : "size-8", here ? "bg-brass-strong text-white" : "bg-hover text-muted")}>
        <p.icon className={compact ? "size-3.5" : "size-4"} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("flex items-center gap-2 font-semibold", compact ? "text-[12.5px]" : "text-[13px]")}>
          {p.label}
          <Count n={badge(p.href)} />
        </span>
        {p.hint && <span className={cn("block text-muted", compact ? "text-[11.5px] leading-snug" : "text-[12px]")}>{p.hint}</span>}
      </span>
    </Link>
  );
}

/** "+ New": the things you start most, from anywhere (Salesforce's global actions). */
function NewMenu() {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);
  return (
    <>
      <Menu
        label="New"
        trigger={(toggle, open) => (
          <button type="button" data-tour="new" onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label="New" className="inline-flex h-7 items-center gap-1 rounded bg-brass-strong px-2 text-[12px] font-semibold text-white hover:bg-brass-hover lg:px-2.5">
            <Plus className="size-3.5" /> <span className="hidden lg:inline">New</span>
          </button>
        )}
        items={[
          { label: "Person", hint: "Add a banker to your tracker", icon: <UserPlus />, onClick: () => setAdding(true) },
          { label: "Calendar invite", hint: "Put a chat on your calendar and invite them", icon: <CalendarPlus />, onClick: () => setInviting(true) },
          { label: "Chat log", hint: "Notes from a call or coffee chat", icon: <NotebookPen />, onClick: () => router.push("/log?new=1") },
          { label: "Reminder", hint: "\"Reach out in January\"", icon: <BellPlus />, onClick: () => router.push("/owed?new=reminder") },
          "divider",
          { label: "Find people", hint: "Search for bankers at a firm", icon: <Search />, onClick: () => router.push("/find") },
          { label: "Find emails", hint: "Paste LinkedIn links or names", icon: <MailSearch />, onClick: () => openEmailFinder() },
        ]}
      />
      <AddContactModal open={adding} onClose={() => setAdding(false)} />
      <InvitePicker open={inviting} onClose={() => setInviting(false)} />
    </>
  );
}

/** Pick who, then the same invite form as a person's page. */
function InvitePicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const contacts = useStore((s) => s.contacts);
  const [q, setQ] = useState("");
  const [id, setId] = useState<string | null>(null);
  const c = contacts.find((x) => x.id === id);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    const engaged = (x: (typeof contacts)[number]) => Number(!!(x.repliedAt || x.call || x.chats?.length));
    return contacts
      .filter((x) => x.email && (!t || `${x.name} ${x.bank}`.toLowerCase().includes(t)))
      .sort((a, b) => engaged(b) - engaged(a) || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [contacts, q]);
  const close = () => {
    setId(null);
    setQ("");
    onClose();
  };
  return (
    <Modal open={open} onClose={close} title={c ? `Invite ${c.name} to a call` : "Calendar invite: who with?"} wide={!!c}>
      {c ? (
        <CallInvite c={c} onClose={close} />
      ) : (
        <div className="grid gap-2">
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or bank" aria-label="Who" />
          <ul className="divide-y divide-line rounded border border-line">
            {hits.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => setId(x.id)} className="flex w-full items-baseline justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-hover">
                  <span className="font-semibold text-ink">{x.name}</span>
                  <span className="truncate text-[12px] text-muted">{x.bank}</span>
                </button>
              </li>
            ))}
            {!hits.length && <li className="px-3 py-2 text-[13px] text-muted">Nobody with an email matches.</li>}
          </ul>
        </div>
      )}
    </Modal>
  );
}

const ago = (t: number, now: number) => {
  if (!t) return "never";
  const m = Math.round((now - t) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

/** Sync now (everything in lib/backgroundJobs.ts) + the schedule, in the top row. */
export function SyncButton() {
  const { running, step, at } = useBackground();
  const every = useStore((s) => s.settings.syncEvery ?? "6h");
  const setSettings = useStore((s) => s.setSettings);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(i);
  }, []);
  const last = Math.max(at, lastRun());
  const run = async () => {
    await runBackgroundJobs({ manual: true });
    setNow(Date.now());
    toast.ok("Synced: Gmail, calendar, conversations and your account.");
  };
  return (
    <div className="hidden items-center overflow-hidden rounded border border-line-2 sm:flex" title={running ? step : `Last sync ${ago(last, now)} · ${SYNC_EVERY.find((s) => s.id === every)?.label}`}>
      <button type="button" onClick={() => void run()} disabled={running} className="flex h-8 items-center gap-1.5 px-2.5 text-[12px] text-top-muted hover:bg-hover hover:text-top-ink disabled:opacity-80">
        {running ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        <span className="hidden xl:inline">{running ? "Syncing…" : `Synced ${ago(last, now)}`}</span>
        <span className="xl:hidden">Sync</span>
      </button>
      <Menu
        label="Sync schedule"
        trigger={(toggle, open) => (
          <button type="button" onClick={toggle} aria-expanded={open} aria-label="Sync schedule" className="grid h-8 w-6 place-items-center border-l border-line-2 text-top-muted hover:bg-hover hover:text-top-ink">
            <ChevronDown className="size-3.5" />
          </button>
        )}
        items={[
          ...SYNC_EVERY.map((s) => ({
            label: s.label,
            hint: s.id === "manual" ? "Nothing runs in the background; press Sync" : undefined,
            icon: s.id === every ? <Check /> : <span className="block size-4" />,
            onClick: () => setSettings((x) => ({ ...x, syncEvery: s.id })),
          })),
          "divider" as const,
          {
            label: "Update tonight's text",
            hint: "Send the server tonight's 9 PM list now (Sync does this too, last)",
            icon: <MessageSquareText />,
            onClick: () =>
              void import("@/lib/serverSync")
                .then((m) => m.syncServer())
                .then((st) => (st ? toast.ok("Tonight's 9 PM list is up to date on the server.") : toast.info("Automatic sending is off, so there's no 9 PM text to update.")))
                .catch((e: Error) => toast.err(e.message)),
          },
        ]}
      />
    </div>
  );
}
