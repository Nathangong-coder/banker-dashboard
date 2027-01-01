"use client";

import { useStore } from "./store";
import { APPLIED_TEMPLATE } from "./defaults";
import { connectGmail, upsertDraft } from "./gmail";
import { googleClientId } from "./keys";
import { normalizeBody } from "./emailFormat";
import { notePixelDraft, pixelFor } from "./trackingActions";
import { EMAIL_FONTS, type Contact } from "./types";
import { blobs } from "./store";
import type { AskDecision } from "./applyAsks";

/** Application emails (lib/applyAsks.ts): what you decide per firm, and the Gmail draft. Nothing here sends anything. */
function decide(key: string, next: (d: AskDecision) => AskDecision | undefined): () => void {
  const prev = useStore.getState().coverage.asks?.[key];
  const put = (d: AskDecision | undefined) =>
    useStore.getState().setCoverage((cov) => {
      const asks = { ...(cov.asks ?? {}) };
      if (d && Object.values(d).some(Boolean)) asks[key] = d;
      else delete asks[key];
      return { ...cov, asks };
    });
  put(next(prev ?? {}));
  return () => put(prev);
}

/** No application email needed at this firm. Returns an undo. */
export const skipAsk = (key: string) => decide(key, (d) => ({ ...d, skip: new Date().toISOString() }));
export const unskipAsk = (key: string) => decide(key, (d) => ({ ...d, skip: undefined }));
/** You told them some other way (or Coverage didn't recognise the email). Returns an undo. */
export const markAsked = (key: string, contactId: string) =>
  decide(key, (d) => ({ ...d, skip: undefined, drafted: undefined, asked: [...(d.asked ?? []).filter((a) => a.contactId !== contactId), { contactId, at: new Date().toISOString() }] }));

/** Puts the email in your Gmail drafts, in their thread when there is one; writes over the draft made for them before. */
export async function draftApplied(key: string, c: Contact, e: { to: string; subject: string; body: string; threadId?: string; resume: boolean }) {
  const st = useStore.getState();
  const client = googleClientId(st.settings);
  if (!client) throw new Error("Connect Gmail (Settings) to put this in your Gmail drafts.");
  await connectGmail(client);
  // Yours to edit on the Templates page from the first time you use it.
  if (!st.templates.some((t) => t.id === APPLIED_TEMPLATE.id)) st.upsertTemplate(APPLIED_TEMPLATE);
  const before = st.coverage.asks?.[key]?.drafted;
  const resume = e.resume ? await blobs.resume() : null;
  if (e.resume && !resume) throw new Error("No resume saved yet. Add one on Templates, or untick Attach my resume.");
  const pixel = await pixelFor({ to: e.to, subject: e.subject, kind: "applied", contactId: c.id });
  const d = await upsertDraft(client, before?.contactId === c.id ? before.draftId : undefined, {
    to: e.to,
    subject: e.subject,
    body: normalizeBody(e.body),
    threadId: e.threadId,
    inReplyTo: e.threadId ? c.lastMessageId : undefined,
    attachment: resume ?? undefined,
    font: EMAIL_FONTS[c.trial?.font ?? st.settings.emailStyle.font]?.css,
    pixel,
  });
  notePixelDraft(pixel, d);
  const at = new Date().toISOString();
  decide(key, (x) => ({ ...x, skip: undefined, drafted: { contactId: c.id, at, draftId: d.id } }));
  useStore.getState().updateContact(c.id, {}, { at, type: "note", note: "Application email put in Gmail drafts" });
}
