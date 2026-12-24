import { latestIso, uid } from "./util";
import type { ChatGrade, ChatLog, Contact, ConversationKind, Status } from "./types";

/**
 * What logging a conversation changes on a person. Pure, so the activity log (conversationActions.ts) and the ChatGPT /
 * Claude connector (lib/connector.ts) record it the same way.
 */

/** Status after a conversation actually happened (never moves a person backwards). */
const TALKED: Status[] = ["new", "drafted", "sent", "followed_up", "replied"];

export interface LogInput {
  kind: ConversationKind;
  at: string;
  notes?: string;
  docUrl?: string;
  /** How it felt (tone the notes don't carry). */
  feel?: string;
  transcript?: string;
  grade?: ChatGrade;
  source?: string;
}

/**
 * An email counts as an email sent (first email or the latest one); a call / coffee chat / in-person chat means they
 * engaged (status at least "Call scheduled", so the 9 PM text asks for the thank-you).
 */
export function chatPatch(c: Contact, input: LogInput): { chat: ChatLog; patch: Partial<Contact>; note: string } {
  const chat: ChatLog = {
    id: uid("chat"),
    at: input.at,
    kind: input.kind,
    notes: input.notes?.trim() || undefined,
    docUrl: input.docUrl?.trim() || undefined,
    feel: input.feel?.trim() || undefined,
    transcript: input.transcript?.trim() || undefined,
    grade: input.grade,
    source: input.source ?? "log",
  };
  const patch: Partial<Contact> = { chats: [chat, ...(c.chats ?? [])].sort((a, b) => b.at.localeCompare(a.at)) };
  if (input.kind === "email") {
    if (!c.sentAt) {
      patch.sentAt = input.at;
      patch.lastTouchAt = input.at;
      if (c.status === "new" || c.status === "drafted") patch.status = "sent";
    } else patch.lastEmailedAt = latestIso(c.lastEmailedAt, input.at);
  } else if (input.kind !== "info_session" && input.kind !== "other") {
    if (TALKED.includes(c.status)) patch.status = "call_scheduled";
    if (!c.repliedAt && c.sentAt) patch.repliedAt = input.at;
  }
  return { chat, patch, note: `Logged: ${input.kind.replace("_", " ")}` };
}
