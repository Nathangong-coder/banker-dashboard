import type { Contact } from "./types";
import type { JobApplication } from "./apply";
import { canonBank } from "./banks";
import { lastEmailOf } from "./followups";

/**
 * Smart follow-ups (owner, 2026-12-15: "draft smart email replies to contacts who need a follow-up email"): your
 * follow-up template, plus one sentence about something that really happened since your last email to them. Facts
 * come from your own data only, never a model: an application to their firm. (A chat with someone else at the bank
 * is the smart mention, lib/smartMention.ts, added the same way by followUpDraft.ts.) Pure.
 */
export interface SmartLine {
  id: "applied";
  /** The sentence that goes in the email. */
  text: string;
  /** Why it's there, for the person page / toast ("You applied 12/12, after your last email 12/10"). */
  why: string;
}

const APPLIED = new Set<JobApplication["status"]>(["submitted", "confirmed", "interview"]);
const md = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "numeric", day: "numeric" });

/** When you applied: the date you submitted, else the firm's first email about it. */
function appliedAt(j: JobApplication) {
  return j.submittedAt ?? j.emails?.map((e) => e.at).sort()[0];
}

export function smartFollowUpLines(c: Contact, ctx: { jobs: JobApplication[]; now?: number }): SmartLine[] {
  const last = lastEmailOf(c, ctx.now ? new Date(ctx.now) : undefined);
  if (!last || !c.bank) return [];
  const firm = canonBank(c.bank);
  const job = ctx.jobs
    .filter((j) => j.addedBy !== "ai" && APPLIED.has(j.status) && canonBank(j.company) === firm)
    .map((j) => ({ j, at: appliedAt(j) }))
    .filter((x): x is { j: JobApplication; at: string } => !!x.at && x.at > last)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!job) return [];
  const role = job.j.role.replace(/\s+/g, " ").trim();
  return [
    {
      id: "applied",
      text: `Since I last reached out, I've applied for the ${role} position at ${c.bank}, so I'd especially appreciate hearing about your experience there.`,
      why: `You applied ${md(job.at)}, after your last email ${md(last)}`,
    },
  ];
}

/**
 * The lines joined to the follow-up's first paragraph after the greeting ("I just wanted to follow up…"): your
 * greeting, ask and sign-off stay word for word. A line already in the body isn't added again.
 */
export function withSmartLines(body: string, lines: SmartLine[]): string {
  const add = lines.filter((l) => !body.includes(l.text));
  if (!add.length) return body;
  const parts = body.split(/\n\n/);
  const at = parts.length > 1 && /^(hi|hello|hey|dear|good (morning|afternoon))\b/i.test(parts[0].trim()) ? 1 : 0;
  parts[at] = `${parts[at].replace(/\s+$/, "")} ${add.map((l) => l.text).join(" ")}`;
  return parts.join("\n\n");
}
