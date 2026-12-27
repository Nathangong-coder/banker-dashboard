import { z } from "zod";
import { HttpError, errorResponse } from "@/lib/server/http";
import { loadAccount } from "@/lib/server/accounts";
import { draftFromPhone } from "@/lib/server/mobile";
import { requireUser } from "@/lib/server/users";
import { recipientsOf } from "@/lib/replyIntro";
import { dismissItem, getItem, hushPush, putItem, sendItem } from "@/lib/server/replyAlert";

export const maxDuration = 60;

const Body = z.object({
  id: z.string().max(40),
  /** open = you're looking at it (stops the repeating push); stop = it won't go out by itself. */
  do: z.enum(["open", "stop", "send", "draft", "dismiss"]),
  subject: z.string().trim().min(1).max(300).optional(),
  body: z.string().trim().min(1).max(20_000).optional(),
  resume: z.boolean().optional(),
  /** To the people they introduced you to, with them in Bcc. Only people who were on their email. */
  intro: z.boolean().optional(),
});

/** One email waiting on you (/reply?i=…): look at it, send the reply you checked, put it in Gmail drafts, or let it go. */
export async function POST(req: Request) {
  try {
    const u = await requireUser(req);
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) throw new HttpError(400, "Add a subject and a message first.");
    const b = parsed.data;
    const a = u.accountId ? await loadAccount(u.accountId) : null;
    const i = a ? await getItem(a.id, b.id) : null;
    if (!a || !i) throw new HttpError(404, "That email isn't here any more. Coverage keeps them for two weeks.");
    const people = b.intro ? (i.draft?.intro ?? i.copied?.slice(0, 3)) : undefined;
    if (b.intro && !people?.length) throw new HttpError(400, "Nobody else was on that email.");
    const edited = b.subject && b.body ? { subject: b.subject, body: b.body, resume: !!b.resume, intro: people } : undefined;
    let url: string | undefined;
    if (b.do === "open") await hushPush(a, i);
    if (b.do === "stop") await putItem(a.id, { ...i, autoAt: undefined });
    if (b.do === "dismiss") await dismissItem(a, i);
    if (b.do === "send") {
      if (!edited) throw new HttpError(400, "Write the reply first.");
      await sendItem(a, u.id, i, "page", edited);
    }
    if (b.do === "draft") {
      if (!edited) throw new HttpError(400, "Write the reply first.");
      if (i.state !== "waiting" && i.state !== "drafted") throw new HttpError(409, "This one is already taken care of.");
      const d = await draftFromPhone(u, { ...recipientsOf(i.from.email, people), subject: edited.subject, body: edited.body, resume: edited.resume, threadId: i.threadId, inReplyTo: i.inReplyTo });
      url = d.url;
      await hushPush(a, i);
      await putItem(a.id, { ...i, state: "drafted", doneAt: new Date().toISOString(), autoAt: undefined, pushReceipt: undefined, draft: { ...i.draft!, ...edited, kind: i.draft?.kind ?? "suggested", tz: i.draft?.tz ?? a.tz, notes: i.draft?.notes ?? [], writtenBy: i.draft?.writtenBy ?? "template" } });
    }
    return Response.json({ item: await getItem(a.id, b.id), url });
  } catch (e) {
    return errorResponse(e);
  }
}
