"use client";

import { create } from "zustand";
import { useStore } from "./store";
import { callApi } from "./api";
import { sendCommand } from "./applyBridge";
import { addProspects, enrichContacts } from "./actions";
import { canonBank } from "./banks";
import { hasKey } from "./keys";
import { rulesOf, seniorSkipReason } from "./outreach";
import { linkedinSlug } from "./util";
import { cardToCandidate, parsePeopleCard, peopleQueries, searchHooksOf, type RawCard } from "./peopleSearch";
import type { BoardRow } from "./outreachBoard";
import type { Contact, Prospect } from "./types";
import { toast } from "@/components/ui";

/**
 * "Find people on LinkedIn" from the Outreach home (owner, 2026-11-27): for every bank × office still missing
 * people, one LinkedIn people search per search hook that's on (Settings → Email → Search hooks), run by the
 * extension in your browser. Each search's cards come back here (`peopleFound`): matches (at the bank now, that
 * office, VP or below, your senior rule) go straight into the tracker; once an office has enough, the extension skips
 * its remaining searches. It keeps going until the list is done or something stops it, then pings your laptop
 * (a browser notification) and your phone (WhatsApp / ntfy, whichever is connected) and, if you ticked it, looks up
 * the new people's emails. Everyone not added is kept for this session with the reason ("maybe" list).
 */
export interface PeopleRun {
  running: boolean;
  text?: string;
  searched: number;
  total: number;
  /** Contact ids added in this run. */
  added: string[];
  /** Read but not added (maybe / already tracked), newest first. */
  skipped: { name: string; bank: string; why: string; linkedin: string }[];
  /** bank|office → how many more this office needs (counts down as people are added). */
  need: Record<string, number>;
  findEmails: boolean;
  at?: string;
}

export const usePeopleRun = create<PeopleRun & { set: (p: Partial<PeopleRun>) => void }>((set) => ({
  running: false,
  searched: 0,
  total: 0,
  added: [],
  skipped: [],
  need: {},
  findEmails: true,
  set: (p) => set(p),
}));

const keyOf = (bank: string, office: string) => `${canonBank(bank)}|${office}`;

/** Start a run over these board rows (only offices still missing people). Returns how many searches were queued. */
export async function startPeopleSearch(rows: BoardRow[], opts: { findEmails: boolean; watch?: boolean; perSearch?: number }): Promise<number> {
  const st = useStore.getState();
  const hooks = searchHooksOf(st.settings, rulesOf(st.settings));
  const need: Record<string, number> = {};
  const searches = rows.flatMap((r) =>
    r.offices
      .filter((o) => o.missing > 0)
      .flatMap((o) => {
        need[keyOf(r.bank, o.office)] = o.missing;
        return peopleQueries(r.bank, o, hooks).map((q) => ({ url: q.url, bank: r.bank, office: o.office, hookId: q.hookId, label: q.label }));
      }),
  );
  if (!searches.length) throw new Error(hooks.some((h) => h.on) ? "Every office on this list already has enough people." : "Turn on at least one search hook (Settings → Email → Search hooks).");
  // Asked now, from your click: the "done" notification on this laptop.
  if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
  const r = await sendCommand<{ started: boolean; total: number }>("findPeople", { searches, perSearch: opts.perSearch ?? 10, watch: opts.watch === true });
  usePeopleRun.getState().set({ running: true, searched: 0, total: r.total, added: [], skipped: [], need, findEmails: opts.findEmails, text: `Starting ${r.total} LinkedIn searches…`, at: new Date().toISOString() });
  return r.total;
}

export const stopPeopleSearch = () => sendCommand("stopPeople", {});

/** Read the LinkedIn profiles of these people (for tailored emails): only ones with a LinkedIn link and no profile yet. */
export async function readProfilesFor(ids: string[], watch = false): Promise<number> {
  const people = useStore
    .getState()
    .contacts.filter((c) => ids.includes(c.id) && !c.profile?.text && linkedinSlug(c.linkedin))
    .map((c) => ({ id: c.id, slug: linkedinSlug(c.linkedin) }));
  if (!people.length) return 0;
  const r = await sendCommand<{ total: number }>("readProfiles", { people, watch });
  usePeopleRun.getState().set({ running: true, text: `Reading ${r.total} LinkedIn profiles…` });
  return r.total;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

const tracked = (p: Prospect, contacts: Contact[]) => {
  const slug = linkedinSlug(p.linkedin);
  return contacts.find((c) => (slug && linkedinSlug(c.linkedin) === slug) || (c.name.toLowerCase().trim() === p.name.toLowerCase().trim() && canonBank(c.bank) === canonBank(p.bank)));
};

/** One search's result cards (untrusted: they come from a web page). Answers `enough` when the office is full. */
function peopleFound(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const bank = str(p.bank, 120);
  const office = str(p.office, 40);
  const hook = str(p.hookId, 40);
  if (!bank) return { ok: false };
  const run = usePeopleRun.getState();
  const k = keyOf(bank, office);
  const raw = (Array.isArray(p.cards) ? p.cards : []).slice(0, 25) as RawCard[];
  const st = useStore.getState();
  const rules = rulesOf(st.settings);
  const hookLabel = searchHooksOf(st.settings, rules).find((h) => h.id === hook)?.label;
  let left = run.need[k] ?? 0;
  const add: Prospect[] = [];
  const skipped: PeopleRun["skipped"] = [];
  for (const card of raw.map(parsePeopleCard).filter((c) => c.slug && c.name)) {
    const cand = cardToCandidate(card, bank, office || undefined);
    const skip = (why: string) => skipped.push({ name: cand.name, bank, why, linkedin: cand.linkedin });
    if (tracked(cand, [...st.contacts, ...add.map((a) => ({ name: a.name, bank: a.bank, linkedin: a.linkedin }) as Contact)])) continue; // already yours: not news
    if (cand.verdict !== "match") {
      if (cand.verdict === "maybe") skip(cand.reasons ?? "maybe");
      continue;
    }
    const senior = seniorSkipReason({ position: cand.position || cand.title, headline: cand.title, school: cand.school, comment: cand.snippet, location: cand.location ?? "", profile: undefined }, rules);
    if (senior) {
      skip(senior);
      continue;
    }
    if (left <= 0) {
      skip(`${office || bank} already has enough people`);
      continue;
    }
    left--;
    add.push({ ...cand, reasons: hookLabel ? `LinkedIn search: ${hookLabel}` : "LinkedIn search" });
  }
  const added = add.length ? addProspects(add, !!st.workbook) : [];
  run.set({
    searched: run.searched + 1,
    added: [...run.added, ...added.map((c) => c.id)],
    skipped: [...skipped, ...run.skipped].slice(0, 200),
    need: { ...run.need, [k]: left },
  });
  return { ok: true, enough: left <= 0, key: `${bank}|${office}` };
}

async function peopleStatus(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const text = str(p.text, 300);
  const done = p.done === true;
  const run = usePeopleRun.getState();
  run.set({ text, running: !done });
  if (!done) return { ok: true };
  if (p.profiles === true) {
    toast.info(text);
    return { ok: true };
  }
  const added = run.added.length;
  const line = `${text} Added ${added} ${added === 1 ? "person" : "people"} to your tracker${run.skipped.length ? `, ${run.skipped.length} to check` : ""}.`;
  run.set({ text: line });
  (p.error === true ? toast.err : toast.ok)(line);
  await pingDone(p.error === true ? "LinkedIn search stopped" : "LinkedIn search done", line);
  if (added && run.findEmails && (hasKey(useStore.getState().settings, "apollo") || hasKey(useStore.getState().settings, "hunter"))) {
    run.set({ text: `${line} Finding their emails…`, running: true });
    try {
      const r = await enrichContacts(run.added);
      run.set({ text: `${line} Found ${r.found} of ${r.attempted} emails.`, running: false });
    } catch (e) {
      run.set({ text: `${line} Email lookup failed: ${(e as Error).message}`, running: false });
    }
  }
  return { ok: true };
}

/** Laptop (a browser notification) + phone (WhatsApp, else ntfy) when a long run ends. Quiet when neither is set up. */
async function pingDone(title: string, message: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body: message, tag: "coverage-people" });
  } catch {
    // Notifications blocked: the toast is enough.
  }
  const st = useStore.getState();
  const k = st.settings.keys;
  const body = `${message}\n${window.location.origin}/outreach`;
  try {
    if (k.whatsappPhone && k.whatsappApiKey) await callApi("/api/notify", { channel: "whatsapp", title, message: `*${title}*\n${body}`, whatsapp: { phone: k.whatsappPhone, apiKey: k.whatsappApiKey } }, st.settings);
    else if (k.ntfyTopic) await callApi("/api/notify", { channel: "ntfy", title, message: body, ntfy: { server: k.ntfyServer || "https://ntfy.sh", topic: k.ntfyTopic } }, st.settings);
  } catch (e) {
    toast.err(`Couldn't ping your phone: ${(e as Error).message}`);
  }
}

/** A profile the extension read: kept as `contact.profile` (the only source for "your path from X to Y"). */
function profileRead(payload: unknown) {
  const p = (payload ?? {}) as Record<string, unknown>;
  const id = str(p.id, 200);
  const slug = str(p.slug, 120).toLowerCase();
  const text = str(p.text, 8000);
  const c = useStore.getState().contacts.find((x) => x.id === id);
  // The page must be the person we asked for (the slug on file), never whoever LinkedIn redirected to.
  if (!c || !text || linkedinSlug(c.linkedin) !== decodeURIComponent(slug).toLowerCase()) return { ok: false };
  useStore.getState().updateContact(c.id, { profile: { text, source: "linkedin", capturedAt: new Date().toISOString() } }, { at: new Date().toISOString(), type: "note", note: "LinkedIn profile read (for tailored emails)" });
  return { ok: true };
}

export const PEOPLE_HANDLERS: Record<string, (payload: unknown) => unknown> = { peopleFound, peopleStatus, profileRead };
