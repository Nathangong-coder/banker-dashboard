"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { ObjectHeader, Tabs } from "@/components/crm";
import Link from "@/components/Link";
import { Card, Empty } from "@/components/ui";
import { AiUsagePanel } from "@/components/AiUsagePanel";
import { RepliesAndOpens } from "@/components/EmailAnalytics";
import { wasSent } from "@/lib/experiments";
import { useSession } from "@/lib/session";
import { useStore } from "@/lib/store";

/**
 * Analytics (owner, 2026-11-29; rebuilt 2026-12-27): what gets your emails opened and answered, one section per question
 * (components/EmailAnalytics.tsx), and what the AI costs you.
 */
type Tab = "emails" | "ai";

export default function AnalyticsPage() {
  const [tab, setTab] = useState<Tab>("emails");
  const sent = useStore((s) => s.contacts.some(wasSent));
  // Made-up numbers so far (lib/compare.ts): friends with an account shouldn't take them for real ones.
  const preview = useSession((s) => s.mode === "demo" || !!s.user?.role);
  return (
    <div className="space-y-3">
      <ObjectHeader
        icon={<BarChart3 className="size-[18px]" />}
        title="Analytics"
        actions={
          preview && (
            <Link href="/compare" className="flex h-8 items-center rounded border border-line-2 bg-panel px-3 text-[13px] text-brass-ink hover:bg-hover">
              Compare with others (preview)
            </Link>
          )
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "emails", label: "Replies & opens" },
          { id: "ai", label: "AI usage" },
        ]}
      />
      {tab === "ai" ? (
        <AiUsagePanel />
      ) : sent ? (
        <RepliesAndOpens />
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
