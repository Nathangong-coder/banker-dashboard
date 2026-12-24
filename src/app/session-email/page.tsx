"use client";

import { QuickEmail } from "@/components/QuickEmail";

/** The email after an info session: a first email to someone you met, from your template (components/QuickEmail.tsx). */
export default function SessionEmailPage() {
  return <QuickEmail mode="session" />;
}
