"use client";

import Link from "@/components/Link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, Loader2, Search } from "lucide-react";
import { blobs, useStore } from "@/lib/store";
import { connectGmail, upsertDraft } from "@/lib/gmail";
import { googleClientId } from "@/lib/keys";
import { askSignIn } from "@/lib/session";
import { properBankName } from "@/lib/banks";
import { normalizeBody, withSignature } from "@/lib/emailFormat";
import { EMAIL_FONTS, type Contact, type InfoSession } from "@/lib/types";
import { composeThankYou, recentSessions, metAt } from "@/lib/thankYou";
import { notePixelDraft, pixelFor } from "@/lib/trackingActions";
import { noteFor, sessionName } from "./InfoSessionActions";
import { useOwedThanks, useSessionFollowUps } from "./PhoneHome";
import { Input, toast } from "./ui";
import { cn } from "@/lib/util";

/**
 * The two emails people write on the go (owner, 2026-12-24), one decision per screen, ending in a draft you can read
 * and edit before it goes into your Gmail drafts (nothing is sent from here):
 * - "chat" = a thank-you after a coffee chat or call (/thank-you): who → what stood out → the email.
 * - "session" = the email after an info session (/session-email). Not a thank-you (owner: "post-info session emails
 *   should not be categorized as a thank-you email"): it's a first email to someone you met, with your resume, from
 *   your info-session template word for word. Which session → who you met there → what they talked about → the email.
 *   The session's name is cleaned to "<Bank> Investment Banking Info Session" (InfoSessionActions.ts#sessionName).
 */
/** "any" = the Together view (owner, 2026-12-24: "a native thank-you email screen on 'who is it for' and then choosing
 *  between coffee / info session"): who → what it's for (only when they were met at a session) → note → email. */
export type QuickMode = "chat" | "session" | "any";
type Step = "session" | "who" | "what" | "note" | "email" | "done";

export function QuickEmail({ mode }: { mode: QuickMode }) {
  return (
    <Suspense>
      <QuickEmailFlow mode={mode} />
    </Suspense>
  );
}

function QuickEmailFlow({ mode }: { mode: QuickMode }) {
  const contacts = useStore((s) => s.contacts);
  const sessions = useStore((s) => s.infoSessions);
  const owedChats = useOwedThanks();
  const metFollowUps = useSessionFollowUps();
  // The Together view lists both: thank-yous owed after chats, then people met at a session and not emailed yet.
  const owed = mode === "any" ? [...owedChats, ...metFollowUps.filter((m) => !owedChats.some((o) => o.c.id === m.c.id)).map(({ c, s }) => ({ c, label: `Met at ${sessionName(s)}` }))] : owedChats;
  // Not window.location: a link inside the app draws this page before the address bar changes.
  const q = useSearchParams();
  const [sessionId, setSessionId] = useState(() => q.get("session") ?? "");
  const [id, setId] = useState(() => q.get("id") ?? "");
  const [kind, setKind] = useState<"chat" | "session">(() => (mode === "session" || (mode === "any" && q.get("session")) ? "session" : "chat"));
  const session = kind === "session" ? sessions.find((s) => s.id === sessionId) : undefined;
  const c = contacts.find((x) => x.id === id);
  const met = useMemo(() => (c ? sessions.filter((s) => metAt(s, [c]).length).sort((a, b) => Date.parse(b.start) - Date.parse(a.start)) : []), [c, sessions]);
  const order: Step[] = mode === "session" ? ["session", "who", "note", "email"] : mode === "any" ? ["who", "what", "note", "email"] : ["who", "note", "email"];
  const [step, setStep] = useState<Step>(() => {
    if (mode === "session") return !session ? "session" : c ? "note" : "who";
    if (mode === "any" && c && !session && sessions.some((s) => metAt(s, [c]).length)) return "what";
    return c ? "note" : "who";
  });
  const [note, setNote] = useState(() => (session && c ? noteFor(c, session) : ""));
  const [draft, setDraft] = useState({ to: "", subject: "", body: "", resume: false });
  const [busy, setBusy] = useState(false);
  const first = (x?: Contact) => x?.firstName || x?.name.split(" ")[0] || "";

  const pickSession = (s: InfoSession) => {
    setSessionId(s.id);
    setStep("who");
  };
  const pickPerson = (x: Contact) => {
    setId(x.id);
    if (mode === "any") {
      // Only ask what it's for when they were met at an info session; otherwise it's a chat thank-you.
      const theirs = sessions.filter((s) => metAt(s, [x]).length);
      setKind("chat");
      setNote("");
      setStep(theirs.length ? "what" : "note");
      return;
    }
    setNote(session ? noteFor(x, session) : "");
    setStep("note");
  };
  const pickWhat = (s?: InfoSession) => {
    setKind(s ? "session" : "chat");
    setSessionId(s?.id ?? "");
    setNote(s && c ? noteFor(c, s) : "");
    setStep("note");
  };
  const write = () => {
    if (!c) return;
    const st = useStore.getState();
    const p = st.settings.profile;
    const d = composeThankYou({
      kind,
      // An info-session email names the firm that hosted it, spelled properly (the person's own bank field can differ).
      c: { name: c.name, bank: session ? properBankName(session.firm) || c.bank : c.bank },
      note,
      me: { name: p.name, major: p.major, school: p.school },
      templates: st.templates,
      session,
      sessionName: session ? sessionName(session) : undefined,
      chatAt: c.call?.at,
    });
    setDraft({ to: c.email, subject: d.subject, body: withSignature(d.body, p), resume: d.resume });
    setStep("email");
  };
  const toGmail = async () => {
    if (!c || askSignIn(`put this ${kind === "chat" ? "thank-you" : "email"} in your Gmail drafts`)) return;
    if (!draft.to.trim()) return toast.err(`Add ${first(c)}'s email address first.`);
    setBusy(true);
    try {
      const st = useStore.getState();
      const client = googleClientId(st.settings);
      await connectGmail(client);
      const resume = draft.resume ? await blobs.resume() : null;
      const pixel = await pixelFor({ to: draft.to, subject: draft.subject, kind: "thank-you", contactId: c.id });
      const made = await upsertDraft(client, undefined, {
        to: draft.to.trim(),
        subject: draft.subject,
        body: normalizeBody(draft.body),
        attachment: resume ?? undefined,
        font: EMAIL_FONTS[st.settings.emailStyle.font]?.css,
        pixel,
      });
      notePixelDraft(pixel, made);
      st.updateContact(c.id, {}, { at: new Date().toISOString(), type: "note", note: kind === "chat" ? "Thank-you put in Gmail drafts" : `Info session email put in Gmail drafts (${session?.title ?? ""})` });
      setStep("done");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const back = () => setStep(step === "note" && mode === "any" && !met.length ? "who" : order[Math.max(0, order.indexOf(step) - 1)]);
  const restart = () => {
    setId("");
    setNote("");
    setStep(mode === "session" && session ? "who" : order[0]);
  };

  const title =
    step === "done"
      ? "In your Gmail drafts"
      : step === "session"
        ? "Info session email"
        : mode === "session"
          ? c && step !== "who"
            ? `Email ${first(c)}`
            : "Who did you meet?"
          : c && step !== "who"
            ? kind === "session"
              ? `Email ${first(c)}`
              : `Thank ${first(c)}`
            : "Write a thank-you";

  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-2">
        {step !== order[0] && step !== "done" && (
          <button type="button" onClick={back} aria-label="Back" className="-ml-2 grid size-11 shrink-0 place-items-center text-muted">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight font-bold text-ink">{title}</h1>
          {session && step !== "session" && step !== "done" && <p className="truncate text-[13px] text-muted">{sessionName(session)}</p>}
        </div>
      </div>
      {step !== "done" && <Steps labels={order.map((s) => STEP_LABEL[s])} at={order.indexOf(step)} />}

      {step === "session" && <SessionPicker sessions={sessions} contacts={contacts} onPick={pickSession} />}

      {step === "who" &&
        (mode === "session" && session ? (
          <MetPicker session={session} contacts={contacts} onPick={pickPerson} />
        ) : (
          <Who owed={owed} contacts={contacts} onPick={pickPerson} heading={mode === "any" ? "Owed an email" : undefined} />
        ))}

      {step === "what" && c && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <h2 className="text-[15px] font-semibold text-ink">It&apos;s for…</h2>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {met.map((s) => (
              <li key={s.id}>
                <WhatButton title={sessionName(s)} sub={`Info session · ${new Date(s.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · your info-session email`} onClick={() => pickWhat(s)} />
              </li>
            ))}
            <li>
              <WhatButton title={c.call?.at ? `Your chat, ${new Date(c.call.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "A coffee chat or call"} sub="A thank-you for their time" onClick={() => pickWhat()} />
            </li>
          </ul>
        </section>
      )}

      {step === "note" && c && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <label className="grid gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{kind === "session" ? `What did ${first(c)} talk about?` : "What stood out?"}</span>
            <span className="text-[13px] text-muted">
              One thing, in your words. It goes into the email as written{kind === "session" ? ` ("I especially liked your perspective on …")` : ""}. Leave it empty to skip that line.
            </span>
            <textarea
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder={kind === "session" ? "how small deal teams give analysts more responsibility" : "their move from consulting into tech banking"}
              className="rounded-lg border border-line-2 bg-panel p-3 text-[16px] text-ink focus:border-brass-strong focus:outline-none"
            />
          </label>
          <BigButton onClick={write}>Write the email</BigButton>
        </div>
      )}

      {step === "email" && c && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <Field label="To">
            <Input value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} inputMode="email" placeholder="their email address" className="h-11 text-[16px]" />
          </Field>
          <Field label="Subject">
            <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className="h-11 text-[16px]" />
          </Field>
          <Field label="Email">
            <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={16} className="rounded-lg border border-line-2 bg-panel p-3 text-[15px] leading-relaxed text-ink focus:border-brass-strong focus:outline-none" />
          </Field>
          <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
            <input type="checkbox" checked={draft.resume} onChange={(e) => setDraft({ ...draft, resume: e.target.checked })} className="size-5 accent-brass-strong" />
            Attach my resume
          </label>
          <BigButton onClick={() => void toGmail()} busy={busy}>
            Put in Gmail drafts
          </BigButton>
          <p className="text-center text-[12.5px] text-muted">Nothing is sent. You send it from Gmail when it reads right.</p>
        </div>
      )}

      {step === "done" && c && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <p className="flex items-start gap-2.5 rounded-xl border border-line bg-green-soft p-4 text-[15px] text-ink">
            <Check className="mt-0.5 size-5 shrink-0 text-green" aria-hidden="true" />
            Your email to {c.name} is in Gmail&apos;s Drafts. Open it there, give it a last read and press Send.
          </p>
          <a href="https://mail.google.com/mail/u/0/#drafts" target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-xl bg-brass-strong text-[16px] font-semibold text-white">
            Open Gmail drafts
          </a>
          <button type="button" onClick={restart} className="min-h-12 rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink">
            {mode === "session" ? "Email someone else from this session" : "Write another"}
          </button>
          <Link href="/" className="text-center text-[14px] text-brass-ink">
            Back home
          </Link>
        </div>
      )}
    </div>
  );
}

const STEP_LABEL: Record<Step, string> = { session: "Session", who: "Who", what: "What for", note: "What stood out", email: "Email", done: "Done" };
/** The bar under the title: how many screens, and where you are. */
export function Steps({ labels, at }: { labels: string[]; at: number }) {
  return (
    <ol aria-label="Steps" className="flex gap-1.5">
      {labels.map((label, i) => (
        <li key={label} aria-current={i === at ? "step" : undefined} className={cn("h-1.5 flex-1 rounded-full", i <= at ? "bg-brass-strong" : "bg-track")}>
          <span className="sr-only">
            Step {i + 1}: {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function SessionPicker({ sessions, contacts, onPick }: { sessions: InfoSession[]; contacts: Contact[]; onPick: (s: InfoSession) => void }) {
  const [now] = useState(() => Date.now());
  const list = useMemo(() => recentSessions(sessions, now), [sessions, now]);
  if (!list.length)
    return (
      <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">
        No info sessions in the last month.{" "}
        <Link href="/info-sessions" className="font-medium text-brass-ink">
          Add one
        </Link>
      </p>
    );
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {list.map((s) => {
        const met = metAt(s, contacts);
        const left = met.filter((c) => !c.sentAt).length;
        return (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s)} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-left active:bg-hover">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-ink">{sessionName(s)}</span>
                <span className="block text-[13px] text-muted">
                  {new Date(s.start).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  {met.length ? ` · ${met.length} met${left ? `, ${left} not emailed yet` : ""}` : ""}
                </span>
              </span>
              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function MetPicker({ session, contacts, onPick }: { session: InfoSession; contacts: Contact[]; onPick: (c: Contact) => void }) {
  const met = metAt(session, contacts).sort((a, b) => Number(!!a.sentAt) - Number(!!b.sentAt));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {met.length ? (
        <PeopleList people={met.map((c) => ({ c, label: c.sentAt ? "Emailed already" : c.position || "" }))} onPick={onPick} empty="" />
      ) : (
        <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">
          Nobody saved from this session yet.{" "}
          <Link href={`/info-sessions?id=${encodeURIComponent(session.id)}`} className="font-medium text-brass-ink">
            Add who you met
          </Link>
        </p>
      )}
      <details className="rounded-xl border border-line bg-panel">
        <summary className="flex min-h-12 cursor-pointer items-center px-4 text-[14px] font-medium text-ink">Someone else</summary>
        <div className="border-t border-line p-3">
          <Who owed={[]} contacts={contacts} onPick={onPick} />
        </div>
      </details>
    </div>
  );
}

function WhatButton({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-left active:bg-hover">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink">{title}</span>
        <span className="block text-[13px] text-muted">{sub}</span>
      </span>
      <ChevronRight className="size-4 text-muted" aria-hidden="true" />
    </button>
  );
}

export function Who({ owed, contacts, onPick, heading = "Owed a thank-you", empty = "Nobody's waiting on one. Search above for anyone else." }: { owed: { c: Contact; label: string }[]; contacts: Contact[]; onPick: (c: Contact) => void; heading?: string; empty?: string }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const hits = t ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(t)).slice(0, 12) : [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="relative">
        <Search className="absolute top-3.5 left-3 size-4 text-muted" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or bank" aria-label="Who is it for" className="h-12 pl-9 text-[16px]" />
      </div>
      {t ? (
        <PeopleList people={hits.map((c) => ({ c, label: c.position || "" }))} onPick={onPick} empty="Nobody by that name. Add them on the computer first." />
      ) : owed.length || contacts.length === 0 ? (
        <section aria-labelledby="owed-h" className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <h2 id="owed-h" className="text-[13px] font-semibold text-muted">
            {heading}
          </h2>
          <PeopleList people={owed} onPick={onPick} empty={empty} />
        </section>
      ) : null}
    </div>
  );
}

export function PeopleList({ people, onPick, empty }: { people: { c: Contact; label: string }[]; onPick: (c: Contact) => void; empty: string }) {
  if (!people.length) return empty ? <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">{empty}</p> : null;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
      {people.map(({ c, label }) => (
        <li key={c.id}>
          <button type="button" onClick={() => onPick(c)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-hover">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium text-ink">{c.name}</span>
              <span className="block truncate text-[12.5px] text-muted">{[c.bank, label].filter(Boolean).join(" · ")}</span>
            </span>
            <ChevronRight className="size-4 text-muted" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <span className="text-[13px] font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

export function BigButton({ onClick, busy, children }: { onClick: () => void; busy?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brass-strong text-[16px] font-semibold text-white disabled:opacity-80">
      {busy && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}
