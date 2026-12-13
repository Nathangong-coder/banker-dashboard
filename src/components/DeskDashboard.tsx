"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, LayoutGrid, MailPlus, Search, SlidersHorizontal } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { deskChoices, deskId, deskLabel, focusOn, type Desk, type DeskStats } from "@/lib/bankDesks";
import { askSignIn } from "@/lib/session";
import { locationMatches } from "@/lib/desks";
import { pendingSend, sendLabel } from "@/lib/followups";
import type { Contact } from "@/lib/types";
import { BatchSchedule } from "./BatchSchedule";
import { BulkAddPeople } from "./BulkAddPeople";
import { openEmailFinder } from "./FindEmail";
import { DeskFocusPicker } from "./DeskFocus";
import { EditContactButton } from "./EditContact";
import { OfficeGmailLink } from "./GmailLabelLinks";
import { ConnectionChip, useConnectionPlans } from "./ConnectionChip";
import { byConnection, type PlannedConnection } from "@/lib/plannedConnection";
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
      const d = await draftFirstEmails(ids);
      if (d.needs.length) {
        toast.info("A template needs a fact first (like their school). Opening Email drafts to ask.");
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
  return (
    <section id="desks" className="scroll-mt-28 rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-2">
        <LayoutGrid className="size-[18px] text-muted" aria-hidden="true" />
        <h2 className="text-[14px] font-semibold text-ink">Desks</h2>
        <span className="num text-[12px] text-muted">
          {t.emailed} emailed · <b className="font-semibold text-ink">{t.outstanding}/{t.capacity}</b> outstanding · {t.live} live
          {t.due > 0 && <span className="text-red"> · {t.due} follow-up{t.due === 1 ? "" : "s"} due</span>}
          {pick?.length ? " · desks set by you" : ""}
        </span>
        <div className="flex-1" />
        <DeskFocusPicker teams={v.deskBase.map((d) => d.team)} />
        <Button size="sm" icon={<SlidersHorizontal className="size-3.5" />} onClick={() => setEditing(true)}>
          Desks here
        </Button>
      </header>
      {t.desks.length ? (
        <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
          {t.desks.map((d) => (
            <DeskColumn key={deskId(d.desk)} d={d} bank={v.r.name} busy={busy} sel={sel} setSel={setSel} onNew={emailNew} onFollowUp={followUp} onSchedule={(l) => setBatch(l)} onEmails={findEmails} />
          ))}
        </div>
      ) : (
        <p className="border-t border-line px-4 py-3 text-[13px] text-muted">
          {focused ? "No desk here matches your focus (only " + [focus?.offices?.[0], focus?.teams?.[0]].filter(Boolean).join(" / ") + "). Clear it, or add a desk with Desks here." : "No desks yet. Add one with Desks here."}
        </p>
      )}
      <BulkAddPeople v={v} />
      <Modal open={editing} onClose={() => setEditing(false)} title={`Desks at ${v.r.name}`}>
        <DeskEditor v={v} onDone={() => setEditing(false)} />
      </Modal>
      <Modal open={!!batch} onClose={() => setBatch(null)} title={`Schedule ${batch?.length ?? 0} email${batch?.length === 1 ? "" : "s"}`} wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} />}
      </Modal>
    </section>
  );
}

function DeskColumn({
  d,
  bank,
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
  busy: string | null;
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  onNew: (l: Contact[]) => void;
  onFollowUp: (l: Contact[]) => void;
  onSchedule: (l: Contact[]) => void;
  onEmails: (l: Contact[]) => void;
}) {
  // The connection each first email will use (lib/plannedConnection.ts); Ready to email goes strongest first.
  const plans = useConnectionPlans(useMemo(() => [...d.ready, ...d.drafted, ...d.noEmail], [d.ready, d.drafted, d.noEmail]));
  const ready = useMemo(() => byConnection(d.ready, (c) => plans.get(c.id)), [d.ready, plans]);
  const ticked = d.ready.filter((c) => sel.has(c.id));
  const toggle = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const full = d.open === 0;
  return (
    <div className="bg-panel px-4 py-3">
      <div className="flex items-baseline gap-2">
        <h3 className="text-[13.5px] font-semibold text-ink">{deskLabel(d.desk)}</h3>
        <span className={full ? "text-[12px] text-green" : "text-[12px] text-amber"}>{d.live.length ? "talking to someone" : full ? "full" : `room for ${d.open}`}</span>
        <span className="ml-auto">
          <OfficeGmailLink bank={bank} office={d.desk.office} />
        </span>
      </div>
      <dl className="num mt-1.5 grid grid-cols-3 gap-2 text-center">
        <Stat label="outstanding" value={`${d.outstanding.length}/${d.cap}`} title="Emailed, no reply yet, not moved on" />
        <Stat label="live" value={d.live.length} title="Talking: a chat booked or had, a reply this week, a referral" />
        <Stat label="emailed" value={d.emailed.length} title="Everyone you've emailed here, ever" />
      </dl>

      <Group title="Follow-ups due" list={d.due} tone="red">
        <Button size="sm" variant="primary" loading={busy === "fu"} disabled={!!busy} icon={<CalendarClock className="size-3.5" />} onClick={() => onFollowUp(d.due)}>
          Draft &amp; schedule {d.due.length}
        </Button>
      </Group>
      <Group title="Drafted, not scheduled" list={d.drafted} plans={plans}>
        <Button size="sm" disabled={!!busy} icon={<CalendarClock className="size-3.5" />} onClick={() => onSchedule(d.drafted)}>
          Schedule {d.drafted.length}
        </Button>
      </Group>
      <ScheduledGroup list={d.scheduled} />
      {d.ready.length > 0 && (
        <div className="mt-3">
          <div className="text-[12px] font-medium text-ink-2">Ready to email · {d.ready.length}</div>
          <ul className="mt-1 space-y-0.5">
            {ready.map((c) => (
              <li key={c.id} className="flex items-center gap-1.5 text-[12.5px]">
                <Checkbox checked={sel.has(c.id)} onChange={() => toggle(c.id)} label={`Pick ${c.name}`} />
                <PersonLink c={c} />
                <span className="truncate text-muted">{c.position}</span>
                <ConnectionChip plan={plans.get(c.id)} className="ml-auto min-w-0 max-w-[55%] shrink-0" />
              </li>
            ))}
          </ul>
          <Button size="sm" className="mt-1.5" variant={d.due.length ? "secondary" : "primary"} loading={busy === "new"} disabled={!!busy || !ticked.length} icon={<MailPlus className="size-3.5" />} onClick={() => onNew(ticked)}>
            {ticked.length ? `Draft & schedule ${ticked.length}` : "Tick who to email"}
          </Button>
          {ticked.length > d.open && !d.live.length && <p className="mt-1 text-[11.5px] text-amber">More than the {d.open} open here (your cap is {d.cap} waiting at once).</p>}
        </div>
      )}
      <Group title="Need an email" list={d.noEmail} plans={plans}>
        <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => onEmails(d.noEmail)} title="Look them up with Apollo / Hunter and see what each found">
          Find emails…
        </Button>
      </Group>
      <Group title="Waiting on a reply" list={d.outstanding.filter((c) => !d.scheduled.includes(c))} />
      <Group title="Live" list={d.live} tone="green" />
      {!d.ready.length && !d.noEmail.length && d.open > 0 && (
        <Link
          href={`/find?banks=${encodeURIComponent(bank)}&desk=${encodeURIComponent(`${d.desk.office}|${d.desk.team}`)}`}
          className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-brass-ink hover:underline"
        >
          <Search className="size-3.5" aria-hidden="true" /> Find people for {deskLabel(d.desk)}
        </Link>
      )}
    </div>
  );
}

function Stat({ label, value, title }: { label: string; value: string | number; title: string }) {
  return (
    <div title={title} className="flex flex-col-reverse rounded border border-line px-1 py-1">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-[16px] font-semibold text-ink">{value}</dd>
    </div>
  );
}

function PersonLink({ c }: { c: Contact }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-0.5">
      <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="truncate font-medium text-ink hover:text-brass-ink hover:underline">
        {c.name}
      </Link>
      <EditContactButton id={c.id} name={c.name} />
    </span>
  );
}

const HOW = { coverage: "Coverage sends it", gmail: "in Gmail", waiting: "waiting for Gmail" } as const;

/**
 * Emails already on their way, with their time (owner, 2026-12-04: Thomas Goomer, scheduled on his page, was offered
 * Schedule again here). Change or cancel them on Outgoing; nothing here schedules them twice.
 */
function ScheduledGroup({ list }: { list: Contact[] }) {
  if (!list.length) return null;
  return (
    <div className="mt-3">
      <div className="text-[12px] font-medium text-ink-2">Scheduled · {list.length}</div>
      <ul className="mt-1 space-y-0.5">
        {list.map((c) => {
          const p = pendingSend(c);
          return (
            <li key={c.id} className="flex items-center gap-1.5 text-[12.5px]">
              <PersonLink c={c} />
              {p && (
                <span className="ml-auto shrink-0 text-muted" title={p.how === "waiting" ? "On “To schedule in Gmail”: the extension (or you) schedules it in Gmail" : undefined}>
                  {c.sentAt ? "Follow-up" : "First email"} · {sendLabel(p.at)} · {HOW[p.how]}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <Link href="/outgoing" className="mt-1 inline-block text-[12px] font-medium text-brass-ink hover:underline">
        Change times on Outgoing
      </Link>
    </div>
  );
}

function Group({ title, list, tone, plans, children }: { title: string; list: Contact[]; tone?: "red" | "green"; plans?: Map<string, PlannedConnection>; children?: React.ReactNode }) {
  if (!list.length) return null;
  return (
    <div className="mt-3">
      <div className={tone === "red" ? "text-[12px] font-medium text-red" : tone === "green" ? "text-[12px] font-medium text-green" : "text-[12px] font-medium text-ink-2"}>
        {title} · {list.length}
      </div>
      <ul className="mt-1 space-y-0.5">
        {list.map((c) => (
          <li key={c.id} className="flex items-center gap-1.5 text-[12.5px]">
            <PersonLink c={c} />
            <span className="truncate text-muted">{c.position}</span>
            {plans && <ConnectionChip plan={plans.get(c.id)} className="ml-auto min-w-0 max-w-[55%] shrink-0" />}
          </li>
        ))}
      </ul>
      {children && <div className="mt-1.5">{children}</div>}
    </div>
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
        {teams.length ? `Desks: ${teams.join(", ")} in ${offices.length ? offices.join(", ") : "your usual offices"}, unless you pick desks below.` : "None picked: your usual desks."}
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
                {base.has(id) ? "your usual desk" : "added"}
                {people ? ` · ${people} ${people === 1 ? "person" : "people"} there` : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
        <span className="text-[12px] text-muted">Add a desk</span>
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
          Use my usual desks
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
