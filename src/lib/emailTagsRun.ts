"use client";

import { useStore } from "./store";
import { tagDue, taggerKey, tagSent, type SentEmail } from "./emailTags";

type Wire = { read: boolean; people: { contactId: string; emails: SentEmail[] }[]; left: string[] };

export interface TagRun {
  /** People whose sent emails were read and tagged. */
  people: number;
  emails: number;
  /** Still to read (the next sync goes on). */
  left: number;
  /** False = the server can't read Gmail (automatic sending not connected, or without read access). */
  read: boolean;
}

let running: Promise<TagRun> | null = null;

/**
 * Tag emails already sent: reads your sent mail to each person once (then again only after you email them, or when the
 * tag rules change) through the server's read-only Gmail access, tags it here, and keeps only the tags on the contact.
 * Runs with the background jobs; Analytics' "Tag them now" does everyone at once. Single-flight.
 */
export function tagSentEmails(opts: { max?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<TagRun> {
  if (running) return running;
  running = (async () => {
    const st = useStore.getState();
    const key = taggerKey(st.settings);
    const due = st.contacts
      .filter((c) => tagDue(c, key))
      .map((c) => ({ contactId: c.id, emails: [...new Set([c.email, ...(c.aliases ?? [])].map((e) => e.trim().toLowerCase()))].filter((e) => /^\S+@\S+\.\S+$/.test(e)).slice(0, 4) }))
      .filter((p) => p.emails.length);
    const out: TagRun = { people: 0, emails: 0, left: due.length, read: !!st.settings.server?.id };
    if (!out.read || !due.length) return out;
    const { serverCall } = await import("./serverSync");
    const todo = due.slice(0, opts.max ?? due.length);
    for (let i = 0; i < todo.length; i += 10) {
      const at = new Date().toISOString();
      const r = await serverCall<Wire>("/api/server/sent-text", { people: todo.slice(i, i + 10) });
      if (!r.read) return { ...out, read: false };
      // Your rules changed while this was running: stop, the next run reads them with the new ones.
      const { settings, contacts, updateContact } = useStore.getState();
      if (taggerKey(settings) !== key) break;
      const here = new Set(contacts.map((c) => c.id));
      for (const p of r.people) {
        if (!here.has(p.contactId)) continue;
        updateContact(p.contactId, { emailTags: { key, at, emails: p.emails.map((m) => tagSent(m, settings)).slice(0, 12) } });
        out.people++;
        out.emails += p.emails.length;
        out.left--;
      }
      opts.onProgress?.(Math.min(i + 10, todo.length), todo.length);
      // Gmail's rate limit: nothing came back, the next run goes on from here.
      if (!r.people.length) break;
    }
    return out;
  })().finally(() => {
    running = null;
  });
  return running;
}
