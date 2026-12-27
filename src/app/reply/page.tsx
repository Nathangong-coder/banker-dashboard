"use client";

import { Suspense } from "react";
import { ReplyWaiting } from "@/components/ReplyWaiting";

/** Where an alert on your phone opens: one banker's email and your reply to check (?i=<id>). */
export default function ReplyPage() {
  return (
    <Suspense>
      <ReplyWaiting />
    </Suspense>
  );
}
