"use client";

import { TrackingStatus } from "@/components/TrackingStatus";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "@/components/Link";
import { useRouter, useSearchParams } from "next/navigation";
import { Forward, MailCheck, Search, Settings2, SlidersHorizontal } from "lucide-react";
import { useStore } from "@/lib/store";
import { readingHeatmap } from "@/lib/opens";
import { dimensionOf, TIME_BUCKETS } from "@/lib/segments";
import { WHY_UNTRACKED, type UntrackedMail } from "@/lib/sentPixels";
import { loadSentPixels, syncSentPixels, useSentPixels } from "@/lib/sentPixelsRun";
import {
  durationLabel,
  hourDayIn,
  kindLabel,
  openRateBy,
  silentFirms,
  trackedRows,
  trackingKpis,
  tzFor,
  whenIn,
  whenMine,
  type RateRow,
  type TrackedRow,
} from "@/lib/trackingView";
import type { Contact } from "@/lib/types";
import { cn } from "@/lib/util";
import { Badge, Button, Card, CardHeader, Checkbox, Empty, Input, Kpi, Select } from "@/components/ui";
import { ObjectHeader, Tabs } from "@/components/crm";
import { TrackingDetail } from "@/components/TrackingDetail";
import { ContactModal } from "@/components/ContactModal";

export default function TrackingPage() {
  return (
    <Suspense>
      <TrackingInner />
    </Suspense>
  );
}

type Filter = "all" | "opened" | "not" | "replied" | "forwarded" | "untracked";
type View = "emails" | "insights";

const FAMILY: Record<string, string> = { outlook: "Outlook", gmail: "Gmail", "apple-mail": "Apple Mail", other: "Mail app" };
const pct = (x?: number) => (x === undefined ? "–" : `${Math.round(x * 100)}%`);
const dayOf = (r: TrackedRow) => (r.m.sentAt ?? r.m.createdAt).slice(0, 10);

function TrackingInner() {
  const router = useRouter();
  const params = useSearchParams();
  const view: View = params.get("view") === "insights" ? "insights" : "emails";
  const deep = params.get("id");
  const tracking = useStore((s) => s.tracking);
  const contacts = useStore((s) => s.contacts);
  const on = useStore((s) => !!s.settings.tracking?.on);

  const [open, setOpen] = useState<string | null>(deep);
  const [prevDeep, setPrevDeep] = useState(deep);
  if (deep !== prevDeep) {
    setPrevDeep(deep);
    setOpen(deep);
  }
  const [contact, setContact] = useState<Contact | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [firm, setFirm] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showOther, setShowOther] = useState(false);

  // Only emails that went out: drafts and scheduled emails carrying the image are on Outgoing, not here (owner, 2026-12-17).
  const rows = useMemo(() => trackedRows(tracking.messages, contacts, tracking.mx).filter((r) => !!r.m.sentAt && r.m.kind !== "test"), [tracking, contacts]);
  const kpis = useMemo(() => trackingKpis(rows, tracking.mx), [rows, tracking.mx]);
  const firms = useMemo(() => [...new Set(rows.map((r) => r.firm).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);

  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (firm && r.firm !== firm) return false;
      const d = dayOf(r);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (!needle) return true;
      return [r.c?.name, r.firm, r.m.subject, ...r.m.to].some((x) => x?.toLowerCase().includes(needle));
    });
  }, [rows, q, firm, from, to]);
  // Your Sent folder says which emails really carry the image (lib/sentPixels.ts): read again when it's over 10 minutes old.
  const sentMail = useSentPixels();
  useEffect(() => {
    loadSentPixels();
    void syncSentPixels({ minGapMs: 10 * 60_000 }).catch(() => undefined);
  }, []);
  const byContact = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const untracked = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (sentMail.cache?.untracked ?? []).filter((u) => {
      const c = u.contactId ? byContact.get(u.contactId) : undefined;
      const d = u.at.slice(0, 10);
      if ((firm && c?.bank !== firm) || (from && d < from) || (to && d > to)) return false;
      return !needle || [c?.name, c?.bank, u.subject, ...u.to].some((x) => x?.toLowerCase().includes(needle));
    });
  }, [sentMail.cache, byContact, q, firm, from, to]);
  const counts = useMemo(
    () => ({
      opened: base.filter((r) => r.s.opens > 0).length,
      not: base.filter((r) => r.m.sentAt && !r.s.opens).length,
      replied: base.filter((r) => r.replied).length,
      forwarded: base.filter((r) => r.s.forwarded).length,
    }),
    [base],
  );
  const shown = base.filter((r) =>
    filter === "opened" ? r.s.opens > 0 : filter === "not" ? !!r.m.sentAt && !r.s.opens : filter === "replied" ? r.replied : filter === "forwarded" ? r.s.forwarded : true,
  );
  const selected = open ? rows.find((r) => r.m.id === open) : undefined;

  const setView = (v: View) => router.replace(v === "insights" ? "/tracking?view=insights" : "/tracking");

  const since = useStore((s) => s.settings.tracking?.since);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtered = !!(from || to || showOther);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<MailCheck />}
        title="Email tracking"
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-2">
              <span className={cn("size-2 rounded-full", on ? "bg-green" : "bg-line-2")} aria-hidden="true" />
              {on ? `Tracking on${since ? ` since ${new Date(since).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}` : "Tracking off"}
            </span>
            <Button icon={<Settings2 className="size-3.5" />} onClick={() => router.push("/settings?tab=email&sub=sending")}>
              {on ? "Settings" : "Turn on"}
            </Button>
          </>
        }
      />

      <div className="kpi-strip !mb-0">
        <Kpi
          label="Tracked emails sent"
          value={kpis.sent}
          sub={sentMail.busy ? "checking your Sent folder…" : sentMail.cache ? `of ${kpis.sent + sentMail.cache.untracked.length} sent since ${new Date(sentMail.cache.from).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : undefined}
        />
        <Kpi label="Opened" value={kpis.opened} sub={kpis.sent ? `at least ${pct(kpis.share)}` : undefined} />
        <Kpi label="Replied" value={kpis.replied} sub={kpis.sent ? pct(kpis.replied / kpis.sent) : undefined} tone={kpis.replied ? "good" : undefined} />
        <Kpi label="Time to first open" value={durationLabel(kpis.medianToOpen)} sub="median" />
      </div>

      <Card className="overflow-visible">
        <div className="flex flex-wrap items-end gap-x-4 border-b border-line px-4 pt-1">
          <Tabs className="border-b-0" value={view} onChange={setView} tabs={[{ id: "emails", label: "Emails", count: rows.length }, { id: "insights", label: "Insights" }]} />
          {view === "emails" && (
            <div className="ml-auto flex flex-wrap items-center gap-2 pb-2">
              <label className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, subject, address" className="h-8 w-52 pl-8" aria-label="Search tracked emails" />
              </label>
              <Select className="h-8 w-40" value={firm} onChange={(e) => setFirm(e.target.value)} aria-label="Firm">
                <option value="">All firms</option>
                {firms.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant={filtered ? "brass" : "secondary"} icon={<SlidersHorizontal className="size-3.5" />} onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen}>
                Filters{filtered ? " (on)" : ""}
              </Button>
            </div>
          )}
        </div>
        {view === "emails" && filtersOpen && (
          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-subtle px-4 py-2 text-[12.5px] text-ink-2">
            <label className="flex items-center gap-1.5">
              Sent from <Input type="date" className="h-8 w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="flex items-center gap-1.5">
              to <Input type="date" className="h-8 w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label className="flex items-center gap-1.5">
              <Checkbox checked={showOther} onChange={setShowOther} label="Also count scanners and your own views" /> Also count scanners and your own views
            </label>
            {filtered && (
              <button type="button" className="font-medium text-brass-ink hover:underline" onClick={() => (setFrom(""), setTo(""), setShowOther(false))}>
                Clear
              </button>
            )}
          </div>
        )}
        {!on && (
          <p className="flex flex-wrap items-center gap-x-2 border-b border-line px-4 py-2 text-[12.5px] text-ink-2">
            {tracking.messages.length ? "Tracking is off: new emails go out without it. Emails already tracked keep reporting." : "Turn on tracking to see who opens the emails Coverage puts in Gmail."}
            <Link href="/settings?tab=email&sub=sending" className="font-medium text-brass-ink hover:underline">
              Turn it on
            </Link>
          </p>
        )}
        {sentMail.noAccess && (
          <p className="flex flex-wrap items-center gap-x-2 border-b border-line px-4 py-2 text-[12.5px] text-ink-2">
            Coverage can&apos;t read your Sent folder, so emails you sent from Gmail may be missing here.
            <Link href="/settings?tab=data" className="font-medium text-brass-ink hover:underline">
              Reconnect Google
            </Link>
          </p>
        )}
        {view === "insights" ? (
          <div className="p-3">
            <Insights rows={rows} />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-1 border-b border-line px-3 py-1.5">
              {(
                [
                  ["all", "All", base.length],
                  ["opened", "Opened", counts.opened],
                  ["not", "Not opened", counts.not],
                  ["replied", "Replied", counts.replied],
                  ["forwarded", "Possibly forwarded", counts.forwarded],
                  ...(sentMail.cache ? [["untracked", "Not tracked", untracked.length]] : []),
                ] as [Filter, string, number][]
              ).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  aria-pressed={filter === id}
                  className={cn("rounded px-2.5 py-1 text-[12.5px]", filter === id ? "bg-brass-soft font-semibold text-brass-ink" : "text-ink-2 hover:bg-hover")}
                >
                  {label} <span className="num font-normal text-muted">{n}</span>
                </button>
              ))}
            </div>
            <div className={cn("grid grid-cols-[minmax(0,1fr)] items-start", selected && "xl:grid-cols-[minmax(0,1fr)_420px]")}>
              {filter === "untracked" ? (
                <UntrackedList list={untracked} contacts={byContact} />
              ) : shown.length === 0 ? (
                <Empty icon={<MailCheck className="size-6" />} title={rows.length ? "No emails match" : "No tracked emails yet"}>
                  {rows.length ? "Try another filter." : on ? "Emails Coverage puts in Gmail from now on carry an invisible image; opens show up here." : "Turn on tracking in Settings → Email → Sending."}
                </Empty>
              ) : (
                <ul className="divide-y divide-line">
                  {shown.map((r) => (
                    <EmailRow key={r.m.id} r={r} showOther={showOther} selected={r.m.id === open} onOpen={() => setOpen(r.m.id === open ? null : r.m.id)} />
                  ))}
                </ul>
              )}
              {selected && (
                <>
                  <div className="fixed inset-0 z-40 bg-ink/25 xl:hidden" onClick={() => setOpen(null)} />
                  <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[460px] flex-col overflow-hidden bg-panel shadow-2xl xl:sticky xl:top-[100px] xl:z-auto xl:max-h-[calc(100vh-7rem)] xl:w-auto xl:max-w-none xl:border-l xl:border-line xl:shadow-none">
                    <TrackingDetail row={selected} onClose={() => setOpen(null)} onOpenContact={selected.c ? () => setContact(selected.c!) : undefined} />
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </Card>
      {on && (
        <details className="rounded-lg border border-line bg-panel px-4 py-2.5">
          <summary className="cursor-pointer text-[13px] font-medium text-ink select-none">Is tracking working? Status, what&apos;s covered, and a test email</summary>
          <div className="mt-2">
            <TrackingStatus compact />
          </div>
        </details>
      )}

      <ContactModal contact={contact} onClose={() => setContact(null)} />
    </div>
  );
}

/** Emails that went out without the image: who, what, when and why. */
function UntrackedList({ list, contacts }: { list: UntrackedMail[]; contacts: Map<string, Contact> }) {
  if (!list.length)
    return (
      <Empty icon={<MailCheck className="size-6" />} title="Nothing here">
        Every email found in your Sent folder carried the image.
      </Empty>
    );
  return (
    <div>
      <p className="border-b border-line px-4 py-2 text-[12.5px] text-muted">
        These went out without the image, so opens can&apos;t be seen. In Gmail on your computer, turn on &ldquo;Track opens of emails I send from Gmail&rdquo; in the extension&apos;s Options. Emails written and sent on your phone
        can&apos;t be tracked.
      </p>
      <ul className="divide-y divide-line">
        {list.map((u) => {
          const c = u.contactId ? contacts.get(u.contactId) : undefined;
          return (
            <li key={u.id}>
              <a
                href={`https://mail.google.com/mail/u/0/#all/${u.threadId}`}
                target="_blank"
                rel="noreferrer"
                className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-0.5 px-4 py-2.5 hover:bg-subtle md:grid-cols-[minmax(0,1fr)_12rem_15rem]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {c?.name ?? u.to[0]}
                    {c?.bank && <span className="font-normal text-muted"> · {c.bank}</span>}
                  </span>
                  <span className="block truncate text-[12px] text-muted">{u.subject || "(no subject)"}</span>
                </span>
                <span className="num text-[12px] text-ink-2">Sent {sentDay(u.at, tzFor(c))}</span>
                <span className="text-[12px] text-muted md:text-right">{WHY_UNTRACKED[u.why]}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const ago = (iso: string) => {
  const min = (Date.now() - Date.parse(iso)) / 60_000;
  if (min < 60) return `${Math.max(1, Math.round(min))} min ago`;
  const h = min / 60;
  if (h < 24) return `${Math.round(h)} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

/** "Dec 13, 10:40 AM PT" in their zone (the weekday alone was ambiguous past a week). */
function sentDay(iso: string, tz: string) {
  const d = new Date(iso);
  try {
    return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz })}, ${whenIn(iso, tz).replace(/^\w{3} /, "")}`;
  } catch {
    return whenIn(iso, tz);
  }
}

/** One email: status · who and which email · when it went (their time) · opens and when / where last. */
function EmailRow({ r, showOther, selected, onOpen }: { r: TrackedRow; showOther: boolean; selected: boolean; onOpen: () => void }) {
  const { m, c, s } = r;
  const tz = tzFor(c);
  const who = c?.name ?? (m.to[0] || "Unknown recipient");
  const status = r.replied ? { label: "Replied", dot: "bg-blue", text: "text-blue" } : s.opens ? { label: "Opened", dot: "bg-green", text: "text-green" } : { label: "Not opened", dot: "bg-line-2", text: "text-muted" };
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-expanded={selected}
        className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-2.5 text-left md:grid-cols-[7rem_minmax(0,1fr)_9rem_12rem]", selected ? "bg-brass-soft" : "hover:bg-subtle")}
      >
        <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-medium max-md:order-3", status.text)}>
          <span className={cn("size-2 shrink-0 rounded-full", status.dot)} aria-hidden="true" />
          {status.label}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-ink">
            {who}
            <span className="font-normal text-muted"> · {c ? r.firm : [r.firm, "not in your tracker"].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="block truncate text-[12px] text-muted">
            {kindLabel(m)} · {m.subject || "(no subject)"}
          </span>
        </span>
        <span className="num text-[12px] text-ink-2 max-md:hidden" title={m.sentAt ? `Your time: ${whenMine(m.sentAt)}` : undefined}>
          {m.sentAt ? `Sent ${sentDay(m.sentAt, tz)}` : "—"}
        </span>
        <span className="text-right max-md:order-4">
          {s.opens ? (
            <>
              <span className="num block text-[12.5px] font-medium text-ink">
                {s.opens} open{s.opens === 1 ? "" : "s"}
                {showOther && r.other > 0 && <span className="font-normal text-muted"> +{r.other} other</span>}
                {s.forwarded && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 font-normal text-amber" title="Opened in a second place: maybe forwarded">
                    <Forward className="size-3" aria-hidden="true" /> forwarded?
                  </span>
                )}
              </span>
              <span className="block truncate text-[11.5px] text-muted" title={s.lastAt ? `Your time: ${whenMine(s.lastAt)}` : undefined}>
                last {s.lastAt ? ago(s.lastAt) : ""}
                {s.lastClient ? ` · ${[FAMILY[s.lastClient] ?? s.lastClient, s.lastCity].filter(Boolean).join(", ")}` : ""}
              </span>
            </>
          ) : (
            <span className="text-[12px] text-muted">{m.sentAt ? "No opens seen" : ""}</span>
          )}
        </span>
      </button>
    </li>
  );
}

/* ---------------- insights ---------------- */

type By = "template" | "hook" | "hour" | "day" | "firm";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Insights({ rows }: { rows: TrackedRow[] }) {
  const mx = useStore((s) => s.tracking.mx);
  const messages = useStore((s) => s.tracking.messages);
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const [by, setBy] = useState<By>("hour");

  const rates = useMemo(() => {
    const ctx = { settings, templates };
    const keyOf = (r: TrackedRow): { key: string; label: string } | undefined => {
      if (by === "firm") return r.firm ? { key: r.firm, label: r.firm } : undefined;
      if (by === "hour" || by === "day") {
        if (!r.m.sentAt) return undefined;
        const { hour, day } = hourDayIn(r.m.sentAt, tzFor(r.c));
        if (by === "day") return { key: day, label: day };
        const b = TIME_BUCKETS.find((x) => hour >= x.from && hour < x.to);
        return b && { key: b.id, label: b.label };
      }
      // template / hook describe the first email's draft
      if (!r.c || r.m.kind !== "first") return undefined;
      return dimensionOf(r.c, by, ctx);
    };
    const order = by === "day" ? DAYS : by === "hour" ? TIME_BUCKETS.map((b) => b.id) : undefined;
    return openRateBy(rows, mx, keyOf, order);
  }, [rows, mx, by, settings, templates]);

  const heat = useMemo(() => {
    const byId = new Map(contacts.map((c) => [c.id, c]));
    return readingHeatmap(messages, mx, (m) => tzFor(m.contactId ? byId.get(m.contactId) : undefined));
  }, [messages, mx, contacts]);
  const silent = useMemo(() => silentFirms(rows), [rows]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
      <Card className="overflow-hidden">
        <CardHeader
          title="Open rate"
          sub="Share of tracked emails seen opened at least once, with its 95% range. Send hour and day are in the recipient's time zone."
          right={
            <Select className="h-8" value={by} onChange={(e) => setBy(e.target.value as By)} aria-label="Open rate by">
              <option value="hour">By send time</option>
              <option value="day">By day sent</option>
              <option value="template">By template (first emails)</option>
              <option value="hook">By hook (first emails)</option>
              <option value="firm">By firm</option>
            </Select>
          }
        />
        {rates.length === 0 ? <Empty title="Nothing to compare yet">Open rates appear once tracked emails have gone out.</Empty> : <RateTable list={rates} />}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="When bankers read" sub="Real opens by weekday and hour, in each recipient's time zone. Darker = more opens." />
        <Heatmap heat={heat} />
      </Card>

      <Card className="overflow-hidden xl:col-span-2">
        <CardHeader title="Firms that may block images" sub="3 or more tracked emails and not one open seen. Their mail likely hides images, so “not opened” there means unknown, not ignored." />
        {silent.length === 0 ? (
          <p className="px-5 py-4 text-[12.5px] text-muted">None so far.</p>
        ) : (
          <ul className="flex flex-wrap gap-2 px-5 py-4">
            {silent.map((f) => (
              <li key={f.firm}>
                <Badge>
                  {f.firm} · {f.sent} sent
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function RateTable({ list }: { list: RateRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-[13px]">
        <thead>
          <tr className="border-b border-line bg-subtle text-left text-[12px] font-semibold text-muted">
            <th className="px-4 py-2.5 font-medium">Group</th>
            <th className="px-3 py-2.5 font-medium">Opened</th>
            <th className="px-3 py-2.5 text-right font-medium">Sent</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => {
            const rate = r.sent ? r.opened / r.sent : 0;
            return (
              <tr key={r.key} className="border-b border-line last:border-b-0">
                <td className="max-w-[220px] truncate px-4 py-2 text-ink" title={r.label}>
                  {r.label}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2" title={`${r.opened} of ${r.sent} opened · 95% range ${pct(r.low)}–${pct(r.high)}`}>
                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-chart-soft">
                      <div className="h-full rounded-full bg-chart" style={{ width: `${rate * 100}%` }} />
                    </div>
                    <span className={cn("num text-[12.5px]", r.sent < 5 ? "text-muted" : "text-ink")}>{pct(rate)}</span>
                    <span className="num text-[11.5px] text-muted">
                      {pct(r.low)}–{pct(r.high)}
                    </span>
                  </div>
                </td>
                <td className="num px-3 py-2 text-right text-ink-2">{r.sent}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** readingHeatmap rows are Sun..Sat; shown Mon..Sun. */
function Heatmap({ heat }: { heat: number[][] }) {
  const max = Math.max(0, ...heat.flat());
  if (!max) return <Empty title="No opens yet">The chart fills in as people open your tracked emails.</Empty>;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const hourLabel = (h: number) => (h === 0 ? "12a" : h < 12 ? `${h}a` : h === 12 ? "12p" : `${h - 12}p`);
  return (
    <div className="overflow-x-auto px-4 py-4">
      <div className="grid min-w-[560px] grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-[2px] text-[10.5px] text-muted">
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="text-center">
            {h % 3 === 0 ? hourLabel(h) : ""}
          </span>
        ))}
        {order.map((d, i) => (
          <HeatRow key={d} label={DAYS[i]} values={heat[d]} max={max} hourLabel={hourLabel} />
        ))}
      </div>
    </div>
  );
}

function HeatRow({ label, values, max, hourLabel }: { label: string; values: number[]; max: number; hourLabel: (h: number) => string }) {
  return (
    <>
      <span className="self-center">{label}</span>
      {values.map((v, h) => (
        <span
          key={h}
          className="aspect-square rounded-[3px] bg-chart-soft"
          style={v ? { background: `color-mix(in srgb, var(--chart) ${Math.round(25 + (v / max) * 75)}%, var(--chart-soft))` } : undefined}
          title={`${label} ${hourLabel(h)}: ${v} open${v === 1 ? "" : "s"}`}
        />
      ))}
    </>
  );
}
