"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3 } from "lucide-react";
import { ObjectHeader, Tabs } from "@/components/crm";
import Link from "@/components/Link";
import { Card, Empty } from "@/components/ui";
import { AiUsagePanel } from "@/components/AiUsagePanel";
import { RepliesAndOpens, type Page } from "@/components/EmailAnalytics";
import { wasSent } from "@/lib/experiments";
import { useStore } from "@/lib/store";

/**
 * Analytics (owner, 2026-11-29; rebuilt 2026-12-27, split 2027-01-01): what gets your cold emails answered, the same for your
 * thank-yous, every email you send side by side (components/EmailAnalytics.tsx), and what the AI costs you. `?tab=` opens one.
 */
const TABS: { id: Page | "ai"; label: string }[] = [
  { id: "cold", label: "Cold emails" },
  { id: "thanks", label: "Thank-yous" },
  { id: "all", label: "All emails" },
  { id: "ai", label: "AI usage" },
];

export default function AnalyticsPage() {
  return (
    <Suspense>
      <Analytics />
    </Suspense>
  );
}

function Analytics() {
  const router = useRouter();
  const asked = useSearchParams().get("tab");
  const tab = TABS.find((t) => t.id === asked)?.id ?? "cold";
  const sent = useStore((s) => s.contacts.some((c) => wasSent(c) || !!c.emailTags?.emails.length));
  return (
    <div className="space-y-3">
      <ObjectHeader
        icon={<BarChart3 className="size-[18px]" />}
        title="Analytics"
        actions={
          <Link href="/compare" className="flex h-8 items-center rounded border border-line-2 bg-panel px-3 text-[13px] text-brass-ink hover:bg-hover">
            Compare with other students
          </Link>
        }
      />
      <Tabs value={tab} onChange={(id) => router.replace(id === "cold" ? "/analytics" : `/analytics?tab=${id}`, { scroll: false })} tabs={TABS} />
      {tab === "ai" ? (
        <AiUsagePanel />
      ) : sent ? (
        <RepliesAndOpens key={tab} page={tab} />
      ) : (
        <Card>
          <Empty icon={<BarChart3 className="size-5" />} title="Nothing sent yet">
            Once your first emails go out, this shows which ones get opened and answered.
          </Empty>
        </Card>
      )}
    </div>
  );
}
