"use client";

import { NameWarning } from "@/components/NameWarning";
import { draftFirstEmails, draftNotes, factsOf, gmailDrafts, gmailNotes } from "@/lib/outreachRun";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "@/components/Link";
import { FileText, Mail, Search, Send, Sparkles, Wand2 } from "lucide-react";
import { blobs, useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { callApi } from "@/lib/api";
import { deleteDraft, upsertDraft } from "@/lib/gmail";
import { notePixelDraft, pixelFor, trackedKindOf } from "@/lib/trackingActions";
import { ruleAssign } from "@/lib/template";
import { EMAIL_FONTS, STATUS_LABEL, type Contact, type RequiredFact, type Template } from "@/lib/types";
import { chunk, cn } from "@/lib/util";
import { teamOf } from "@/lib/locationTeam";
import { overCapDesks } from "@/lib/desks";
import { assignTrial, trialTally } from "@/lib/experiments";
import { emailAcceptedOnly, emailUsable, emailVerified, leftFirm, rulesOf } from "@/lib/outreach";
import { vpPlusWarning } from "@/lib/seniority";
import { windowLabel, windowOf } from "@/lib/sendWindow";
import { autoHook, hookFor, hooksOf } from "@/lib/hooks";
import { REQUIRED_FACTS, guessSchool } from "@/lib/template";
import { bodyToPlain, normalizeBody, signOffIssues, withSignature } from "@/lib/emailFormat";
import { Button, Card, Checkbox, Empty, Field, Input, Menu, Modal, Progress, Select, Textarea, toast } from "@/components/ui";
import { ObjectHeader, Tabs } from "@/components/crm";
import { BatchSchedule } from "@/components/BatchSchedule";
import { ConnectionChip, useConnectionPlans } from "@/components/ConnectionChip";
import type { PlannedConnection } from "@/lib/plannedConnection";
import { useContactFilter, type Filters } from "@/components/ContactsTable";
import { FirmSummary, useFirmRows } from "@/components/FirmContext";
import { aiReady, googleClientId } from "@/lib/keys";

export default function DraftsPage() {
  return (
    <Suspense>
      <DraftsInner />
    </Suspense>
  );
}

type DraftTab = "todo" | "drafts" | "gmail" | "all";
const notSent = (c: Contact) => !c.sentAt && (c.status === "new" || c.status === "drafted");
/** Which list a person is on: no draft yet, a draft only here, a draft in Gmail. */
const TAB_OF: Record<DraftTab, (c: Contact) => boolean> = {
  todo: (c) => c.status === "new" && !c.draft,
  drafts: (c) => notSent(c) && !!c.draft && !c.draft.gmailDraftId,
  gmail: (c) => notSent(c) && !!c.draft?.gmailDraftId,
  all: () => true,
};

function DraftsInner() {
  const params = useSearchParams();
  const s = useStore();
  const { settings, templates, contacts } = s;
  // From the Outreach home: `?ids=a,b,c` = the people it just found / drafted, already ticked (any status).
  const [picked] = useState(() => (params.get("ids") ?? "").split(",").filter(Boolean));
  const [tab, setTab] = useState<DraftTab>(() => (picked.length ? "all" : params.get("status") === "drafted" ? "drafts" : "todo"));
  const [f, setF] = useState<Filters>(() => ({ q: "", bank: params.get("bank") ?? "", region: "", status: "", email: "" }));
  const [sel, setSel] = useState<Set<string>>(() => new Set(picked));
  const [focus, setFocus] = useState<string | null>(picked[0] ?? null);
  const [phase, setPhase] = useState<null | { label: string; done: number; total: number }>(null);
  const [batch, setBatch] = useState<Contact[] | null>(null);
  // VP and above are skipped unless this is ticked (your rule: don't email VP+; exception ties only soften the warning).
  const [allowSenior, setAllowSenior] = useState(false);
  const rules = rulesOf(settings);
  const seniorBlocked = (c: Contact) => {
    const w = vpPlusWarning(c, rules);
    return !!w && !w.tie && !allowSenior;
  };

  const filtered = useContactFilter(contacts, f);
  // People sent here from Outreach (`?ids=`) come first in Everyone.
  const rows = useMemo(() => {
    const list = filtered.filter(TAB_OF[tab]);
    return picked.length ? [...list.filter((c) => picked.includes(c.id)), ...list.filter((c) => !picked.includes(c.id))] : list;
  }, [filtered, tab, picked]);
  const counts = useMemo(() => ({ todo: filtered.filter(TAB_OF.todo).length, drafts: filtered.filter(TAB_OF.drafts).length, gmail: filtered.filter(TAB_OF.gmail).length, all: filtered.length }), [filtered]);
  const chosen = contacts.filter((c) => sel.has(c.id));
  const initialTemplates = templates.filter((t) => t.kind === "initial");
  // Firms where someone referred you (canonBank): every new email there needs care (owner, 2026-10-27).
  const referrersByBank = useMemo(() => {
    const m = new Map<string, Contact[]>();
    for (const c of contacts) if (c.referral) m.set(canonBank(c.bank), [...(m.get(canonBank(c.bank)) ?? []), c]);
    return m;
  }, [contacts]);
  const profileMissing = !settings.profile.name || !settings.profile.school;
  const current = contacts.find((c) => c.id === (focus ?? rows[0]?.id));
  const plans = useConnectionPlans(rows);
  const banksHere = useMemo(() => [...new Set(contacts.map((c) => c.bank))].sort(), [contacts]);

  /** The few things worth knowing before drafting / sending, worst first. */
  const flagsOf = (c: Contact): { text: string; tone: "red" | "amber" }[] => {
    const out: { text: string; tone: "red" | "amber" }[] = [];
    const senior = vpPlusWarning(c, rules);
    if (senior) out.push({ text: senior.tie ? "VP+ (you share a tie)" : "VP+: your rule says skip", tone: senior.tie ? "amber" : "red" });
    if (!c.email) out.push({ text: "No email", tone: "red" });
    else if (!emailUsable(c)) out.push({ text: "Email not checked", tone: "red" });
    else if (emailAcceptedOnly(c)) out.push({ text: "Unverified email (your call)", tone: "amber" });
    if (leftFirm(c)) out.push({ text: `May have left ${c.bank}`, tone: "red" });
    if ((referrersByBank.get(canonBank(c.bank)) ?? []).some((o) => o.id !== c.id)) out.push({ text: "Someone here referred you", tone: "amber" });
    if (c.draft && signOffIssues(c.draft.body, settings.profile).length) out.push({ text: "Sign-off needs a fix", tone: "amber" });
    return out;
  };

  const assign = async () => {
    if (!chosen.length) return toast.err("Select contacts first.");
    if (!initialTemplates.length) return toast.err("Add a template first.");
    if (!aiReady(settings)) {
      s.updateContacts(chosen.map((c) => ({ id: c.id, patch: { templateId: ruleAssign(c, templates)?.id } })));
      toast.info("Assigned with simple keyword rules. Add an AI key for smarter matching.");
      return;
    }
    setPhase({ label: "Assigning templates", done: 0, total: chosen.length });
    let done = 0;
    for (const b of chunk(chosen, 20)) {
      try {
        const { assignments } = await callApi<{ assignments: { contactId: string; templateId: string }[] }>(
          "/api/draft",
          {
            mode: "assign",
            templates: initialTemplates.map(({ id, name, whenToUse }) => ({ id, name, whenToUse })),
            contacts: b.map(factsOf),
          },
          settings,
        );
        const valid = new Set(initialTemplates.map((t) => t.id));
        s.updateContacts(assignments.filter((a) => valid.has(a.templateId)).map((a) => ({ id: a.contactId, patch: { templateId: a.templateId } })));
      } catch (e) {
        toast.err((e as Error).message);
        break;
      }
      done += b.length;
      setPhase({ label: "Assigning templates", done, total: chosen.length });
    }
    setPhase(null);
  };

  const [needs, setNeeds] = useState<{ c: Contact; t: Template; missing: RequiredFact[] }[] | null>(null);
  const [lastIds, setLastIds] = useState<string[]>([]);

  const generate = async (skip: Set<string> = new Set(), ids: string[] = chosen.map((c) => c.id)) => {
    const list = contacts.filter((c) => ids.includes(c.id));
    if (!list.length) return toast.err("Select contacts first.");
    setLastIds(ids);
    // The cap is per desk (bank + office + team): SF Tech and NY Generalist at the same bank don't crowd each other.
    const over = overCapDesks(contacts, list.filter((c) => emailUsable(c) && !skip.has(c.id)), settings.followUp.livePerBank);
    if (over.length) toast.info(`Heads up: this puts ${over.map((d) => `${d.bank} ${d.label} at ${d.live}`).join(", ")} live contacts (your cap is ${settings.followUp.livePerBank} per team).`);
    if (profileMissing) toast.info("Tip: fill in your name and school in Settings so {{my_*}} placeholders work.");
    const anyway = list.filter((c) => !skip.has(c.id) && emailAcceptedOnly(c));
    if (anyway.length) toast.info(`Heads up: ${anyway.map((c) => `${c.name} (${c.email})`).join(", ")} ${anyway.length > 1 ? "have addresses" : "has an address"} you chose to use without a verification. A bounce means it was a wrong guess.`);
    const senior = list.filter((c) => emailUsable(c) && !seniorBlocked(c) && vpPlusWarning(c, rules));
    if (senior.length) toast.info(`Heads up: ${senior.map((c) => `${c.name} (${c.position})`).join(", ")} ${senior.length > 1 ? "are" : "is"} VP or above. Double-check before sending.`);
    setPhase({ label: "Writing drafts", done: 0, total: list.length });
    // lib/outreachRun.ts: the same steps as the Outreach home's "Draft" button.
    const r = await draftFirstEmails(ids, { allowSenior, skip, onProgress: (done, total) => setPhase({ label: "Writing drafts", done, total }) });
    setPhase(null);
    if (r.needs.length) return setNeeds(r.needs);
    const notes = draftNotes(r);
    notes.err.forEach((m) => toast.err(m));
    notes.info.forEach((m) => toast.info(m));
    if (notes.ok) toast.ok(`${notes.ok} Read them on the right, then put them in Gmail.`);
    else if (!notes.err.length && !notes.info.length) toast.err(skip.size ? "Nothing left to draft." : "Select contacts first.");
  };

  const toGmail = async (ids: string[] = chosen.map((c) => c.id)) => {
    setPhase({ label: "Creating Gmail drafts", done: 0, total: ids.length });
    try {
      const r = await gmailDrafts(ids, { allowSenior, onProgress: (done, total) => setPhase({ label: "Creating Gmail drafts", done, total }) });
      const notes = gmailNotes(r);
      notes.err.forEach((m) => toast.err(m));
      if (notes.ok) toast.ok(notes.ok);
      else if (!notes.err.length) toast.err("None of the selected contacts have both a draft and a verified email.");
    } catch (e) {
      toast.err((e as Error).message);
    }
    setPhase(null);
  };

  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const flip = (id: string, on: boolean) => setSel((x) => { const n = new Set(x); if (on) n.add(id); else n.delete(id); return n; });
  const withDraft = chosen.filter((c) => c.draft && !c.draft.gmailDraftId);
  const inGmail = chosen.filter((c) => c.draft?.gmailDraftId && notSent(c));
  const toWrite = chosen.filter((c) => !c.draft && notSent(c));
  const vpChosen = chosen.filter((c) => vpPlusWarning(c, rules)).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<Mail className="size-[18px]" />}
        title="Email drafts"
        actions={
          <>
            <span className="hidden text-[12.5px] text-ink-2 md:inline" title="Settings → Email → Sending">
              Sends {windowLabel(windowOf({ sendWindow: settings.sendWindow }))}
            </span>
            <Link href="/templates" className="inline-flex h-8 items-center gap-1.5 rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover">
              <FileText className="size-3.5" /> Templates &amp; resume
            </Link>
          </>
        }
      />

      {(profileMissing || !googleClientId(settings)) && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-lg border border-line bg-amber-soft px-4 py-2 text-[12.5px] text-ink-2">
          {profileMissing && <span>Add your name, school and year: they fill the {"{{my_*}}"} parts of every email.</span>}
          {!googleClientId(settings) && <span>Connect Google to put drafts in Gmail.</span>}
          <Link href="/settings" className="font-medium text-brass-ink hover:underline">
            Open settings
          </Link>
        </p>
      )}

      <Card className="overflow-visible">
        <div className="flex flex-wrap items-end gap-x-4 border-b border-line px-3">
          <Tabs
            className="border-b-0"
            value={tab}
            onChange={(t) => (setTab(t), setFocus(null))}
            tabs={[
              { id: "todo", label: "To draft", count: counts.todo },
              { id: "drafts", label: "Drafted here", count: counts.drafts },
              { id: "gmail", label: "In Gmail", count: counts.gmail },
              { id: "all", label: "Everyone", count: counts.all },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2 pb-2">
            <label className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
              <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Name, bank, notes" className="h-8 w-48 pl-8" aria-label="Search people" />
            </label>
            <Select className="h-8 w-40" value={f.bank} onChange={(e) => setF({ ...f, bank: e.target.value })} aria-label="Bank">
              <option value="">All banks</option>
              {banksHere.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
          {/* The list */}
          <div className="border-line xl:border-r">
            <div className="sticky top-14 z-10 flex min-h-11 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5 md:top-[92px]">
              <Checkbox
                label="Select all"
                checked={allSel}
                onChange={(v) => setSel((x) => { const n = new Set(x); rows.forEach((r) => (v ? n.add(r.id) : n.delete(r.id))); return n; })}
              />
              <span className="text-[12.5px] text-ink-2">{sel.size ? `${sel.size} selected` : `${rows.length} ${rows.length === 1 ? "person" : "people"}`}</span>
              <div className="flex-1" />
              {phase ? (
                <div className="w-44">
                  <div className="mb-0.5 text-[11.5px] text-ink-2">{phase.label}…</div>
                  <Progress value={phase.done} max={phase.total} />
                </div>
              ) : (
                sel.size > 0 && (
                  <>
                    {toWrite.length > 0 && (
                      <Button size="sm" variant={withDraft.length || inGmail.length ? "secondary" : "primary"} icon={<Sparkles className="size-3.5" />} onClick={() => void generate()}>
                        Write {toWrite.length}
                      </Button>
                    )}
                    {withDraft.length > 0 && (
                      <Button size="sm" variant={inGmail.length ? "secondary" : "primary"} icon={<Mail className="size-3.5" />} onClick={() => void toGmail(withDraft.map((c) => c.id))}>
                        Put {withDraft.length} in Gmail
                      </Button>
                    )}
                    {inGmail.length > 0 && (
                      <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} onClick={() => setBatch(inGmail)}>
                        Schedule {inGmail.length}
                      </Button>
                    )}
                    <Menu
                      items={[
                        { label: "Pick templates for me", hint: "AI picks the best first-email template per person", icon: <Wand2 />, onClick: () => void assign() },
                        { label: `Rewrite ${chosen.filter((c) => c.draft).length || ""} drafts`.replace("  ", " "), hint: "Write the selected drafts again from their template", onClick: () => void generate(new Set(), chosen.map((c) => c.id)) },
                        ...(vpChosen ? [{ label: allowSenior ? `Skip the ${vpChosen} VP+ again` : `Include ${vpChosen} VP+`, hint: "Your rule: don't email VP and above", onClick: () => setAllowSenior((v) => !v) }] : []),
                        { label: "Clear selection", onClick: () => setSel(new Set()) },
                      ]}
                    />
                  </>
                )
              )}
            </div>
            {rows.length === 0 ? (
              <Empty icon={<Mail className="size-6" />} title={tab === "todo" ? "Nobody waiting for a draft" : "Nobody here"}>
                {tab === "todo" ? "Find more people on Find people, or look under Everyone." : "Try another tab or clear the search."}
              </Empty>
            ) : (
              <ul className="divide-y divide-line xl:max-h-[calc(100vh-260px)] xl:overflow-y-auto">
                {rows.map((c) => {
                  const flags = flagsOf(c);
                  const state = c.sentAt || !notSent(c) ? STATUS_LABEL[c.status] : c.draft?.gmailDraftId ? "In Gmail" : c.draft ? "Drafted here" : "No draft yet";
                  const on = current?.id === c.id;
                  return (
                    <li key={c.id} className={cn("flex items-start gap-2.5 px-3 py-2", on ? "bg-brass-soft shadow-[inset_3px_0_0_var(--brass-strong)]" : sel.has(c.id) ? "bg-subtle" : "hover:bg-subtle")}>
                      <span className="pt-0.5">
                        <Checkbox label={`Select ${c.name}`} checked={sel.has(c.id)} onChange={(v) => flip(c.id, v)} />
                      </span>
                      <button type="button" onClick={() => setFocus(c.id)} className="min-w-0 flex-1 text-left" aria-current={on ? "true" : undefined}>
                        <span className="block truncate text-[13px]">
                          <span className="font-semibold text-ink">{c.name}</span>
                          <span className="text-muted"> · {c.bank}</span>
                        </span>
                        <span className="block truncate text-[12px] text-muted">
                          {state}
                          {plans.get(c.id) && !c.sentAt ? ` · ${plans.get(c.id)!.label}` : ""}
                        </span>
                        {flags[0] && (
                          <span className={cn("block truncate text-[12px]", flags[0].tone === "red" ? "text-red" : "text-amber")}>
                            {flags[0].text}
                            {flags.length > 1 ? ` +${flags.length - 1} more` : ""}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* The picked person's email */}
          <div className="min-w-0 border-t border-line xl:border-t-0">
            {current ? (
              <PersonDraft
                key={current.id}
                c={current}
                flags={flagsOf(current)}
                templates={initialTemplates}
                plan={plans.get(current.id)}
                busy={!!phase}
                onWrite={() => void generate(new Set(), [current.id])}
                onGmail={() => void toGmail([current.id])}
                onSchedule={() => setBatch([current])}
                onLeft={(employer) => {
                  s.setStatus([current.id], "ignored", `Left firm (headline: ${employer})`);
                  s.updateContact(current.id, { comment: [current.comment, `left firm (now ${employer})`].filter(Boolean).join("; ") });
                }}
              />
            ) : (
              <Empty icon={<Mail className="size-6" />} title="Pick someone">
                Their email, connection and checks show here.
              </Empty>
            )}
          </div>
        </div>
      </Card>

      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} onScheduled={() => setSel(new Set())} />}
      </Modal>
      <NeedsModal
        needs={needs}
        onClose={() => setNeeds(null)}
        onDone={(skip) => {
          setNeeds(null);
          void generate(skip, lastIds);
        }}
      />
    </div>
  );
}

/** The right side: who, why this connection, what to check, the template / hook, and the email itself. */
function PersonDraft({ c, flags, templates, plan, busy, onWrite, onGmail, onSchedule, onLeft }: { c: Contact; flags: { text: string; tone: "red" | "amber" }[]; templates: Template[]; plan?: PlannedConnection; busy: boolean; onWrite: () => void; onGmail: () => void; onSchedule: () => void; onLeft: (employer: string) => void }) {
  const s = useStore();
  const settings = s.settings;
  const firm = useFirmRows([c.bank])[0];
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="text-[16px] font-semibold text-ink hover:underline">
            {c.name}
          </Link>
          <div className="text-[12.5px] text-muted">{[c.position, c.bank, [c.region, teamOf(c)].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</div>
          <div className="mt-0.5 text-[12.5px] text-ink-2">{c.email || <span className="text-red">No email yet</span>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!notSent(c) && (
            <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="text-[12.5px] font-medium text-brass-ink hover:underline">
              {STATUS_LABEL[c.status]}: open their record
            </Link>
          )}
          {!c.draft && notSent(c) && (
            <Button variant="primary" icon={<Sparkles className="size-4" />} disabled={busy} onClick={onWrite}>
              Write draft
            </Button>
          )}
          {c.draft && !c.draft.gmailDraftId && notSent(c) && (
            <Button variant="primary" icon={<Mail className="size-4" />} disabled={busy} onClick={onGmail}>
              Put in Gmail
            </Button>
          )}
          {c.draft?.gmailDraftId && notSent(c) && (
            <Button variant="primary" icon={<Send className="size-4" />} disabled={busy} onClick={onSchedule}>
              Schedule
            </Button>
          )}
        </div>
      </div>

      <NameWarning c={c} />
      {(flags.length > 0 || leftFirm(c)) && (
        <div className="rounded-lg border border-line bg-subtle px-3 py-2">
          <div className="mb-0.5 text-[12px] font-semibold text-ink">Check before sending</div>
          <RowChecks c={c} onLeft={onLeft} />
          {(s.contacts.filter((o) => o.referral && o.id !== c.id && canonBank(o.bank) === canonBank(c.bank)).length > 0) && (
            <div className="text-[12px] text-amber">
              {s.contacts.filter((o) => o.referral && o.id !== c.id && canonBank(o.bank) === canonBank(c.bank)).map((o) => o.name).join(", ")} referred you here: mention them, or ask them first.
            </div>
          )}
        </div>
      )}

      <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-2">
        <div>
          <dt className="mb-1 text-muted">Connection</dt>
          <dd>{plan ? <ConnectionChip plan={plan} /> : <span className="text-muted">Emailed already</span>}</dd>
        </div>
        <div>
          <dt className="mb-1 text-muted">Your notes on them</dt>
          <dd className="line-clamp-3 text-ink-2" title={c.comment}>
            {c.comment || <span className="text-muted">None</span>}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-muted">Template</dt>
          <dd>
            <Select className="h-8 w-full max-w-[260px]" value={c.templateId ?? ""} onChange={(e) => s.updateContact(c.id, { templateId: e.target.value || undefined })} aria-label="Template">
              <option value="">Automatic</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-muted" title="Their team picks the hook; switch it to include or leave out a blurb">
            Hook ({teamOf(c) || "team not set"})
          </dt>
          <dd>
            <Select
              className="h-8 w-full max-w-[260px]"
              value={c.hookId ?? ""}
              aria-label={`Hook for ${c.name}`}
              onChange={(e) => {
                s.updateContact(c.id, { hookId: e.target.value || undefined });
                if (c.draft) toast.info(`Hook changed for ${c.name}. Write their draft again to use it.`);
              }}
            >
              <option value="">Automatic: {autoHook(teamOf(c), settings).name}</option>
              {hooksOf(settings).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                  {!h.text.trim() && !h.fallback ? " (empty)" : ""}
                </option>
              ))}
            </Select>
            {c.draftMeta?.hookId && c.draftMeta.hookId !== hookFor(c, settings).id && <div className="mt-0.5 text-[12px] text-amber">The draft uses the old hook</div>}
          </dd>
        </div>
      </dl>

      {c.draft ? (
        <DraftEditor c={c} />
      ) : !notSent(c) ? (
        <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-center text-[12.5px] text-muted">
          You&apos;ve emailed {c.name.split(" ")[0]} already. Follow-ups are on{" "}
          <Link href="/followups" className="font-medium text-brass-ink hover:underline">
            Cold outreach
          </Link>
          .
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-center text-[12.5px] text-muted">No draft yet. “Write draft” fills your template for {c.name.split(" ")[0]}; nothing is sent.</div>
      )}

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

/** Outreach-rule checks for one row: seniority, left the firm, unverified email, when to send. */
function RowChecks({ c, onLeft }: { c: Contact; onLeft: (employer: string) => void }) {
  const rules = useStore((s) => s.settings.outreach);
  const senior = vpPlusWarning(c, rules);
  const left = leftFirm(c);
  const verified = emailVerified(c);
  return (
    <div className="mt-0.5 space-y-0.5 text-[11.5px]">
      {senior && (
        <div className={senior.tie ? "font-medium text-amber" : "font-semibold text-red"} title="Your rule: don't email VP and above. Senior-exception ties (Settings → Outreach rules) only soften this.">
          ⚠ {senior.text}
        </div>
      )}
      {left && (
        <div className="text-red">
          Headline says {left}. Left {c.bank}?{" "}
          <button className="underline" onClick={() => onLeft(left)}>
            Mark as left firm
          </button>
        </div>
      )}
      {c.email && !verified && (emailAcceptedOnly(c) ? (
        <div className="text-amber" title={c.emailStatus}>
          Email not verified ({c.emailSource}: {c.emailStatus || "unknown"}). You chose to use it anyway.
        </div>
      ) : (
        <div className="text-red" title={c.emailStatus}>
          Email not verified ({c.emailSource}: {c.emailStatus || "unknown"}). No draft until it is: check it or use it anyway on their page.
        </div>
      ))}
    </div>
  );
}


function DraftEditor({ c }: { c: Contact }) {
  const update = useStore((s) => s.updateContact);
  const setStatus = useStore((s) => s.setStatus);
  const [subject, setSubject] = useState(c.draft!.subject);
  const [body, setBody] = useState(c.draft!.body);
  const dirty = subject !== c.draft!.subject || body !== c.draft!.body;
  const mailto = useMemo(
    () => `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyToPlain(body))}`,
    [c.email, subject, body],
  );
  const save = () => update(c.id, { draft: { ...c.draft!, subject, body } });
  const [gmailBusy, setGmailBusy] = useState(false);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const signOff = useMemo(() => signOffIssues(body, settings.profile), [body, settings.profile]);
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
  /** Forget the Gmail link (the Gmail draft, if any, stays) so this can be edited and sent to Gmail again. */
  const unlink = () => {
    update(c.id, { draft: { ...c.draft!, subject, body, gmailDraftId: undefined } }, { at: new Date().toISOString(), type: "note", note: "Unlinked from Gmail draft" });
    toast.info("Unlinked. The dashboard draft is editable again; the Gmail draft (if it still exists) wasn't touched.");
  };
  const removeFromGmail = async () => {
    setGmailBusy(true);
    try {
      await deleteDraft(googleClientId(settings), c.draft!.gmailDraftId!);
      update(c.id, { draft: { ...c.draft!, subject, body, gmailDraftId: undefined } }, { at: new Date().toISOString(), type: "note", note: "Gmail draft deleted from the dashboard" });
      toast.ok("Deleted the Gmail draft. It's still here in your dashboard drafts.");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setGmailBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[14px] font-semibold text-ink">The email</h3>
        <span className={cn("text-[12px]", c.draft!.gmailDraftId ? "text-green" : "text-muted")}>{c.draft!.gmailDraftId ? "In Gmail as a draft" : "Only here so far"}</span>
        <div className="flex-1" />
        <Menu
          items={[
            { label: "Open in my mail app", hint: "A mailto: link with this text", onClick: () => (save(), c.email && window.open(mailto, "_self")) },
            { label: "Mark as sent", hint: "You sent it some other way", onClick: () => (save(), setStatus([c.id], "sent", "Marked sent manually")) },
            !!c.draft!.gmailDraftId && { label: "Unlink from Gmail", hint: "Keep the Gmail draft; edit this one freely", onClick: unlink },
            !!c.draft!.gmailDraftId && { label: "Delete the Gmail draft", hint: "The text stays here", onClick: () => void removeFromGmail() },
          ]}
        />
      </div>
      <Field label="Subject">
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="Body">
        <Textarea rows={14} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      {signOff.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-amber-soft px-3 py-2 text-[12.5px] text-ink-2">
          <span>{signOff.join(" ")}</span>
          <div className="flex-1" />
          <Button size="sm" onClick={() => setBody(normalizeBody(withSignature(body, settings.profile)))}>
            Fix sign-off
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {dirty && <span className="mr-auto text-[12px] text-amber">Unsaved changes</span>}
        <Button disabled={!dirty} onClick={() => (save(), toast.ok("Saved."))}>
          Save
        </Button>
        {c.draft!.gmailDraftId && (
          <Button icon={<Mail className="size-3.5" />} loading={gmailBusy} onClick={() => void pushToGmail()} disabled={!c.email || !googleClientId(settings)} title="Send your edits to the Gmail draft">
            Update Gmail draft
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Before drafting: people whose template needs a fact we don't have (e.g. their university for the non-target
 * template). Suggestions come from their captured LinkedIn profile / notes; nothing is filled in without the user.
 */
function NeedsModal({
  needs,
  onClose,
  onDone,
}: {
  needs: { c: Contact; t: Template; missing: RequiredFact[] }[] | null;
  onClose: () => void;
  onDone: (skip: Set<string>) => void;
}) {
  return (
    <Modal open={!!needs} onClose={onClose} title="A few details before drafting" wide>
      {needs && <NeedsForm key={needs.map((n) => n.c.id).join()} needs={needs} onDone={onDone} onClose={onClose} />}
    </Modal>
  );
}

function NeedsForm({ needs, onDone, onClose }: { needs: { c: Contact; t: Template; missing: RequiredFact[] }[]; onDone: (skip: Set<string>) => void; onClose: () => void }) {
  const update = useStore((s) => s.updateContact);
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const { c, missing } of needs) for (const k of missing) v[`${c.id}|${k}`] = k === "their_school" ? (guessSchool(c) ?? "") : "";
    return v;
  });
  const filled = (id: string, missing: RequiredFact[]) => missing.every((k) => vals[`${id}|${k}`]?.trim());
  const ready = needs.filter((n) => filled(n.c.id, n.missing)).length;

  const save = () => {
    const skip = new Set<string>();
    for (const { c, missing } of needs) {
      if (!filled(c.id, missing)) {
        skip.add(c.id);
        continue;
      }
      const patch: Partial<Contact> = {};
      for (const k of missing) patch[REQUIRED_FACTS[k].field] = vals[`${c.id}|${k}`].trim();
      update(c.id, patch);
    }
    onDone(skip);
  };

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-ink-2">
        These templates only work with the right facts, so they won&apos;t be guessed. Check their LinkedIn, fill these in, and the drafts are written word
        for word. Anyone left blank is skipped this time.
      </p>
      <ul className="max-h-[55vh] space-y-2 overflow-y-auto">
        {needs.map(({ c, t, missing }) => (
          <li key={c.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="font-medium">{c.name}</span>
              <span className="text-muted">
                {c.bank} · template “{t.name}”
              </span>
              {c.linkedin && (
                <a href={c.linkedin} target="_blank" rel="noreferrer" className="ml-auto text-[12px] text-[#0a66c2] hover:underline">
                  Open LinkedIn ↗
                </a>
              )}
            </div>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
              {missing.map((k) => (
                <Field
                  key={k}
                  label={REQUIRED_FACTS[k].label}
                  hint={k === "their_school" && guessSchool(c) ? "Suggested from their profile/notes. Check it." : undefined}
                >
                  <Input
                    value={vals[`${c.id}|${k}`] ?? ""}
                    placeholder={REQUIRED_FACTS[k].placeholder}
                    onChange={(e) => setVals((v) => ({ ...v, [`${c.id}|${k}`]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
        <span className="mr-auto text-[12px] text-muted">
          {ready}/{needs.length} ready
        </span>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={save}>
          {ready === needs.length ? "Save & write drafts" : `Save & draft (skip ${needs.length - ready})`}
        </Button>
      </div>
    </div>
  );
}
