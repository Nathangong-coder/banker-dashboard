"use client";

import { useStore } from "./store";
import { aiFill, tailorPickOf } from "./draftFill";
import { draftFacts, examplesFor, senderFacts } from "./outreachRun";
import { emailBankName, tailorCandidates } from "./outreach";
import { questionSlot, type TailorPick } from "./tailorFacts";
import { aiReady } from "./keys";

/**
 * "Use another" on a draft (Drafts step 2): ask about something else on their profile. Only that question is written
 * again and swapped in place; every other word of the email stays, your edits included.
 */
export async function askAbout(contactId: string, factId: string): Promise<TailorPick> {
  const get = () => useStore.getState().contacts.find((x) => x.id === contactId);
  const { settings } = useStore.getState();
  const c = get();
  const old = c?.draftMeta?.tailor;
  const fact = c && tailorCandidates(c, settings).find((f) => f.id === factId);
  if (!c?.draft || !old || !fact) throw new Error("That isn't on their profile any more. Write the email again.");
  const at = c.draft.body.indexOf(old.text);
  if (at < 0) throw new Error("You changed the question in the email, so it can't be swapped. Write the email again to use this one.");

  let pick = tailorPickOf(fact);
  if (aiReady(settings)) {
    // Just its paragraph, with the question as the blank.
    const from = c.draft.body.lastIndexOf("\n\n", at) + 1;
    const end = c.draft.body.indexOf("\n\n", at + old.text.length);
    const para = c.draft.body.slice(from, at) + questionSlot(fact, emailBankName(c)) + c.draft.body.slice(at + old.text.length, end < 0 ? undefined : end);
    const r = await aiFill({ contact: draftFacts(c), sender: senderFacts(settings), subject: "", body: para, examples: examplesFor(c, settings), about: fact }, settings, { task: "draft.first" });
    pick = r.tailor ?? pick;
  }
  pick = { ...pick, picked: true };

  // The answer took a moment: only swap if the email is still the one it was written for.
  const now = get();
  const i = now?.draft?.body.indexOf(old.text) ?? -1;
  if (!now?.draft || !now.draftMeta || now.draft.gmailDraftId || i < 0) throw new Error("The email changed meanwhile, so nothing was swapped. Try again.");
  useStore.getState().updateContact(contactId, {
    draft: { ...now.draft, body: now.draft.body.slice(0, i) + pick.text + now.draft.body.slice(i + old.text.length) },
    draftMeta: { ...now.draftMeta, tailor: pick },
    draftReview: undefined,
  });
  return pick;
}
