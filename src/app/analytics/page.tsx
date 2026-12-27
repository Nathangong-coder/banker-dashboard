"use client";

import { useMemo, useState } from "react";
import { BarChart3, MailOpen } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, Tabs } from "@/components/crm";
import { Card, Empty, Kpi, Select } from "@/components/ui";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { MIN_SAMPLE, funnel, rateBy, weekly, type RateRow } from "@/lib/analytics";
import { SEGMENTS, dimensionOf, dimensions, segmentOf, tierIndex, type Dimension, type Segment } from "@/lib/segments";
import { firstEmailOpens, trackedRows, trackingKpis } from "@/lib/trackingView";
import { emailRows, tagList, withTag, type RowKind } from "@/lib/emailTags";
import { AiUsagePanel } from "@/components/AiUsagePanel";
import { EmailTagTable, OwnTags } from "@/components/EmailTagAnalytics";

/**
 * Analytics (owner, 2026-11-29): what's working in your outreach (the funnel, engaged-reply rate by send time, day,
 * template, hook, bank tier, team, office, with open rates where tracked), email opens, and what the AI costs you.
 * Since 2026-12-27 the outreach numbers are built on email tags (lib/emailTags.ts): the tag filter narrows both tables.
 * docs/DESIGN.md: one header, underline tabs, numbers in a highlights strip, tables below.
 */
type Tab = "outreach" | "opens" | "ai";
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

export default function AnalyticsPage() {
  const [tab, setTab] = useState<Tab>("outreach");
  return (
    <div className="space-y-3">
      <ObjectHeader icon={<BarChart3 className="size-[18px]" />} title="Analytics" />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "outreach", label: "Outreach" },
          { id: "opens", label: "Email opens" },
          { id: "ai", label: "AI usage" },
        ]}
      />
      {tab === "outreach" && <Outreach />}
      {tab === "opens" && <Opens />}
      {tab === "ai" && <AiUsagePanel />}
    </div>
  );
}

/* ---------------- Outreach ---------------- */

type GroupId = Dimension | `seg:${Segment}`;

function Outreach() {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const targets = useStore((s) => s.targets);
  const added = useStore((s) => s.coverage.added);
  const tracking = useStore((s) => s.tracking);
  const [now] = useState(() => Date.now());
  const [group, setGroup] = useState<GroupId>("time");
  const f = useMemo(() => funnel(contacts, now), [contacts, now]);
  const weeks = useMemo(() => weekly(contacts, 12, new Date(now)), [contacts, now]);
  const opens = useMemo(() => firstEmailOpens(tracking.messages, tracking.mx), [tracking]);
  const tiers = useMemo(() => tierIndex(targets, added ?? []), [targets, added]);
  const groups: { id: GroupId; label: string }[] = [
    ...dimensions(settings).filter((d) => !d.id.startsWith("exp:") && d.id !== "wording"),
    ...SEGMENTS.filter((x) => x.id !== "none").map((x) => ({ id: `seg:${x.id}` as GroupId, label: x.label })),
  ];
  const tags = useMemo(() => tagList(settings), [settings]);
  const emails = useMemo(() => emailRows(contacts, settings, now), [contacts, settings, now]);
  const [kind, setKind] = useState<RowKind>("first");
  const [only, setOnly] = useState("");
  const onlyLabel = only.replace(/^group:/, "") === only ? tags.find((t) => t.id === only)?.label : only.slice(6);
  const people = useMemo(() => (only ? [...new Set(withTag(emails.filter((r) => r.kind === kind), only, tags).map((r) => r.contact))] : contacts), [emails, kind, only, tags, contacts]);
  const rows = useMemo(() => {
    if (group.startsWith("seg:")) {
      const seg = group.slice(4) as Segment;
      return rateBy(people, (c) => {
        const v = segmentOf(c, seg, tiers);
        return { key: v, label: v };
      }, opens, now);
    }
    return rateBy(people, (c) => dimensionOf(c, group as Dimension, { settings, templates }), opens, now);
  }, [people, group, tiers, opens, settings, templates, now]);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.sent));

  if (!f.emailed)
    return (
      <Card>
        <Empty icon={<BarChart3 className="size-5" />} title="Nothing sent yet">
          Once your first emails go out, this shows what gets replies.
        </Empty>
      </Card>
    );
  return (
    <>
      <div className="kpi-strip">
        <Kpi label="Emailed" value={f.emailed} />
        <Kpi label="Replied, still engaged" value={pct(f.engaged, f.emailed)} sub={`${f.engaged} people`} tone="good" />
        <Kpi label="Replied, then went quiet" value={f.quiet} sub={pct(f.quiet, f.emailed)} />
        <Kpi label="Chats" value={f.chatted} sub={pct(f.chatted, f.emailed)} />
        <Kpi label="Referrals" value={f.referred} />
      </div>

      <EmailTagTable rows={emails} tags={tags} opens={opens} kind={kind} setKind={setKind} only={only} setOnly={setOnly} />

      <Card className="p-4">
        <h3 className="text-[14px] font-semibold">The last 12 weeks</h3>
        <p className="text-[12px] text-muted">First emails sent (bar) and engaged replies that week (number in green).</p>
        <div className="mt-3 flex h-36 items-end gap-1.5" role="img" aria-label="Emails sent and replies per week">
          {weeks.map((w) => (
            <div key={w.week} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
              <span className="num h-4 text-[11px] text-green">{w.replies || ""}</span>
              <div className="flex w-full flex-1 items-end">
                <div className="w-full rounded-t bg-step-2" style={{ height: `${(w.sent / maxWeek) * 100}%`, minHeight: w.sent ? 2 : 0 }} title={`Week of ${w.week}: ${w.sent} sent, ${w.replies} engaged replies`} />
              </div>
              <span className="num text-[10px] text-muted">{w.week.slice(5).replace("-", "/")}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5">
          <h3 className="text-[14px] font-semibold">Engaged-reply rate by</h3>
          <Select value={group} onChange={(e) => setGroup(e.target.value as GroupId)} aria-label="Group by" className="h-8 w-auto">
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </Select>
          {onlyLabel && (
            <span className="text-[13px] text-ink-2">
              only {onlyLabel}{" "}
              <button type="button" className="font-medium text-brass-ink hover:underline" onClick={() => setOnly("")}>
                Show all
              </button>
            </span>
          )}
          <span className="ml-auto text-[12px] text-muted">Fewer than {MIN_SAMPLE} emails = too few to tell</span>
        </div>
        <RateTable rows={rows} />
      </Card>

      <OwnTags rows={emails} />
    </>
  );
}

function RateTable({ rows }: { rows: RateRow[] }) {
  if (!rows.length) return <div className="p-4 text-[13px] text-muted">No sent emails are tagged with this yet.</div>;
  const best = Math.max(...rows.filter((r) => r.sent >= MIN_SAMPLE).map((r) => r.engaged / r.sent), 0);
  return (
    <table className="w-full text-[13px]">
      <thead className="bg-subtle text-[12px] text-muted">
        <tr className="text-left">
          <th className="px-4 py-2 font-semibold">Group</th>
          <th className="px-2 py-2 text-right font-semibold">Sent</th>
          <th className="w-[40%] px-2 py-2 font-semibold">Engaged replies</th>
          <th className="px-2 py-2 text-right font-semibold">Went quiet</th>
          <th className="px-4 py-2 text-right font-semibold">Opened</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((r) => {
          const rate = r.sent ? r.engaged / r.sent : 0;
          const few = r.sent < MIN_SAMPLE;
          return (
            <tr key={r.key} className={cn(few && "text-muted")}>
              <td className="px-4 py-2">{r.label}</td>
              <td className="num px-2 py-2 text-right">{r.sent}</td>
              <td className="px-2 py-2">
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 rounded-full bg-track">
                    <div className={cn("h-2 rounded-full", !few && rate === best && best > 0 ? "bg-brass-strong" : "bg-step-2")} style={{ width: `${Math.round(rate * 100)}%` }} />
                  </div>
                  <span className="num w-20 text-right">
                    {pct(r.engaged, r.sent)} <span className="text-muted">({r.engaged})</span>
                  </span>
                </div>
              </td>
              <td className="num px-2 py-2 text-right">{r.quiet || "—"}</td>
              <td className="num px-4 py-2 text-right">{r.tracked ? pct(r.opened, r.tracked) : "—"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ---------------- Email opens ---------------- */

function Opens() {
  const contacts = useStore((s) => s.contacts);
  const tracking = useStore((s) => s.tracking);
  const on = useStore((s) => !!s.settings.tracking?.on);
  const k = useMemo(() => trackingKpis(trackedRows(tracking.messages, contacts, tracking.mx), tracking.mx), [tracking, contacts]);
  return (
    <>
      {!on && (
        <div className="rounded-lg border border-amber/30 bg-amber-soft px-3 py-2 text-[13px] text-ink-2">
          Open tracking is off. Turn on <b>Track opens</b> in{" "}
          <Link href="/settings?tab=email&sub=sending" className="font-medium text-brass-ink hover:underline">
            Settings → Email → Sending
          </Link>{" "}
          and every email Coverage puts in Gmail carries the tracking image.
        </div>
      )}
      {k.sent ? (
        <>
          <div className="kpi-strip">
            <Kpi label="Tracked emails" value={k.sent} />
            <Kpi label="Opened by a person" value={k.share !== undefined ? `${Math.round(k.share * 100)}%` : "—"} sub={`${k.opened} emails, at least`} />
            <Kpi label="Replied" value={k.replied} />
            <Kpi label="Forwarded (likely)" value={k.forwarded} />
          </div>
          <Card className="p-4 text-[13px] text-ink-2">
            Opens are a floor, not an exact count: Outlook blocks images and some mail servers open emails for a security scan. Each email&apos;s opens, places and devices are on{" "}
            <Link href="/tracking" className="font-medium text-brass-ink hover:underline">
              Email tracking
            </Link>
            , and the Outreach tab shows open rate per group.
          </Card>
        </>
      ) : (
        <Card>
          <Empty icon={<MailOpen className="size-5" />} title="No tracked emails yet">
            Emails Coverage puts in Gmail while Track opens is on show up here once they&apos;re sent.
          </Empty>
        </Card>
      )}
    </>
  );
}
