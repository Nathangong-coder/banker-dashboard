"use client";

import { NameWarning } from "@/components/NameWarning";
import { draftFirstEmails, draftNotes, factsOf, gmailDrafts, gmailNotes } from "@/lib/outreachRun";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "@/components/Link";
import { FileText, Mail, Search, Send, Sparkles, UserSearch } from "lucide-react";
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
import { emailUsable, emailVerified, emailWarning, leftFirm, rulesOf } from "@/lib/outreach";
import { vpPlusWarning } from "@/lib/seniority";
import { windowLabel, windowOf } from "@/lib/sendWindow";
import { autoHook, hookFor, hooksOf } from "@/lib/hooks";
import { REQUIRED_FACTS, guessSchool } from "@/lib/template";
import { bodyToPlain, normalizeBody, signOffIssues, withSignature } from "@/lib/emailFormat";
import { Button, Card, Checkbox, Empty, Field, Input, Menu, Modal, Progress, Select, Textarea, toast } from "@/components/ui";
import { ObjectHeader, Tabs } from "@/components/crm";
import { BatchSchedule } from "@/components/BatchSchedule";
import { ConnectionChip, useConnectionPlans } from "@/components/ConnectionChip";
import { byConnection, type PlannedConnection } from "@/lib/plannedConnection";
import { pendingSend } from "@/lib/followups";
import { locationMatches } from "@/lib/desks";
import { readProfilesFor } from "@/lib/peopleRun";
import { useExtension } from "@/lib/applyBridge";
import { useTaste } from "@/lib/tasteActions";
import { tasteRank } from "@/lib/taste";
import { useOutreachBoard } from "@/components/useOutreachBoard";
import { desksText } from "@/components/BankDeskPicker";
import type { BankView } from "@/components/useBankViews";
import { EditContactButton } from "@/components/EditContact";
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

type DraftTab = "write" | "check" | "schedule";
type WriteMode = "auto" | "choose";
const notSent = (c: Contact) => !c.sentAt && (c.status === "new" || c.status === "drafted");
/**
 * The three steps of a first email here (owner, 2026-12-16: "better suited to directly drafting and sending out
 * emails in bulk… the purpose is unclear"): write the drafts → check them and put them in Gmail → schedule them.
 * A draft you deleted in Gmail stays out until you bring it back (lib/deletedDraft.ts).
 */
const TAB_OF: Record<DraftTab, (c: Contact) => boolean> = {
  write: (c) => notSent(c) && !c.draft && !c.deletedDraft,
  check: (c) => notSent(c) && !!c.draft && !c.draft.gmailDraftId,
  schedule: (c) => notSent(c) && !!c.draft?.gmailDraftId && !pendingSend(c),
};
const TAB_LABEL: Record<DraftTab, string> = { write: "1. Write", check: "2. Check & put in Gmail", schedule: "3. Schedule" };
const MODE_KEY = "coverage:drafts:mode";
type Flag = { text: string; tone: "red" | "amber" };

function DraftsInner() {
  const params = useSearchParams();
  const s = useStore();
  const { settings, templates, contacts } = s;
  // From the Outreach home / Find people: `?ids=a,b,c` = the people it just found / drafted, already ticked.
  const [picked] = useState(() => (params.get("ids") ?? "").split(",").filter(Boolean));
  const [tab, setTab] = useState<DraftTab>(() => {
    const first = contacts.find((c) => c.id === picked[0]);
    if (first) return (["write", "check", "schedule"] as DraftTab[]).find((t) => TAB_OF[t](first)) ?? "write";
    return params.get("status") === "drafted" ? "check" : "write";
  });
  const [mode, setModeState] = useState<WriteMode>(() => (typeof window !== "undefined" && localStorage.getItem(MODE_KEY) === "choose" ? "choose" : "auto"));
  const setMode = (m: WriteMode) => {
    setModeState(m);
    localStorage.setItem(MODE_KEY, m);
  };
  const [f, setF] = useState<Filters>(() => ({ q: "", bank: params.get("bank") ?? "", region: "", status: "", email: "" }));
  const [sel, setSel] = useState<Set<string>>(() => new Set(picked));
  const [focus, setFocus] = useState<string | null>(picked[0] ?? null);
  const [phase, setPhase] = useState<null | { label: string; done: number; total: number }>(null);
  const [batch, setBatch] = useState<Contact[] | null>(null);
  // VP and above are skipped unless this is ticked (your rule: don't email VP+; exception ties only soften the warning).
  const [allowSenior, setAllowSenior] = useState(false);
  const linkedinOn = useExtension((x) => !!x.features.linkedinPeople);
  const rules = rulesOf(settings);
  const taste = useTaste();
  const { viewOf } = useOutreachBoard();

  const filtered = useContactFilter(contacts, f);
  // People sent here (`?ids=`) come first.
  const rows = useMemo(() => {
    const list = filtered.filter(TAB_OF[tab]);
    return picked.length ? [...list.filter((c) => picked.includes(c.id)), ...list.filter((c) => !picked.includes(c.id))] : list;
  }, [filtered, tab, picked]);
  const counts = useMemo(() => ({ write: filtered.filter(TAB_OF.write).length, check: filtered.filter(TAB_OF.check).length, schedule: filtered.filter(TAB_OF.schedule).length }), [filtered]);
  const initialTemplates = templates.filter((t) => t.kind === "initial");
  // Firms where someone referred you (canonBank): every new email there needs care (owner, 2026-10-27).
  const referrersByBank = useMemo(() => {
    const m = new Map<string, Contact[]>();
    for (const c of contacts) if (c.referral) m.set(canonBank(c.bank), [...(m.get(canonBank(c.bank)) ?? []), c]);
    return m;
  }, [contacts]);
  const profileMissing = !settings.profile.name || !settings.profile.school;
  const current = tab === "write" ? undefined : contacts.find((c) => c.id === (focus && rows.some((r) => r.id === focus) ? focus : rows[0]?.id));
  const plans = useConnectionPlans(rows);
  const banksHere = useMemo(() => [...new Set(contacts.map((c) => c.bank))].sort(), [contacts]);
  const seniorBlocked = (c: Contact) => {
    const w = vpPlusWarning(c, rules);
    return !!w && !w.tie && !allowSenior;
  };

  /** The few things worth knowing before drafting / sending, worst first. The email line is the same everywhere. */
  const flagsOf = (c: Contact): Flag[] => {
    const out: Flag[] = [];
    const senior = vpPlusWarning(c, rules);
    if (senior) out.push({ text: senior.tie ? "VP+ (you share a tie)" : "VP+: your rule says skip", tone: senior.tie ? "amber" : "red" });
    if (!c.email) out.push({ text: "No email yet", tone: "red" });
    else if (emailWarning(c)) out.push(emailUsable(c) ? { text: "Guessed email, not verified", tone: "amber" } : { text: "Email looks bad", tone: "red" });
    if (leftFirm(c)) out.push({ text: `May have left ${c.bank}`, tone: "red" });
    if ((referrersByBank.get(canonBank(c.bank)) ?? []).some((o) => o.id !== c.id)) out.push({ text: "Someone here referred you", tone: "amber" });
    if (c.draft && signOffIssues(c.draft.body, settings.profile).length) out.push({ text: "Sign-off needs a fix", tone: "amber" });
    return out;
  };

  /** The AI picks each person's first-email template (only matters with several: the outreach template covers everyone). */
  const assign = async (list: Contact[]) => {
    if (!list.length || initialTemplates.length < 2) return;
    if (!aiReady(settings)) {
      s.updateContacts(list.map((c) => ({ id: c.id, patch: { templateId: ruleAssign(c, templates)?.id } })));
      return;
    }
    setPhase({ label: "Picking templates", done: 0, total: list.length });
    let done = 0;
    for (const b of chunk(list, 20)) {
      try {
        const { assignments } = await callApi<{ assignments: { contactId: string; templateId: string }[] }>(
          "/api/draft",
          { mode: "assign", templates: initialTemplates.map(({ id, name, whenToUse }) => ({ id, name, whenToUse })), contacts: b.map(factsOf) },
          settings,
        );
        const valid = new Set(initialTemplates.map((t) => t.id));
        s.updateContacts(assignments.filter((a) => valid.has(a.templateId)).map((a) => ({ id: a.contactId, patch: { templateId: a.templateId } })));
      } catch (e) {
        toast.err((e as Error).message);
        break;
      }
      done += b.length;
      setPhase({ label: "Picking templates", done, total: list.length });
    }
    setPhase(null);
  };

  const [needs, setNeeds] = useState<{ c: Contact; t: Template; missing: RequiredFact[] }[] | null>(null);
  const [lastIds, setLastIds] = useState<string[]>([]);

  const generate = async (skip: Set<string>, ids: string[], opts: { auto?: boolean } = {}) => {
    const list = contacts.filter((c) => ids.includes(c.id));
    if (!list.length) return toast.err("Tick the people to write first.");
    setLastIds(ids);
    // Coverage picks: the AI chooses a template for anyone you didn't pick one for (when you have several).
    if (opts.auto) await assign(list.filter((c) => !c.templateId && !skip.has(c.id)));
    // The cap is per desk (bank + office + team): SF Tech and NY Generalist at the same bank don't crowd each other.
    const over = overCapDesks(contacts, list.filter((c) => emailUsable(c) && !skip.has(c.id)), settings.followUp.livePerBank);
    if (over.length) toast.info(`Heads up: this puts ${over.map((d) => `${d.bank} ${d.label} at ${d.live}`).join(", ")} live contacts (your cap is ${settings.followUp.livePerBank} per team).`);
    if (profileMissing) toast.info("Tip: fill in your name and school in Settings so {{my_*}} placeholders work.");
    const guessed = list.filter((c) => !skip.has(c.id) && emailUsable(c) && emailWarning(c));
    if (guessed.length) toast.info(`${guessed.length === 1 ? `${guessed[0].name}'s address is` : `${guessed.length} addresses are`} a guess, not verified (${guessed.slice(0, 3).map((c) => c.email).join(", ")}${guessed.length > 3 ? "…" : ""}). A bounce means it was wrong.`);
    const senior = list.filter((c) => emailUsable(c) && !seniorBlocked(c) && vpPlusWarning(c, rules));
    if (senior.length) toast.info(`Heads up: ${senior.map((c) => `${c.name} (${c.position})`).join(", ")} ${senior.length > 1 ? "are" : "is"} VP or above. Double-check before sending.`);
    setPhase({ label: "Writing drafts", done: 0, total: list.length });
    // lib/outreachRun.ts: the same steps as Outreach home's "Draft", the bank page and the person page.
    const r = await draftFirstEmails(ids, { allowSenior, skip, onProgress: (done, total) => setPhase({ label: "Writing drafts", done, total }) });
    setPhase(null);
    if (r.needs.length) return setNeeds(r.needs);
    const notes = draftNotes(r);
    notes.err.forEach((m) => toast.err(m));
    notes.info.forEach((m) => toast.info(m));
    if (notes.ok) {
      toast.ok(`${notes.ok} Check them in step 2.`, [{ label: "Check them", onClick: () => (setTab("check"), setFocus(r.drafted[0]?.id ?? null)) }]);
      setSel(new Set(r.drafted.map((c) => c.id)));
    } else if (!notes.err.length && !notes.info.length) toast.err(skip.size ? "Nothing left to draft." : "Tick the people to write first.");
  };

  const toGmail = async (ids: string[]) => {
    setPhase({ label: "Creating Gmail drafts", done: 0, total: ids.length });
    try {
      const r = await gmailDrafts(ids, { allowSenior, onProgress: (done, total) => setPhase({ label: "Creating Gmail drafts", done, total }) });
      const notes = gmailNotes(r);
      notes.err.forEach((m) => toast.err(m));
      if (notes.ok) toast.ok(notes.ok, [{ label: "Schedule them", onClick: () => setTab("schedule") }]);
      else if (!notes.err.length) toast.err("None of the ticked people have both a draft and an email address.");
    } catch (e) {
      toast.err((e as Error).message);
    }
    setPhase(null);
  };

  const flip = (id: string, on: boolean) => setSel((x) => { const n = new Set(x); if (on) n.add(id); else n.delete(id); return n; });
  const tabSel = rows.filter((c) => sel.has(c.id));
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const writable = (c: Contact) => emailUsable(c) && !seniorBlocked(c);
  const ready = rows.filter(writable);
  const toWrite = tabSel.filter(writable);
  const noProfile = toWrite.filter((c) => !c.profile?.text && c.linkedin);
  const vpChosen = tabSel.filter((c) => vpPlusWarning(c, rules)).length;
  const vpHere = rows.filter((c) => emailUsable(c) && vpPlusWarning(c, rules) && !vpPlusWarning(c, rules)?.tie).length;
  const progress = phase && (
    <div className="w-44">
      <div className="mb-0.5 text-[11.5px] text-ink-2">{phase.label}…</div>
      <Progress value={phase.done} max={phase.total} />
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader
        icon={<Mail className="size-[18px]" />}
        title="First-email drafts"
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
        <div className="px-4 pt-3 text-[12.5px] text-muted">Your first emails in bulk: write them from your templates, check them, put them in Gmail, then schedule. Nothing is sent until you schedule it.</div>
        <div className="flex flex-wrap items-end gap-x-4 border-b border-line px-3">
          <Tabs className="border-b-0" value={tab} onChange={(t) => (setTab(t), setFocus(null))} tabs={(["write", "check", "schedule"] as DraftTab[]).map((id) => ({ id, label: TAB_LABEL[id], count: counts[id] }))} />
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

        {tab === "write" ? (
          <>
            <ModePicker mode={mode} setMode={setMode} templates={initialTemplates.length} />
            <div className="sticky top-14 z-10 flex min-h-11 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5 md:top-[92px]">
              <Checkbox
                label="Select everyone ready"
                checked={ready.length > 0 && ready.every((r) => sel.has(r.id))}
                onChange={(v) => setSel((x) => { const n = new Set(x); ready.forEach((r) => (v ? n.add(r.id) : n.delete(r.id))); return n; })}
              />
              <span className="text-[12.5px] text-ink-2">{tabSel.length ? `${tabSel.length} ticked` : `${ready.length} ready to write`}</span>
              <div className="flex-1" />
              {progress || (
                <>
                  {vpHere > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => setAllowSenior((v) => !v)} title="Your rule: don't email VP and above">
                      {allowSenior ? "Skip VP+ again" : `Include ${vpHere} VP+`}
                    </Button>
                  )}
                  {mode === "auto" && linkedinOn && noProfile.length > 0 && (
                    <Button
                      size="sm"
                      icon={<UserSearch className="size-3.5" />}
                      title="So the AI can write their 'your path from X to Y' line"
                      onClick={() =>
                        void readProfilesFor(noProfile.map((c) => c.id))
                          .then((n) => toast.ok(`Reading ${n} LinkedIn profiles in a background tab. Write the drafts once it's done.`))
                          .catch((e) => toast.err((e as Error).message))
                      }
                    >
                      Read {noProfile.length} LinkedIn first
                    </Button>
                  )}
                  <Button size="sm" variant="primary" icon={<Sparkles className="size-3.5" />} disabled={!toWrite.length} onClick={() => void generate(new Set(), toWrite.map((c) => c.id), { auto: mode === "auto" })}>
                    Write {toWrite.length || ""} draft{toWrite.length === 1 ? "" : "s"}
                  </Button>
                </>
              )}
            </div>
            <WriteList rows={rows} sel={sel} flip={flip} mode={mode} plans={plans} flagsOf={flagsOf} writable={writable} templates={initialTemplates} viewOf={viewOf} taste={taste} />
          </>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
            {/* The list */}
            <div className="border-line xl:border-r">
              <div className="sticky top-14 z-10 flex min-h-11 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5 md:top-[92px]">
                <Checkbox label="Select all" checked={allSel} onChange={(v) => setSel((x) => { const n = new Set(x); rows.forEach((r) => (v ? n.add(r.id) : n.delete(r.id))); return n; })} />
                <span className="text-[12.5px] text-ink-2">{tabSel.length ? `${tabSel.length} ticked` : `${rows.length} ${rows.length === 1 ? "draft" : "drafts"}`}</span>
                <div className="flex-1" />
                {progress ||
                  (tabSel.length > 0 && (
                    <>
                      {tab === "check" ? (
                        <Button size="sm" variant="primary" icon={<Mail className="size-3.5" />} onClick={() => void toGmail(tabSel.map((c) => c.id))}>
                          Put {tabSel.length} in Gmail
                        </Button>
                      ) : (
                        <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} onClick={() => setBatch(tabSel)}>
                          Schedule {tabSel.length}
                        </Button>
                      )}
                      <Menu
                        items={[
                          { label: `Rewrite ${tabSel.length}`, hint: "Write the ticked drafts again from their template", onClick: () => void generate(new Set(), tabSel.map((c) => c.id)) },
                          ...(vpChosen ? [{ label: allowSenior ? `Skip the ${vpChosen} VP+ again` : `Include ${vpChosen} VP+`, hint: "Your rule: don't email VP and above", onClick: () => setAllowSenior((v) => !v) }] : []),
                          { label: "Clear selection", onClick: () => setSel(new Set()) },
                        ]}
                      />
                    </>
                  ))}
              </div>
              {rows.length === 0 ? (
                <Empty icon={<Mail className="size-6" />} title={tab === "check" ? "No drafts to check" : "Nothing to schedule"}>
                  {tab === "check" ? "Write drafts in step 1." : "Put drafts in Gmail in step 2."}
                </Empty>
              ) : (
                <ul className="divide-y divide-line xl:max-h-[calc(100vh-260px)] xl:overflow-y-auto">
                  {rows.map((c) => {
                    const flags = flagsOf(c);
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
                          <span className="block truncate text-[12px] text-muted">{c.draft?.subject || "No subject"}</span>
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
                <Empty icon={<Mail className="size-6" />} title="Pick a draft">
                  The email, their connection and what to check show here.
                </Empty>
              )}
            </div>
          </div>
        )}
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

/** How step 1 writes: Coverage picks everything (default), or you pick the template and hook per person. */
function ModePicker({ mode, setMode, templates }: { mode: WriteMode; setMode: (m: WriteMode) => void; templates: number }) {
  const opt = (m: WriteMode, title: string, body: string) => (
    <button type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn("flex-1 rounded-lg border px-3 py-2.5 text-left", mode === m ? "border-brass-strong bg-brass-soft" : "border-line hover:bg-subtle")}>
      <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span className={cn("grid size-4 place-items-center rounded-full border", mode === m ? "border-brass-strong" : "border-line-2")} aria-hidden="true">
          {mode === m && <span className="size-2 rounded-full bg-brass-strong" />}
        </span>
        {title}
      </span>
      <span className="mt-0.5 block text-[12.5px] text-ink-2">{body}</span>
    </button>
  );
  return (
    <div role="radiogroup" aria-label="How to write the drafts" className="flex flex-col gap-2 border-b border-line px-4 py-3 md:flex-row">
      {opt(
        "auto",
        "Coverage picks for each person",
        `Subject, hook and connection come from your outreach rules and what Coverage knows about them (their school, your notes, their LinkedIn).${templates > 1 ? " The AI picks which first-email template fits." : ""} With their LinkedIn read, the AI also writes the "your path from X to Y" line.`,
      )}
      {opt("choose", "I pick the template and hook", "Choose each person's template and hook in the list below. The rest of the email is filled in the same way.")}
    </div>
  );
}

/** Step 1's list: everyone without a draft, by bank, then office and team, strongest connection first. */
function WriteList(p: {
  rows: Contact[];
  sel: Set<string>;
  flip: (id: string, on: boolean) => void;
  mode: WriteMode;
  plans: Map<string, PlannedConnection>;
  flagsOf: (c: Contact) => Flag[];
  writable: (c: Contact) => boolean;
  templates: Template[];
  viewOf: Map<string, BankView>;
  taste: ReturnType<typeof useTaste>;
}) {
  const { rows, sel, flip, plans, writable, viewOf, taste } = p;
  const [blockedOpen, setBlockedOpen] = useState(false);
  const ready = useMemo(() => rows.filter(writable), [rows, writable]);
  const blocked = rows.filter((c) => !writable(c));
  const groups = useMemo(() => {
    const by = new Map<string, Contact[]>();
    for (const c of ready) by.set(canonBank(c.bank), [...(by.get(canonBank(c.bank)) ?? []), c]);
    return [...by].sort((a, b) => tasteRank(taste, a[0]) - tasteRank(taste, b[0]) || a[1][0].bank.localeCompare(b[1][0].bank));
  }, [ready, taste]);
  if (!rows.length)
    return (
      <Empty icon={<Mail className="size-6" />} title="Nobody waiting for a draft">
        Find more people on{" "}
        <Link href="/outreach" className="text-brass-ink hover:underline">
          Outreach
        </Link>
        .
      </Empty>
    );
  return (
    <div>
      {groups.map(([key, people]) => {
        const desks = viewOf.get(key)?.desks ?? [];
        const sub = new Map<string, Contact[]>();
        for (const c of byConnection(people, (x) => plans.get(x.id))) {
          const label = [c.region !== "Other" ? c.region : "", teamOf(c)].filter(Boolean).join(" ") || "Office and team unknown";
          sub.set(label, [...(sub.get(label) ?? []), c]);
        }
        return (
          <section key={key} className="border-b border-line">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-subtle px-3 py-1.5">
              <Checkbox label={`Select everyone at ${people[0].bank}`} checked={people.every((c) => sel.has(c.id))} onChange={(on) => people.forEach((c) => flip(c.id, on))} />
              <Link href={`/bank?key=${encodeURIComponent(key)}`} className="text-[13px] font-semibold text-ink hover:underline">
                {people[0].bank}
              </Link>
              <span className="text-[12px] text-muted">
                {people.length} ready{desks.length ? ` · going for ${desksText(desks)}` : ""}
              </span>
            </div>
            {[...sub].map(([label, list]) => {
              const outside = desks.length > 0 && !desks.some((d) => locationMatches(d.office, list[0]));
              return (
                <div key={label}>
                  <div className={cn("px-3 pt-1.5 pb-0.5 pl-9 text-[12px]", outside ? "text-amber" : "text-muted")}>
                    {label}
                    {outside ? ` · not an office you're going for at ${list[0].bank}` : ""}
                  </div>
                  <ul>
                    {list.map((c) => (
                      <WriteRow key={c.id} c={c} on={sel.has(c.id)} flip={flip} mode={p.mode} plan={plans.get(c.id)} flags={p.flagsOf(c)} templates={p.templates} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
      {blocked.length > 0 && (
        <div className="px-3 py-2.5 text-[12.5px] text-muted">
          <button type="button" className="font-medium text-brass-ink hover:underline" onClick={() => setBlockedOpen((v) => !v)}>
            {blockedOpen ? "Hide" : "Show"} {blocked.length} who can&apos;t be written yet
          </button>{" "}
          (no email address yet, or VP+ under your rule).{" "}
          <Link href="/outreach" className="text-brass-ink hover:underline">
            Find their emails on Outreach
          </Link>
          {blockedOpen && (
            <ul className="mt-1.5">
              {blocked.map((c) => (
                <li key={c.id} className="py-0.5">
                  <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="text-ink-2 hover:underline">
                    {c.name}
                  </Link>{" "}
                  · {c.bank} · {p.flagsOf(c)[0]?.text ?? "not ready"}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function WriteRow({ c, on, flip, mode, plan, flags, templates }: { c: Contact; on: boolean; flip: (id: string, on: boolean) => void; mode: WriteMode; plan?: PlannedConnection; flags: Flag[]; templates: Template[] }) {
  const s = useStore();
  const settings = s.settings;
  return (
    <li className={cn("grid grid-cols-[1rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 py-1.5 md:grid-cols-[1rem_minmax(0,15rem)_minmax(0,1fr)_auto]", on ? "bg-brass-soft" : "hover:bg-subtle")}>
      <Checkbox label={`Select ${c.name}`} checked={on} onChange={(v) => flip(c.id, v)} />
      <span className="min-w-0">
        <span className="flex items-center gap-1">
          <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="truncate text-[13px] font-semibold text-ink hover:underline">
            {c.name}
          </Link>
          <EditContactButton id={c.id} name={c.name} />
        </span>
        <span className="block truncate text-[12px] text-muted">{c.position || "Title unknown"}</span>
      </span>
      <span className="col-start-2 min-w-0 md:col-start-auto">
        <ConnectionChip plan={plan} className="max-w-full" />
        {flags[0] && <span className={cn("block truncate text-[12px]", flags[0].tone === "red" ? "text-red" : "text-amber")}>{flags[0].text}</span>}
      </span>
      {mode === "choose" ? (
        <span className="col-start-2 flex flex-wrap gap-1.5 md:col-start-auto">
          <Select className="h-8 w-44" value={c.templateId ?? ""} onChange={(e) => s.updateContact(c.id, { templateId: e.target.value || undefined })} aria-label={`Template for ${c.name}`}>
            <option value="">Template: automatic</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select className="h-8 w-44" value={c.hookId ?? ""} onChange={(e) => s.updateContact(c.id, { hookId: e.target.value || undefined })} aria-label={`Hook for ${c.name}`}>
            <option value="">Hook: {autoHook(teamOf(c), settings).name}</option>
            {hooksOf(settings).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
                {!h.text.trim() && !h.fallback ? " (empty)" : ""}
              </option>
            ))}
          </Select>
        </span>
      ) : (
        <span className="hidden truncate text-[12px] text-muted md:block">{plan?.subject ?? ""}</span>
      )}
    </li>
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
      {c.email && !verified && <div className={emailUsable(c) ? "text-amber" : "text-red"}>{emailWarning(c)}</div>}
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
