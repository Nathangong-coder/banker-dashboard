import { APPLIED_TEMPLATE } from "./defaults";
import { withSignature } from "./emailFormat";
import { fillPlaceholders } from "./template";
import type { Contact, Settings, Template } from "./types";
import { talkedInPerson } from "./applyAsks";

/**
 * The application email's words (the page is app/application-emails): your "I applied (referral)" template, with the
 * thank-you line that's true for this person, the program, and the one sentence that asks for the referral when you
 * want it. No AI. In their Gmail thread when there is one, so it reads as part of the conversation. Pure.
 */
/** Never "referring me": Coverage reads that phrase as "they referred you" (lib/rolodex.ts). */
export const REFERRAL_SENTENCE = " If you'd be comfortable putting in a word for me with the recruiting team, I would really appreciate it.";
const THANKS_TALKED = "I really appreciate all the advice and support you've given me through this process!";
const THANKS_WROTE = "Thank you again for getting back to me earlier in this process!";

export function appliedTemplate(templates: Template[]): Template {
  return templates.find((t) => t.id === APPLIED_TEMPLATE.id) ?? APPLIED_TEMPLATE;
}

/** Their newest thread, for a reply in place. */
export function threadOf(c: Contact): { threadId?: string; subject?: string } {
  const last = c.mail?.messages?.at(-1);
  return { threadId: last?.threadId ?? c.threadId, subject: last?.subject };
}

export function composeApplied(o: { c: Contact; firm: string; summer?: number; referral: boolean; settings: Settings; templates: Template[] }): { subject: string; body: string; threadId?: string } {
  const t = appliedTemplate(o.templates);
  const extra = {
    bank: o.firm,
    thanks: talkedInPerson(o.c) ? THANKS_TALKED : THANKS_WROTE,
    program: `${o.summer ? `${o.summer} ` : ""}Summer Analyst Program`,
  };
  // Empty placeholders are left visible on purpose elsewhere, so the optional sentence is put in first.
  const body = fillPlaceholders(t.body.replace(/\{\{\s*referral_ask\s*\}\}/g, o.referral ? REFERRAL_SENTENCE : ""), o.c, o.settings, extra);
  const { threadId, subject } = threadOf(o.c);
  // Gmail only threads a reply when the subject matches.
  const inThread = threadId && subject;
  return {
    subject: inThread ? (/^re:/i.test(subject) ? subject : `Re: ${subject}`) : fillPlaceholders(t.subject, o.c, o.settings, extra),
    body: withSignature(body, o.settings.profile),
    ...(inThread ? { threadId } : {}),
  };
}
