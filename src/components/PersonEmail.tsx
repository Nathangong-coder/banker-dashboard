"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Mail, Save, Send, Trash2, Wand2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { restoreDeletedDraft } from "@/lib/deletedDraft";
import { useExtension } from "@/lib/applyBridge";
import { pendingFollowUpDraft } from "@/lib/followups";
import { emailUsable } from "@/lib/outreach";
import { normalizeBody } from "@/lib/emailFormat";
import type { Contact } from "@/lib/types";
import { Button, Card, Input, Textarea, toast } from "@/components/ui";

/**
 * The email to this person, right on their page (owner, 2026-11-29: "I still can't edit emails directly on a
 * person"): write it, edit subject and body, put it in Gmail, schedule it with Gmail's own Schedule send (through
 * the extension), and see where it stands. Steps are lib/outreachRun.ts, the same as Outreach and Drafts.
 */
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function PersonEmail({ c }: { c: Contact }) {
  const router = useRouter();
  const update = useStore((s) => s.updateContact);
  const canGmailSchedule = useExtension((s) => !!s.features.gmailSchedule);
  const [subject, setSubject] = useState(c.draft?.subject ?? "");
  const [body, setBody] = useState(c.draft?.body ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  // A new draft written elsewhere (Outreach, Drafts) replaces what's in the boxes.
  const [seen, setSeen] = useState(c.draft?.createdAt);
  if (seen !== c.draft?.createdAt) {
    setSeen(c.draft?.createdAt);
    setSubject(c.draft?.subject ?? "");
    setBody(c.draft?.body ?? "");
  }
  const fu = pendingFollowUpDraft(c);
  const dirty = !!c.draft && (subject !== c.draft.subject || body !== c.draft.body);
  const g = c.gmailSchedule;
  const where = c.serverSend
    ? `Coverage sends it ${when(c.serverSend.sendAt)}`
    : g?.state === "scheduled"
      ? `Scheduled in Gmail for ${when(g.at)}`
      : g?.state === "waiting"
        ? `Waiting to be scheduled in Gmail for ${when(g.at)}`
        : g?.state === "failed"
          ? `Gmail scheduling failed (${g.error ?? "unknown"}): try again`
          : c.scheduledAt && Date.parse(c.scheduledAt) > now
            ? `Scheduled in Gmail for ${when(c.scheduledAt)}`
            : c.draft?.gmailDraftId
              ? "A draft in Gmail, not scheduled"
              : c.draft
                ? "Only in Coverage so far"
                : undefined;
  const lockedInGmail = g?.state === "scheduled" || (!!c.scheduledAt && Date.parse(c.scheduledAt) > now && !c.serverSend);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const save = () => {
    if (!c.draft) return;
    update(c.id, { draft: { ...c.draft, subject: subject.trim(), body: normalizeBody(body) } }, { at: new Date().toISOString(), type: "note", note: "Draft edited" });
  };
  const write = () =>
    run("write", async () => {
      const { draftFirstEmails, draftNotes } = await import("@/lib/outreachRun");
      const r = await draftFirstEmails([c.id], { onReading: () => toast.info("Reading their LinkedIn profile first, about 20 seconds.") });
      if (r.needs.length) {
        toast.info("The template needs a fact first (like their school). Opening Drafts.");
        router.push(`/drafts?ids=${encodeURIComponent(c.id)}`);
        return;
      }
      const n = draftNotes(r);
      n.err.forEach((m) => toast.err(m));
      n.info.forEach((m) => toast.info(m));
      if (n.ok) toast.ok(`${n.ok} Edit it below.`);
    });
  const toGmail = () =>
    run("gmail", async () => {
      if (dirty) save();
      const { gmailDrafts, gmailNotes } = await import("@/lib/outreachRun");
      const r = await gmailDrafts([c.id], { allowSenior: true });
      const n = gmailNotes(r);
      n.err.forEach((m) => toast.err(m));
      if (n.ok) toast.ok(c.draft?.gmailDraftId ? "Gmail draft updated with your edits." : "In Gmail as a draft.");
    });
  const schedule = (allowSmall = false) =>
    run("schedule", async () => {
      if (dirty) save();
      const { draftAndSchedule } = await import("@/lib/outreachRun");
      // Edits go to Gmail first, so the scheduled email is the one you see here.
      if (dirty && c.draft?.gmailDraftId) {
        const { gmailDrafts } = await import("@/lib/outreachRun");
        await gmailDrafts([c.id], { allowSenior: true });
      }
      const r = await draftAndSchedule([c.id], { allowSenior: true, allowSmall });
      // A first email on its own (first emails go out 5 at a time): ask, with a way through.
      if (r.small) return void toast.info(r.err[r.err.length - 1], [{ label: "Schedule anyway", onClick: () => void schedule(true) }]);
      r.err.forEach((m) => toast.err(m));
      r.info.forEach((m) => toast.info(m));
      r.ok.forEach((m) => toast.ok(m));
    });
  const discard = () =>
    run("discard", async () => {
      if (c.draft?.gmailDraftId) {
        const { deleteDraft } = await import("@/lib/gmail");
        const { googleClientId } = await import("@/lib/keys");
        await deleteDraft(googleClientId(useStore.getState().settings), c.draft.gmailDraftId).catch(() => undefined);
      }
      update(c.id, { draft: undefined, gmailSchedule: undefined, ...(c.status === "drafted" ? { status: "new" as const } : {}) }, { at: new Date().toISOString(), type: "note", note: "Draft discarded" });
      toast.ok("Draft discarded.");
    });

  // Already emailed with no follow-up waiting: nothing to edit here.
  if (c.sentAt && !fu) return null;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <Mail className="size-4 text-brass-ink" />
        <h3 className="text-[14px] font-semibold">{fu ? `Follow-up #${fu.step}` : "First email"}</h3>
        {where && !fu && (
          <span className="flex items-center gap-1 text-[12px] text-muted">
            <CalendarClock className="size-3.5" /> {where}
          </span>
        )}
      </div>
      {fu ? (
        <div className="space-y-2 p-4 text-[13px]">
          <div className="font-semibold">{fu.subject || "Re: (in their thread)"}</div>
          <div className="whitespace-pre-wrap text-ink-2">{fu.body ?? "In Gmail as a draft in their thread."}</div>
          <a href={`https://mail.google.com/mail/u/0/#drafts?compose=${fu.messageId}`} target="_blank" rel="noreferrer" className="inline-block text-[12px] font-medium text-brass-ink hover:underline">
            Edit it in Gmail →
          </a>
        </div>
      ) : !c.draft ? (
        <div className="flex flex-wrap items-center gap-3 p-4 text-[13px] text-muted">
          {c.deletedDraft ? (
            <span className="basis-full text-ink-2">
              You deleted this draft in Gmail on {new Date(c.deletedDraft.deletedAt).toLocaleDateString()}, so Coverage took it off your drafts and won&apos;t re-create it.{" "}
              <button
                type="button"
                className="font-medium text-brass-ink hover:underline"
                onClick={() => {
                  const back = restoreDeletedDraft(c);
                  if (back) useStore.getState().updateContact(c.id, back, { at: new Date().toISOString(), type: "note", note: "Brought back the deleted draft (not in Gmail yet)" });
                }}
              >
                Bring it back
              </button>
            </span>
          ) : null}
          {emailUsable(c) ? "No draft yet." : c.email ? "This address looks bad: find another one first." : "No email yet: find or add their address first."}
          <Button size="sm" variant="primary" icon={<Wand2 className="size-3.5" />} loading={busy === "write"} disabled={!emailUsable(c) || !!busy} onClick={() => void write()}>
            Write it
          </Button>
        </div>
      ) : (
        <div className="space-y-2 p-4">
          {lockedInGmail && (
            <p className="rounded border border-amber/30 bg-amber-soft px-3 py-1.5 text-[12px] text-ink-2">
              It&apos;s already scheduled in Gmail. Gmail doesn&apos;t let other apps change a scheduled email, so edit it in Gmail&apos;s{" "}
              <a href="https://mail.google.com/mail/u/0/#scheduled" target="_blank" rel="noreferrer" className="font-medium text-brass-ink hover:underline">
                Scheduled folder
              </a>
              .
            </p>
          )}
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} onBlur={() => dirty && save()} aria-label="Subject" disabled={lockedInGmail} />
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} onBlur={() => dirty && save()} rows={12} aria-label="Email" disabled={lockedInGmail} className="text-[13px] leading-relaxed" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} loading={busy === "schedule"} disabled={!!busy || lockedInGmail || !!c.serverSend || g?.state === "waiting"} onClick={() => void schedule()}>
              {canGmailSchedule ? "Schedule in Gmail" : "Schedule"}
            </Button>
            <Button size="sm" icon={<Mail className="size-3.5" />} loading={busy === "gmail"} disabled={!!busy || lockedInGmail} onClick={() => void toGmail()}>
              {c.draft.gmailDraftId ? "Update Gmail draft" : "Put in Gmail"}
            </Button>
            {dirty && (
              <Button size="sm" variant="ghost" icon={<Save className="size-3.5" />} onClick={save}>
                Save
              </Button>
            )}
            <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-3.5" />} loading={busy === "discard"} disabled={!!busy || lockedInGmail} onClick={() => void discard()}>
              Discard
            </Button>
          </div>
          {!canGmailSchedule && (
            <p className="text-[12px] text-muted">
              Schedule picks its time and starts scheduling it in Gmail. With the extension&apos;s “Let Coverage schedule my drafts in Gmail” on, it&apos;s scheduled in Gmail itself.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
