import type { Contact } from "./types";

/**
 * You deleted a first-email Gmail draft without sending it (owner, 2026-12-03: Enrique / William / Subodh at Piper
 * Sandler got new drafts they never approved). It used to come "back in the dashboard drafts", where a bulk Schedule
 * then made a fresh Gmail draft and listed it to schedule. A deletion is a decision: they leave Drafted (back to
 * "new" when nothing was sent), anything waiting to send that draft is dropped, and the text is kept in `deletedDraft`
 * so the person page can bring it back. Pure, covered by `check:flow`.
 */
export function afterDraftDeleted(c: Contact, now = new Date()): Partial<Contact> | undefined {
  const d = c.draft;
  if (!d?.gmailDraftId) return undefined;
  const id = d.gmailDraftId;
  const patch: Partial<Contact> = {
    draft: undefined,
    deletedDraft: { subject: d.subject, body: d.body, createdAt: d.createdAt, deletedAt: now.toISOString() },
  };
  if (c.status === "drafted" && !c.sentAt) patch.status = "new";
  if (c.gmailSchedule?.draftId === id) patch.gmailSchedule = undefined;
  if (c.serverSend?.draftId === id) patch.serverSend = undefined;
  return patch;
}

/** The person page's "Bring it back": the kept text becomes an unsent dashboard draft again (not in Gmail yet). */
export function restoreDeletedDraft(c: Contact): Partial<Contact> | undefined {
  const d = c.deletedDraft;
  if (!d) return undefined;
  return { draft: { subject: d.subject, body: d.body, createdAt: new Date().toISOString() }, deletedDraft: undefined, ...(c.status === "new" ? { status: "drafted" as const } : {}) };
}
