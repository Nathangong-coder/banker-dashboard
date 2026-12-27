"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, ExternalLink, Mail, MoreHorizontal, RotateCcw, Send, Sparkles, X } from "lucide-react";
import Link from "./Link";
import { blobs, useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { deleteDraft, upsertDraft } from "@/lib/gmail";
import { notePixelDraft, pixelFor, trackedKindOf } from "@/lib/trackingActions";
import { EMAIL_FONTS, STATUS_LABEL, type Contact, type Template } from "@/lib/types";
import { cn } from "@/lib/util";
import { teamOf } from "@/lib/locationTeam";
import { assignTrial, trialTally } from "@/lib/experiments";
import { tagFirst, tagList } from "@/lib/emailTags";
import { emailUsable, emailVerified, emailWarning, leftFirm, pathOf, tailorCandidates } from "@/lib/outreach";
import { vpPlusWarning } from "@/lib/seniority";
import { autoHook, hookFor, hooksOf } from "@/lib/hooks";
import { bodyToPlain, normalizeBody, signOffIssues, withSignature } from "@/lib/emailFormat";
import { googleClientId } from "@/lib/keys";
import type { PlannedConnection } from "@/lib/plannedConnection";
import { Button, Input, Menu, Select, Textarea, toast } from "./ui";
import { ConnectionChip } from "./ConnectionChip";
import { NameWarning } from "./NameWarning";
import { FirmSummary, useFirmRows } from "./FirmContext";
import { TeamTag } from "./TeamSeats";

/**
 * Step 2 of first-email drafts (owner, 2026-12-22: "make sure the linkedin is accessible, so the user can double-check
 * info (on their first attempt point it out…), make sure the user can re-draft emails that are wrong (mark them as
 * 'incorrect' or 'wrong hook'…) … i like the in-app email tab, but really dislike how the stuff above is presented").
 * One person at a time: who they are with their LinkedIn one click away, what to check, one line on why this email
 * (connection, hook, template; Change opens the pickers) with what on their LinkedIn it asks about and the exact words
 * (Use another swaps only that question), the email as a composer, and a review bar that marks it
 * Looks good / Wrong hook / Something's wrong. Marked drafts stay flagged in the list until they're written again.
 */

export type Review = NonNullable<Contact["draftReview"]>["verdict"];
const REVIEW: Record<Review, { label: string; dot: string; text: string }> = {
  ok: { label: "Looks good", dot: "bg-green", text: "text-green" },
  wrong_hook: { label: "Wrong hook", dot: "bg-amber", text: "text-amber" },
  incorrect: { label: "Something's wrong", dot: "bg-red", text: "text-red" },
};

/** The review state on a list row: a dot + word, or a hollow circle before you've checked it. */
export function ReviewTag({ c }: { c: Contact }) {
  const r = c.draftReview;
  if (!r)
    return (
      <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <span className="size-2 rounded-full border border-line-2" aria-hidden="true" />
        Not checked
      </span>
    );
  const m = REVIEW[r.verdict];
  return (
    <span className={cn("flex items-center gap-1.5 text-[11.5px] font-medium", m.text)}>
      <span className={cn("size-2 rounded-full", m.dot)} aria-hidden="true" />
      {m.label}
    </span>
  );
}

export const linkedinHref = (c: Contact) =>
  c.linkedin && /linkedin\.com\/in\//i.test(c.linkedin) ? c.linkedin : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${c.name} ${c.bank}`.trim())}`;

const HINT_KEY = "coverage:drafts:checkHint";
const hintSeen = () => {
  try {
    return !!localStorage.getItem(HINT_KEY);
  } catch {
    return true;
  }
};

type Flag = { text: string; tone: "red" | "amber" };

export function DraftCheckPane(p: {
  c: Contact;
  flags: Flag[];
  templates: Template[];
  plan?: PlannedConnection;
  busy: boolean;
  onWrite: () => void;
  onGmail: () => void;
  onSchedule: () => void;
  onLeft: (employer: string) => void;
  /** After a verdict: move to the next draft you haven't checked. */
  onNext: () => void;
}) {
  const { c, plan } = p;
  const s = useStore();
  const settings = s.settings;
  const firm = useFirmRows([c.bank])[0];
  const [hint, setHint] = useState(() => !hintSeen());
  const [why, setWhy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const notSent = !c.sentAt && (c.status === "new" || c.status === "drafted");
  const inGmail = !!c.draft?.gmailDraftId;
  const referrers = s.contacts.filter((o) => o.referral && o.id !== c.id && canonBank(o.bank) === canonBank(c.bank));
  const hook = hookFor(c, settings);
  const template = p.templates.find((t) => t.id === (c.draftMeta?.templateId ?? c.templateId));
  const hookChanged = !!c.draftMeta?.hookId && c.draftMeta.hookId !== hook.id;
  const left = leftFirm(c);
  const senior = vpPlusWarning(c, settings.outreach);
  const checks: { text: React.ReactNode; tone: "red" | "amber" }[] = [
    ...(senior ? [{ text: senior.text, tone: senior.tie ? ("amber" as const) : ("red" as const) }] : []),
    ...(left
      ? [
          {
            tone: "red" as const,
            text: (
              <>
                Their headline says {left}. Did they leave {c.bank}?{" "}
                <button type="button" className="font-medium underline" onClick={() => p.onLeft(left)}>
                  Mark as left
                </button>
              </>
            ),
          },
        ]
      : []),
    ...(c.email && !emailVerified(c) ? [{ text: emailWarning(c), tone: emailUsable(c) ? ("amber" as const) : ("red" as const) }] : []),
    ...(referrers.length ? [{ text: `${referrers.map((o) => o.name).join(", ")} referred you here: mention them, or ask them first.`, tone: "amber" as const }] : []),
  ];

  return (
    <div className="space-y-4 p-4 lg:p-5">
      {/* Who: name, role, and their LinkedIn one click away. */}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="text-[16px] font-semibold text-ink hover:underline">
            {c.name}
          </Link>
          <div className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
            <span>{[c.position || "Title not set", c.bank].join(" · ")}</span>
            <TeamTag office={c.region !== "Other" ? c.region : undefined} team={teamOf(c) || undefined} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <a
              href={linkedinHref(c)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-7 items-center gap-1.5 rounded border border-line-2 bg-panel px-2.5 text-[12.5px] font-medium text-ink hover:bg-hover"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              {c.linkedin ? "Check their LinkedIn" : "Find them on LinkedIn"}
            </a>
            <span className="text-[12px] text-muted">{c.email || "No email yet"}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!notSent && (
            <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="text-[12.5px] font-medium text-brass-ink hover:underline">
              {STATUS_LABEL[c.status]}: open their record
            </Link>
          )}
          {!c.draft && notSent && (
            <Button variant="primary" icon={<Sparkles className="size-4" />} disabled={p.busy} onClick={p.onWrite}>
              Write draft
            </Button>
          )}
          {c.draft && !inGmail && notSent && (
            <Button variant="primary" icon={<Mail className="size-4" />} disabled={p.busy} onClick={p.onGmail}>
              Put in Gmail
            </Button>
          )}
          {inGmail && notSent && (
            <Button variant="primary" icon={<Send className="size-4" />} disabled={p.busy} onClick={p.onSchedule}>
              Schedule
            </Button>
          )}
        </div>
      </div>

      {hint && c.draft && !inGmail && (
        <div className="flex items-start gap-2.5 rounded-lg border border-blue/30 bg-blue-soft px-3 py-2.5 text-[12.5px] text-ink-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-blue" aria-hidden="true" />
          <p className="flex-1">
            <span className="font-semibold text-ink">Check each draft against their LinkedIn before it goes in Gmail.</span> Make sure their title, office and
            school are right and the hook fits what they do. If it&apos;s off, mark it below and Coverage writes it again.
          </p>
          <button
            type="button"
            aria-label="Got it"
            className="text-muted hover:text-ink"
            onClick={() => {
              setHint(false);
              try {
                localStorage.setItem(HINT_KEY, "1");
              } catch {}
            }}
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <NameWarning c={c} />
      {checks.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-line px-3 py-2" aria-label="Check before sending">
          {checks.map((x, i) => (
            <li key={i} className="flex items-start gap-2 text-[12.5px] text-ink-2">
              <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", x.tone === "red" ? "bg-red" : "bg-amber")} aria-hidden="true" />
              <span>{x.text}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Why this email, in one line; Change opens the pickers. */}
      {notSent && (
        <div className="rounded-lg border border-line bg-subtle px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
            <span className="text-muted">Why this email</span>
            {plan ? <ConnectionChip plan={plan} /> : null}
            <span className="text-ink-2">
              <span className="text-muted">Hook </span>
              {hook.name}
              <span className="text-muted">{c.hookId ? " (you picked)" : ` (their team: ${teamOf(c) || "not set"})`}</span>
            </span>
            {template && (
              <span className="text-ink-2">
                <span className="text-muted">Template </span>
                {template.name}
              </span>
            )}
            <button type="button" className="ml-auto text-[12.5px] font-medium text-brass-ink hover:underline" aria-expanded={why} onClick={() => setWhy((v) => !v)}>
              {why ? "Done" : "Change"}
            </button>
          </div>
          {c.comment && <p className="mt-1 line-clamp-2 text-[12px] text-muted" title={c.comment}>Your notes: {c.comment}</p>}
          {c.draft && c.draftMeta && <BuiltOn key={c.draftMeta.tailor?.id ?? "none"} c={c} locked={inGmail ? "gmail" : dirty ? "dirty" : undefined} />}
          {c.draft && <DraftTags c={c} />}
          {hookChanged && c.draft && <p className="mt-1 text-[12px] text-amber">This draft was written with another hook. Write it again to use {hook.name}.</p>}
          {why && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2">
              <Select className="h-8 w-56" value={c.hookId ?? ""} aria-label={`Hook for ${c.name}`} onChange={(e) => s.updateContact(c.id, { hookId: e.target.value || undefined })}>
                <option value="">Hook: {autoHook(teamOf(c), settings).name} (their team)</option>
                {hooksOf(settings).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                    {!h.text.trim() && !h.fallback ? " (empty)" : ""}
                  </option>
                ))}
              </Select>
              {p.templates.length > 1 && (
                <Select className="h-8 w-52" value={c.templateId ?? ""} aria-label="Template" onChange={(e) => s.updateContact(c.id, { templateId: e.target.value || undefined })}>
                  <option value="">Template: Coverage picks</option>
                  {p.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              )}
              {c.draft && !inGmail && (
                <Button size="sm" icon={<RotateCcw className="size-3.5" />} disabled={p.busy} onClick={p.onWrite}>
                  Write it again
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {c.draft ? (
        // Written again or its hook swapped = a new text: the composer starts from it.
        <Composer key={`${c.draft.createdAt}|${c.draftMeta?.tailor?.text ?? ""}`} c={c} onDirty={setDirty} />
      ) : !notSent ? (
        <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-center text-[12.5px] text-muted">
          You&apos;ve emailed {c.name.split(" ")[0]} already. Follow-ups are on{" "}
          <Link href="/followups" className="font-medium text-brass-ink hover:underline">
            Follow-ups due
          </Link>
          .
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-center text-[12.5px] text-muted">No draft yet. Write draft fills your template for {c.name.split(" ")[0]}; nothing is sent.</div>
      )}

      {c.draft && !inGmail && notSent && <ReviewBar c={c} busy={p.busy} onWrite={p.onWrite} onNext={p.onNext} />}

      {firm && (
        <details className="rounded-lg border border-line px-3 py-2">
          <summary className="cursor-pointer text-[12.5px] font-medium text-ink select-none">Others at {c.bank}</summary>
          <div className="mt-2">
            <FirmSummary r={firm} highlight={new Set([c.id])} compact />
          </div>
        </details>
      )}
    </div>
  );
}

const quoted = (q: string) => `“${q.replace(/\n/g, " · ")}”`;

/** What Analytics will count this email as (lib/emailTags.ts), read from the words in it now. */
function DraftTags({ c }: { c: Contact }) {
  const settings = useStore((s) => s.settings);
  const label = new Map(tagList(settings).map((t) => [t.id, t.label]));
  return (
    <p className="mt-1 text-[12px] text-muted">
      Tags: <span className="text-ink-2">{tagFirst(c.draft!.subject, c.draft!.body, settings).map((t) => label.get(t)).join(" · ")}</span>
    </p>
  );
}

/**
 * What on their LinkedIn the email is built on, and the words it's from: their career path, or a question you turned on.
 * Switching rewrites only that sentence.
 */
function BuiltOn({ c, locked }: { c: Contact; locked?: "gmail" | "dirty" }) {
  const settings = useStore((s) => s.settings);
  const t = c.draftMeta!.tailor;
  const asks = !!t && t.kind !== "path";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const others = tailorCandidates(c, settings).filter((f) => f.id !== t?.id);
  const path = asks ? pathOf(c, settings) : undefined;
  const edited = !!t && !c.draft!.body.includes(t.text);
  if (!t && !others.length) return null;
  const use = async (id: string) => {
    setBusy(id);
    try {
      const { askAbout } = await import("@/lib/tailorRun");
      const r = await askAbout(c.id, id);
      toast.ok(id === "path" ? "Back to the usual hook, no question." : r?.refused ? `Now asks about: ${r.fact}. In plain words: the AI's version said something their profile doesn't.` : `Now asks about: ${r?.fact}.`);
    } catch (e) {
      toast.err((e as Error).message);
      setBusy(null);
    }
  };
  const link = "font-medium text-brass-ink hover:underline disabled:text-muted disabled:no-underline";
  const title = locked === "dirty" ? "Save your changes to the email first" : undefined;
  return (
    <div className="mt-2 border-t border-line pt-2 text-[12.5px]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-muted">{asks ? "Asks about" : "Career path"}</span>
        <span className="min-w-0 font-medium text-ink">{t?.fact ?? "Not in this email"}</span>
        {!edited && locked !== "gmail" && (
          <span className="ml-auto flex gap-3">
            {asks && (
              <button type="button" className={link} disabled={locked === "dirty" || !!busy} title={title} onClick={() => void use("path")}>
                {path ? "Use their career path" : "No question"}
              </button>
            )}
            {others.length > 0 && (
              <button type="button" className={link} aria-expanded={open} disabled={locked === "dirty" || !!busy} title={title} onClick={() => setOpen((v) => !v)}>
                {open ? "Keep this one" : asks ? "Ask something else" : "Ask a question instead"}
              </button>
            )}
          </span>
        )}
      </div>
      {t && (
        <p className="mt-0.5 text-ink-2">
          {quoted(t.quote)} <span className="text-muted">{t.source}</span>
        </p>
      )}
      {edited ? (
        <p className="mt-0.5 text-muted">You changed this part of the email.</p>
      ) : (
        t?.refused && <p className="mt-0.5 text-amber">Asked in plain words: the AI&apos;s version was refused ({t.refused}).</p>
      )}
      {open && !edited && !locked && (
        <ul className="mt-2 divide-y divide-line rounded border border-line bg-panel" aria-label="Things on their LinkedIn to ask about">
          {others.map((f) => (
            <li key={f.id} className="flex items-start gap-3 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{f.fact}</span>
                <span className="block text-[12px] text-ink-2">
                  {quoted(f.quote)} <span className="text-muted">{f.source}</span>
                </span>
              </span>
              <Button size="sm" loading={busy === f.id} disabled={!!busy} aria-label={`Ask about ${f.fact}`} onClick={() => void use(f.id)}>
                Ask this
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Does this look right?": Looks good moves on; Wrong hook picks the right one; Something's wrong takes a note. */
function ReviewBar({ c, busy, onWrite, onNext }: { c: Contact; busy: boolean; onWrite: () => void; onNext: () => void }) {
  const s = useStore();
  const settings = s.settings;
  const r = c.draftReview;
  const [note, setNote] = useState(r?.note ?? "");
  const mark = (verdict: Review, extra: { note?: string } = {}) => s.updateContact(c.id, { draftReview: { verdict, at: new Date().toISOString(), ...extra } });
  const opt = (v: Review, icon: React.ReactNode, onClick: () => void) => (
    <button
      type="button"
      aria-pressed={r?.verdict === v}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded border px-3 text-[12.5px] font-medium",
        r?.verdict === v ? (v === "ok" ? "border-green bg-green-soft text-green" : v === "wrong_hook" ? "border-amber bg-amber-soft text-amber" : "border-red bg-red-soft text-red") : "border-line-2 bg-panel text-ink hover:bg-hover",
      )}
    >
      {icon}
      {REVIEW[v].label}
    </button>
  );
  return (
    <section aria-label="Review this draft" className="rounded-lg border border-line px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[12.5px] font-semibold text-ink">Does this email look right?</span>
        {opt("ok", <Check className="size-3.5" />, () => {
          mark("ok");
          onNext();
        })}
        {opt("wrong_hook", <RotateCcw className="size-3.5" />, () => mark("wrong_hook"))}
        {opt("incorrect", <CircleAlert className="size-3.5" />, () => mark("incorrect", { note }))}
      </div>
      {r?.verdict === "wrong_hook" && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
          <span className="text-[12.5px] text-ink-2">The right hook:</span>
          <Select className="h-8 w-56" value={c.hookId ?? ""} aria-label="The right hook" onChange={(e) => s.updateContact(c.id, { hookId: e.target.value || undefined })}>
            <option value="">{autoHook(teamOf(c), settings).name} (their team)</option>
            {hooksOf(settings).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="primary" disabled={busy} onClick={onWrite}>
            Write it again now
          </Button>
          <span className="text-[12px] text-muted">or leave it marked and rewrite all marked drafts later</span>
        </div>
      )}
      {r?.verdict === "incorrect" && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
          <Input className="h-8 min-w-0 flex-1 basis-64" placeholder="What's wrong? (wrong school, title, office…)" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => mark("incorrect", { note })} aria-label="What's wrong" />
          <Button size="sm" variant="primary" disabled={busy} onClick={onWrite}>
            Write it again now
          </Button>
        </div>
      )}
    </section>
  );
}

/** The email as a composer: To, Subject, then the body; Save / Update Gmail draft at the foot. */
function Composer({ c, onDirty }: { c: Contact; onDirty: (dirty: boolean) => void }) {
  const update = useStore((s) => s.updateContact);
  const setStatus = useStore((s) => s.setStatus);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const [subject, setSubject] = useState(c.draft!.subject);
  const [body, setBody] = useState(c.draft!.body);
  const [gmailBusy, setGmailBusy] = useState(false);
  const dirty = subject !== c.draft!.subject || body !== c.draft!.body;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const signOff = useMemo(() => signOffIssues(body, settings.profile), [body, settings.profile]);
  const mailto = useMemo(() => `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyToPlain(body))}`, [c.email, subject, body]);
  const save = () => update(c.id, { draft: { ...c.draft!, subject, body } });
  const inGmail = !!c.draft!.gmailDraftId;
  /** Push the edits to Gmail: updates the existing Gmail draft, or makes a new one if it was deleted there. */
  const pushToGmail = async () => {
    if (!c.email) return toast.err("Add their email first.");
    setGmailBusy(true);
    try {
      save();
      const t = templates.find((x) => x.id === c.templateId);
      const resume = t?.kind === "initial" && t.attachResume ? await blobs.resume() : undefined;
      const trial = assignTrial(c, settings, trialTally(useStore.getState().contacts));
      const pixel = await pixelFor({ to: c.email, subject, ...trackedKindOf(t, c), contactId: c.id, gmailDraftId: c.draft!.gmailDraftId });
      const r = await upsertDraft(googleClientId(settings), c.draft!.gmailDraftId, { to: c.email, subject, body, attachment: resume, font: EMAIL_FONTS[trial.font]?.css, pixel });
      notePixelDraft(pixel, r);
      update(c.id, { draft: { ...c.draft!, subject, body, gmailDraftId: r.id }, trial });
      if (c.status === "new") setStatus([c.id], "drafted", "Gmail draft created");
      toast.ok(c.draft!.gmailDraftId ? "Gmail draft updated." : "Draft created in Gmail.");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setGmailBusy(false);
    }
  };
  const unlink = () => {
    update(c.id, { draft: { ...c.draft!, subject, body, gmailDraftId: undefined } }, { at: new Date().toISOString(), type: "note", note: "Unlinked from Gmail draft" });
    toast.info("Unlinked. The draft here is editable again; the Gmail draft (if it still exists) wasn't touched.");
  };
  const removeFromGmail = async () => {
    setGmailBusy(true);
    try {
      await deleteDraft(googleClientId(settings), c.draft!.gmailDraftId!);
      update(c.id, { draft: { ...c.draft!, subject, body, gmailDraftId: undefined } }, { at: new Date().toISOString(), type: "note", note: "Gmail draft deleted from the dashboard" });
      toast.ok("Deleted the Gmail draft. It's still here.");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setGmailBusy(false);
    }
  };
  return (
    <section aria-label="The email" className="overflow-hidden rounded-lg border border-line-2 bg-panel">
      <div className="flex items-center gap-3 border-b border-line px-3 py-2 text-[13px]">
        <span className="w-14 shrink-0 text-muted">To</span>
        <span className="min-w-0 flex-1 truncate text-ink">{c.email || <span className="text-red">No email yet</span>}</span>
        <span className={cn("shrink-0 text-[12px]", inGmail ? "text-green" : "text-muted")}>{inGmail ? "In Gmail as a draft" : "Not in Gmail yet"}</span>
        <Menu
          trigger={(toggle, open) => (
            <button type="button" onClick={toggle} aria-expanded={open} aria-label="More for this email" className="grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
              <MoreHorizontal className="size-4" />
            </button>
          )}
          items={[
            { label: "Open in my mail app", hint: "A mailto: link with this text", onClick: () => (save(), c.email && window.open(mailto, "_self")) },
            { label: "Mark as sent", hint: "You sent it some other way", onClick: () => (save(), setStatus([c.id], "sent", "Marked sent manually")) },
            inGmail && { label: "Unlink from Gmail", hint: "Keep the Gmail draft; edit this one freely", onClick: unlink },
            inGmail && { label: "Delete the Gmail draft", hint: "The text stays here", onClick: () => void removeFromGmail() },
          ]}
        />
      </div>
      <label className="flex items-center gap-3 border-b border-line px-3 text-[13px]">
        <span className="w-14 shrink-0 text-muted">Subject</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} className="h-10 min-w-0 flex-1 bg-transparent font-medium text-ink outline-none" />
      </label>
      <Textarea rows={14} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Body" className="rounded-none border-0 px-3 py-3 text-[13px] leading-relaxed shadow-none focus:ring-0" />
      {signOff.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-amber-soft px-3 py-2 text-[12.5px] text-ink-2">
          <span>{signOff.join(" ")}</span>
          <div className="flex-1" />
          <Button size="sm" onClick={() => setBody(normalizeBody(withSignature(body, settings.profile)))}>
            Fix sign-off
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-subtle px-3 py-2">
        {dirty && <span className="mr-auto text-[12px] text-amber">Unsaved changes</span>}
        <Button size="sm" disabled={!dirty} onClick={() => (save(), toast.ok("Saved."))}>
          Save
        </Button>
        {inGmail && (
          <Button size="sm" icon={<Mail className="size-3.5" />} loading={gmailBusy} onClick={() => void pushToGmail()} disabled={!c.email || !googleClientId(settings)} title="Send your edits to the Gmail draft">
            Update Gmail draft
          </Button>
        )}
      </div>
    </section>
  );
}
