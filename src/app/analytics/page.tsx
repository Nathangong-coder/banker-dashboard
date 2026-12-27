"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { ObjectHeader, Tabs } from "@/components/crm";
import { Card, Empty } from "@/components/ui";
import { AiUsagePanel } from "@/components/AiUsagePanel";
import { RepliesAndOpens } from "@/components/EmailAnalytics";
import { wasSent } from "@/lib/experiments";
import { useStore } from "@/lib/store";

/**
 * Analytics (owner, 2026-11-29; rebuilt 2026-12-27): what gets your emails opened and answered, one section per question
 * (components/EmailAnalytics.tsx), and what the AI costs you.
 */
type Tab = "emails" | "ai";

export default function AnalyticsPage() {
  const [tab, setTab] = useState<Tab>("emails");
  const sent = useStore((s) => s.contacts.some(wasSent));
  return (
    <div className="space-y-3">
      <ObjectHeader icon={<BarChart3 className="size-[18px]" />} title="Analytics" />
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
