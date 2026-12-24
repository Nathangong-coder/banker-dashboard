"use client";

import Link from "@/components/Link";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, Loader2, Search } from "lucide-react";
import { blobs, useStore } from "@/lib/store";
import { connectGmail, upsertDraft } from "@/lib/gmail";
import { googleClientId } from "@/lib/keys";
import { askSignIn } from "@/lib/session";
import { normalizeBody, withSignature } from "@/lib/emailFormat";
import { EMAIL_FONTS, type Contact, type InfoSession } from "@/lib/types";
import { composeThankYou, sessionsOf, type ThankKind } from "@/lib/thankYou";
import { noteFor, sessionName } from "@/components/InfoSessionActions";
import { useOwedThanks } from "@/components/PhoneHome";
import { Input, toast } from "@/components/ui";
import { cn } from "@/lib/util";

/**
 * Write a thank-you (owner, 2026-12-24: the phone website's main jobs, "drafting emails -> specifically thank-you and
 * info session"). Four steps, one decision each: who → after what (a chat, or the info session you met them at) →
 * what stood out, in your words → the email, editable, then into your Gmail drafts. Nothing is sent from here.
 */
type Step = "who" | "what" | "note" | "email" | "done";
type About = { kind: ThankKind; session?: InfoSession };

export default function ThankYouPage() {
  const contacts = useStore((s) => s.contacts);
  const sessions = useStore((s) => s.infoSessions);
  const owed = useOwedThanks();
  const [id, setId] = useState(() => new URLSearchParams(window.location.search).get("id") ?? "");
  const c = contacts.find((x) => x.id === id);
  const met = useMemo(() => (c ? sessionsOf(c, sessions) : []), [c, sessions]);
  const [about, setAbout] = useState<About | null>(null);
  const [step, setStep] = useState<Step>(() => (id && contacts.some((x) => x.id === id) ? "what" : "who"));
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState({ to: "", subject: "", body: "", resume: false });
  const [busy, setBusy] = useState(false);

  const pick = (x: Contact) => {
    setId(x.id);
    setNote("");
    const ms = sessionsOf(x, sessions);
    // Only one thing it can be about: skip the question.
    if (!ms.length) choose({ kind: "chat" }, x);
    else setStep("what");
  };
  const choose = (a: About, who = c) => {
    setAbout(a);
    setNote(a.session && who ? noteFor(who, a.session) : "");
    setStep("note");
  };
  const write = () => {
    if (!c || !about) return;
    const st = useStore.getState();
    const p = st.settings.profile;
    const d = composeThankYou({
      kind: about.kind,
      c,
      note,
      me: { name: p.name, major: p.major, school: p.school },
      templates: st.templates,
      session: about.session,
      sessionName: about.session ? sessionName(about.session) : undefined,
      chatAt: c.call?.at,
    });
    setDraft({ to: c.email, subject: d.subject, body: withSignature(d.body, p), resume: d.resume });
    setStep("email");
  };
  const toGmail = async () => {
    if (!c || askSignIn("put this thank-you in your Gmail drafts")) return;
    if (!draft.to.trim()) return toast.err(`Add ${c.name.split(" ")[0]}'s email address first.`);
    setBusy(true);
    try {
      const st = useStore.getState();
      const client = googleClientId(st.settings);
      await connectGmail(client);
      const resume = draft.resume ? await blobs.resume() : null;
      await upsertDraft(client, undefined, {
        to: draft.to.trim(),
        subject: draft.subject,
        body: normalizeBody(draft.body),
        attachment: resume ?? undefined,
        font: EMAIL_FONTS[st.settings.emailStyle.font]?.css,
      });
      st.updateContact(c.id, {}, { at: new Date().toISOString(), type: "note", note: `Thank-you put in Gmail drafts${about?.session ? ` (${about.session.title})` : ""}` });
      setStep("done");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const back = () => setStep(step === "email" ? "note" : step === "note" ? (met.length ? "what" : "who") : "who");

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <div className="flex items-center gap-2">
        {step !== "who" && step !== "done" && (
          <button type="button" onClick={back} aria-label="Back" className="-ml-2 grid size-11 place-items-center text-muted">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <h1 className="text-[22px] leading-tight font-bold text-ink">{step === "done" ? "In your Gmail drafts" : c && step !== "who" ? `Thank ${c.name.split(" ")[0]}` : "Write a thank-you"}</h1>
      </div>
      {step !== "done" && <Steps step={step} />}

      {step === "who" && <Who owed={owed} contacts={contacts} onPick={pick} />}

      {step === "what" && c && (
        <Choices
          title="It's for…"
          items={[
            ...met.map((s) => ({ key: s.id, title: s.title, sub: `Info session · ${new Date(s.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`, on: () => choose({ kind: "session", session: s }) })),
            { key: "chat", title: c.call?.at ? `Your chat, ${new Date(c.call.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "A coffee chat or call", sub: "Thanks for their time", on: () => choose({ kind: "chat" }) },
          ]}
        />
      )}

      {step === "note" && c && (
        <div className="grid gap-3">
          <label className="grid gap-1.5">
            <span className="text-[15px] font-semibold text-ink">What stood out?</span>
            <span className="text-[13px] text-muted">One thing they said, in your words. It goes into the email as written. Leave it empty to skip that line.</span>
            <textarea
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder={about?.kind === "session" ? "how small deal teams give analysts more responsibility" : "their move from consulting into tech banking"}
              className="rounded-lg border border-line-2 bg-panel p-3 text-[16px] text-ink focus:border-brass-strong focus:outline-none"
            />
          </label>
          <BigButton onClick={write}>Write the email</BigButton>
        </div>
      )}

      {step === "email" && c && (
        <div className="grid gap-3">
          <Field label="To">
            <Input value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} inputMode="email" placeholder="their email address" className="h-11 text-[16px]" />
          </Field>
          <Field label="Subject">
            <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className="h-11 text-[16px]" />
          </Field>
          <Field label="Email">
            <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={14} className="rounded-lg border border-line-2 bg-panel p-3 text-[15px] leading-relaxed text-ink focus:border-brass-strong focus:outline-none" />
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
        <div className="grid gap-3">
          <p className="flex items-start gap-2.5 rounded-xl border border-line bg-green-soft p-4 text-[15px] text-ink">
            <Check className="mt-0.5 size-5 shrink-0 text-green" aria-hidden="true" />
            Your thank-you to {c.name} is in Gmail&apos;s Drafts. Open it there, give it a last read and press Send.
          </p>
          <a href="https://mail.google.com/mail/u/0/#drafts" target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-xl bg-brass-strong text-[16px] font-semibold text-white">
            Open Gmail drafts
          </a>
          <button
            type="button"
            onClick={() => {
              setId("");
              setAbout(null);
              setStep("who");
            }}
            className="min-h-12 rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink"
          >
            Write another
          </button>
          <Link href="/" className="text-center text-[14px] text-brass-ink">
            Back home
          </Link>
        </div>
      )}
    </div>
  );
}

const STEPS: { id: Step; label: string }[] = [
  { id: "who", label: "Who" },
  { id: "what", label: "For" },
  { id: "note", label: "What stood out" },
  { id: "email", label: "Email" },
];
function Steps({ step }: { step: Step }) {
  const at = STEPS.findIndex((s) => s.id === step);
  return (
    <ol aria-label="Steps" className="flex gap-1.5">
      {STEPS.map((s, i) => (
        <li key={s.id} aria-current={i === at ? "step" : undefined} className={cn("h-1.5 flex-1 rounded-full", i <= at ? "bg-brass-strong" : "bg-track")}>
          <span className="sr-only">
            Step {i + 1}: {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Who({ owed, contacts, onPick }: { owed: { c: Contact; label: string }[]; contacts: Contact[]; onPick: (c: Contact) => void }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const hits = t ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(t)).slice(0, 12) : [];
  return (
    <div className="grid gap-4">
      <div className="relative">
        <Search className="absolute top-3.5 left-3 size-4 text-muted" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or bank" aria-label="Who is it for" className="h-12 pl-9 text-[16px]" />
      </div>
      {t ? (
        <PeopleList people={hits.map((c) => ({ c, label: c.position || "" }))} onPick={onPick} empty="Nobody by that name. Add them on the computer first." />
      ) : (
        <section aria-labelledby="owed-h" className="grid gap-2">
          <h2 id="owed-h" className="text-[13px] font-semibold text-muted">
            Owed a thank-you
          </h2>
          <PeopleList people={owed} onPick={onPick} empty="Nobody's waiting on one. Search above for anyone else." />
        </section>
      )}
    </div>
  );
}

function PeopleList({ people, onPick, empty }: { people: { c: Contact; label: string }[]; onPick: (c: Contact) => void; empty: string }) {
  if (!people.length) return <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">{empty}</p>;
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

function Choices({ title, items }: { title: string; items: { key: string; title: string; sub: string; on: () => void }[] }) {
  return (
    <section className="grid gap-2">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      <ul className="grid gap-2">
        {items.map((x) => (
          <li key={x.key}>
            <button type="button" onClick={x.on} className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-left active:bg-hover">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">{x.title}</span>
                <span className="block text-[13px] text-muted">{x.sub}</span>
              </span>
              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-[13px] font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

function BigButton({ onClick, busy, children }: { onClick: () => void; busy?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brass-strong text-[16px] font-semibold text-white disabled:opacity-80">
      {busy && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}
