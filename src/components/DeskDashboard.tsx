"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, LayoutGrid, MailPlus, Search, SlidersHorizontal } from "lucide-react";
import Link from "@/components/Link";
import { bankKey, useStore } from "@/lib/store";
import { deskChoices, deskId, deskLabel, deskSections, focusOn, type Desk, type DeskSectionId, type DeskStats, type DeskTodo } from "@/lib/bankDesks";
import { cn } from "@/lib/util";
import { markHandled } from "./CalendarActions";
import { askSignIn } from "@/lib/session";
import { locationMatches } from "@/lib/desks";
import { nextAction, type NextAction } from "@/lib/followups";
import type { Contact } from "@/lib/types";
import { BatchSchedule } from "./BatchSchedule";
import { BulkAddPeople } from "./BulkAddPeople";
import { openEmailFinder } from "./FindEmail";
import { DeskFocusPicker } from "./DeskFocus";
import { EditContactButton } from "./EditContact";
import { NameWarning } from "./NameWarning";
import { EmailGuessNote } from "@/components/EmailGuessNote";
import { OfficeGmailLink } from "./GmailLabelLinks";
import { ConnectionChip, useConnectionPlans } from "./ConnectionChip";
import { byConnection } from "@/lib/plannedConnection";
import type { BankView } from "./useBankViews";
import { Button, Checkbox, Input, Modal, Select, toast } from "./ui";
import { setFirmTeams, tasteOffices, tasteTeams } from "@/lib/taste";
import { saveTaste, useTaste } from "@/lib/tasteActions";

const OFFICES = ["SF", "LA", "NY", "Texas", "CHI"];
const TEAMS = ["Tech", "Generalist", "Energy", "Healthcare", "Consumer", "Industrials", "FIG", "TMT", "RX", "Sponsors", "Real Estate", "LevFin", "M&A"];

/**
 * A bank's desks as a dashboard (owner, 2026-12-04: "I can't clearly see how many people are outstanding at a bank…
 * it'd be good if I could draft & schedule emails directly on each bank's page"). One column per desk you target:
 * outstanding / cap, live, emailed, then the people to act on, each list with its own button: follow-ups due →
 * drafted in their thread then the schedule picker; drafts → the schedule picker; found people (ticked) → drafted,
 * put in Gmail, then the schedule picker. "Desks" narrows this bank to some offices / teams (`coverage.deskPick`).
 */
export function DeskDashboard({ v }: { v: BankView }) {
  const router = useRouter();
  const focus = useStore((s) => s.coverage.deskFocus);
  const pick = useStore((s) => s.coverage.deskPick?.[v.r.key]);
  const followUpRules = useStore((s) => s.settings.followUp);
  const banks = useStore((s) => s.banks);
  const [editing, setEditing] = useState(false);
  const [batch, setBatch] = useState<Contact[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const t = v.tally;

  const fresh = (ids: string[]) => {
    const set = new Set(ids);
    return useStore.getState().contacts.filter((c) => set.has(c.id));
  };
  const run = async (what: string, fn: () => Promise<void>) => {
    if (askSignIn("draft and schedule emails")) return;
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  /** First emails for the people you ticked: write them, put them in Gmail, then pick the times. */
  const emailNew = (list: Contact[]) =>
    run("new", async () => {
      const { draftFirstEmails, draftNotes, gmailDrafts, gmailNotes } = await import("@/lib/outreachRun");
      const ids = list.map((c) => c.id);
      const d = await draftFirstEmails(ids, { readProfiles: false });
      if (d.needs.length) {
        toast.info("A template needs a fact first (like their school). Opening Drafts to ask.");
        router.push(`/drafts?ids=${ids.join(",")}`);
        return;
      }
      const dn = draftNotes(d);
      dn.err.forEach((m) => toast.err(m));
      dn.info.forEach((m) => toast.info(m));
      const g = await gmailDrafts(ids);
      gmailNotes(g).err.forEach((m) => toast.err(m));
      setSel(new Set());
      setBatch(fresh(ids));
    });
  /** Follow-ups due: each written into its original Gmail thread, then the schedule picker. */
  const followUp = (list: Contact[]) =>
    run("fu", async () => {
      const { draftFollowUp } = await import("@/lib/followUpDraft");
      const { pendingFollowUpDraft } = await import("@/lib/followups");
      const failed: string[] = [];
      for (const c of list) {
        if (pendingFollowUpDraft(c)) continue;
        try {
          await draftFollowUp(c, { mailtoFallback: false });
        } catch (e) {
          failed.push(`${c.name}: ${(e as Error).message}`);
          if (/template|connect gmail|session expired/i.test((e as Error).message)) break;
        }
      }
      if (failed.length) toast.err(`Not drafted: ${failed.slice(0, 3).join("; ")}`);
      setBatch(fresh(list.map((c) => c.id)));
    });
  // The "Find emails" box (components/FindEmail.tsx), pre-filled with this desk's people: see what Apollo / Hunter
  // said for each, use or check an unverified address, refine a line and run it again.
  const findEmails = (list: Contact[]) => openEmailFinder({ ids: list.map((c) => c.id), bank: v.r.name });

  const focused = focusOn(focus);
  const actionOf = useCallback((c: Contact) => nextAction(c, followUpRules, banks[bankKey(c.bank, c.region)]), [followUpRules, banks]);
  const unplaced = t.unplaced.people.length > 0;
  const passed = t.desks.reduce((n, d) => n + d.passedOn.length, 0) + t.unplaced.passedOn.length;
  return (
    <section id="desks" className="scroll-mt-28 rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-2">
        <LayoutGrid className="size-[18px] text-muted" aria-hidden="true" />
        <h2 className="text-[14px] font-semibold text-ink">People by team &amp; office</h2>
        <span className="num text-[12px] text-muted">
          {t.emailed} emailed · <b className="font-semibold text-ink">{t.outstanding} of {t.capacity}</b> waiting
          {t.live > 0 && ` · ${t.live} talking`}
          {t.todo > 0 && <span className="text-red"> · {t.todo} to do</span>}
          {pick?.length ? " · teams & offices set by you" : ""}
        </span>
        <div className="flex-1" />
        <DeskFocusPicker teams={v.deskBase.map((d) => d.team)} />
        <Button size="sm" icon={<SlidersHorizontal className="size-3.5" />} onClick={() => setEditing(true)}>
          Teams &amp; offices here
        </Button>
      </header>
      {t.desks.length || unplaced ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(280px,1fr))]">
          {t.desks.map((d) => (
            <DeskColumn key={deskId(d.desk)} d={d} bank={v.r.name} actionOf={actionOf} busy={busy} sel={sel} setSel={setSel} onNew={emailNew} onFollowUp={followUp} onSchedule={(l) => setBatch(l)} onEmails={findEmails} />
          ))}
          {unplaced && <DeskColumn d={t.unplaced} bank={v.r.name} actionOf={actionOf} busy={busy} sel={sel} setSel={setSel} onNew={emailNew} onFollowUp={followUp} onSchedule={(l) => setBatch(l)} onEmails={findEmails} />}
        </div>
      ) : (
        <p className="border-t border-line px-4 py-3 text-[13px] text-muted">
          {focused ? "No team & office here matches your focus (only " + [focus?.offices?.[0], focus?.teams?.[0]].filter(Boolean).join(" / ") + "). Clear it, or add one with Teams & offices here." : "No teams & offices yet. Add one with Teams & offices here."}
        </p>
      )}
      {passed > 0 && (
        <p className="border-t border-line px-4 py-2 text-[12px] text-muted">
          {passed} {passed === 1 ? "person" : "people"} you passed on (stopped with no reply, bounced, left or said no) {passed === 1 ? "isn't" : "aren't"} shown.{" "}
          <Link href={`/sheet?view=contacts&bank=${encodeURIComponent(v.r.name)}`} className="text-brass-ink hover:underline">
            See everyone
          </Link>
        </p>
      )}
      <BulkAddPeople v={v} />
      <Modal open={editing} onClose={() => setEditing(false)} title={`Teams & offices at ${v.r.name}`}>
        <DeskEditor v={v} onDone={() => setEditing(false)} />
      </Modal>
      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} onScheduled={(ids) => setSel((x) => new Set([...x].filter((id) => !ids.includes(id))))} />}
      </Modal>
    </section>
  );
}

const SECTION_TONE: Partial<Record<DeskSectionId, "red" | "green" | "amber">> = { talking: "green", held: "amber" };
/** Sections that start folded once they're long (people you're not acting on right now). */
const FOLD_AT = 5;

function DeskColumn({
  d,
  bank,
  actionOf,
  busy,
  sel,
  setSel,
  onNew,
  onFollowUp,
  onSchedule,
  onEmails,
}: {
  d: DeskStats;
  bank: string;
  actionOf: (c: Contact) => NextAction;
  busy: string | null;
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  onNew: (l: Contact[]) => void;
  onFollowUp: (l: Contact[]) => void;
  onSchedule: (l: Contact[]) => void;
  onEmails: (l: Contact[]) => void;
}) {
  const [now] = useState(() => Date.now());
  const noDesk = !d.desk.office;
  // The connection each first email will use (lib/plannedConnection.ts); Ready to email goes strongest first.
  const plans = useConnectionPlans(useMemo(() => [...d.ready, ...d.drafted, ...d.noEmail, ...d.held], [d.ready, d.drafted, d.noEmail, d.held]));
  const sections = useMemo(() => {
    const s = deskSections(d, actionOf, now);
    const ready = s.find((x) => x.id === "ready");
    if (ready) ready.people = byConnection(ready.people.map((p) => p.c), (c) => plans.get(c.id)).map((c) => ready.people.find((p) => p.c.id === c.id)!);
    return s;
  }, [d, actionOf, now, plans]);
  const ticked = d.ready.filter((c) => sel.has(c.id));
  const toggle = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const coldDue = d.todo.filter((t) => t.kind === "follow_up").map((t) => t.c);
  const state = d.live.length ? { text: "Talking to someone", dot: "bg-green" } : d.open === 0 ? { text: "Full", dot: "bg-green" } : { text: `Room for ${d.open}`, dot: "bg-amber" };
  return (
    <div className="bg-panel px-5 pt-4 pb-5">
      <div className="flex items-center gap-2">
        <h3 className="text-[15px] font-semibold text-ink">{noDesk ? "No team or office yet" : deskLabel(d.desk)}</h3>
        <span className="num text-[12px] text-muted">{d.people.length}</span>
        {!noDesk && (
          <span className="ml-auto">
            <OfficeGmailLink bank={bank} office={d.desk.office} />
          </span>
        )}
      </div>
      {noDesk ? (
        <p className="mt-1 text-[12.5px] text-muted">No office set, or an office / team you don&apos;t target here. Edit someone (✎) to set their office and they move onto that team &amp; office.</p>
      ) : (
        <div className="num mt-1 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
          <span className={cn("size-1.5 rounded-full", state.dot)} aria-hidden="true" />
          <span className="text-ink-2">{state.text}</span>
          <span aria-hidden="true">·</span>
          <span title="Emailed, no reply yet, not stopped">
            <b className="font-semibold text-ink">{d.outstanding.length} of {d.cap}</b> waiting
          </span>
          <span aria-hidden="true">·</span>
          <span title="Everyone you've emailed here, ever">{d.emailed.length} emailed</span>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {sections.map((s) => (
          <Section
            key={s.id}
            title={s.title}
            count={s.people.length}
            tone={s.id === "todo" ? (s.people.some((p) => !p.todo?.soon) ? "red" : undefined) : SECTION_TONE[s.id]}
            fold={s.id === "replied" || s.id === "other" || s.id === "held" || s.id === "waiting" ? FOLD_AT : undefined}
            action={
              s.id === "scheduled" ? (
                <Link href="/outgoing" className="text-[12px] font-medium text-brass-ink hover:underline">
                  Change times
                </Link>
              ) : s.id === "ready" ? (
                <button type="button" className="text-[12px] font-medium text-brass-ink hover:underline" onClick={() => setSel(ticked.length === d.ready.length ? new Set([...sel].filter((id) => !d.ready.some((c) => c.id === id))) : new Set([...sel, ...d.ready.map((c) => c.id)]))}>
                  {ticked.length === d.ready.length ? "Clear" : "Pick all"}
                </button>
              ) : undefined
            }
            rows={s.people.map((p) => (
              <Row
                key={p.c.id}
                c={p.c}
                sub={<span className={s.id === "todo" ? (p.todo?.soon === "draft" ? "text-muted" : p.todo?.soon === "warn" ? "text-amber" : TODO_TONE[p.todo!.kind]) : undefined}>{noDesk ? [placeOf(p.c), p.note].filter(Boolean).join(" · ") : p.note}</span>}
                pick={s.id === "ready" ? <Checkbox checked={sel.has(p.c.id)} onChange={() => toggle(p.c.id)} label={`Pick ${p.c.name}`} /> : undefined}
                right={s.id === "todo" ? p.todo!.kind !== "follow_up" && <DoneButton c={p.c} kind={p.todo!.kind} /> : s.id === "ready" || s.id === "drafted" || s.id === "held" ? <ConnectionChip plan={plans.get(p.c.id)} className="min-w-0 max-w-full" /> : undefined}
              />
            ))}
          >
            {s.id === "todo" && coldDue.length > 0 && (
              <Button size="sm" variant="primary" className="mt-2" loading={busy === "fu"} disabled={!!busy} icon={<CalendarClock className="size-3.5" />} onClick={() => onFollowUp(coldDue)}>
                Draft &amp; schedule {coldDue.length} follow-up{coldDue.length === 1 ? "" : "s"}
              </Button>
            )}
            {s.id === "drafted" && (
              <Button size="sm" className="mt-2" disabled={!!busy} icon={<CalendarClock className="size-3.5" />} onClick={() => onSchedule(d.drafted)}>
                Schedule {d.drafted.length}
              </Button>
            )}
            {s.id === "ready" && ticked.length > 0 && (
              <Button size="sm" className="mt-2" variant={d.todo.length ? "secondary" : "primary"} loading={busy === "new"} disabled={!!busy} icon={<MailPlus className="size-3.5" />} onClick={() => onNew(ticked)}>
                Draft &amp; schedule {ticked.length}
              </Button>
            )}
            {s.id === "ready" && !noDesk && ticked.length > d.open && !d.live.length && <p className="mt-1.5 text-[12px] text-amber">More than the {d.open} open here (your cap is {d.cap} waiting at once).</p>}
            {s.id === "held" && <p className="mt-1 text-[12px] text-muted">Your rule: no VPs and above without something in common. Open someone to email them anyway.</p>}
            {s.id === "noEmail" && (
              <Button size="sm" className="mt-2" disabled={!!busy} onClick={() => onEmails(d.noEmail)} title="Look them up with Apollo / Hunter and see what each found">
                Find emails…
              </Button>
            )}
          </Section>
        ))}
        {!sections.length && <p className="text-[13px] text-muted">Nobody found here yet.</p>}
        {!noDesk && !d.ready.length && !d.noEmail.length && d.open > 0 && (
          <Link
            href={`/find?banks=${encodeURIComponent(bank)}&desk=${encodeURIComponent(`${d.desk.office}|${d.desk.team}`)}`}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brass-ink hover:underline"
          >
            <Search className="size-3.5" aria-hidden="true" /> Find people for {deskLabel(d.desk)}
          </Link>
        )}
      </div>
    </div>
  );
}

/** "NY", "Menlo Park", "office unknown" (the No desk yet column says where each person is). */
const placeOf = (c: Contact) => (c.region && c.region !== "Other" ? c.region : c.location?.trim() || "office unknown");

/** Already handled outside what Coverage sees (a text, LinkedIn, an email it missed): settles it (`handledAt`). */
function DoneButton({ c, kind }: { c: Contact; kind: DeskTodo["kind"] }) {
  return (
    <button
      type="button"
      className="rounded border border-line-2 px-2 py-0.5 text-[12px] text-ink-2 hover:border-brass-strong hover:text-ink"
      title={`You already ${kind === "check_in" ? "checked in with" : kind === "thank" ? "thanked" : "answered"} ${c.name} (a text, LinkedIn, an email Coverage missed)`}
      onClick={() => {
        markHandled(c.id);
        toast.ok(`${c.name}: marked done.`);
      }}
    >
      Done
    </button>
  );
}

const TODO_TONE: Record<DeskTodo["kind"], string> = { reply: "text-red", thank: "text-red", follow_up: "text-red", check_in: "text-ink-2" };

function Section({ title, count, tone, action, rows, fold, children }: { title: string; count: number; tone?: "red" | "green" | "amber"; action?: React.ReactNode; rows: React.ReactNode[]; fold?: number; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const shown = fold && !open && rows.length > fold + 1 ? rows.slice(0, fold) : rows;
  return (
    <section>
      <div className="flex items-baseline gap-2">
        <h4 className={cn("text-[12px] font-semibold", tone === "red" ? "text-red" : tone === "green" ? "text-green" : tone === "amber" ? "text-amber" : "text-muted")}>{title}</h4>
        <span className="num text-[12px] text-muted">{count}</span>
        {action && <span className="ml-auto">{action}</span>}
      </div>
      <ul className="mt-1">{shown}</ul>
      {shown.length < rows.length && (
        <button type="button" className="mt-0.5 text-[12px] font-medium text-brass-ink hover:underline" onClick={() => setOpen(true)}>
          Show {rows.length - shown.length} more
        </button>
      )}
      {children}
    </section>
  );
}

/** One person: name (their page) + pencil, a second line (title, what to do, when it goes), optional tick / chip. */
function Row({ c, sub, pick, right }: { c: Contact; sub?: React.ReactNode; pick?: React.ReactNode; right?: React.ReactNode | false }) {
  return (
    <li className="flex items-start gap-2 py-1.5">
      {pick && <span className="pt-0.5">{pick}</span>}
      <div className="min-w-0 flex-1">
        <span className="inline-flex max-w-full items-center gap-0.5">
          <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="truncate text-[13px] font-medium text-ink hover:text-brass-ink hover:underline">
            {c.name}
          </Link>
          <EditContactButton id={c.id} name={c.name} />
        </span>
        {sub && <div className="truncate text-[12px] text-muted">{sub}</div>}
        <NameWarning c={c} compact className="block" />
        <EmailGuessNote c={c} compact className="flex" />
      </div>
      {right && <span className="mt-0.5 min-w-0 max-w-[50%] shrink-0">{right}</span>}
    </li>
  );
}

/** A top-10 bank's teams (recruiting taste): its desks are these teams in your offices unless you pick desks below. */
function TasteTeams({ v }: { v: BankView }) {
  const taste = useTaste();
  const teams = tasteTeams(taste, v.r.key);
  const offices = tasteOffices(taste, v.r.key);
  const set = (next: string[]) => {
    if (taste) saveTaste({ ...setFirmTeams(taste, v.r.key, next), confirmedAt: taste.confirmedAt ?? new Date().toISOString(), seeded: false });
  };
  return (
    <div className="rounded-lg border border-line bg-subtle p-3">
      <div className="mb-1.5 text-[12.5px] font-semibold text-ink">Teams you want here (one of your top 10)</div>
      <div className="flex flex-wrap gap-1.5">
        {[...new Set([...TEAMS, ...teams])].map((t) => (
          <label key={t} className="flex items-center gap-1 rounded border border-line bg-panel px-1.5 py-0.5 text-[12.5px] text-ink-2">
            <Checkbox checked={teams.includes(t)} onChange={(on) => set(on ? [...teams, t] : teams.filter((x) => x !== t))} label={t} />
            {t}
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-muted">
        {teams.length ? `Teams: ${teams.join(", ")} in ${offices.length ? offices.join(", ") : "your usual offices"}, unless you pick below.` : "None picked: your usual teams & offices."}
      </p>
    </div>
  );
}

/** Pick which desks count at this bank (saved per bank; "Use my usual desks" clears it). */
function DeskEditor({ v, onDone }: { v: BankView; onDone: () => void }) {
  const setCoverage = useStore((s) => s.setCoverage);
  const pick = useStore((s) => s.coverage.deskPick?.[v.r.key]);
  const choices = useMemo(() => {
    const base = deskChoices(v.deskBase, v.r.allContacts, OFFICES);
    for (const id of pick ?? []) {
      const [office, team] = id.split("|");
      if (!base.some((d) => deskId(d) === id)) base.push({ office, team });
    }
    return base;
  }, [v, pick]);
  const [on, setOn] = useState<Set<string>>(() => new Set(pick?.length ? pick : v.deskBase.map(deskId)));
  const [extra, setExtra] = useState<Desk[]>([]);
  const [office, setOffice] = useState("SF");
  const [team, setTeam] = useState("Tech");
  const all = [...choices, ...extra.filter((e) => !choices.some((c) => deskId(c) === deskId(e)))];
  const save = (ids: string[] | undefined) => {
    setCoverage((c) => {
      const m = { ...(c.deskPick ?? {}) };
      if (ids?.length) m[v.r.key] = ids;
      else delete m[v.r.key];
      return { ...c, deskPick: m };
    });
    onDone();
  };
  const base = new Set(v.deskBase.map(deskId));
  return (
    <div className="space-y-3 text-[13px]">
      {v.starred && <TasteTeams v={v} />}
      <p className="text-muted">Which office / team pairs you&apos;re going for at {v.r.name}. The numbers here and on the Process board count only these.</p>
      <ul className="space-y-1">
        {all.map((d) => {
          const id = deskId(d);
          const people = v.r.allContacts.filter((c) => locationMatches(d.office, c)).length;
          return (
            <li key={id} className="flex items-center gap-2">
              <Checkbox
                checked={on.has(id)}
                onChange={(x) => {
                  const n = new Set(on);
                  if (x) n.add(id);
                  else n.delete(id);
                  setOn(n);
                }}
                label={deskLabel(d)}
              />
              <span className="font-medium">{deskLabel(d)}</span>
              <span className="text-[12px] text-muted">
                {base.has(id) ? "your usual" : "added"}
                {people ? ` · ${people} ${people === 1 ? "person" : "people"} there` : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
        <span className="text-[12px] text-muted">Add a team &amp; office</span>
        <Select className="h-8" value={office} onChange={(e) => setOffice(e.target.value)} aria-label="Office">
          {OFFICES.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
        <Input className="h-8 w-32" list="desk-teams" value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team" />
        <datalist id="desk-teams">
          {TEAMS.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <Button
          size="sm"
          disabled={!team.trim()}
          onClick={() => {
            const d = { office, team: team.trim() };
            setExtra([...extra, d]);
            setOn(new Set([...on, deskId(d)]));
          }}
        >
          Add
        </Button>
      </div>
      <div className="flex items-center gap-2 border-t border-line pt-3">
        <Button variant="ghost" onClick={() => save(undefined)} disabled={!pick?.length}>
          Use my usual teams &amp; offices
        </Button>
        <div className="flex-1" />
        <Button onClick={onDone}>Cancel</Button>
        <Button variant="primary" disabled={!on.size} onClick={() => save(all.map(deskId).filter((id) => on.has(id)))}>
          Save
        </Button>
      </div>
    </div>
  );
}
