"use client";

import Link from "@/components/Link";
import { useMemo } from "react";
import { Mail, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { nextAction } from "@/lib/followups";
import { relationshipItem } from "@/lib/reminders";
import { LABELS } from "@/lib/digestFormat";
import type { Contact } from "@/lib/types";
import { relDays } from "@/lib/util";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { ToVerifyLink } from "@/components/ToVerify";
import { WorkbookEmpty } from "@/components/WorkbookControls";
import { ConfirmTopBanks, GetStarted, RecruitingCycles } from "@/components/RecruitingHome";
import { PhoneHome } from "@/components/PhoneHome";
import { usePhone } from "@/lib/usePhone";
import { FunnelCard, PieCards, ProcessStrip, StatCards, TopBanks, WeeklyCharts, useHomeBanks, useHomeData } from "@/components/HomeDashboard";

function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const first = name.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Tone = "green" | "blue" | "brass" | "amber" | "neutral" | "red";
interface TonightRow {
  c: Contact;
  label: string;
  tone: Tone;
  href: string;
  rank: number;
  when?: Date;
}

/** Relationship items first (same order as the 9 PM text), then follow-ups, then drafts waiting to go out. */
const RELATIONSHIP: Record<string, { tone: Tone; href: string }> = {
  [LABELS.thankToday]: { tone: "green", href: "/followups" },
  [LABELS.infoSession]: { tone: "brass", href: "/info-sessions" },
  [LABELS.thankOwed]: { tone: "green", href: "/followups" },
  [LABELS.replyOwed]: { tone: "blue", href: "/followups" },
  [LABELS.checkIn]: { tone: "neutral", href: "/followups" },
};
const RANK = Object.keys(RELATIONSHIP);

/** The dashboard at "/" (a first-time visitor sees the landing page there instead: HomeSwitch.tsx). */
export function HomePage() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const meta = useStore((s) => s.workbook);
  const profileName = useStore((s) => s.settings.profile.name);
  const onboarding = useStore((s) => s.settings.onboarding);
  // Anyone who has started setup (or opened the checklist from the ? button) gets the cards; the owner's account never has.
  const setUp = !!onboarding;
  const homeBanks = useHomeBanks();
  const { weeks, stages } = useHomeData();

  const tonight = useMemo(() => {
    const now = new Date();
    const day = localDay(now);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const rows: TonightRow[] = [];
    for (const c of contacts) {
      const it = relationshipItem(c, day, end);
      if (it && RELATIONSHIP[it.label]) {
        rows.push({ c, label: it.label, ...RELATIONSHIP[it.label], rank: RANK.indexOf(it.label) });
        continue;
      }
      const a = nextAction(c, fu, banks[`${c.bank}|${c.region}`]);
      if (!a.isDue) continue;
      if (a.kind === "follow_up") rows.push({ c, label: a.label, tone: "amber", href: "/followups", rank: 10, when: a.due });
      else if (a.kind === "move_on") rows.push({ c, label: a.label, tone: "neutral", href: "/followups", rank: 11, when: a.due });
      else if (a.kind === "send") rows.push({ c, label: a.label, tone: "brass", href: "/drafts", rank: 12 });
    }
    return rows.sort((x, y) => x.rank - y.rank || (x.when?.getTime() ?? 0) - (y.when?.getTime() ?? 0));
  }, [contacts, banks, fu]);

  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const title = greeting(profileName);
  // A phone gets the four things people do on the go (components/PhoneHome.tsx); the charts stay on the computer.
  const phone = usePhone();
  if (phone) return <PhoneHome title={title} />;

  if (!meta && contacts.length === 0) {
    // Set up (or the guided setup skipped): the checklist and your cycles, with the spreadsheet as one optional way in.
    if (setUp)
      return (
        <>
          <PageHeader title={title} sub={`${today} · Your IB networking pipeline in one place.`} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <GetStarted />
            <RecruitingCycles />
          </div>
        </>
      );
    return (
      <>
        <PageHeader title={title} sub={`${today} · Your IB networking pipeline in one place.`} />
        <WorkbookEmpty />
      </>
    );
  }

  const n = tonight.length;

  return (
    <>
      <PageHeader
        title={title}
        sub={
          <>
            {today} · {n ? `${n} thing${n === 1 ? "" : "s"} need${n === 1 ? "s" : ""} you tonight` : "Nothing needs you tonight"}
          </>
        }
        right={
          <>
            <Link href="/find" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-2 bg-panel px-3.5 text-[13.5px] font-medium whitespace-nowrap text-ink hover:border-muted/60 hover:bg-subtle">
              <Search className="size-3.5" /> Find people
            </Link>
            <Link href="/drafts" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brass-strong px-3.5 text-[13.5px] font-medium whitespace-nowrap text-white hover:bg-brass-hover">
              <Mail className="size-3.5" /> Draft emails
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <ConfirmTopBanks />
        <ToVerifyLink />
        <StatCards banks={homeBanks} weeks={weeks} stages={stages} />
        <ProcessStrip banks={homeBanks} />
        <PieCards banks={homeBanks} stages={stages} />
        <WeeklyCharts weeks={weeks} />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <TopBanks banks={homeBanks} />
          <div className="flex min-w-0 flex-col gap-3">
            <Card>
              <CardHeader
                title="Tonight"
                sub="Thank-yous, replies you owe, follow-ups due and drafts waiting to go out"
                right={
                  <Link href="/followups" className="text-[12.5px] font-medium text-brass-ink hover:underline">
                    All follow-ups
                  </Link>
                }
              />
              {n === 0 ? (
                <div className="px-5 py-12 text-center text-[13px] text-muted">
                  Nothing due tonight.{" "}
                  <Link href="/find" className="font-medium text-brass-ink hover:underline">
                    Find more people
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {tonight.slice(0, 8).map(({ c, label, tone, href, when }) => (
                    <li key={c.id} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <Badge tone={tone}>{label}</Badge>
                          <span className="truncate text-[13.5px] font-medium text-ink">{c.name}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[12px] text-muted">
                          {[c.position, c.bank && `${c.bank}${c.region !== "Other" ? ` (${c.region})` : ""}`, when && `due ${relDays(when)}`].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </div>
                      <Link href={href} className="inline-flex h-7 shrink-0 items-center rounded-lg border border-line-2 bg-panel px-2.5 text-[12.5px] font-medium text-ink hover:border-muted/60 hover:bg-subtle">
                        Open
                      </Link>
                    </li>
                  ))}
                  {n > 8 && (
                    <li className="px-5 py-2.5 text-[12.5px] text-muted">
                      <Link href="/followups" className="font-medium text-brass-ink hover:underline">
                        {n - 8} more
                      </Link>
                    </li>
                  )}
                </ul>
              )}
            </Card>

            <FunnelCard stages={stages} />
          </div>
        </div>
        {setUp && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 empty:hidden lg:grid-cols-2">
            <RecruitingCycles />
            <GetStarted />
          </div>
        )}
      </div>
    </>
  );
}
