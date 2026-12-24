"use client";

import { useStore } from "./store";
import { aiFill } from "./draftFill";
import { connectGmail, upsertDraft } from "./gmail";
import { notePixelDraft, pixelFor } from "./trackingActions";
import { followUpFor } from "./timingRun";
import { fillPlaceholders, hasAiSlots, missingPlaceholders, AI_SLOT } from "./template";
import { EMAIL_FONTS, type Contact } from "./types";
import { pendingFollowUpDraft } from "./followups";
import { addSmartMention } from "./mentionDrafts";
import { aiReady, googleClientId } from "./keys";
import { bodyToPlain, withSignature } from "./emailFormat";
import { smartFollowUpLines, withSmartLines } from "./followUpSmart";

/**
 * Write follow-up #n for one person and put it in Gmail as a draft in the original thread (updating the one made
 * earlier, if any). Shared by Cold outreach and the Outreach home. Throws with a user-facing message. Returns false
 * when there's no Gmail (mailto fallback opened).
 *
 * `templateOnly` (the Outreach home's two-click follow-ups, owner 2026-11-27: "very easy to check the AI isn't
 * tweaking"): no AI and no smart mention, so the draft is your template word for word with only the placeholders
 * filled in (lib/templateCheck.ts shows it). [[AI: …]] slots in the template are dropped.
 */
export async function draftFollowUp(c: Contact, opts: { mailtoFallback: boolean; templateOnly?: boolean }) {
  const s = useStore.getState();
  const pick = followUpFor(c, s);
  const t = pick.template;
  if (!t) throw new Error("Create a follow-up template on the Templates page first.");
  if (!c.email) throw new Error(`${c.name} has no email yet.`);
  const subject = followUpSubject(c, t.subject);
  let body = fillPlaceholders(t.body, c, s.settings);
  // Smart lines (owner, 2026-12-15): what really happened since your last email, from your own data (an application
  // to their firm), joined to the follow-up paragraph. Your template otherwise stays word for word.
  const smart = opts.templateOnly ? [] : smartFollowUpLines(c, { jobs: s.apply?.jobs ?? [] });
  body = withSmartLines(body, smart);
  if (!opts.templateOnly) body = (await addSmartMention(c, body, "follow_up", aiReady(s.settings))).body;
  // Your template, no AI: nothing may go to Gmail with a "{{…}}" still in it (an empty profile field, a missing fact).
  if (opts.templateOnly) {
    const left = missingPlaceholders(subject + body);
    if (left.length) throw new Error(`${c.name}: your template needs ${left.map((x) => `{{${x}}}`).join(", ")} filled in first (Settings → Profile, or their record).`);
  }
  if (hasAiSlots(body) || missingPlaceholders(body).length) {
    if (aiReady(s.settings) && !opts.templateOnly) {
      // The subject stays yours (it threads the follow-up); only the body's blanks go to the model.
      const r = await aiFill(
        {
          contact: { id: c.id, name: c.name, bank: c.bank, position: c.position, location: [c.location, c.team].filter(Boolean).join(" · "), region: c.region, school: c.school, comment: c.comment },
          sender: { name: s.settings.profile.name, school: s.settings.profile.school },
          subject: "",
          body,
        },
        s.settings, { task: "draft.followup" },
      );
      body = r.body;
    } else body = body.replace(new RegExp(AI_SLOT.source, "g"), "").replace(/\n{3,}/g, "\n\n");
  }
  body = withSignature(body, s.settings.profile);
  const clientId = googleClientId(s.settings);
  if (!clientId) {
    if (!opts.mailtoFallback) throw new Error("Connect Gmail in Settings to draft follow-ups in bulk.");
    window.location.href = `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyToPlain(body))}`;
    return false;
  }
  await connectGmail(clientId);
  const step = c.followUps + 1;
  const prev = pendingFollowUpDraft(c);
  const reuse = prev?.step === step ? prev.gmailDraftId : undefined;
  const pixel = await pixelFor({ to: c.email, subject, kind: "follow-up", step, contactId: c.id, gmailDraftId: reuse });
  const d = await upsertDraft(clientId, reuse, {
    to: c.email,
    subject,
    body,
    pixel,
    threadId: c.threadId,
    inReplyTo: c.lastMessageId,
    // No attachment: the resume goes on the first cold email only (it's already in this thread).
    // Same font as the first email (keeps font experiments clean and the thread consistent).
    font: EMAIL_FONTS[c.trial?.font ?? s.settings.emailStyle.font]?.css,
  });
  notePixelDraft(pixel, d);
  useStore.getState().updateContact(
    c.id,
    { followUpWording: s.settings.timing?.wording ? [...(c.followUpWording ?? []).filter((x) => x.step !== step), { step, wording: pick.wording, test: pick.test }] : c.followUpWording, followUpDraft: { gmailDraftId: d.id, messageId: d.message.id, step, createdAt: new Date().toISOString(), body, subject } },
    { at: new Date().toISOString(), type: "note", note: `Follow-up #${step} drafted in Gmail${opts.templateOnly ? " (your template, no AI)" : ""}${pick.wording === "new" ? " · new wording" : ""}${smart.length ? ` · added: ${smart.map((l) => l.why).join("; ")}` : ""}` },
  );
  return true;
}

/** In-thread replies keep the original subject; without a thread, a neutral one. */
export function followUpSubject(c: Contact, templateSubject: string) {
  const s = useStore.getState();
  const subject = fillPlaceholders(templateSubject, c, s.settings);
  if (/\{\{\s*original_subject\s*\}\}/.test(subject)) return c.threadId ? "Re:" : `Following up: ${s.settings.profile.school || "networking"}`;
  return subject;
}
