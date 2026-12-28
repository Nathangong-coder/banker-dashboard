import { z } from "zod";
import { aiErrorResponse, aiJson } from "@/lib/server/ai";
import { HttpError } from "@/lib/server/http";
import { jevKeys } from "@/lib/server/jev";
import { decideReply, settingsFrom, writeReply } from "@/lib/server/replyDecide";
import { ADDRESS, introducedIn } from "@/lib/replyIntro";
import type { Contact, Template } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({
  contact: z.object({ id: z.string().max(200), name: z.string().max(200), firstName: z.string().max(100), bank: z.string().max(200), region: z.string().max(20), location: z.string().max(200).default(""), position: z.string().max(300).default(""), email: z.string().max(200).optional(), phone: z.string().max(40).optional() }),
  /** Your notes from the last chat with them, for the note to a colleague they introduced you to. */
  talked: z.string().max(800).optional(),
  text: z.string().trim().min(1).max(6000),
  signature: z.string().max(4000).optional(),
  at: z.iso.datetime(),
  prior: z.object({ text: z.string().max(6000), at: z.iso.datetime() }).optional(),
  tz: z.string().max(64).optional(),
  /** Everyone else on their email (you left out), to spot an introduction. `intro` = you asked to write to them. */
  copied: z.array(z.object({ name: z.string().max(200), email: z.string().max(200).regex(ADDRESS) })).max(20).default([]),
  intro: z.boolean().optional(),
  /** What your Applications list says about their bank (lib/replyFacts.ts). */
  application: z.object({ line: z.string().max(400), answer: z.string().max(300).optional(), note: z.string().max(300).optional() }).optional(),
  profile: z.record(z.string(), z.unknown()),
  scheduling: z.unknown().optional(),
  templates: z.array(z.unknown()).max(60).default([]),
  /** Your calendar's busy times, when the browser read them. */
  busy: z.array(z.object({ start: z.iso.datetime(), end: z.iso.datetime() })).max(500).optional(),
});

/**
 * One email → is it about when you're free (rules + Jev + your model), and the reply for it: your real free times, or a
 * suggested answer. Your own keys, sent with the request; nothing is stored, drafted or sent. Used by Smart reply and by
 * Reply alerts' "Try an email".
 */
export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) throw new HttpError(400, "Paste the email first.");
    const b = parsed.data;
    const settings = settingsFrom(JSON.stringify({ profile: b.profile, scheduling: b.scheduling }), "America/Los_Angeles");
    const c = { ...b.contact, chats: b.talked ? [{ id: "talked", at: b.at, notes: b.talked }] : [] } as unknown as Contact;
    const email = { text: b.text, signature: b.signature, at: new Date(b.at), prior: b.prior && { text: b.prior.text, at: new Date(b.prior.at) }, cc: b.copied.map((p) => p.name).slice(0, 5) };
    const intro = b.intro ? b.copied.slice(0, 3) : introducedIn(b.text, b.copied);
    const brains = { jev: jevKeys(req), ai: req.headers.get("x-ai") ? req : null };
    const { read, decision } = await decideReply({ c, email, settings, brains, tz: b.tz });
    const reply = await writeReply({ c, email, read, about: decision.about, settings, templates: b.templates as Template[], busy: b.busy?.map((x) => ({ start: new Date(x.start), end: new Date(x.end) })), now: new Date(), brains, intro, application: b.application });
    return aiJson(req, { decision, read, reply });
  } catch (e) {
    return aiErrorResponse(req, e);
  }
}
