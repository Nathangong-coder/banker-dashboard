"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, CalendarPlus, Check, ChevronDown, ChevronRight, Loader2, MailSearch, MessageSquareText, NotebookPen, Plus, RefreshCw, Search, UserPlus } from "lucide-react";
import Link from "./Link";
import { cn } from "@/lib/util";
import { useStore } from "@/lib/store";
import { SYNC_EVERY, lastRun, runBackgroundJobs, useBackground } from "@/lib/backgroundJobs";
import { EMAIL_SETTINGS, MORE, PRIMARY, categoryOf, isActive, primaryOf } from "./navData";
import { Input, Menu, Modal, toast } from "./ui";
import { AddContactModal } from "./AddContact";
import { openEmailFinder } from "./FindEmail";
import { CallInvite } from "./Scheduling";

/**
 * The second header row (owner, 2026-12-18: "each page should only have 1 real job"): the one-job pages as plain
 * links with an underline that grows in, their counts in the link text (screen readers read them: "Today, 3 due"),
 * then ONE "More" menu with every other page as a plain list under small headings; on the right, where you are
 * (for a More page) and a "+ New" menu for the things you start most.
 */
const Count = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="num rounded bg-brass-strong px-1.5 text-[11px] leading-[18px] font-semibold text-white" aria-hidden="true">
      {n}
    </span>
  ) : null;

/** What a bar count means, for the link's accessible name. */
export const COUNT_WORD: Record<string, string> = { "/todo": "due", "/outreach": "follow-ups due", "/outgoing": "on their way", "/followups": "due", "/info-sessions": "to review" };
export const countName = (label: string, href: string, n: number) => (n > 0 ? `${label}, ${n} ${COUNT_WORD[href] ?? "new"}` : undefined);

export function CategoryBar({ path, badge }: { path: string; badge: (href: string) => number }) {
  const here = primaryOf(path);
  const group = categoryOf(path);
  const page = group?.pages.find((p) => isActive(p.href, path));
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const down = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", esc);
    window.addEventListener("mousedown", down);
    return () => {
      window.removeEventListener("keydown", esc);
      window.removeEventListener("mousedown", down);
    };
  }, [open]);
  // A click anywhere navigates or closes; the menu never outlives the page it was opened on.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setOpen(false);
  }
  const moreOn = !here && !!group && group !== EMAIL_SETTINGS;
  const moreCount = MORE.reduce((s, c) => s + c.pages.reduce((t, p) => t + badge(p.href), 0), 0);
  const tab = (on: boolean) =>
    cn(
      "group relative flex items-center gap-2 px-3 text-[13px] whitespace-nowrap transition-colors",
      "after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:origin-center after:scale-x-0 after:rounded-t after:bg-brass-strong after:transition-transform after:duration-200",
      on ? "font-semibold text-top-ink after:scale-x-100" : "text-top-muted hover:text-top-ink hover:after:scale-x-40",
    );

  return (
    <div className="sticky top-12 z-20 hidden h-11 shrink-0 items-stretch border-b border-top-line bg-top px-3 text-top-ink md:flex">
      <nav aria-label="Main" className="flex min-w-0 items-stretch">
        {PRIMARY.map((p) => {
          const on = p === here;
          const n = badge(p.href);
          return (
            <Link key={p.href} href={p.href} data-tour={`cat-${p.label}`} aria-current={on ? "page" : undefined} aria-label={countName(p.label, p.href, n)} title={p.hint} className={tab(on)}>
              <p.icon className={cn("hidden size-4 transition-colors lg:block", on ? "text-brass-strong" : "opacity-70 group-hover:opacity-100")} aria-hidden="true" />
              {p.label}
              <Count n={n} />
            </Link>
          );
        })}
        <div ref={wrap} className="relative flex">
          <button
            type="button"
            data-tour="cat-More"
            aria-expanded={open}
            aria-haspopup="true"
            aria-label={moreCount ? `More pages, ${moreCount} to look at` : "More pages"}
            onClick={() => setOpen((o) => !o)}
            className={tab(moreOn || open)}
          >
            More
            <Count n={moreCount} />
            <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden="true" />
          </button>
          {open && (
            <div className="absolute top-full right-0 z-50 grid max-h-[calc(100vh-110px)] w-[min(560px,calc(100vw-24px))] grid-cols-2 gap-x-2 overflow-y-auto rounded-b-lg border border-t-0 border-line bg-panel p-2 text-ink shadow-[0_8px_16px_rgba(0,0,0,0.14)]">
              {MORE.map((c) => (
                <div key={c.label} className="py-1">
                  <div className="px-2.5 pt-1 pb-0.5 text-[12px] text-muted">{c.label}</div>
                  <ul>
                    {c.pages.map((p) => {
                      const on = isActive(p.href, path);
                      const n = badge(p.href);
                      return (
                        <li key={p.href}>
                          <Link
                            href={p.href}
                            aria-current={on ? "page" : undefined}
                            aria-label={countName(p.label, p.href, n)}
                            title={p.hint}
                            className={cn("flex items-center gap-2.5 rounded px-2.5 py-1.5 text-[13px] hover:bg-hover", on && "bg-brass-soft font-semibold text-brass-ink")}
                          >
                            <p.icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
                            <span className="flex-1">{p.label}</span>
                            <Count n={n} />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {!here && group && page && (
          <div className="hidden items-center gap-1 text-[12px] text-top-muted lg:flex" aria-label="You are here">
            {group === EMAIL_SETTINGS ? group.label : "More"}
            <ChevronRight className="size-3.5" aria-hidden="true" />
            <span className="font-semibold text-top-ink">{page.label}</span>
          </div>
        )}
        <NewMenu />
      </div>
    </div>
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
          <button type="button" data-tour="new" onClick={toggle} aria-expanded={open} aria-haspopup="menu" className="inline-flex h-7 items-center gap-1 rounded bg-brass-strong px-2.5 text-[12px] font-semibold text-white hover:bg-brass-hover">
            <Plus className="size-3.5" /> New
          </button>
        )}
        items={[
          { label: "Person", hint: "Add a banker to your tracker", icon: <UserPlus />, onClick: () => setAdding(true) },
          { label: "Calendar invite", hint: "Put a chat on your calendar and invite them", icon: <CalendarPlus />, onClick: () => setInviting(true) },
          { label: "Chat log", hint: "Notes from a call or coffee chat", icon: <NotebookPen />, onClick: () => router.push("/log?new=1") },
          { label: "Reminder", hint: "\"Reach out in January\"", icon: <BellPlus />, onClick: () => router.push("/todo?new=reminder") },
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
