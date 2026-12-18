import { generateText, Output } from "ai";
import { z } from "zod";
import { aiJson, aiErrorResponse, withAi } from "@/lib/server/ai";
import { keywordPrompt } from "@/lib/peopleSearch";

export const maxDuration = 60;

const Body = z.object({
  bank: z.string().min(1).max(120),
  offices: z.array(z.object({ office: z.string().max(40), team: z.string().max(40) })).max(10),
  levels: z.array(z.enum(["intern", "analyst", "associate", "vp", "senior"])).max(5),
  hooks: z.array(z.string().max(80)).max(8).default([]),
  tried: z.array(z.object({ keywords: z.string().max(200), page: z.number().int().min(1).max(10), cards: z.number().int().min(0).max(50), atBank: z.number().int().min(0).max(50) })).max(40),
});

const Out = z.object({
  searches: z.array(z.string()).describe("Up to 5 new LinkedIn keyword searches, 2-6 words each, plain words, no quotes or boolean operators."),
  why: z.string().describe("One short sentence: what was wrong with the old keywords."),
});

/**
 * LinkedIn people search found nobody who works at a bank (owner, 2026-12-03: "ask one of the underlying base models
 * for suggestions on keywords"). Only the bank, the offices / teams / levels you want, your search hooks and the
 * keywords tried (with how many people came up) are sent: no names, no profiles.
 */
export async function POST(req: Request) {
  try {
    const b = Body.parse(await req.json());
    const { output } = await withAi(req, (model, opts) =>
      generateText({
        ...opts,
        model,
        output: Output.object({ schema: Out }),
        system:
          "You help a college student search LinkedIn for people at a firm (a bank, fund or trading firm) to network with. You only suggest search keywords. " +
          "Prefer the way people at that kind of firm write their own headlines. Never suggest a person's name.",
        prompt: keywordPrompt(b),
      }),
    );
    const tried = new Set(b.tried.map((t) => t.keywords.toLowerCase().trim()));
    const searches = [...new Set((output.searches ?? []).map((s) => s.replace(/["()]/g, " ").replace(/\b(AND|OR|NOT)\b/g, " ").replace(/\s+/g, " ").trim()))]
      .filter((s) => s.length >= 3 && s.length <= 80 && s.split(" ").length <= 8 && !tried.has(s.toLowerCase()))
      .slice(0, 5);
    return aiJson(req, { searches, why: output.why ?? "" });
  } catch (e) {
    return aiErrorResponse(req, e);
  }
}
