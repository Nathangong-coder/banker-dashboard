"use client";

import { canonBank } from "./banks";
import { callPatches } from "./calendarDay";
import { chatDayKey, chatsToCheck } from "./chatEvidence";
import { interviewStep, meetingPatches, settled, type MeetingAnswer, type MeetingRec, type Meetings, type VerifyRow } from "./meetings";
import { columnsOf, placeKey } from "./processTracker";
import { targetSummer } from "./programs";
import { useStore } from "./store";
import type { Contact } from "./types";

/**
 * Puts what each meeting was into effect (owner, 2026-12-24: "it'll update bank processes based on what you say… + chat
 * count"): the records, the people on them (chat count, interviews, a call that wasn't a chat), and the Process step.
 */

/** Steps an interview moves a bank on from, when you'd placed it there yourself. */
const BEFORE_INTERVIEW = new Set(["watching", "networking", "applied"]);

const cycleNow = () => {
  const s = useStore.getState();
  return targetSummer([s.apply.profile.gradDate, s.settings.profile.year]);
};

/**
 * Save new records and what they change. A bank you'd placed at an earlier Process step moves on when a new interview
 * shows up (placing it back by hand afterwards sticks: only a NEW interview moves it), and goes back if you then say
 * that meeting wasn't an interview.
 */
export function applyMeetings(next: Meetings, opts: { now?: number; from?: number } = {}) {
  const st = useStore.getState();
  const prev = st.coverage.meetings ?? {};
  const target = cycleNow();
  const at = { ...(st.coverage.processAt ?? {}) };
  let moved = false;
  const recs = { ...next };
  for (const r of Object.values(next)) {
    const now = r.kind === "interview" && settled(r);
    const was = prev[r.id]?.kind === "interview" && settled(prev[r.id]);
    const bank = canonBank(r.firm ?? "");
    if (now && !was && bank) {
      const cyc = { cycle: r.summer ?? target, target };
      const step = interviewStep({ [r.id]: r }, bank, cyc);
      const key = placeKey(bank, cyc);
      if (step && at[key] && BEFORE_INTERVIEW.has(at[key]) && columnsOf(st.coverage).some((c) => c.id === step)) {
        recs[r.id] = { ...r, moved: { key, from: at[key] } };
        at[key] = step;
        moved = true;
      }
    } else if (!now && r.moved) {
      if (at[r.moved.key] === "first" || at[r.moved.key] === "superday") {
        at[r.moved.key] = r.moved.from;
        moved = true;
      }
      recs[r.id] = { ...r };
      delete recs[r.id].moved;
    }
  }
  if (moved || next !== prev) st.setCoverage((c) => ({ ...c, meetings: recs, ...(moved ? { processAt: at } : {}) }));
  const patches = meetingPatches(recs, useStore.getState().contacts, { now: opts.now ?? Date.now(), from: opts.from });
  for (const p of patches) useStore.getState().updateContact(p.id, p.patch, p.note ? { at: new Date().toISOString(), type: "note", note: p.note } : undefined);
  return patches.length;
}

/** You said who interviewed you (they weren't on the invite). */
export function addInterviewer(recId: string, contactId: string) {
  const recs = useStore.getState().coverage.meetings ?? {};
  const r = recs[recId];
  if (!r || r.people.includes(contactId)) return;
  applyMeetings({ ...recs, [recId]: { ...r, people: [...r.people, contactId], added: [...(r.added ?? []), contactId] } });
}

export const KIND_WORD: Record<MeetingAnswer, string> = { chat: "Coffee chat", interview: "Interview", screen: "HR screener", no: "Not a meeting with them" };

type Target = Pick<VerifyRow, "contactIds" | "at"> & { id?: string; end?: string; firm?: string; title?: string };
const FIELDS = ["interviews", "chatEvidence", "call", "status", "chatVerdicts"] as const;

/**
 * Your answer on a meeting. It beats every rule from then on, wherever it's asked (To verify, Calendar, a person's page).
 * Returns what changed in words, and an undo.
 */
export function answerMeeting(t: Target, kind: MeetingAnswer): { said: string; undo: () => void } {
  const st = useStore.getState();
  const before = st.coverage;
  const touched = new Map<string, Partial<Contact>>();
  const snap = (c: Contact) => touched.has(c.id) || touched.set(c.id, Object.fromEntries(FIELDS.map((f) => [f, c[f]])));
  // Everyone at the firm can change (the interviewer you thanked wasn't on the invite).
  const firm = t.firm || st.contacts.find((c) => t.contactIds.includes(c.id))?.bank;
  const key = canonBank(firm ?? "");
  for (const c of st.contacts) if (t.contactIds.includes(c.id) || (key && canonBank(c.bank) === key)) snap(c);

  const day = chatDayKey(t.at);
  const id = t.id ?? `c:${t.contactIds[0]}:${day}`;
  const old = before.meetings?.[id];
  const rec: MeetingRec = { ...(old ?? { id, at: t.at, end: t.end, title: (t.title ?? "").slice(0, 160), people: t.contactIds, firm }), kind, by: "you", sure: true, why: "You said so", people: old?.people.length ? old.people : t.contactIds, firm: old?.firm ?? firm };
  delete rec.signs;
  if (!rec.end) delete rec.end;
  // Your answer for that day replaces an earlier yes / no on the same day.
  const verdict = (c: Contact, days: string[], v?: "yes" | "no") => {
    const m = { ...(c.chatVerdicts ?? {}) };
    for (const d of days) {
      if (v) m[d] = v;
      else delete m[d];
    }
    useStore.getState().updateContact(c.id, { chatVerdicts: Object.keys(m).length ? m : undefined });
  };
  const people = () => useStore.getState().contacts.filter((c) => t.contactIds.includes(c.id));
  for (const c of people()) if (c.chatVerdicts?.[day] || id.startsWith("c:")) verdict(c, [day], id.startsWith("c:") && (kind === "chat" || kind === "no") ? (kind === "chat" ? "yes" : "no") : undefined);
  applyMeetings({ ...(before.meetings ?? {}), [id]: rec });
  if (kind === "chat" && !id.startsWith("c:"))
    for (const { id: cid, patch } of callPatches([{ id, title: rec.title, start: rec.at, end: rec.end ?? rec.at, allDay: false, attendees: [], contactIds: rec.people }], people())) useStore.getState().updateContact(cid, patch);
  // "No" also settles the thank-you email that went with it.
  if (kind === "no")
    for (const c of people()) {
      const rest = chatsToCheck(c).filter((r) => Math.abs(Date.parse(r.at) - Date.parse(t.at)) < 7 * 86_400_000);
      if (rest.length) verdict(c, rest.map((r) => r.day), "no");
    }

  return {
    said: effectOf(rec, firm),
    undo: () => {
      const s = useStore.getState();
      s.setCoverage((c) => {
        const m = { ...(c.meetings ?? {}) };
        if (old) m[id] = old;
        else delete m[id];
        return { ...c, meetings: m, processAt: before.processAt };
      });
      for (const [cid, patch] of touched) s.updateContact(cid, patch);
    },
  };
}

/** What your answer just did, in one line. */
function effectOf(r: MeetingRec, firm?: string): string {
  const s = useStore.getState();
  const who = r.people.map((id) => s.contacts.find((c) => c.id === id)?.name).filter(Boolean).join(", ");
  if (r.kind === "chat") return `Counted as a coffee chat${who ? ` with ${who}` : ""}.`;
  if (r.kind === "no") return "Not counted.";
  if (!firm) return `${KIND_WORD[r.kind]}: not counted as a chat.`;
  if (r.kind === "screen") return `HR screener: not counted as a chat. ${firm} is off Outreach for now (Filtered banks brings it back).`;
  const target = cycleNow();
  const cyc = { cycle: r.summer ?? target, target };
  const step = s.coverage.processAt?.[placeKey(canonBank(firm), cyc)] ?? interviewStep(s.coverage.meetings, canonBank(firm), cyc);
  const label = columnsOf(s.coverage).find((c) => c.id === step)?.label;
  return `Interview: not counted as a chat.${label ? ` ${firm} is at ${label}${cyc.cycle !== target ? ` on the Summer ${cyc.cycle} board` : ", off Outreach"}.` : ""}`;
}

/** The interviewer nobody tracks is thanked. */
export function markThanked(id: string): () => void {
  const put = (done?: string) =>
    useStore.getState().setCoverage((c) => {
      const r = c.meetings?.[id];
      if (!r) return c;
      const n = { ...r, done };
      if (!done) delete n.done;
      return { ...c, meetings: { ...c.meetings, [id]: n } };
    });
  put(new Date().toISOString());
  return () => put();
}

/** Put a bank back on Outreach after an HR screener (or leave it off again). */
export function keepNetworking(key: string, on = true) {
  useStore.getState().setCoverage((c) => {
    const m = { ...(c.screenOk ?? {}) };
    if (on) m[key] = new Date().toISOString();
    else delete m[key];
    return { ...c, screenOk: m };
  });
}
