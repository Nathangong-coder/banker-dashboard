"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Pencil, RotateCcw, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { notBeforeOf, sendableDraft } from "@/lib/serverSync";
import { pendingSend } from "@/lib/followups";
import { isoDayIn, planBatch, windowOf, daysLabel, type BatchOptions, type BatchPlan } from "@/lib/sendWindow";
import { scheduleAtTimes, seniorBlocked, sendModeOf } from "@/lib/outreachRun";
import { timingPlan } from "@/lib/timingRun";
import { BATCH_SIZE, fillBatch, shortBatch, shortBatchText } from "@/lib/outreachBatches";
import { NameWarning } from "./NameWarning";
import { EmailGuessNote } from "@/components/EmailGuessNote";
import { tzLabel } from "@/lib/availability";
import type { Contact } from "@/lib/types";
import { Button, Checkbox, Field, Input, Select, toast } from "./ui";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const mins = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + (m || 0);
};
const plusDays = (n: number) => isoDayIn(new Date(Date.now() + n * 86_400_000));
/** A Date → the value of an <input type="datetime-local"> (your time). */
const localValue = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** A repeatable random sequence (the preview mustn't reshuffle on every keystroke). */
function seeded(seed: number) {
  let x = seed;
  return () => {
    x = (x * 9301 + 0.49297) % 1;
    return x;
  };
}

const PASSED_NOTE = /had passed/i;

/** Day choices: today / tomorrow / a date are all "date" in the planner. */
type DayPick = "keep" | "today" | "tomorrow" | "date" | "auto";

/** Already sent to Coverage's queue, waiting on the Gmail list, or a Gmail draft ready to go. */
export const canSchedule = (c: Contact) =>
  // Already in Gmail's Scheduled folder: change it in Gmail, never a second copy (owner, 2026-12-16: 4 emails Gmail had
  // just scheduled were counted again with the next 10 as "Draft & schedule 14").
  pendingSend(c)?.how !== "gmail" && (!!c.serverSend || c.gmailSchedule?.state === "waiting" || c.gmailSchedule?.state === "failed" || !!sendableDraft(c));
const currentAt = (c: Contact) => c.serverSend?.sendAt ?? (c.gmailSchedule && c.gmailSchedule.state !== "scheduled" ? c.gmailSchedule.at : undefined);

/**
 * Schedule (or re-time) many emails at once (owner, 2026-12-03: "schedule on the same day, more customization"):
 * today, tomorrow, any date or the next send day; as soon as possible, spread through a range, or from a time; their
 * time zone or yours; N minutes apart, random minutes if you like; and any single email's time edited by hand. Works in
 * both send modes: Coverage's queue, or the "To schedule in Gmail" list. Nothing here is blocked by your send days or
 * the follow-up spacing: those are flagged in the preview, and a time that has passed today moves to the next minute.
 */
export function BatchSchedule({ contacts: initial, onClose, onScheduled }: { contacts: Contact[]; onClose: () => void; onScheduled?: (ids: string[]) => void }) {
  // Re-read after "Put in Gmail first" (their Gmail draft ids are new).
  const [contacts, setContacts] = useState(initial);
  const saved = useStore((s) => s.settings.sendWindow);
  const settings = useStore((s) => s.settings);
  const everyone = useStore((s) => s.contacts);
  const mode = sendModeOf(settings);
  const w = windowOf({ sendWindow: saved });
  const usable0 = useMemo(() => contacts.filter(canSchedule), [contacts]);
  const inGmail = contacts.filter((c) => c.gmailSchedule?.state === "scheduled").length;
  // Named, never quietly drafted (owner, 2026-12-03: a Schedule button made Gmail drafts nobody approved).
  const leftOut = contacts.filter((c) => !canSchedule(c) && c.gmailSchedule?.state !== "scheduled");
  const unusable = leftOut.length;
  // Left out but with a draft in Coverage you wrote: one click puts exactly these in Gmail (named, never silent).
  const toGmail = leftOut.filter((c) => c.draft && !c.draft.gmailDraftId && c.email);
  const [putting, setPutting] = useState(false);
  const putInGmail = async () => {
    setPutting(true);
    try {
      const { gmailDrafts, gmailNotes } = await import("@/lib/outreachRun");
      const r = await gmailDrafts(toGmail.map((c) => c.id));
      const n = gmailNotes(r);
      if (n.ok) toast.ok(n.ok);
      for (const e of n.err) toast.err(e);
      const all = useStore.getState().contacts;
      setContacts(initial.map((c) => all.find((x) => x.id === c.id) ?? c));
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setPutting(false);
    }
  };
  const anyQueued = usable0.some((c) => currentAt(c));
  // Follow-ups start on suggested times (lib/sendTiming.ts); first emails keep the even spread the suggestions learn from.
  const suggest = !settings.timing?.off;
  const allFollowUps = usable0.length > 0 && usable0.every((c) => (sendableDraft(c)?.step ?? 0) > 0);
  const [dayPick, setDayPick] = useState<DayPick>(anyQueued ? "keep" : "auto");
  const [date, setDate] = useState(plusDays(0));
  const [opts, setOpts] = useState<Omit<BatchOptions, "day">>({
    time: { mode: anyQueued ? "keep" : suggest && allFollowUps ? "suggested" : "spread", start: w.start * 60, end: w.end * 60, at: w.start * 60 },
    basis: w.basis,
    gap: 4,
    randomize: true,
  });
  // Your edits per email (your time), and who you took out of this batch.
  const [overrides, setOverrides] = useState<Map<string, Date>>(new Map());
  const [editing, setEditing] = useState<string | null>(null);
  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // One random draw per dialog, so the preview doesn't reshuffle on every keystroke.
  const [seed] = useState(() => Math.random());
  // "Now", refreshed every 30 s while the dialog is open, so ASAP and moved times stay ahead of the clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const usable = useMemo(() => usable0.filter((c) => !dropped.has(c.id)), [usable0, dropped]);
  const plan = useMemo(() => {
    const here = new Set(usable.map((c) => c.id));
    const taken = everyone.flatMap((c) => (!here.has(c.id) && currentAt(c) && Date.parse(currentAt(c)!) > now ? [new Date(currentAt(c)!)] : []));
    const current = new Map(usable.flatMap((c) => (currentAt(c) ? [[c.id, new Date(currentAt(c)!)] as const] : [])));
    const day: BatchOptions["day"] =
      dayPick === "today" ? { mode: "date", date: plusDays(0) } : dayPick === "tomorrow" ? { mode: "date", date: plusDays(1) } : dayPick === "date" ? { mode: "date", date } : { mode: dayPick };
    const out = planBatch(usable, { ...opts, day }, windowOf({ sendWindow: saved }), current, new Date(now), notBeforeOf, seeded(seed), opts.time.mode === "suggested" ? timingPlan() : undefined, taken);
    for (const [id, at] of overrides) if (out.has(id)) out.set(id, { ...out.get(id)!, at, warn: at.getTime() < now + 60_000 ? "that time has already passed" : undefined, note: "set by you" });
    return out;
  }, [usable, everyone, opts, dayPick, date, saved, overrides, seed, now]);
  // Batches of 5 first emails (owner, 2026-12-04: "I don't want it so sometimes you only get 1 in a batch"): 1–4 new
  // first emails need "Schedule anyway"; ready people (same desk, then bank, then anyone) can be added. Follow-ups and
  // re-timed emails don't count.
  const short = shortBatch(usable.filter((c) => !currentAt(c)).map((c) => sendableDraft(c)?.step ?? 1));
  const [anyway, setAnyway] = useState(false);
  const extra = useMemo(() => {
    if (!short) return [];
    const firsts = usable.filter((c) => !currentAt(c) && sendableDraft(c)?.step === 0);
    const inDialog = new Set(contacts.map((c) => c.id));
    const ready = everyone.filter((c) => !inDialog.has(c.id) && !c.serverSend && !c.gmailSchedule && sendableDraft(c)?.step === 0 && !seniorBlocked(c, settings));
    return fillBatch(firsts, ready, BATCH_SIZE - short);
  }, [short, usable, contacts, everyone, settings]);
  const warnings = [...plan.values()].filter((p) => p.warn).length;
  // "9:01 AM had passed: moved to the next free minute" said once, not on every row.
  const movedN = [...plan.values()].filter((p) => p.note && PASSED_NOTE.test(p.note)).length;
  const movedNote = movedN ? `${movedN === usable.length ? "Today's window had started, so these" : `${movedN} of these`} go at the next free minutes.` : "";
  const passed = [...plan.values()].filter((p) => p.warn?.includes("already passed")).length;
  const set = (patch: Partial<BatchOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const fmt = (d: Date, tz: string) => `${d.toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ${tzLabel(tz, d)}`;
  const mine = (d: Date, p: BatchPlan) => (p.tz === Intl.DateTimeFormat().resolvedOptions().timeZone ? "" : ` · ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} your time`);
  const asap = opts.time.mode === "asap";
  const suggested = opts.time.mode === "suggested";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
        <Field label="Day">
          <div className="flex flex-wrap gap-2">
            <Select className="min-w-0 flex-1" value={asap ? "today" : suggested ? "auto" : dayPick} disabled={asap || suggested} onChange={(e) => setDayPick(e.target.value as DayPick)}>
              {anyQueued && <option value="keep">Keep each one&apos;s day</option>}
              <option value="today">Today</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="date">Pick a day…</option>
              <option value="auto">{suggested ? "Suggested for each person" : `Next send day (${opts.anyDay ? "any day" : daysLabel(w.days)})`}</option>
            </Select>
            {dayPick === "date" && !asap && !suggested && <Input type="date" className="w-auto" value={date} min={plusDays(0)} onChange={(e) => setDate(e.target.value)} aria-label="Date" />}
          </div>
        </Field>
        <Field label="Time">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            <Select className="min-w-0 flex-1" value={opts.time.mode} onChange={(e) => set({ time: { ...opts.time, mode: e.target.value as BatchOptions["time"]["mode"] } })}>
              {anyQueued && <option value="keep">Keep each one&apos;s time</option>}
              {suggest && <option value="suggested">Suggested for each person</option>}
              <option value="asap">As soon as possible (from 10 min)</option>
              <option value="spread">Spread between…</option>
              <option value="exact">Starting at…</option>
            </Select>
            {opts.time.mode === "spread" && (
              <div className="flex items-center gap-2">
                <Input type="time" step={60} className="min-w-0 flex-1" value={hhmm(opts.time.start ?? 540)} onChange={(e) => set({ time: { ...opts.time, start: mins(e.target.value) } })} aria-label="From" />
                <span className="text-[12px] text-muted">to</span>
                <Input type="time" step={60} className="min-w-0 flex-1" value={hhmm(opts.time.end ?? 660)} onChange={(e) => set({ time: { ...opts.time, end: mins(e.target.value) } })} aria-label="To" />
              </div>
            )}
            {opts.time.mode === "exact" && <Input type="time" step={60} className="w-auto" value={hhmm(opts.time.at ?? 540)} onChange={(e) => set({ time: { ...opts.time, at: mins(e.target.value) } })} aria-label="Time" />}
          </div>
        </Field>
        <Field label="In whose time zone">
          <Select className="w-full" value={opts.basis} onChange={(e) => set({ basis: e.target.value as BatchOptions["basis"] })}>
            <option value="recipient">The banker&apos;s (NY → ET, SF → PT…)</option>
            <option value="mine">Mine</option>
          </Select>
        </Field>
        <Field label="Minutes between sends" hint={suggested ? "Suggested times are always at least 3 minutes apart." : "Per time zone, same day. 0 = all at once."}>
          <Input type="number" min={0} max={120} disabled={suggested} value={opts.gap} onChange={(e) => set({ gap: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-ink-2">
        {(opts.time.mode === "spread" || asap) && (
          <label className="inline-flex items-center gap-1.5">
            <Checkbox checked={!!opts.randomize} onChange={(v) => set({ randomize: v })} /> Random minutes (never :00 / :05)
          </label>
        )}
        {dayPick === "auto" && !asap && !suggested && (
          <label className="inline-flex items-center gap-1.5">
            <Checkbox checked={!!opts.anyDay} onChange={(v) => set({ anyDay: v })} /> Any day of the week, not just {daysLabel(w.days)}
          </label>
        )}
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center gap-x-2 text-[12px] font-medium text-ink-2">
          <span>
            {usable.length} email{usable.length === 1 ? "" : "s"}
            {warnings ? <span className="text-amber"> · {warnings} flagged</span> : null}
            {unusable > 0 ? (
              <span className="font-normal text-muted" title={leftOut.map((c) => c.name).join(", ")}>
                {" "}
                · left out, no Gmail draft yet: {leftOut.slice(0, 4).map((c) => c.name).join(", ")}
                {unusable > 4 ? ` +${unusable - 4} more` : ""}
                {toGmail.length ? "" : " (draft them first if you want them)"}
              </span>
            ) : null}
            {toGmail.length > 0 && (
              <Button size="sm" className="ml-1" loading={putting} disabled={putting} onClick={() => void putInGmail()}>
                Put {toGmail.length === 1 ? `${toGmail[0].name.split(" ")[0]}'s draft` : `these ${toGmail.length} drafts`} in Gmail first
              </Button>
            )}
            {inGmail > 0 ? <span className="font-normal text-muted"> · {inGmail} already in Gmail&apos;s Scheduled folder (change those in Gmail)</span> : null}
          </span>
          {(overrides.size > 0 || dropped.size > 0) && (
            <button type="button" className="ml-auto inline-flex items-center gap-1 font-normal text-muted hover:text-ink" onClick={() => (setOverrides(new Map()), setDropped(new Set()))}>
              <RotateCcw className="size-3" aria-hidden="true" /> Reset edits
            </button>
          )}
        </div>
        {movedNote && <p className="mb-1 text-[12px] text-muted">{movedNote}</p>}
        <ul className="max-h-[320px] divide-y divide-line overflow-y-auto rounded-md border border-line text-[12.5px]">
          {[...usable].sort((a, b) => plan.get(a.id)!.at.getTime() - plan.get(b.id)!.at.getTime()).map((c) => {
            const p = plan.get(c.id)!;
            const cur = currentAt(c);
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                <span className="min-w-[140px] flex-1">
                  {c.name} <span className="text-muted">· {c.bank}</span>
                </span>
                {cur && <span className="text-[11.5px] text-muted line-through">{fmt(new Date(cur), p.tz)}</span>}
                {editing === c.id ? (
                  <Input
                    type="datetime-local"
                    autoFocus
                    className="w-auto"
                    min={localValue(new Date(now))}
                    defaultValue={localValue(p.at)}
                    aria-label={`Send time for ${c.name} (your time)`}
                    onBlur={(e) => {
                      const d = e.target.value ? new Date(e.target.value) : null;
                      if (d && !Number.isNaN(d.getTime())) setOverrides((m) => new Map(m).set(c.id, d));
                      setEditing(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setEditing(null);
                    }}
                  />
                ) : (
                  <button type="button" className="group inline-flex items-center gap-1 rounded px-1 font-medium text-ink hover:bg-hover" title="Change this one's time (your time zone)" onClick={() => setEditing(c.id)}>
                    <span className="num">{fmt(p.at, p.tz)}</span>
                    <span className="text-[11.5px] font-normal text-muted">{mine(p.at, p)}</span>
                    <Pencil className="size-3 text-muted opacity-60 group-hover:opacity-100" aria-hidden="true" />
                  </button>
                )}
                <button type="button" aria-label={`Leave ${c.name} out`} title="Leave out of this batch" className="grid size-6 place-items-center rounded text-muted hover:bg-hover hover:text-ink" onClick={() => setDropped((s) => new Set(s).add(c.id))}>
                  <X className="size-3.5" />
                </button>
                {(p.warn || (p.note && !PASSED_NOTE.test(p.note))) && <span className={`w-full text-[11.5px] ${p.warn ? "text-amber" : "text-muted"}`}>{p.warn ? `⚠ ${p.warn}` : p.note}</span>}
                <NameWarning c={c} compact className="w-full" />
                <EmailGuessNote c={c} compact className="w-full" />
              </li>
            );
          })}
        </ul>
      </div>

      {short > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-line bg-amber-soft px-3 py-2 text-[12.5px] text-amber">
          <span className="min-w-[200px] flex-1">
            {shortBatchText(short)}
            {extra.length ? ` Ready to add: ${extra.map((c) => `${c.name} (${c.bank})`).join(", ")}.` : " Nobody else has a first-email draft ready: draft more on the bank's page or Outreach."}
          </span>
          {extra.length > 0 && (
            <Button size="sm" onClick={() => setContacts((list) => [...list, ...extra])}>
              Add {extra.length}
            </Button>
          )}
          <label className="inline-flex items-center gap-1.5 text-ink-2">
            <Checkbox checked={anyway} onChange={setAnyway} /> Schedule anyway
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-[12px] text-muted">
          {mode === "coverage" ? "Coverage sends each from your Gmail at its time." : "They start scheduling in Gmail… at these times; the extension (or you) puts them in Gmail's Schedule send."}
        </span>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          icon={<CalendarClock className="size-4" />}
          disabled={!usable.length || passed > 0 || (short > 0 && !anyway)}
          title={passed ? "Some times have already passed: change them or leave those people out" : short && !anyway ? `Add people to make ${BATCH_SIZE}, or tick Schedule anyway` : undefined}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await scheduleAtTimes(new Map([...plan].map(([id, p]) => [id, p.at])));
              // The batch is done: whoever was ticked for it starts unticked (owner, 2026-12-16: "14 selected" after a
              // batch of 4 then 10).
              onScheduled?.(contacts.map((c) => c.id));
              // Say where they really are (owner, 2026-12-16: "Scheduled 4" when they were only on the Gmail list).
              if (r.n) toast.ok(r.note ?? `${r.n} email${r.n === 1 ? "" : "s"} queued: Coverage sends each from your Gmail at its time.`);
              if (r.skipped.length) toast.info(`Left out: ${r.skipped.slice(0, 4).join(", ")}${r.skipped.length > 4 ? ` (+${r.skipped.length - 4} more)` : ""}.`);
              onClose();
            } catch (e) {
              toast.err((e as Error).message);
            }
            setBusy(false);
          }}
        >
          Schedule {usable.length}
        </Button>
      </div>
    </div>
  );
}
