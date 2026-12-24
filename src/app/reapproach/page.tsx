"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarClock, RefreshCcwDot } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, Tabs } from "@/components/crm";
import { Notice } from "@/components/FollowupsUi";
import { ReapproachBanks } from "@/components/ReapproachBanks";
import { ReapproachTimes } from "@/components/ReapproachTimes";
import { ReapproachWording } from "@/components/ReapproachWording";
import { useSilentBanks } from "@/components/useSilentBanks";
import { nextGoodStart } from "@/lib/sendTiming";
import { useStore } from "@/lib/store";
import { dateFormat } from "@/lib/util";

type View = "banks" | "times" | "wording";
const long = dateFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

/**
 * Re-approach (owner, 2026-12-24, "Plan 2 with timing"): banks that never answered and the one thing to change at each,
 * which days and hours work by kind of bank, and new follow-up wording tested against yours.
 */
export default function ReapproachPage() {
  return (
    <Suspense>
      <Reapproach />
    </Suspense>
  );
}

function Reapproach() {
  const { silent, index } = useSilentBanks();
  const tracking = useStore((s) => !!s.settings.tracking?.on);
  const params = useSearchParams();
  const [bank] = useState(() => params.get("bank") ?? undefined);
  const [view, setView] = useState<View>(() => {
    const v = params.get("view");
    return v === "times" || v === "wording" ? v : "banks";
  });
  const [today] = useState(() => new Date());
  const resume = useMemo(() => nextGoodStart(today), [today]);
  const act = silent.filter((b) => b.move !== "wait").length;
  return (
    <>
      <ObjectHeader icon={<RefreshCcwDot className="size-5" />} title="Re-approach" sub="Banks that never answered, and what to change at each." />
      <Tabs<View>
        className="my-3"
        value={view}
        onChange={setView}
        tabs={[
          { id: "banks", label: "Silent banks", count: act },
          { id: "times", label: "Best times" },
          { id: "wording", label: "Wording" },
        ]}
      />
      {view === "banks" && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {resume && <Notice icon={<CalendarClock />}>Most bankers are away over the holiday. Suggested times start {long(resume)}.</Notice>}
          {!tracking && silent.length > 0 && (
            <Notice
              action={
                <Link href="/settings?tab=email&sub=sending" className="font-medium text-brass-ink hover:underline">
                  Turn it on
                </Link>
              }
            >
              Open tracking is off, so these go by emails and answers only. With it on, Coverage can tell &ldquo;they never saw it&rdquo; from &ldquo;they read it and didn&apos;t answer&rdquo;.
            </Notice>
          )}
          <ReapproachBanks silent={silent} focus={bank} onWording={() => setView("wording")} />
        </div>
      )}
      {view === "times" && <ReapproachTimes index={index} />}
      {view === "wording" && <ReapproachWording index={index} />}
    </>
  );
}
