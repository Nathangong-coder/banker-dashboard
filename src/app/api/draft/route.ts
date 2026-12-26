import { generateText, Output } from "ai";
import { z } from "zod";
import { aiJson, aiErrorResponse, aiUsageOf, withAi } from "@/lib/server/ai";
import { generateFills } from "@/lib/server/draftFill";
import { trimProfile } from "@/lib/draftSlots";

export const maxDuration = 120;

const ContactFacts = z.object({
  id: z.string(),
  name: z.string(),
  bank: z.string(),
  position: z.string(),
  location: z.string(),
  region: z.string(),
  school: z.string().optional(),
  headline: z.string().optional(),
  comment: z.string(),
  /** Their LinkedIn profile as the user captured it (Experience section = the source of truth for their path). */
  profile: z.string().max(12000).optional(),
});

const Body = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("assign"),
    templates: z.array(z.object({ id: z.string(), name: z.string(), whenToUse: z.string() })).min(1).max(30),
    contacts: z.array(ContactFacts).min(1).max(25),
  }),
  z.object({
    mode: z.literal("fill"),
    contact: ContactFacts,
    sender: z.record(z.string(), z.string()),
    subject: z.string().max(500),
    body: z.string().max(10000),
    /** The sender's own tailored emails (Settings → Email → Search hooks): how to personalize, never facts. */
    examples: z.array(z.string().max(4000)).max(4).optional(),
  }),
  // Only the blanks (lib/draftSlots.ts): the browser splits the email and puts it back together.
  z.object({
    mode: z.literal("slots"),
    contact: ContactFacts,
    sender: z.record(z.string(), z.string()),
    slots: z
      .array(z.object({ id: z.string().regex(/^s\d{1,2}$/), kind: z.enum(["ai", "placeholder"]), ask: z.string().max(3000), before: z.string().max(400), after: z.string().max(400) }))
      .min(1)
      .max(12),
    examples: z.array(z.string().max(4000)).max(4).optional(),
  }),
]);

export async function POST(req: Request) {
  try {
    const input = Body.parse(await req.json());

    if (input.mode === "assign") {
      const { output } = await withAi(req, (model, opts) =>
        generateText({
        ...opts,
        model,
        output: Output.object({
          schema: z.object({
            assignments: z.array(z.object({ contactId: z.string(), templateId: z.string(), why: z.string() })),
          }),
        }),
        system:
          "Assign the single best email template to each networking contact based on the template's 'whenToUse' " +
          "rule and the contact's facts (school, notes, location, role). Notes are the sender's private shorthand, " +
          "e.g. 'Berkley kid -> UC connect email' means use the UC template. Return one assignment per contact.",
        prompt: `TEMPLATES\n${JSON.stringify(input.templates)}\n\nCONTACTS\n${JSON.stringify(input.contacts)}`,
        }),
      );
      return aiJson(req, output);
    }

    if (input.mode === "slots") {
      const { profile, ...rest } = input.contact;
      const contact = { ...rest, profile: trimProfile(profile) };
      const r = await withAi(req, (model, opts) => generateFills(model, opts, { contact, sender: input.sender, slots: input.slots, examples: input.examples, fullProfile: profile }));
      return aiJson(req, { fills: r.fills, issues: r.issues, usage: aiUsageOf(req) });
    }

    const { output } = await withAi(req, (model, opts) =>
      generateText({
      ...opts,
      model,
      output: Output.object({ schema: z.object({ subject: z.string(), body: z.string() }) }),
      system:
        "You finalize cold networking emails from a college student to investment bankers. " +
        "The draft contains [[AI: instruction]] slots: replace each slot with text following its instruction. " +
        "Leave all other wording exactly as written, keeping the same line breaks: exactly one blank line between paragraphs, no indentation. Keep the ending exactly as written: the sign-off line (e.g. \"Sincerely,\"), the sender's first name on the next line, ONE blank line, then the signature block starting with the sender's full name. Never merge or reorder those lines. Any leftover {{placeholder}} you cannot fill " +
        "from the facts should be removed gracefully. Use ONLY the facts provided — never invent shared schools, " +
        "mutual connections, deals or groups. A career-path slot comes ONLY from the Experience section of the contact's " +
        "LinkedIn profile text (if there is none, write their current firm and group from the facts, nothing more). A slot can carry the sender's own notes " +
        "(a chat with someone at the bank): those notes count as facts for that slot only, and nothing outside them may be added. Never invent " +
        "or imply experience for the sender beyond the SENDER facts (e.g. workshops or programs they didn't do). " +
        "Keep the tone concise, warm and professional; avoid em dashes and flattery. " +
        "Write job titles in lowercase mid-sentence (\"an associate\", \"a vice president\"); acronyms like MD or VP stay capitalized.",
      prompt:
        `CONTACT FACTS\n${JSON.stringify(input.contact)}\n\nSENDER\n${JSON.stringify(input.sender)}\n\n` +
        `DRAFT SUBJECT\n${input.subject}\n\nDRAFT BODY\n${input.body}` +
        (input.examples?.length
          ? `\n\nTHE SENDER'S OWN TAILORED EMAILS TO OTHER PEOPLE (match how they personalize the slots: which detail of the ` +
            `person's path they pick and how they phrase it. These are about OTHER people: never copy a name, firm, school or ` +
            `fact from them; only this contact's facts and profile count)\n${input.examples.map((x, i) => `--- example ${i + 1} ---\n${x}`).join("\n")}`
          : ""),
      }),
    );
    return aiJson(req, output);
  } catch (e) {
    return aiErrorResponse(req, e);
  }
}
