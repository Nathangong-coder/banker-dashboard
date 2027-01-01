"use client";

import { useStore } from "./store";
import { readInTurns, tagDue, taggerKey, tagSent, type SentEmail } from "./emailTags";

type Wire = { read: boolean; people: { contactId: string; emails: SentEmail[]; replies?: { at: string; thread: string }[] }[]; left: string[] };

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
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Tag emails already sent: reads your sent mail to each person once (then again only after you email them, or when the
 * tag rules change) through the server's read-only Gmail access, tags it here, and keeps only the tags on the contact.
 * Nobody has to press anything: it runs when Analytics opens and with the background jobs, until everyone is done, so
 * the first visit after an update fills the page in. Single-flight; `onProgress` also hears a run already going.
 */
const listeners = new Set<(done: number, total: number) => void>();
export function tagSentEmails(opts: { onProgress?: (done: number, total: number) => void } = {}): Promise<TagRun> {
  const hear = opts.onProgress;
  if (hear) listeners.add(hear);
  running ??= run().finally(() => {
    running = null;
  });
  return running.finally(() => {
    if (hear) listeners.delete(hear);
  });
}

async function run(): Promise<TagRun> {
  const out: TagRun = { people: 0, emails: 0, left: 0, read: !!useStore.getState().settings.server?.id };
  if (!out.read) return out;
  const { serverCall } = await import("./serverSync");
  // Your rules changed while this was running (you named a wording): start over with the new ones, twice at most.
  for (let again = 0; again < 3; again++) {
    const st = useStore.getState();
    const key = taggerKey(st.settings);
    const due = st.contacts
      .filter((c) => tagDue(c, key))
      .map((c) => ({ contactId: c.id, emails: [...new Set([c.email, ...(c.aliases ?? [])].map((e) => e.trim().toLowerCase()))].filter((e) => /^\S+@\S+\.\S+$/.test(e)).slice(0, 4) }))
      .filter((p) => p.emails.length);
    let done = 0;
    let changed = false;
    out.left = await readInTurns(
      due,
      async (people) => {
        const at = new Date().toISOString();
        const r = await serverCall<Wire>("/api/server/sent-text", { people });
        if (!r.read) {
          out.read = false;
          return null;
        }
        const { settings, contacts, updateContact } = useStore.getState();
        if (taggerKey(settings) !== key) {
          changed = true;
          return null;
        }
        const here = new Set(contacts.map((c) => c.id));
        for (const p of r.people) {
          if (!here.has(p.contactId)) continue;
          updateContact(p.contactId, { emailTags: { key, at, emails: p.emails.map((m) => tagSent(m, settings)).slice(0, 30), replies: p.replies ?? [] } });
          out.people++;
          out.emails += p.emails.length;
        }
        done += r.people.length;
        for (const l of listeners) l(done, due.length);
        return r.people.map((p) => p.contactId);
      },
      wait,
    );
    if (!changed) break;
  }
  return out;
}
