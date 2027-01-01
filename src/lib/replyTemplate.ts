import type { Template } from "./types";

/**
 * Templates for Smart reply (lib/smartReply.ts): saved on the Templates page as "Reply: confirm", "Reply: resume"… or
 * with the id tpl_reply_<kind>. Kept apart so a reply is never offered (or rotated in) as a first email.
 */
export const REPLY_NAME = /^\s*(?:smart )?reply\s*[:\-–]\s*/i;
export const isReplyTemplate = (t: Pick<Template, "id" | "name">) => t.id.startsWith("tpl_reply_") || REPLY_NAME.test(t.name);
/** The templates a first email can use ("I applied" goes to people you already know: lib/applyEmail.ts). */
export const firstEmailTemplates = (templates: Template[]) => templates.filter((t) => t.kind === "initial" && !isReplyTemplate(t) && t.id !== "tpl_applied");
