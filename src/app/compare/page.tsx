"use client";

import { Scale } from "lucide-react";
import { ObjectHeader } from "@/components/crm";
import { Comparison } from "@/components/Compare";

/** Comparison (owner, 2026-12-27): real once enough students share; see lib/compare.ts. */
export default function ComparePage() {
  return (
    <div className="space-y-3">
      <ObjectHeader icon={<Scale className="size-[18px]" />} title="Comparison" />
      <Comparison />
    </div>
  );
}
