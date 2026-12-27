import { decideAbout, type ReplyItem } from "./replyAlert";
import { REPLY_EXAMPLES } from "./replyExamples";
import { composeReply, factsFor, finishReply, readReply } from "./smartReply";
import { REPLY_SIGN_OFF, withSignature } from "./emailFormat";
import type { Contact, Settings } from "./types";

/** Two made-up emails waiting on you, for the demo's Reply alerts page. The first draft is written by the real rules. */
export function demoReplies(contacts: Contact[], settings: Settings): ReplyItem[] {
  const now = new Date();
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  const base = { cc: [], by: ["rules", "jev"] as ReplyItem["by"], state: "waiting" as const, steps: [], via: "instant" as const };
  const out: ReplyItem[] = [];
  const j = contacts.find((c) => c.name === "Julian Hart") ?? contacts[0];
  if (j) {
    const text = "Hi Alex,\n\nHappy to chat. Could you send over a few times next week? Afternoons are best for me.\n\nBest,\nJulian";
    const read = readReply({ text, said: now, c: j, myTz: settings.scheduling?.availability?.tz ?? "America/Los_Angeles", myPhone: settings.profile.phone });
    const input = { c: j, text, read, settings, templates: [], busy: [], now };
    const d = composeReply(input);
    out.push({
      ...base,
      id: "demo-times",
      msgId: "demo1",
      threadId: "demo1",
      subject: "Re: Fellow Student Seeking to Connect",
      from: { name: j.name, email: j.email },
      contactId: j.id,
      bank: j.bank,
      text,
      receivedAt: ago(3),
      seenAt: ago(3),
      ...decideAbout("availability", { about: "availability", confidence: 0.97 }),
      quote: read.quote,
      draft: { subject: "Re: Fellow Student Seeking to Connect", body: withSignature(finishReply(d, undefined, factsFor(input)).body, settings.profile), kind: d.kind, resume: d.resume, tz: d.tz, notes: d.notes, writtenBy: "template" },
      oneTap: true,
      alerts: [{ channel: "call", ok: true }, { channel: "pushover", ok: true }],
    });
  }
  const m = contacts.find((c) => c.name === "Theo Lindgren") ?? contacts[1];
  const e = REPLY_EXAMPLES.find((x) => /specific advice/.test(x.situation))!;
  if (m)
    out.push({
      ...base,
      id: "demo-advice",
      msgId: "demo2",
      threadId: "demo2",
      subject: "Re: Student Seeking to Connect",
      from: { name: m.name, email: m.email },
      contactId: m.id,
      bank: m.bank,
      text: e.theirs,
      receivedAt: ago(48),
      seenAt: ago(48),
      ...decideAbout("other", { about: "other", confidence: 0.93 }),
      draft: { subject: "Re: Student Seeking to Connect", body: withSignature(`Hi ${m.firstName},\n\n${e.reply}\n\n${REPLY_SIGN_OFF}\n${settings.profile.name.split(" ")[0]}`, settings.profile), kind: "suggested", resume: false, tz: "America/New_York", notes: [], writtenBy: "ai" },
      oneTap: false,
      alerts: [{ channel: "call", ok: true }, { channel: "pushover", ok: true }],
    });
  return out;
}
