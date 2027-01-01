"use client";

import Link from "@/components/Link";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, Star } from "lucide-react";
import { coldPath } from "@/lib/emailInsights";
import { emailRows } from "@/lib/emailTags";
import { useStore } from "@/lib/store";
import { healthColor } from "@/lib/bankHealth";
import { BANK_TYPES, bankTypeOf } from "@/lib/bankTypes";
import { columnsOf } from "@/lib/processTracker";
import { HEALTH_BUCKETS, PERSON_STAGES, healthBucket, personStage, weeklyActivity, type PersonStage, type WeekRow } from "@/lib/homeStats";
import { cn, dateFormat, fmtDate } from "@/lib/util";
import { Card, CardHeader } from "@/components/ui";
import { Pie, Sparkline, StackedBars, Swatch } from "@/components/charts";
import { useBankViews, type BankView } from "@/components/useBankViews";

/**
 * Home = a data dashboard (owner, 2026-12-20: "look more like Process and have pie charts and more graphs"). The
 * Process tracker's steps and bank colors on top, then pies (banks by how it's going, people by stage, banks by type),
 * weekly activity, the funnel and your top banks. Everything is derived; nothing new is stored.
 */

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const weekTick = (b: string) => tickDay(Number(b));
const tickDay = dateFormat(undefined, { month: "numeric", day: "numeric" });
const weekTitle = (b: string) => `Week of ${fmtDate(new Date(Number(b)))}`;

/** The banks on this cycle's Process board (same filter as /process, "Other firms" left out). */
export function useHomeBanks(): BankView[] {
  const { views } = useBankViews(false);
  return useMemo(() => views.filter((v) => v.inCycle && !v.other), [views]);
}

/* ---------- stat cards ---------- */

export function StatCards({ banks, weeks, stages }: { banks: BankView[]; weeks: WeekRow[]; stages: PersonStage[] }) {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const s = useMemo(() => {
    // The same people as Analytics → Cold emails: an answer to a thank-you or a holiday note isn't a reply to your outreach.
    const cold = coldPath(emailRows(contacts, settings));
    const talked = stages.filter((x) => x === "Talked" || x === "Referred you").length;
    const started = banks.filter((b) => b.health.score !== null).length;
    return { emailed: cold.emailed, answered: cold.replied, talked, referrals: contacts.filter((c) => c.referral).length, started };
  }, [contacts, settings, banks, stages]);
  const sent = weeks.map((w) => w.first + w.followUps);
  const thisWeek = sent.at(-1) ?? 0;
  const lastWeek = sent.at(-2) ?? 0;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Emails this week" value={thisWeek} sub={lastWeek || thisWeek ? `${lastWeek} last week` : "None in two weeks"} href="/followups">
        <Sparkline values={sent} />
      </Stat>
      <Stat label="Reply rate" value={s.emailed ? `${pct(s.answered, s.emailed)}%` : "—"} sub={`${s.answered} of ${s.emailed} people emailed cold`} href="/analytics">
        <Sparkline values={weeks.map((w) => w.replies)} color="var(--chart-3)" />
      </Stat>
      <Stat label="People talked to" value={s.talked} sub={plural(s.referrals, "referral")} href="/rolodex">
        <Sparkline values={weeks.map((w) => w.chats)} color="var(--chart-4)" />
      </Stat>
      <Stat label="Banks started" value={`${s.started}/${banks.length}`} sub={`${banks.length - s.started} not started`} href="/process">
        <Meter value={banks.length ? s.started / banks.length : 0} />
      </Stat>
    </div>
  );
}

function Stat({ label, value, sub, href, children }: { label: string; value: ReactNode; sub: ReactNode; href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-panel p-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:border-line-2">
      <span className="flex items-center justify-between text-[12px] text-muted">
        {label}
        <ChevronRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </span>
      <span className="num text-[24px] leading-tight font-semibold text-ink">{value}</span>
      <span className="truncate text-[12px] text-muted">{sub}</span>
      <div className="mt-auto pt-1">{children}</div>
    </Link>
  );
}

function Meter({ value }: { value: number }) {
  return (
    <div className="flex h-9 items-end">
      <div className="h-2 w-full overflow-hidden rounded-full bg-track" role="img" aria-label={`${Math.round(value * 100)}%`}>
        <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${value * 100}%` }} />
      </div>
    </div>
  );
}

/* ---------- the Process steps ---------- */

export function ProcessStrip({ banks }: { banks: BankView[] }) {
  const coverage = useStore((s) => s.coverage);
  const cols = columnsOf(coverage);
  const byCol = cols.map((c) => {
    const list = banks.filter((b) => b.column.id === c.id).sort((a, b) => Number(b.starred) - Number(a.starred) || a.topRank - b.topRank || b.u.score - a.u.score);
    return { col: c, list };
  });
  return (
    <Card>
      <CardHeader
        title="Your process"
        sub={`${plural(banks.length, "bank")} on this cycle's board, by step. Colors are how it's going.`}
        right={
          <Link href="/process" className="text-[12.5px] font-medium text-brass-ink hover:underline">
            Open Process tracker
          </Link>
        }
      />
      <ol className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 xl:grid-cols-7">
        {byCol.map(({ col, list }, i) => (
          <li key={col.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-subtle/60 p-2">
            <div className="flex items-center gap-2">
              <span className="num grid size-5 shrink-0 place-items-center rounded-full bg-navy text-[11px] font-medium text-white">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink" title={col.hint}>
                {col.label}
              </span>
            </div>
            <span className="num text-[22px] leading-none font-semibold text-ink">{list.length}</span>
            <HealthBar banks={list} />
            <ul className="flex flex-col gap-1">
              {list.slice(0, 3).map((b) => {
                const hc = healthColor(b.color);
                return (
                  <li key={b.r.key}>
                    <Link
                      href={`/bank?key=${encodeURIComponent(b.r.key)}`}
                      className="flex min-w-0 items-center gap-1 rounded-md border border-line px-1.5 py-1 text-[11.5px] hover:border-line-2"
                      style={{ background: hc.bg, color: hc.fg }}
                      title={b.health.why}
                    >
                      {b.starred && <Star className="size-3 shrink-0 fill-brass text-brass" aria-label="Top 10" />}
                      <span className="min-w-0 truncate font-medium">{b.r.name}</span>
                    </Link>
                  </li>
                );
              })}
              {list.length > 3 && (
                <li className="px-1 text-[11.5px] text-muted">
                  <Link href="/process" className="hover:underline">
                    +{list.length - 3} more
                  </Link>
                </li>
              )}
            </ul>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** A thin bar split by the health buckets of these banks. */
function HealthBar({ banks }: { banks: BankView[] }) {
  const parts = HEALTH_BUCKETS.map((h) => ({ ...h, n: banks.filter((b) => healthBucket(b.color, b.health.referrals) === h.key).length })).filter((p) => p.n);
  return (
    <span className="flex h-2 gap-[2px] overflow-hidden rounded-[2px]" role="img" aria-label={parts.map((p) => `${p.n} ${p.label.toLowerCase()}`).join(", ") || "No banks"}>
      {parts.length ? (
        parts.map((p) => <span key={p.key} className="h-full border border-line first:rounded-l-[2px] last:rounded-r-[2px]" style={{ flex: p.n, background: healthColor(p.score).bg }} />)
      ) : (
        <span className="h-full flex-1 bg-track" />
      )}
    </span>
  );
}

/* ---------- pies ---------- */

interface Slice {
  key: string;
  label: string;
  color: string;
  value: number;
}

function PieCard({ title, sub, slices, unit, href, link }: { title: string; sub: string; slices: Slice[]; unit: string; href: string; link: string }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader
        title={title}
        sub={sub}
        right={
          <Link href={href} className="text-[12.5px] font-medium text-brass-ink hover:underline">
            {link}
          </Link>
        }
      />
      <div className="flex flex-wrap items-center justify-center gap-4 p-4">
        <Pie
          slices={slices}
          format={(v) => String(v)}
          size={148}
          center={
            <>
              <span className="num text-[20px] font-semibold text-ink">{total}</span>
              <span className="text-[11px] text-muted">{unit}</span>
            </>
          }
        />
        <table className="min-w-0 flex-1 basis-[150px] text-[12.5px]">
          <tbody>
            {slices.map((s) => (
              <tr key={s.key} className={cn(!s.value && "text-muted")}>
                <td className="py-0.5 pr-2">
                  <span className="flex items-center gap-1.5">
                    <Swatch color={s.color} />
                    <span className="truncate text-ink-2">{s.label}</span>
                  </span>
                </td>
                <td className="num py-0.5 text-right text-ink">{s.value}</td>
                <td className="num w-10 py-0.5 text-right text-muted">{pct(s.value, total)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function PieCards({ banks, stages }: { banks: BankView[]; stages: PersonStage[] }) {
  const coverage = useStore((s) => s.coverage);
  const health = HEALTH_BUCKETS.map((h) => ({
    key: h.key,
    label: h.label,
    // The empty bucket is white on Process; on a ring that would vanish, so it gets the neutral line color.
    color: h.score === null ? "var(--line-2)" : healthColor(h.score).bg,
    value: banks.filter((b) => healthBucket(b.color, b.health.referrals) === h.key).length,
  }));
  const people = PERSON_STAGES.map((st, i) => ({
    key: st,
    label: st,
    color: st === "Moved on" ? "var(--line-2)" : `var(--chart-${i + 1})`,
    value: stages.filter((x) => x === st).length,
  }));
  // Color follows the type (its place in BANK_TYPES), never its rank; a 9th type folds into "Other".
  const counts = new Map<string, number>();
  for (const b of banks) {
    const t = bankTypeOf(b.r, coverage);
    const k = BANK_TYPES.indexOf(t) < 8 && t !== "Other firms" ? t : "Other";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const types = [...BANK_TYPES.filter((t) => t !== "Other firms").slice(0, 8), "Other"]
    .map((t, i) => ({ key: t, label: t, color: t === "Other" ? "var(--line-2)" : `var(--chart-${i + 1})`, value: counts.get(t) ?? 0 }))
    .filter((s) => s.value);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 xl:grid-cols-3">
      <PieCard title="Banks by how it's going" sub="The Process tracker's colors" slices={health} unit="banks" href="/process" link="Process" />
      <PieCard title="People by stage" sub="Where everyone on your list stands" slices={people} unit="people" href="/rolodex" link="Rolodex" />
      <PieCard title="Banks by type" sub="Your board, by kind of firm" slices={types} unit="banks" href="/coverage" link="Coverage map" />
    </div>
  );
}

/* ---------- weekly activity ---------- */

export function WeeklyCharts({ weeks }: { weeks: WeekRow[] }) {
  const buckets = weeks.map((w) => String(w.start));
  const emails = [
    { key: "first", label: "First emails", color: "var(--chart-1)", values: weeks.map((w) => w.first) },
    { key: "fu", label: "Follow-ups", color: "var(--chart-2)", values: weeks.map((w) => w.followUps) },
  ];
  const back = [
    { key: "replies", label: "Replies", color: "var(--chart-3)", values: weeks.map((w) => w.replies) },
    { key: "chats", label: "Chats", color: "var(--chart-4)", values: weeks.map((w) => w.chats) },
  ];
  const total = (s: typeof emails) => s.reduce((a, x) => a + x.values.reduce((b, v) => b + v, 0), 0);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
      {[
        { title: "Emails sent per week", series: emails, sub: `${total(emails)} in the last ${weeks.length} weeks` },
        { title: "Replies and chats per week", series: back, sub: `${total(back)} in the last ${weeks.length} weeks` },
      ].map((ch) => (
        <Card key={ch.title} className="min-w-0">
          <CardHeader
            title={ch.title}
            sub={ch.sub}
            right={
              <span className="flex flex-wrap gap-3 text-[12px] text-ink-2">
                {ch.series.map((s) => (
                  <span key={s.key} className="flex items-center gap-1.5">
                    <Swatch color={s.color} /> {s.label}
                  </span>
                ))}
              </span>
            }
          />
          <div className="p-4">
            <StackedBars buckets={buckets} series={ch.series} format={(v) => String(Math.round(v))} tick={weekTick} title={weekTitle} height={168} />
          </div>
        </Card>
      ))}
    </div>
  );
}

/* ---------- funnel ---------- */

export function FunnelCard({ stages }: { stages: PersonStage[] }) {
  const n = (...xs: string[]) => stages.filter((s) => xs.includes(s)).length;
  const steps = [
    { label: "On your list", value: stages.length },
    { label: "Emailed", value: stages.length - n("Not emailed") },
    { label: "Replied", value: n("Replied", "Talked", "Referred you") },
    { label: "Talked", value: n("Talked", "Referred you") },
    { label: "Referred you", value: n("Referred you") },
  ];
  const top = Math.max(1, steps[0].value);
  return (
    <Card className="min-w-0">
      <CardHeader title="Funnel" sub="Each step as a share of the one before" />
      <ol className="space-y-3 p-4">
        {steps.map((s, i) => (
          <li key={s.label} className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3">
            <span className="text-[12.5px] text-ink-2">{s.label}</span>
            <div className="h-3 overflow-hidden rounded-[3px] bg-track">
              <div className="h-full rounded-[3px] bg-[var(--chart-1)]" style={{ width: `${(s.value / top) * 100}%`, minWidth: s.value ? 4 : 0, opacity: 1 - i * 0.14 }} />
            </div>
            <span className="num w-20 text-right text-[12.5px] text-ink">
              {s.value}
              {i > 0 && <span className="ml-1.5 text-muted">{pct(s.value, steps[i - 1].value)}%</span>}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/* ---------- top banks ---------- */

export function TopBanks({ banks }: { banks: BankView[] }) {
  const coverage = useStore((s) => s.coverage);
  const cols = columnsOf(coverage);
  const label = (id: string) => cols.find((c) => c.id === id)?.label ?? id;
  const list = [...banks].sort((a, b) => a.topRank - b.topRank || b.u.score - a.u.score).slice(0, 10);
  return (
    <Card className="min-w-0">
      <CardHeader
        title={list.some((b) => b.topRank < 99) ? "Your top banks" : "Most urgent banks"}
        sub="Step, how it's going, and the numbers behind it"
        right={
          <Link href="/coverage" className="text-[12.5px] font-medium text-brass-ink hover:underline">
            All banks
          </Link>
        }
      />
      {list.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-subtle text-left text-[12px] text-muted">
              <tr>
                <th className="px-4 py-2 font-semibold">Bank</th>
                <th className="px-2 py-2 font-semibold max-sm:hidden">Step</th>
                <th className="px-2 py-2 text-right font-semibold">Emailed</th>
                <th className="px-2 py-2 text-right font-semibold">Replies</th>
                <th className="px-4 py-2 text-right font-semibold">Chats</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((b) => {
                const hc = healthColor(b.color);
                return (
                  <tr key={b.r.key} className="hover:bg-subtle">
                    <td className="max-w-[220px] px-4 py-2">
                      <Link href={`/bank?key=${encodeURIComponent(b.r.key)}`} className="flex min-w-0 items-center gap-2 font-semibold text-ink hover:underline" title={b.health.why}>
                        <span className="size-3 shrink-0 rounded-[3px] border border-line-2" style={{ background: hc.bg }} aria-hidden />
                        <span className="truncate">{b.r.name}</span>
                        {b.starred && <Star className="size-3 shrink-0 fill-brass text-brass" aria-label="Top 10" />}
                      </Link>
                      <div className="truncate pl-5 text-[11.5px] text-muted">{b.health.why}</div>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-ink-2 max-sm:hidden">{label(b.column.id)}</td>
                    <td className="num px-2 py-2 text-right">{b.health.emailed}</td>
                    <td className="num px-2 py-2 text-right">{b.health.replies}</td>
                    <td className="num px-4 py-2 text-right">{b.health.chats}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-4 py-8 text-center text-[12.5px] text-muted">No banks on your board yet.</div>
      )}
    </Card>
  );
}

/** Weekly rows and each person's stage, worked out once per contacts change ("now" = when the page opened). */
export function useHomeData(): { weeks: WeekRow[]; stages: PersonStage[] } {
  const contacts = useStore((s) => s.contacts);
  const [now] = useState(() => Date.now());
  return useMemo(() => ({ weeks: weeklyActivity(contacts, now, 12), stages: contacts.map((c) => personStage(c, now)) }), [contacts, now]);
}
