"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, LayoutGrid, MailPlus, Search, SlidersHorizontal } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { deskChoices, deskId, deskLabel, focusOn, type Desk, type DeskStats, type DeskTodo } from "@/lib/bankDesks";
import { cn } from "@/lib/util";
import { markHandled } from "./CalendarActions";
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
          <b className="font-semibold text-ink">{t.outstanding}/{t.capacity}</b> waiting · {t.live} live · {t.emailed} emailed
          {t.todo > 0 && <span className="text-red"> · {t.todo} to do</span>}
          {t.soon > 0 && <span> · {t.soon} to draft ahead</span>}
          {pick?.length ? " · desks set by you" : ""}
        </span>
        <div className="flex-1" />
        <DeskFocusPicker teams={v.deskBase.map((d) => d.team)} />
        <Button size="sm" icon={<SlidersHorizontal className="size-3.5" />} onClick={() => setEditing(true)}>
          Desks here
        </Button>
      </header>
      {t.desks.length ? (
        <div className="grid gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(280px,1fr))]">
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
  // Each person once: someone on the to-do list or scheduled isn't repeated under Waiting / Live.
  const shown = new Set([...d.todo.map((t) => t.c.id), ...d.scheduled.map((c) => c.id)]);
  const waiting = d.outstanding.filter((c) => !shown.has(c.id));
  const live = d.live.filter((c) => !shown.has(c.id));
  const coldDue = d.todo.filter((t) => t.kind === "follow_up").map((t) => t.c);
  const empty = !d.todo.length && !d.drafted.length && !d.scheduled.length && !d.ready.length && !d.noEmail.length && !waiting.length && !live.length;
  const state = d.live.length ? { text: "Talking to someone", dot: "bg-green" } : d.open === 0 ? { text: "Full", dot: "bg-green" } : { text: `Room for ${d.open}`, dot: "bg-amber" };
  return (
    <div className="bg-panel px-5 pt-4 pb-5">
      <div className="flex items-center gap-2">
        <h3 className="text-[15px] font-semibold text-ink">{deskLabel(d.desk)}</h3>
        <span className="ml-auto">
          <OfficeGmailLink bank={bank} office={d.desk.office} />
        </span>
      </div>
      <div className="num mt-1 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
        <span className={cn("size-1.5 rounded-full", state.dot)} aria-hidden="true" />
        <span className="text-ink-2">{state.text}</span>
        <span aria-hidden="true">·</span>
        <span title="Emailed, no reply yet, not moved on">
          <b className="font-semibold text-ink">{d.outstanding.length}/{d.cap}</b> waiting
        </span>
        <span aria-hidden="true">·</span>
        <span title="Talking: a chat booked or had, a reply this week, a referral">
          <b className="font-semibold text-ink">{d.live.length}</b> live
        </span>
        <span aria-hidden="true">·</span>
        <span title="Everyone you've emailed here, ever">
          <b className="font-semibold text-ink">{d.emailed.length}</b> emailed
        </span>
      </div>

      <div className="mt-5 space-y-5">
        {d.todo.length > 0 && (
          <Section title="To do" count={d.todo.length} tone={d.todo.some((x) => !x.soon) ? "red" : undefined}>
            {d.todo.map((t) => (
              <Row key={t.c.id} c={t.c} sub={<span className={t.soon === "draft" ? "text-muted" : t.soon === "warn" ? "text-amber" : TODO_TONE[t.kind]}>{t.what}</span>} right={t.kind !== "follow_up" && <DoneButton c={t.c} kind={t.kind} />} />
            ))}
            {coldDue.length > 0 && (
              <Button size="sm" variant="primary" className="mt-2" loading={busy === "fu"} disabled={!!busy} icon={<CalendarClock className="size-3.5" />} onClick={() => onFollowUp(coldDue)}>
                Draft &amp; schedule {coldDue.length} follow-up{coldDue.length === 1 ? "" : "s"}
              </Button>
            )}
          </Section>
        )}
        {d.drafted.length > 0 && (
          <Section title="Drafted, not scheduled" count={d.drafted.length}>
            {d.drafted.map((c) => (
              <Row key={c.id} c={c} sub={c.position} right={<ConnectionChip plan={plans.get(c.id)} className="min-w-0 max-w-full" />} />
            ))}
            <Button size="sm" className="mt-2" disabled={!!busy} icon={<CalendarClock className="size-3.5" />} onClick={() => onSchedule(d.drafted)}>
              Schedule {d.drafted.length}
            </Button>
          </Section>
        )}
        {d.scheduled.length > 0 && (
          <Section title="Scheduled" count={d.scheduled.length} action={<Link href="/outgoing" className="text-[12px] font-medium text-brass-ink hover:underline">Change times</Link>}>
            {d.scheduled.map((c) => {
              const p = pendingSend(c);
              return (
                <Row
                  key={c.id}
                  c={c}
                  sub={p ? <span title={p.how === "waiting" ? "On “To schedule in Gmail”: the extension (or you) schedules it in Gmail" : undefined}>{c.sentAt ? "Follow-up" : "First email"} · {sendLabel(p.at)} · {HOW[p.how]}</span> : c.position}
                />
              );
            })}
          </Section>
        )}
        {d.ready.length > 0 && (
          <Section
            title="Ready to email"
            count={d.ready.length}
            action={
              <button type="button" className="text-[12px] font-medium text-brass-ink hover:underline" onClick={() => setSel(ticked.length === d.ready.length ? new Set([...sel].filter((id) => !d.ready.some((c) => c.id === id))) : new Set([...sel, ...d.ready.map((c) => c.id)]))}>
                {ticked.length === d.ready.length ? "Clear" : "Pick all"}
              </button>
            }
          >
            {ready.map((c) => (
              <Row key={c.id} c={c} sub={c.position} pick={<Checkbox checked={sel.has(c.id)} onChange={() => toggle(c.id)} label={`Pick ${c.name}`} />} right={<ConnectionChip plan={plans.get(c.id)} className="min-w-0 max-w-full" />} />
            ))}
            {ticked.length > 0 && (
              <Button size="sm" className="mt-2" variant={d.todo.length ? "secondary" : "primary"} loading={busy === "new"} disabled={!!busy} icon={<MailPlus className="size-3.5" />} onClick={() => onNew(ticked)}>
                Draft &amp; schedule {ticked.length}
              </Button>
            )}
            {ticked.length > d.open && !d.live.length && <p className="mt-1.5 text-[12px] text-amber">More than the {d.open} open here (your cap is {d.cap} waiting at once).</p>}
          </Section>
        )}
        {d.noEmail.length > 0 && (
          <Section title="Need an email" count={d.noEmail.length}>
            {d.noEmail.map((c) => (
              <Row key={c.id} c={c} sub={c.position} />
            ))}
            <Button size="sm" className="mt-2" disabled={!!busy} onClick={() => onEmails(d.noEmail)} title="Look them up with Apollo / Hunter and see what each found">
              Find emails…
            </Button>
          </Section>
        )}
        {waiting.length > 0 && (
          <Section title="Waiting on a reply" count={waiting.length}>
            {waiting.map((c) => (
              <Row key={c.id} c={c} sub={c.position} />
            ))}
          </Section>
        )}
        {live.length > 0 && (
          <Section title="Live" count={live.length} tone="green">
            {live.map((c) => (
              <Row key={c.id} c={c} sub={c.position} />
            ))}
          </Section>
        )}
        {empty && <p className="text-[13px] text-muted">Nobody found here yet.</p>}
        {!d.ready.length && !d.noEmail.length && d.open > 0 && (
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
const HOW = { coverage: "Coverage sends it", gmail: "in Gmail", waiting: "waiting for Gmail" } as const;

function Section({ title, count, tone, action, children }: { title: string; count: number; tone?: "red" | "green"; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-baseline gap-2">
        <h4 className={cn("text-[12px] font-semibold", tone === "red" ? "text-red" : tone === "green" ? "text-green" : "text-muted")}>{title}</h4>
        <span className="num text-[12px] text-muted">{count}</span>
        {action && <span className="ml-auto">{action}</span>}
      </div>
      <ul className="mt-1.5">{children}</ul>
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
