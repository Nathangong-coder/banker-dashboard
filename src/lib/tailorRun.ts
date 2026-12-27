"use client";

import { useStore } from "./store";
import { aiFill, tailorPickOf } from "./draftFill";
import { draftFacts, examplesFor, senderFacts } from "./outreachRun";
import { emailBankName, pathOf, tailorCandidates } from "./outreach";
import { questionSlot, type TailorPick } from "./tailorFacts";
import { fillPlaceholders } from "./template";
import { asSpliced, putQuestion } from "./draftSlots";
import type { Contact } from "./types";
import { aiReady } from "./keys";

/** The hook sentence(s) of this person's email as they stand in it, with `question` in its blank. */
const hookText = (c: Contact, question = "") => putQuestion(fillPlaceholders("{{outreach_hook}}", c, useStore.getState().settings), question).trim();

/**
 * Change what a draft is built on (Drafts step 2): ask one question about something on their profile, about something
 * else, or go back to their career path (`factId` "path"). Only the hook is swapped; every other word of the email
 * stays, your edits included.
 */
export async function askAbout(contactId: string, factId: string): Promise<TailorPick | undefined> {
  const get = () => useStore.getState().contacts.find((x) => x.id === contactId);
  const { settings } = useStore.getState();
  const c = get();
  if (!c?.draft || !c.draftMeta) throw new Error("There's no draft to change. Write the email first.");
  const old = hookText(c, c.draftMeta.tailor?.text);
  if (!old || !c.draft.body.includes(old)) throw new Error("You changed that sentence in the email (or its rules changed since), so it can't be swapped. Write the email again first.");

  let pick: TailorPick | undefined;
  if (factId === "path") {
    const path = pathOf(c, settings);
    pick = path && tailorPickOf(path);
  } else {
    const fact = tailorCandidates(c, settings).find((f) => f.id === factId);
    if (!fact) throw new Error("That isn't on their profile any more. Write the email again.");
    pick = tailorPickOf(fact);
    if (aiReady(settings)) {
      const r = await aiFill({ contact: draftFacts(c), sender: senderFacts(settings), subject: "", body: questionSlot(fact, emailBankName(c)), examples: examplesFor(c, settings), about: fact }, settings, { task: "draft.first" });
      pick = r.tailor ?? pick;
    }
    pick = { ...pick, text: asSpliced(pick.text), picked: true };
  }

  // The answer took a moment: only swap if the email is still the one it was written for.
  const now = get();
  if (!now?.draft || !now.draftMeta || now.draft.gmailDraftId || !now.draft.body.includes(old)) throw new Error("The email changed meanwhile, so nothing was swapped. Try again.");
  const { tailor: _old, ...meta } = now.draftMeta;
  void _old;
  const draftMeta = { ...meta, ...(pick ? { tailor: pick } : {}) };
  const next = hookText({ ...now, draftMeta }, pick?.text);
  useStore.getState().updateContact(contactId, { draft: { ...now.draft, body: now.draft.body.replace(old, () => next) }, draftMeta, draftReview: undefined });
  return pick;
}
