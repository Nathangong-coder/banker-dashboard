"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SmartReplyFlow } from "@/components/SmartReplyFlow";

/** Smart reply: who wrote back → what they said → a draft to check → your Gmail drafts. ?id=<contact> opens on them. */
export default function SmartReplyPage() {
  return (
    <Suspense>
      <Flow />
    </Suspense>
  );
}

function Flow() {
  const id = useSearchParams().get("id") ?? "";
  // Another person's link while the page is open starts over on them.
  return <SmartReplyFlow key={id} start={id} />;
}
