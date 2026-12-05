"use client";

import { useStore } from "./store";
import { gmailModify } from "./gmail";
import { googleClientId } from "./keys";
import { DEFAULT_LABELS, draftActions, knownBankLabels, nextApplied, placeLabels, planAppLabels, planDraftLabels, planLabels, threadsOf, type LabelChange } from "./gmailLabels";
import { emailVerified, leftFirm } from "./outreach";
import { seniorBlocked } from "./outreachRun";
import type { Contact, Settings } from "./types";

export type Call = NonNullable<Awaited<ReturnType<typeof gmailModify>>>;
type Label = { id: string; name: string; type?: string };

/** Why a draft needs a look before it goes (CHECK - email or role), or undefined. */
export function checkWhy(c: Contact, s: Settings): string | undefined {
  if (!emailVerified(c)) return `email not verified (${c.emailSource ?? "unknown source"}${c.emailStatus ? `: ${c.emailStatus}` : ""})`;
  if (c.mail?.otherPerson) return `Gmail shows this address as ${c.mail.otherPerson}'s`;
  const left = leftFirm(c);
  if (left) return `LinkedIn says they're at ${left} now`;
  if (seniorBlocked(c, s)) return "VP or above without a shared tie (your rule)";
  return undefined;
}

/** A draft's current message (its id changes every time the draft is updated) and that message's labels. */
export async function draftMessage(call: Call, draftId: string) {
  const r = await call<{ message?: { id: string; threadId?: string; labelIds?: string[] } }>(`/drafts/${draftId}?format=minimal`).catch(() => null);
  return r?.message ?? null;
}

async function modify(call: Call, ch: { threadId: string; draftId?: string; messageId?: string }, add: string[], remove: string[]) {
  const body = JSON.stringify({ addLabelIds: add, removeLabelIds: remove });
  if (ch.messageId) {
    const ok = await call(`/messages/${ch.messageId}/modify`, { method: "POST", body }).then(() => true).catch(() => false);
    return ok; // gone from Gmail since
  }
  if (ch.draftId) {
    const m = await draftMessage(call, ch.draftId);
    if (!m) return false; // sent or deleted since
    await call(`/messages/${m.id}/modify`, { method: "POST", body });
    return true;
  }
  await call(`/threads/${ch.threadId}/modify`, { method: "POST", body });
  return true;
}

export async function labelsOf(call: Call) {
  return (await call<{ labels: Label[] }>("/labels")).labels;
}

/** Reads the labels on every thread you wrote in and works out the changes (nothing is changed yet). */
export async function previewLabels(opts: { interactive?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<LabelChange[] | null> {
  const st = useStore.getState();
  const rules = st.settings.labels ?? DEFAULT_LABELS;
  const call = await gmailModify(googleClientId(st.settings), opts.interactive ?? true);
  if (!call) return null;
  const labels = await labelsOf(call);
  const nameOf = new Map(labels.map((l) => [l.id, l.name]));
  const threads = [...new Set(st.contacts.flatMap(threadsOf))];
  const current = new Map<string, string[]>();
  for (let i = 0; i < threads.length; i += 10) {
    await Promise.all(
      threads.slice(i, i + 10).map(async (t) => {
        const r = await call<{ messages?: { labelIds?: string[] }[] }>(`/threads/${t}?format=minimal`).catch(() => null);
        if (r) current.set(t, [...new Set((r.messages ?? []).flatMap((m) => m.labelIds ?? []))].map((id) => nameOf.get(id) ?? id));
      }),
    );
    opts.onProgress?.(Math.min(i + 10, threads.length), threads.length);
  }
  const existing = labels.filter((l) => l.type !== "system").map((l) => l.name);
  rememberBankLabels(existing);
  const plan = planLabels(st.contacts, rules, current, existing);
  // Application emails (confirmations, interviews…) get the firm's IB/Bank label too.
  const appIds = rules.bank === false ? [] : [...new Set(st.apply.jobs.flatMap((j) => (j.company ? (j.emails ?? []).map((e) => e.id) : [])))];
  const onMsg = new Map<string, string[]>();
  for (let i = 0; i < appIds.length; i += 10)
    await Promise.all(
      appIds.slice(i, i + 10).map(async (id) => {
        const r = await call<{ labelIds?: string[] }>(`/messages/${id}?format=minimal`).catch(() => null);
        if (r) onMsg.set(id, (r.labelIds ?? []).map((x) => nameOf.get(x) ?? x));
      }),
    );
  const apps = planAppLabels(st.apply.jobs, rules, onMsg, existing);
  // Unsent Gmail drafts: SEND NOW / HOLD - desk full / CHECK - email or role, plus their bank / office / group labels
  // (so the email carries them once it's scheduled or sent).
  const withPlace = rules.bank !== false || rules.office;
  if (rules.action === false && !withPlace) return [...plan, ...apps];
  const actions = draftActions(st.contacts, st.settings.followUp.livePerBank, (c) => checkWhy(c, st.settings));
  const byId = new Map(st.contacts.map((c) => [c.id, c]));
  const more = new Map(actions.map((a) => [a.contactId, withPlace && byId.get(a.contactId) ? placeLabels(byId.get(a.contactId)!, rules, existing) : []]));
  const onDraft = new Map<string, string[]>();
  for (let i = 0; i < actions.length; i += 10)
    await Promise.all(
      actions.slice(i, i + 10).map(async (a) => {
        const m = await draftMessage(call, a.draftId);
        if (m) onDraft.set(a.draftId, (m.labelIds ?? []).map((id) => nameOf.get(id) ?? id));
      }),
    );
  return [...planDraftLabels(actions, onDraft, rules.applied, { action: rules.action !== false, more }), ...plan, ...apps];
}

/** Keeps the bank label names your Gmail has (settings.labels.known), so Open in Gmail opens the label you use. */
export function rememberBankLabels(names: string[]) {
  const known = knownBankLabels(names);
  const st = useStore.getState();
  const was = st.settings.labels?.known ?? [];
  if (known.length === was.length && known.every((n, i) => n === was[i])) return;
  st.setSettings((s) => ({ ...s, labels: { ...(s.labels ?? DEFAULT_LABELS), known } }));
}

export async function ensureIds(call: Call, names: string[]) {
  const labels = await labelsOf(call);
  const id = new Map(labels.map((l) => [l.name, l.id]));
  for (const n of [...new Set(names)].sort((a, b) => a.split("/").length - b.split("/").length)) {
    // Parents first, so Gmail nests them ("IB" → "IB/SF" → "IB/SF/Bank/…").
    const parts = n.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join("/");
      if (id.has(p)) continue;
      const made = await call<Label>("/labels", { method: "POST", body: JSON.stringify({ name: p, labelListVisibility: "labelShow", messageListVisibility: "show" }) });
      id.set(p, made.id);
    }
  }
  return id;
}

/** Applies the changes and logs them (Undo reverses one run). */
export async function applyLabels(changes: LabelChange[], interactive = true) {
  const st = useStore.getState();
  const call = await gmailModify(googleClientId(st.settings), interactive);
  if (!call || !changes.length) return 0;
  const id = await ensureIds(call, changes.flatMap((c) => [...c.add, ...c.remove]));
  rememberBankLabels([...id.keys()]);
  const done: LabelChange[] = [];
  for (const ch of changes)
    if (await modify(call, ch, ch.add.map((n) => id.get(n)!).filter(Boolean), ch.remove.map((n) => id.get(n)!).filter(Boolean))) done.push(ch);
  const rules = st.settings.labels ?? DEFAULT_LABELS;
  const run = { at: new Date().toISOString(), changes: done.slice(0, 400).map(({ threadId, draftId, messageId, contactId, name, add, remove, why }) => ({ threadId, draftId, messageId, contactId, name, add, remove, why })) };
  if (done.length)
    st.setSettings((s) => ({ ...s, labels: { ...rules, ...s.labels, applied: nextApplied(s.labels?.applied ?? {}, done), log: [run, ...(s.labels?.log ?? [])].slice(0, 5) } }));
  return done.length;
}

/** Puts back what one run changed, or (with `index`) just one change of it. */
export async function undoLabels(at: string, index?: number) {
  const st = useStore.getState();
  const run = st.settings.labels?.log?.find((r) => r.at === at);
  if (!run) return 0;
  const pick = run.changes.map((ch, i) => ({ ch, i })).filter(({ ch, i }) => !ch.undone && (index === undefined || i === index));
  if (!pick.length) return 0;
  const call = await gmailModify(googleClientId(st.settings), true);
  if (!call) return 0;
  const id = await ensureIds(call, pick.flatMap(({ ch }) => [...ch.add, ...ch.remove]));
  for (const { ch } of pick) await modify(call, ch, ch.remove.map((n) => id.get(n)!).filter(Boolean), ch.add.map((n) => id.get(n)!).filter(Boolean));
  const undone = new Set(pick.map((x) => x.i));
  st.setSettings((s) => ({
    ...s,
    labels: {
      ...(s.labels ?? DEFAULT_LABELS),
      applied: nextApplied(s.labels?.applied ?? {}, pick.map((x) => x.ch), true),
      log: (s.labels?.log ?? [])
        .map((r) => (r.at !== at ? r : { ...r, changes: r.changes.map((ch, i) => (undone.has(i) ? { ...ch, undone: true } : ch)) }))
        .filter((r) => r.changes.some((ch) => !ch.undone)),
    },
  }));
  return pick.length;
}

/**
 * For the background Sync: batches that still need their "Outreach/Batch N" label get it, then (only when "keep them up
 * to date" is on) everything else. Both only when the label permission is already granted in this tab.
 */
export async function autoLabels() {
  const { labelPendingBatches } = await import("./batchRun");
  const batched = await labelPendingBatches().catch(() => 0);
  const st = useStore.getState();
  if (!st.settings.labels?.auto) return batched;
  const plan = await previewLabels({ interactive: false });
  return batched + (plan ? await applyLabels(plan, false) : 0);
}
