"use client";

import Link from "@/components/Link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarCheck, CalendarPlus, Check, MailOpen, TriangleAlert, Undo2 } from "lucide-react";
import { callApi } from "@/lib/api";
import { COMMON_ZONES, ymdIn, type Window } from "@/lib/availability";
import { aiFill } from "@/lib/draftFill";
import { normalizeBody, withSignature } from "@/lib/emailFormat";
import { busyTimes, calendarConnected } from "@/lib/gcal";
import { connectGmail, gmailConnected, latestFrom, upsertDraft, type TheirMessage } from "@/lib/gmail";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import { aiReady, googleClientId, replySettings, usableKeys } from "@/lib/keys";
import type { Decision } from "@/lib/replyAlert";
import { applicationFact } from "@/lib/replyFacts";
import { firstNames, introDraft, introWhy, introducedIn, othersOn, recipientsOf, type Person } from "@/lib/replyIntro";
import { talkedAbout } from "@/lib/replySuggest";
import { schedulingOf } from "@/lib/scheduling";
import { recipientTz } from "@/lib/sendWindow";
import { askSignIn, isDemo } from "@/lib/session";
import {
  REPLY_KINDS,
  composeReply,
  factsFor,
  finishReply,
  readReply,
  reSubject,
  reminderFor,
  replyProblems,
  senderFor,
  storedReply,
  withParsed,
  type ParsedSchedule,
  type ReplyDraft,
  type ReplyKind,
  type ReplyRead,
  type TheirEmail,
} from "@/lib/smartReply";
import { blobs, useStore } from "@/lib/store";
import { notePixelDraft, pixelFor } from "@/lib/trackingActions";
import { EMAIL_FONTS, type Contact, type Settings } from "@/lib/types";
import { cn, relDays } from "@/lib/util";
import { BigButton, Field, Steps, Who } from "./QuickEmail";
import { useOwedReplies } from "./SmartReply";
import { Input, Select, toast } from "./ui";

/**
 * Smart reply (owner, 2026-12-26), one decision per screen like the thank-you (QuickEmail.tsx): who wrote back → what
 * they said → a draft you check and edit → your Gmail drafts, in their thread. lib/smartReply.ts reads the email and
 * writes the draft. Nothing is written until you ask, and nothing is ever sent or scheduled from here: the last step
 * makes one Gmail draft, and only when you press the button.
 */
type Step = "who" | "read" | "draft" | "done";
const STEPS = ["Who", "What they said", "Your reply"];

interface Email {
  to: string;
  /** Set when it's written to someone they introduced you to: who introduced you. */
  bcc: string;
  subject: string;
  body: string;
  resume: boolean;
}
/** What the draft depends on besides their email: the choices on the draft screen. */
interface Choices {
  kind?: ReplyKind;
  at?: string;
  tz?: string;
  busy?: Window[];
  /** Write to the people copied on their email, with them in Bcc. */
  intro?: boolean;
}

const first = (c?: Contact) => c?.firstName || c?.name.split(" ")[0] || "";
const fromGmail = (m: TheirMessage): TheirEmail => ({ text: m.text || m.full.slice(0, 3000), signature: m.full.slice(m.text.length), at: m.date, id: m.id, threadId: m.threadId, subject: m.subject, people: m.people });

/** Who else was on their email (not you, not another address of theirs). */
const copiedOn = (t: TheirEmail | undefined, c: Contact, p: Settings["profile"]) => {
  const known = (c.aliases ?? []).map((a) => a.toLowerCase());
  return othersOn(t?.people ?? [], c.email, { name: p.name, emails: [p.email] }).filter((x) => !known.includes(x.email));
};
/** Have you applied at their bank, for "have you applied yet?". */
function applicationAt(bank: string) {
  const { apply, coverage, settings } = useStore.getState();
  return applicationFact({ bank, jobs: apply.jobs, board: coverage.processAt, opened: coverage.opened, year: settings.profile.year });
}

/** Their newest email from any of their addresses. */
async function newestFrom(clientId: string, c: Contact): Promise<TheirMessage | null> {
  const all = await Promise.all([c.email, ...(c.aliases ?? [])].filter(Boolean).slice(0, 4).map((e) => latestFrom(clientId, e)));
  return all.filter((m): m is TheirMessage => !!m).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export function SmartReplyFlow({ start = "" }: { start?: string }) {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const owed = useOwedReplies();
  const [id, setId] = useState(start);
  const c = contacts.find((x) => x.id === id);
  const [step, setStep] = useState<Step>(() => (c ? "read" : "who"));
  const [theirs, setTheirs] = useState<TheirEmail | undefined>(() => (c ? storedReply(c) : undefined));
  const [pasted, setPasted] = useState("");
  const [loading, setLoading] = useState(false);
  const [writing, setWriting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [read, setRead] = useState<ReplyRead | null>(null);
  const [draft, setDraft] = useState<ReplyDraft | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [email, setEmail] = useState<Email>({ to: "", bcc: "", subject: "", body: "", resume: false });
  const [written, setWritten] = useState("");
  const [aiNote, setAiNote] = useState("");
  /** What the rules, Jev and your model said it's about, and whether the text is a suggestion of the model's. */
  const [judged, setJudged] = useState<{ decision?: Decision; suggested: boolean; model?: string; intro?: Person[] } | null>(null);
  const [remind, setRemind] = useState<{ on: boolean; due: string } | null>(null);
  const [result, setResult] = useState<{ threadId?: string; undo: () => void; undone?: boolean; reminder?: string } | null>(null);
  // Only the newest "write" may land (switching the kind twice quickly, or picking someone else mid-write).
  const run = useRef(0);
  const clientId = googleClientId(settings);

  const loadFor = async (who: Contact, quiet = false) => {
    if (!quiet && askSignIn(`read ${first(who)}'s email from Gmail`)) return;
    const mine = ++run.current;
    setLoading(true);
    try {
      await connectGmail(clientId);
      const m = await newestFrom(clientId, who);
      if (run.current !== mine) return;
      if (m) {
        setTheirs(fromGmail(m));
        useStore.getState().updateContact(who.id, { lastReply: { at: m.date, messageId: m.id, threadId: m.threadId, text: (m.text || m.full).trim().slice(0, 1500) } });
      } else if (!quiet) toast.info(`No email from ${first(who)} found in Gmail. Paste it below instead.`);
    } catch (e) {
      if (!quiet) toast.err((e as Error).message);
    } finally {
      if (run.current === mine) setLoading(false);
    }
  };
  const pick = (x: Contact) => {
    run.current++;
    setId(x.id);
    setPasted("");
    setLoading(false);
    setWriting(false);
    setChoices({});
    setResult(null);
    const known = storedReply(x);
    setTheirs(known);
    setStep("read");
    if (!known && !isDemo() && gmailConnected(clientId)) void loadFor(x, true);
  };
  // Opened on someone (?id=) whose email isn't stored: read it when Gmail is already connected in this tab (no popup).
  useEffect(() => {
    if (!c || theirs || isDemo() || !gmailConnected(clientId)) return;
    const t = setTimeout(() => void loadFor(c, true), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Read their email and write the draft for these choices. */
  const write = async (next: Choices, from: TheirEmail | undefined = theirs) => {
    if (!c || !from) return;
    const mine = ++run.current;
    const before = written && email.body !== written ? email : null;
    setWriting(true);
    const st = useStore.getState();
    const s = st.settings;
    const p = s.profile;
    const now = new Date();
    const myTz = schedulingOf(s).availability.tz;
    const stored = c.lastReply && c.lastReply.messageId === from.id ? c.lastReply : undefined;
    let r = readReply({ text: from.text, signature: from.signature, said: from.at ? new Date(from.at) : now, c, myTz, myPhone: p.phone, later: stored?.later, hint: stored?.kind, tz: next.tz });
    const ai = !isDemo() && aiReady(s);
    let note = "";
    const copied = copiedOn(from, c, p);
    const people = next.intro ? copied.slice(0, 3) : next.kind ? [] : introducedIn(from.text, copied);
    const application = applicationAt(c.bank);
    const land = (o: { read: ReplyRead; draft: ReplyDraft; body: string; busy?: Window[]; note: string; judged: typeof judged }) => {
      setRead(o.read);
      setDraft(o.draft);
      setChoices({ ...next, busy: o.busy });
      setAiNote(o.note);
      setJudged(o.judged);
      setWritten(o.body);
      setRemind(o.draft.reminder ? { on: true, due: o.draft.reminder.due } : null);
      setEmail((e) => ({ ...(o.judged?.intro?.length ? { to: recipientsOf(c.email, o.judged.intro).to, bcc: c.email } : { to: e.to && !e.bcc && step === "draft" ? e.to : c.email, bcc: "" }), subject: reSubject(from.subject), body: o.body, resume: o.draft.resume }));
      setStep("draft");
      if (before && step === "draft") toast.info("Written again. Your edits were replaced.", [{ label: "Bring my edits back", onClick: () => setEmail(before) }]);
    };
    try {
      // The rules found no exact time but they're talking about one: ask the AI, and keep only what the email backs up.
      if (ai && !r.times.length && (r.kind === "offer" || r.undated) && /\d|noon/i.test(from.text)) {
        const guess = recipientTz(c);
        const parsed = await callApi<ParsedSchedule>(
          "/api/scheduling/parse",
          {
            message: from.text.slice(0, 6000),
            signature: (from.signature ?? "").slice(0, 3000),
            theirName: c.name,
            theirTzGuess: r.tz,
            today: `${ymdIn(from.at ? new Date(from.at) : now, guess)} (${(from.at ? new Date(from.at) : now).toLocaleDateString("en-US", { timeZone: guess, weekday: "long" })})`,
            myPhone: p.phone,
          },
          s,
          { task: "draft.reply" },
        ).catch(() => null);
        if (parsed) r = withParsed(r, parsed, from.text);
      }
      let busy = next.busy;
      if (!busy && !isDemo() && calendarConnected(clientId)) busy = await busyTimes(clientId, now, new Date(now.getTime() + 30 * 86_400_000)).catch(() => undefined);
      // No kind picked and there's a key to ask with: Jev / your model decide what it's about and answer it.
      if (!next.kind && !isDemo() && (ai || usableKeys(s, "jev").length)) {
        const smart = await callApi<{ decision: Decision; read: ReplyRead; reply: { kind: string; intro?: Person[]; body: string; resume: boolean; notes: string[]; writtenBy: string; model?: string } }>(
          "/api/replies/suggest",
          {
            contact: { id: c.id, name: c.name, firstName: first(c), bank: c.bank, region: c.region, location: c.location ?? "", position: c.position ?? "", email: c.email, phone: c.phone },
            copied,
            intro: next.intro,
            talked: copied.length ? talkedAbout(c) : undefined,
            application,
            text: from.text.slice(0, 6000),
            signature: from.signature?.slice(0, 4000),
            at: (from.at ? new Date(from.at) : now).toISOString(),
            tz: next.tz,
            profile: p,
            scheduling: s.scheduling,
            templates: st.templates,
            busy,
          },
          replySettings(s),
          { task: "draft.suggest" },
        ).catch((e: Error) => void (note = `The AI didn't answer (${e.message.slice(0, 120)}), so this is the plain wording.`));
        if (run.current !== mine) return;
        if (smart) {
          const intro = smart.reply.kind === "intro" ? smart.reply.intro : undefined;
          const suggested = smart.reply.kind === "suggested";
          const d = composeReply({ c, text: from.text, read: smart.read, kind: suggested || intro ? undefined : (smart.reply.kind as ReplyKind), settings: s, templates: st.templates, busy, now });
          return land({ read: smart.read, draft: { ...d, notes: smart.reply.notes, resume: smart.reply.resume }, body: smart.reply.body, busy, note: "", judged: { decision: smart.decision, suggested, model: smart.reply.model, intro } });
        }
      }
      if (people.length) {
        const i = introDraft({ c, people, fromEmail: c.email, read: r, settings: s, busy, now });
        const d = composeReply({ c, text: from.text, read: r, settings: s, templates: st.templates, busy, now });
        if (run.current !== mine) return;
        return land({ read: r, draft: { ...d, notes: i.notes, resume: i.resume }, body: withSignature(i.body, p), busy, note, judged: { suggested: false, intro: people } });
      }
      const d = composeReply({ c, text: from.text, read: r, kind: next.kind, at: next.at, settings: s, templates: st.templates, busy, now, application });
      const facts = factsFor({ c, text: from.text, settings: s });
      let fills: Record<string, string> | undefined;
      if (d.plain.length && ai) {
        try {
          fills = (
            await aiFill(
              { contact: { id: c.id, name: c.name, bank: c.bank, position: c.position, location: c.location, region: c.region, school: c.school, headline: c.headline, comment: "" }, sender: senderFor(p), subject: "", body: d.body },
              s,
              { task: "draft.reply" },
            )
          ).fills;
        } catch (e) {
          note = `The AI didn't answer (${(e as Error).message.slice(0, 120)}), so this is the plain wording.`;
        }
      }
      const done = finishReply(d, fills, facts);
      if (run.current !== mine) return;
      if (done.refused.length) note = "The AI brought in something that isn't in their email or your profile, so its line was left out.";
      land({ read: r, draft: d, body: withSignature(done.body, p), busy, note, judged: null });
    } catch (e) {
      if (run.current === mine) toast.err((e as Error).message);
    } finally {
      if (run.current === mine) setWriting(false);
    }
  };
  const fromPaste = () => {
    const text = pasted.trim();
    if (!text || !c) return;
    const t: TheirEmail = { text: text.slice(0, 6000), at: c.lastHeardAt, threadId: c.threadId };
    setTheirs(t);
    void write({}, t);
  };
  const checkCalendar = async () => {
    if (askSignIn("check your Google Calendar")) return;
    setWriting(true);
    try {
      const now = new Date();
      const busy = await busyTimes(clientId, now, new Date(now.getTime() + 30 * 86_400_000));
      await write({ ...choices, busy });
    } catch (e) {
      toast.err((e as Error).message);
      setWriting(false);
    }
  };

  const problems = replyProblems(email.body, email.resume);
  const copied = c ? copiedOn(theirs, c, settings.profile) : [];
  const toGmail = async () => {
    if (!c || !theirs || askSignIn("put this reply in your Gmail drafts")) return;
    if (problems.length) return toast.err(problems[0]);
    if (!email.to.trim()) return toast.err(`Add ${first(c)}'s email address first.`);
    setSaving(true);
    try {
      const st = useStore.getState();
      await connectGmail(clientId);
      // The thread and Message-ID come from Gmail now, so the draft lands under their latest email.
      const latest = await newestFrom(clientId, c);
      const seen = theirs.id ? latest?.id === theirs.id : !theirs.at || !latest || Date.parse(latest.date) <= Date.parse(theirs.at) + 60_000;
      if (latest && !seen && (!theirs.at || Date.parse(latest.date) > Date.parse(theirs.at))) {
        setTheirs(fromGmail(latest));
        setStep("read");
        toast.info(`${first(c)} has written again since. Read their new email first; nothing was put in Gmail.`);
        return;
      }
      const subject = email.subject.trim() || reSubject(latest?.subject);
      if (!subject) return void toast.err("Add a subject first.");
      const resume = email.resume ? await blobs.resume() : null;
      if (email.resume && !resume) return void toast.err("There's no resume in Coverage yet. Add it in Settings → Profile, or untick it.");
      const old = c.replyDraft && c.replyDraft.to === (latest?.id ?? theirs.id) ? c.replyDraft.gmailDraftId : undefined;
      const pixel = await pixelFor({ to: email.to.trim(), subject, kind: "reply", contactId: email.bcc ? undefined : c.id, gmailDraftId: old });
      const d = await upsertDraft(clientId, old, {
        to: email.to.trim(),
        bcc: email.bcc.trim() || undefined,
        subject,
        body: normalizeBody(email.body),
        attachment: resume ?? undefined,
        threadId: latest?.threadId ?? theirs.threadId,
        inReplyTo: latest?.messageId,
        font: EMAIL_FONTS[st.settings.emailStyle.font]?.css,
        pixel,
      });
      notePixelDraft(pixel, d);
      const now = new Date();
      const was = c.handledAt;
      st.updateContact(
        c.id,
        { handledAt: now.toISOString(), replyDraft: { gmailDraftId: d.id, to: latest?.id ?? theirs.id, at: now.toISOString() }, ...(draft?.phone && !c.phone ? { phone: draft.phone } : {}) },
        { at: now.toISOString(), type: "note", note: "Reply put in Gmail drafts (Smart reply)" },
      );
      let reminder: string | undefined;
      if (remind?.on && remind.due && draft?.reminder) {
        const r = reminderFor(c, remind.due, draft.reminder.note, st.coverage.reminders, now);
        st.setCoverage((cov) => ({ ...cov, reminders: { ...(cov.reminders ?? {}), [r.id]: r } }));
        reminder = r.due;
      }
      setResult({ threadId: d.message?.threadId ?? latest?.threadId, reminder, undo: () => useStore.getState().updateContact(c.id, { handledAt: was }) });
      setStep("done");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const restart = () => {
    run.current++;
    setId("");
    setTheirs(undefined);
    setResult(null);
    setStep("who");
  };

  const title = step === "done" ? "In your Gmail drafts" : step === "who" ? "Who are you answering?" : step === "read" ? `What ${first(c)} said` : judged?.intro ? `Write to ${firstNames(judged.intro)}` : `Reply to ${first(c)}`;
  const day = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-2">
        {(step === "read" || step === "draft") && (
          <button type="button" onClick={() => (step === "draft" ? setStep("read") : restart())} aria-label="Back" className="-ml-2 grid size-11 shrink-0 place-items-center text-muted">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight font-bold text-ink">{title}</h1>
          {c && (step === "read" || step === "draft") && <p className="truncate text-[13px] text-muted">{[c.name, c.bank, c.position].filter(Boolean).join(" · ")}</p>}
        </div>
      </div>
      {step !== "done" && <Steps labels={STEPS} at={step === "who" ? 0 : step === "read" ? 1 : 2} />}

      {step === "who" && (
        <Who
          owed={owed.map((r) => ({ c: r.c, label: `Wrote ${relDays(r.at)}` }))}
          contacts={contacts}
          onPick={pick}
          heading="Waiting on your answer"
          empty="Nobody's waiting on a reply. Search above for anyone else."
        />
      )}

      {step === "read" && c && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {theirs ? (
            <>
              <blockquote className="max-h-[50vh] overflow-y-auto rounded-xl border border-line bg-panel p-4 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">{theirs.text}</blockquote>
              <p className="text-[12.5px] text-muted">
                {theirs.at ? `They wrote this ${relDays(theirs.at)}.` : ""}{" "}
                <button type="button" onClick={() => void loadFor(c)} disabled={loading} className="min-h-6 font-medium text-brass-ink hover:underline">
                  {loading ? "Reading Gmail…" : "Check Gmail for anything newer"}
                </button>
              </p>
              <BigButton onClick={() => void write({})} busy={writing}>
                {writing ? "Writing…" : "Write a reply"}
              </BigButton>
            </>
          ) : (
            <>
              <p className="text-[14px] text-ink-2">Coverage doesn&apos;t have {first(c)}&apos;s latest email yet.</p>
              <BigButton onClick={() => void loadFor(c)} busy={loading}>
                {!loading && <MailOpen className="size-4" aria-hidden="true" />}
                {loading ? "Reading Gmail…" : "Read it from Gmail"}
              </BigButton>
              <label className="grid gap-1.5">
                <span className="text-[13px] font-semibold text-muted">Or paste what they wrote</span>
                <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} rows={6} className="rounded-lg border border-line-2 bg-panel p-3 text-[16px] text-ink focus:border-brass-strong focus:outline-none" />
              </label>
              {pasted.trim() && (
                <button type="button" onClick={fromPaste} disabled={writing} className="min-h-12 rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink">
                  {writing ? "Writing…" : "Write a reply"}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {step === "draft" && c && draft && read && theirs && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <section aria-label="Why this reply" className="grid grid-cols-[minmax(0,1fr)] gap-2.5 rounded-xl border border-line bg-panel p-4">
            <div className="text-[14px] text-ink">
              <span className="font-semibold">{judged?.intro ? introWhy(judged.intro) : (judged?.decision?.why ?? draft.why)}.</span>
              {read.quote && <span className="mt-0.5 block text-[13px] text-muted italic">&ldquo;{read.quote.length > 180 ? `${read.quote.slice(0, 180)}…` : read.quote}&rdquo;</span>}
            </div>
            <Field label="Kind of reply">
              <Select className="h-11 w-full text-[16px] md:h-9 md:text-[14px]" value={judged?.intro ? "intro" : judged?.suggested ? "suggested" : draft.kind} disabled={writing} onChange={(e) => void write({ ...choices, intro: e.target.value === "intro", kind: e.target.value === "suggested" || e.target.value === "intro" ? undefined : (e.target.value as ReplyKind), at: undefined })}>
                {(judged?.intro || copied.length > 0) && <option value="intro">Write to {firstNames(judged?.intro ?? copied.slice(0, 3))}, {first(c)} in bcc</option>}
                {!isDemo() && aiReady(settings) && <option value="suggested">{judged?.suggested ? `Suggested by ${judged.model ?? "AI"}` : "Let the AI decide"}</option>}
                {REPLY_KINDS.map((k) => (
                  <option key={k.id} value={k.id} disabled={k.id === "confirm" && !read.times.length}>
                    {k.label}
                  </option>
                ))}
              </Select>
            </Field>
            {!judged?.intro && draft.kind === "confirm" && read.times.length > 1 && (
              <Field label="Which time">
                <Select className="h-11 w-full text-[16px] md:h-9 md:text-[14px]" value={draft.at} disabled={writing} onChange={(e) => void write({ ...choices, kind: "confirm", at: e.target.value })}>
                  {read.times.map((t) => (
                    <option key={t.at} value={t.at}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {!judged?.intro && (draft.kind === "confirm" || draft.kind === "offer") && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[180px] flex-1">
                  <Field label="Their time zone">
                    <Select className="h-11 w-full text-[16px] md:h-9 md:text-[14px]" value={draft.tz} disabled={writing} onChange={(e) => void write({ ...choices, tz: e.target.value, at: undefined })}>
                      {(COMMON_ZONES.some(([z]) => z === draft.tz) ? COMMON_ZONES : [[draft.tz, draft.tz] as [string, string], ...COMMON_ZONES]).map(([z, label]) => (
                        <option key={z} value={z}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                {choices.busy ? (
                  <span className="inline-flex min-h-9 items-center gap-1.5 text-[13px] text-green">
                    <CalendarCheck className="size-4" aria-hidden="true" /> Calendar checked
                  </span>
                ) : (
                  <button type="button" onClick={() => void checkCalendar()} disabled={writing} className="inline-flex min-h-11 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover md:min-h-9">
                    <CalendarCheck className="size-4" aria-hidden="true" /> Check my calendar
                  </button>
                )}
              </div>
            )}
            {(draft.notes.length > 0 || aiNote) && (
              <ul className="grid gap-1 text-[13px] text-amber">
                {[...(aiNote ? [aiNote] : []), ...draft.notes].map((n) => (
                  <li key={n} className="flex items-start gap-1.5">
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">{n}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-3", writing && "opacity-60")} aria-busy={writing}>
            <Field label="To">
              <Input value={email.to} onChange={(e) => setEmail({ ...email, to: e.target.value })} inputMode="email" placeholder="their email address" className="h-11 text-[16px]" />
            </Field>
            {email.bcc && (
              <Field label="Bcc">
                <Input value={email.bcc} onChange={(e) => setEmail({ ...email, bcc: e.target.value })} inputMode="email" className="h-11 text-[16px]" />
              </Field>
            )}
            <Field label="Subject">
              <Input value={email.subject} onChange={(e) => setEmail({ ...email, subject: e.target.value })} placeholder="Their subject, read from Gmail" className="h-11 text-[16px]" />
            </Field>
            <Field label="Email">
              <textarea value={email.body} onChange={(e) => setEmail({ ...email, body: e.target.value })} rows={18} className="rounded-lg border border-line-2 bg-panel p-3 text-[15px] leading-relaxed text-ink focus:border-brass-strong focus:outline-none" />
            </Field>
            <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
              <input type="checkbox" checked={email.resume} onChange={(e) => setEmail({ ...email, resume: e.target.checked })} className="size-5 accent-brass-strong" />
              Attach my resume
            </label>
            {remind && (
              <div className="flex min-h-11 flex-wrap items-center gap-3 text-[15px] text-ink">
                <label className="flex items-center gap-3">
                  <input type="checkbox" checked={remind.on} onChange={(e) => setRemind({ ...remind, on: e.target.checked })} className="size-5 accent-brass-strong" />
                  Remind me to reach out on
                </label>
                <Input type="date" aria-label="Reminder date" value={remind.due} onChange={(e) => setRemind({ ...remind, due: e.target.value })} className="h-11 w-[170px] text-[16px]" />
              </div>
            )}
            {problems.length > 0 && (
              <ul className="grid gap-1 rounded-lg bg-amber-soft px-3 py-2 text-[13.5px] text-amber" role="status">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <BigButton onClick={() => void toGmail()} busy={saving || writing}>
              Put in Gmail drafts
            </BigButton>
            <p className="text-center text-[12.5px] text-muted">Nothing is sent. You send it from Gmail when it reads right.</p>
          </div>
        </div>
      )}

      {step === "done" && c && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <p className="flex items-start gap-2.5 rounded-xl border border-line bg-green-soft p-4 text-[15px] text-ink">
            <Check className="mt-0.5 size-5 shrink-0 text-green" aria-hidden="true" />
            <span>
              {judged?.intro ? `Your note to ${firstNames(judged.intro)}, with ${first(c)} in bcc, is a draft in the same thread.` : `Your reply to ${c.name} is a draft in your thread with them.`} Give it a last read there and press Send.
              {result?.reminder && ` You'll be reminded on ${day(result.reminder)}.`}
            </span>
          </p>
          <a href={result?.threadId ? gmailThreadUrl(result.threadId) : "https://mail.google.com/mail/u/0/#drafts"} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-xl bg-brass-strong text-[16px] font-semibold text-white">
            Open it in Gmail
          </a>
          {!judged?.intro && draft?.kind === "confirm" && draft.at && !read?.theyInvite && (
            <Link href={`/invite?id=${encodeURIComponent(c.id)}&at=${encodeURIComponent(draft.at)}&tz=${encodeURIComponent(draft.tz)}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink">
              <CalendarPlus className="size-4" aria-hidden="true" /> Send the calendar invite
            </Link>
          )}
          <button type="button" onClick={restart} className="min-h-12 rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink">
            {owed.some((r) => r.c.id !== c.id) ? "Answer someone else" : "Write another"}
          </button>
          <p className="text-center text-[13px] text-muted">
            {result?.undone ? (
              `${first(c)} is back on What you owe.`
            ) : (
              <>
                {first(c)} is off What you owe.{" "}
                <button
                  type="button"
                  onClick={() => {
                    result?.undo();
                    setResult((r) => (r ? { ...r, undone: true } : r));
                  }}
                  className="inline-flex min-h-6 items-center gap-1 font-medium text-brass-ink hover:underline"
                >
                  <Undo2 className="size-3.5" aria-hidden="true" /> Put them back
                </button>
              </>
            )}
          </p>
        </div>
      )}
      <p className="sr-only" role="status">
        {writing ? "Writing the reply" : ""}
      </p>
    </div>
  );
}
