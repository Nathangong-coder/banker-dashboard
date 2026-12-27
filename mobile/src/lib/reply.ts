import { api } from "./api";
import type { Contact } from "./types";

/**
 * Smart reply on the phone: the server reads their email and writes the draft (src/lib/smartReply.ts on the website,
 * through /api/mobile/reply), so both say the same thing. This file is only the shapes and the sample data.
 */
export interface ReplyDraft {
  theirs: { text: string; at?: string; subject: string; threadId?: string; inReplyTo?: string; id?: string };
  draft: { /** Written to the colleague they introduced you to; `bcc` = who introduced you. */ to?: string; bcc?: string; kind: string; why: string; quote?: string; subject: string; body: string; resume: boolean; notes: string[]; at?: string; tz: string; theyInvite: boolean; phone?: string; suggestedBy?: string };
  times: { at: string; label: string }[];
  kinds: { id: string; label: string }[];
  reminder?: { id: string; due: string; note: string; [k: string]: unknown };
}

const t = (s?: string) => (s ? Date.parse(s) : NaN);

/** People who wrote last and haven't been answered (work.ts#owedItems' replies), newest first. */
export const owedReplies = (contacts: Contact[]) =>
  contacts.filter((c) => t(c.lastHeardAt) > Math.max(t(c.lastEmailedAt) || 0, t(c.handledAt) || 0)).sort((a, b) => t(b.lastHeardAt) - t(a.lastHeardAt));

/** Their email as the website saved it, unless they've written again since. */
export function savedText(c: Contact): string | undefined {
  const l = c.lastReply as { at: string; text?: string } | undefined;
  if (!l?.text?.trim() || t(c.lastHeardAt) > t(l.at) + 60_000) return undefined;
  return l.text;
}

export const writeReply = (body: { id: string; text?: string; kind?: string; at?: string; tz?: string }) =>
  api<ReplyDraft>("/api/mobile/reply", { body: { ...body, canBcc: true, myTz: Intl.DateTimeFormat().resolvedOptions().timeZone } });

/** What still has to be fixed before it can go into Gmail (the website's smartReply.ts#replyProblems). */
export function problemsIn(body: string, resume: boolean): string[] {
  const out: string[] = [];
  const left = body.match(/\[(?:Your|Fill in)\b[^\]\n]*\](?!\()|\[\[[\s\S]*?\]\]|\{\{[^}]*\}\}/g) ?? [];
  if (left.length) out.push(`Fill in ${left.length === 1 ? left[0].slice(0, 90) : `the ${left.length} parts in brackets`} first.`);
  if (/\battached (?:is )?my resume\b|\bmy resume (?:is )?attached\b/i.test(body) && !resume) out.push("The email says your resume is attached. Tick it, or take that line out.");
  return out;
}

/* ---------------- sample data ---------------- */

/** The sample people's emails and the drafts the server writes for them (kept in step by `npm run check:smartreply`). */
export const DEMO_REPLIES: Record<string, { text: string; subject: string; kind: string; why: string; quote?: string; body: string; resume: boolean }> = {
  d3: {
    text: "Hi Sample,\n\nThanks for the note, always good to hear from someone at State. Can you send me your resume? I'll pass it along to our recruiting team.\n\nWhat got you interested in banking?\n\nBest,\nDaniel",
    subject: "Re: State University Student Seeking to Connect",
    kind: "resume",
    why: "They asked for your resume",
    quote: "Can you send me your resume?",
    body: "Hi Daniel,\n\nThank you so much for offering to help, it really means a lot to me! I've attached my resume, and please let me know if anything else would be helpful.\n\n[Your answer: What got you interested in banking?]\n\nThank you again for your time!\n\nBest,\nSample",
    resume: true,
  },
  d15: {
    text: "Hi Sample,\n\nGood luck with recruiting! My advice is to get comfortable with accounting early and to practice walking through a deal out loud.\n\nBest,\nRuby",
    subject: "Re: State University Student Seeking to Connect",
    kind: "answer",
    why: "They shared advice",
    quote: "My advice is to get comfortable with accounting early and to practice walking through a deal out loud.",
    body: "Hi Ruby,\n\nThank you so much for getting back to me! I really appreciate you taking the time to share your advice.\n\nThank you again for your time, and I hope we can stay in touch!\n\nBest,\nSample",
    resume: false,
  },
};

/** The sample draft for one of the sample people; undefined for anyone else. */
export function demoReply(id: string, signature: string): ReplyDraft | undefined {
  const d = DEMO_REPLIES[id];
  if (!d) return undefined;
  return {
    theirs: { text: d.text, subject: d.subject },
    draft: { kind: d.kind, why: d.why, quote: d.quote, subject: d.subject, body: `${d.body}\n\n${signature}`, resume: d.resume, notes: [], tz: "America/New_York", theyInvite: false },
    times: [],
    kinds: [{ id: d.kind, label: d.kind === "resume" ? "Send my resume" : "Thank and answer" }],
  };
}
