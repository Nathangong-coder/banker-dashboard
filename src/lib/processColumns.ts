/** The Process tracker's steps, on their own so the server can read them too (lib/processTracker.ts re-exports). */
/**
 * Process tracker (owner, 2026-11-21): every bank you're working on, dragged between columns that follow a recruiting
 * process (Watching → Networking → Applied / HireVue → First round → Superday → Offer, or Closed). Pure.
 *
 * Where a bank sits: the column you dragged it to (`coverage.processAt`), else a guess from what's known: an
 * interview on Applications → First round, an offer → Offer, rejected / withdrawn → Closed, an application in →
 * Applied, anyone emailed → Networking, else Watching. An interview on your calendar counts like one on Applications
 * (lib/meetings.ts, owner 2026-12-24); a superday there puts the bank at Superday.
 */
export interface ProcessColumn {
  id: string;
  label: string;
  /** One line under the column title. */
  hint?: string;
}

export const PROCESS_COLUMNS: ProcessColumn[] = [
  { id: "watching", label: "Watching", hint: "On your list, nothing started" },
  { id: "networking", label: "Networking", hint: "Emails and chats" },
  { id: "applied", label: "Applied / HireVue", hint: "Application in, HireVue or test" },
  { id: "first", label: "First round", hint: "First-round interviews" },
  { id: "superday", label: "Superday", hint: "Final round" },
  { id: "offer", label: "Offer", hint: "Offer in hand" },
  { id: "closed", label: "Closed", hint: "Rejected, withdrew or not hiring" },
];
