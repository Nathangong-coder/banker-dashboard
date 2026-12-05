"use client";

import { Mail } from "lucide-react";
import { useStore } from "@/lib/store";
import { bankGmailUrl, officeGmailUrl } from "@/lib/gmailLabels";

const NONE: string[] = [];

/**
 * Links into Gmail's label views (owner, 2026-12-04: "tag each bank's emails… so I can easily search for them when I
 * click a button"). They open the IB/Bank/<bank> label (bankers + applications) or a desk's IB/<office>/Bank/<bank>
 * label, using the bank's name from your own labels when you have one. Labels go on from Gmail labels (Preview → Apply,
 * or Keep up to date) and on every batch Coverage schedules.
 */
export function BankGmailButton({ bank }: { bank: string }) {
  const known = useStore((s) => s.settings.labels?.known) ?? NONE;
  return (
    <a
      href={bankGmailUrl(bank, known)}
      target="_blank"
      rel="noopener noreferrer"
      title={`Every email with ${bank} in Gmail: bankers and applications (label IB/Bank/…). New labels go on from Gmail labels.`}
      className="inline-flex h-8 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover"
    >
      <Mail className="size-3.5" aria-hidden="true" />
      Open in Gmail
    </a>
  );
}

/** A desk's emails in Gmail: the bankers you've emailed at this bank's office. */
export function OfficeGmailLink({ bank, office }: { bank: string; office: string }) {
  const known = useStore((s) => s.settings.labels?.known) ?? NONE;
  return (
    <a
      href={officeGmailUrl(bank, office, known)}
      target="_blank"
      rel="noopener noreferrer"
      title={`Who you've emailed at ${bank} ${office}, in Gmail (label IB/${office === "Texas" ? "TX" : office}/Bank/…)`}
      className="inline-flex items-center gap-1 text-[12px] font-medium text-brass-ink hover:underline"
    >
      <Mail className="size-3" aria-hidden="true" />
      Gmail
    </a>
  );
}
