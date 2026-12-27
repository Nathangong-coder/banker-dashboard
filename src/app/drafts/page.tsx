"use client";

import { firstEmailTemplates } from "@/lib/replyTemplate";
import { draftFirstEmails, draftNotes, factsOf, gmailDrafts, gmailNotes } from "@/lib/outreachRun";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "@/components/Link";
import { FileText, Mail, Search, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { callApi } from "@/lib/api";
import { ruleAssign } from "@/lib/template";
import { type Contact, type RequiredFact, type Template } from "@/lib/types";
import { chunk, cn } from "@/lib/util";
import { overCapDesks } from "@/lib/desks";
import { emailUsable, emailWarning, leftFirm, rulesOf } from "@/lib/outreach";
import { vpPlusWarning } from "@/lib/seniority";
import { windowLabel, windowOf } from "@/lib/sendWindow";
import { REQUIRED_FACTS, guessSchool } from "@/lib/template";
import { signOffIssues } from "@/lib/emailFormat";
import { Button, Card, Checkbox, Empty, Field, Input, Menu, Modal, Progress, Select, toast } from "@/components/ui";
import { ObjectHeader, Tabs } from "@/components/crm";
import { BatchSchedule } from "@/components/BatchSchedule";
import { DraftsWrite, type WriteMode } from "@/components/DraftsWrite";
import { DraftCheckPane, ReviewTag } from "@/components/DraftCheck";
import { useConnectionPlans } from "@/components/ConnectionChip";
import { pendingSend } from "@/lib/followups";
import { readProfilesFor } from "@/lib/peopleRun";
import { useExtension } from "@/lib/applyBridge";
import { useTaste } from "@/lib/tasteActions";
import { useOutreachBoard } from "@/components/useOutreachBoard";
import { useContactFilter, type Filters } from "@/components/ContactsTable";
import { aiReady, googleClientId } from "@/lib/keys";

export default function DraftsPage() {
  return (
    <Suspense>
      <DraftsInner />
    </Suspense>
  );
}

type DraftTab = "write" | "check" | "schedule";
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
  const initialTemplates = firstEmailTemplates(templates);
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
    const r = await draftFirstEmails(ids, {
      allowSenior,
      skip,
      onReading: (n) => setPhase({ label: `Reading ${n} LinkedIn profile${n > 1 ? "s" : ""}`, done: 0, total: list.length }),
      onProgress: (done, total) => setPhase({ label: "Writing drafts", done, total }),
    });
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
  const vpChosen = tabSel.filter((c) => vpPlusWarning(c, rules)).length;
  const good = tab === "check" ? rows.filter((c) => c.draftReview?.verdict === "ok") : [];
  const marked = tab === "check" ? rows.filter((c) => c.draftReview && c.draftReview.verdict !== "ok") : [];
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
          <DraftsWrite
            rows={rows}
            mode={mode}
            setMode={setMode}
            plans={plans}
            templates={initialTemplates}
            viewOf={viewOf}
            taste={taste}
            seniorBlocked={seniorBlocked}
            phase={phase}
            linkedinOn={linkedinOn}
            onWrite={(ids) => void generate(new Set(), ids, { auto: mode === "auto" })}
            onReadProfiles={(ids) =>
              void readProfilesFor(ids)
                .then((n) => toast.ok(`Reading ${n} LinkedIn profiles in a background tab. Write the drafts once it's done.`))
                .catch((e) => toast.err((e as Error).message))
            }
          />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
            {/* The list */}
            <div className="border-line xl:border-r">
              <div className="sticky top-14 z-10 flex min-h-11 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5 md:top-[92px]">
                {tab === "schedule" && <Checkbox label="Select all" checked={allSel} onChange={(v) => setSel((x) => { const n = new Set(x); rows.forEach((r) => (v ? n.add(r.id) : n.delete(r.id))); return n; })} />}
                <span className="text-[12.5px] text-ink-2">
                  {tab === "check"
                    ? `${rows.length} ${rows.length === 1 ? "draft" : "drafts"}${good.length ? ` · ${good.length} look good` : ""}${marked.length ? ` · ${marked.length} to write again` : ""}`
                    : tabSel.length
                      ? `${tabSel.length} ticked`
                      : `${rows.length} ${rows.length === 1 ? "draft" : "drafts"}`}
                </span>
                <div className="flex-1" />
                {tab === "check" && !progress && rows.length > 0 && (
                  <>
                    <Button size="sm" variant="primary" icon={<Mail className="size-3.5" />} onClick={() => void toGmail((good.length ? good : rows.filter((c) => !c.draftReview)).map((c) => c.id))}>
                      {good.length ? `Put ${good.length} in Gmail` : `Put all ${rows.filter((c) => !c.draftReview).length} in Gmail`}
                    </Button>
                    <Menu
                      items={[
                        good.length > 0 && { label: `Put all ${rows.filter((c) => c.draftReview?.verdict !== "wrong_hook" && c.draftReview?.verdict !== "incorrect").length} in Gmail`, hint: "Checked or not, leaving out the ones you marked wrong", onClick: () => void toGmail(rows.filter((c) => c.draftReview?.verdict !== "wrong_hook" && c.draftReview?.verdict !== "incorrect").map((c) => c.id)) },
                        marked.length > 0 && { label: `Write ${marked.length} marked again`, hint: "The drafts you marked Wrong hook or Something's wrong", onClick: () => void generate(new Set(), marked.map((c) => c.id)) },
                        ...(vpHere ? [{ label: allowSenior ? "Skip VP+ again" : `Include ${vpHere} VP+`, hint: "Your rule: don't email VP and above", onClick: () => setAllowSenior((v) => !v) }] : []),
                      ]}
                    />
                  </>
                )}
                {progress ||
                  (tab === "schedule" && tabSel.length > 0 && (
                    <>
                        <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} onClick={() => setBatch(tabSel)}>
                          Schedule {tabSel.length}
                        </Button>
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
                        {tab === "schedule" && (
                          <span className="pt-0.5">
                            <Checkbox label={`Select ${c.name}`} checked={sel.has(c.id)} onChange={(v) => flip(c.id, v)} />
                          </span>
                        )}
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
                        {tab === "check" && (
                          <span className="shrink-0 pt-0.5">
                            <ReviewTag c={c} />
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* The picked person's email */}
            <div className="min-w-0 border-t border-line xl:border-t-0">
              {current ? (
                <DraftCheckPane
                  key={current.id}
                  c={current}
                  flags={flagsOf(current)}
                  templates={initialTemplates}
                  plan={plans.get(current.id)}
                  busy={!!phase}
                  onWrite={() => void generate(new Set(), [current.id])}
                  onGmail={() => void toGmail([current.id])}
                  onSchedule={() => setBatch([current])}
                  onNext={() => {
                    const i = rows.findIndex((r) => r.id === current.id);
                    const next = [...rows.slice(i + 1), ...rows.slice(0, i)].find((r) => !r.draftReview && r.id !== current.id);
                    if (next) setFocus(next.id);
                  }}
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
