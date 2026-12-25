"use client";

import { QuickEmail } from "@/components/QuickEmail";
import { useEmailFlow } from "@/lib/emailFlow";

/**
 * Thank-you email (components/QuickEmail.tsx). In the Together view (lib/emailFlow.ts) it also covers the email after
 * an info session (who → coffee chat or info session); in the Separate view it's chats only.
 */
export default function ThankYouPage() {
  const flow = useEmailFlow();
  return <QuickEmail key={flow} mode={flow === "together" ? "any" : "chat"} />;
}
