import "server-only";
import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import { SLOT_SYSTEM, checkFills, cleanFill, factsTextOf, refusalOf, slotPrompt, type FillIssue, type Slot } from "@/lib/draftSlots";

export type SlotInput = {
  contact: Record<string, unknown>;
  sender: Record<string, unknown>;
  slots: Pick<Slot, "id" | "ask" | "before" | "after" | "kind">[];
  examples?: string[];
  /** Their whole LinkedIn text, for checking a question's quote (the prompt gets a trimmed one). Never sent to the model. */
  fullProfile?: string;
};

/**
 * One model call that answers every blank (lib/draftSlots.ts). The schema has one string per blank id: a fixed set
 * of keys is the easiest JSON shape for small models to get right. An answer too long to be a blank (a weak model
 * pasting the whole email back) throws, so withAi moves on to the next model in your chain. A question that says
 * something their profile doesn't is refused: its blank comes back empty, with why in `issues` (`raw` = what it said).
 */
export async function generateFills(model: LanguageModel, opts: { maxRetries: number }, input: SlotInput): Promise<{ fills: Record<string, string>; issues: FillIssue[]; raw: Record<string, string> }> {
  const schema = z.object(Object.fromEntries(input.slots.map((s) => [s.id, z.string()])));
  const { output } = await generateText({
    ...opts,
    model,
    // Room for models that think before answering; a blank itself is ~40 tokens.
    maxOutputTokens: 1500 + input.slots.length * 200,
    output: Output.object({ schema }),
    system: SLOT_SYSTEM,
    prompt: slotPrompt(input),
  });
  const raw = output as Record<string, string>;
  const issues = checkFills(input.slots, raw, factsTextOf(input.contact, input.sender), {
    names: [input.contact.name, input.contact.bank, input.contact.position].filter(Boolean).join(" "),
    profile: input.fullProfile ?? (input.contact.profile as string | undefined) ?? "",
  });
  const long = issues.find((i) => i.kind === "too_long");
  if (long) throw new Error(`answered blank ${long.id} with ${long.text}`);
  return { fills: Object.fromEntries(input.slots.map((s) => [s.id, refusalOf(issues, s.id) ? "" : cleanFill(raw[s.id])])), issues, raw };
}
