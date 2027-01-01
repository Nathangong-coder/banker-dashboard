"use client";

import { useMemo } from "react";
import Link from "@/components/Link";
import { buildRecords, hasApplied, howKnown } from "@/lib/appRecords";
import { canonBank } from "@/lib/banks";
import { targetSummer } from "@/lib/programs";
import { useStore } from "@/lib/store";
import { dateFormat } from "@/lib/util";

/**
 * The Process tracker's answer to "which banks did I apply to today?" (owner, 2027-01-01): today's applications and the
 * last 7 days', each with how Coverage knows, from the same records as Applications → Status (lib/appRecords.ts).
 */
const day = dateFormat("en-US", { month: "short", day: "numeric" });
const DAY = 86_400_000;

export function AppliedLately() {
  const jobs = useStore((s) => s.apply.jobs);
  const targets = useStore((s) => s.targets);
  const board = useStore((s) => s.coverage.processAt);
  const gradDate = useStore((s) => s.apply.profile.gradDate);
  const year = useStore((s) => s.settings.profile.year);
  const { all, today, week } = useMemo(() => {
    const recs = buildRecords({
      jobs,
      sheetApps: targets.filter((t) => t.applied?.length).map((t) => ({ firm: t.name, apps: t.applied! })),
      board: board ?? {},
      bankNames: Object.fromEntries(targets.map((t) => [canonBank(t.name), t.name])),
      targetSummer: targetSummer([gradDate, year]),
    }).filter(hasApplied);
    const start = new Date().setHours(0, 0, 0, 0);
    const dated = recs.filter((r) => r.submittedAt).sort((a, b) => b.submittedAt!.localeCompare(a.submittedAt!));
    return { all: recs.length, today: dated.filter((r) => Date.parse(r.submittedAt!) >= start), week: dated.filter((r) => Date.parse(r.submittedAt!) < start && Date.parse(r.submittedAt!) >= start - 6 * DAY) };
  }, [jobs, targets, board, gradDate, year]);
  if (!all) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-1 text-[13px] text-ink-2">
      <span>
        <span className="font-semibold text-ink">Applied today: </span>
        {today.length ? today.map((r) => `${r.firm} (${howKnown(r)})`).join(", ") : "none found"}
      </span>
      {week.length > 0 && (
        <span>
          <span className="font-semibold text-ink">Last 7 days: </span>
          {week.slice(0, 6).map((r) => `${r.firm} ${day(r.submittedAt!)}`).join(", ")}
          {week.length > 6 && `, +${week.length - 6} more`}
        </span>
      )}
      <Link href="/applications?tab=status&view=applied" className="font-medium whitespace-nowrap text-brass-ink hover:underline">
        {all === 1 ? "Your application" : `All ${all} applications`}
      </Link>
    </p>
  );
}
