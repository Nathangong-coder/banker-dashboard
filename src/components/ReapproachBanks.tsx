"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, PenLine, Search } from "lucide-react";
import Link from "@/components/Link";
import { BANK_TYPE_SHORT } from "@/lib/bankTypes";
import { nextAction, pendingFollowUpDraft, pendingSend } from "@/lib/followups";
import { teamOf } from "@/lib/locationTeam";
import type { Move, SilentBank, SilentPerson } from "@/lib/reapproach";
import { HOT_AFTER_DAYS, MOVE_ORDER } from "@/lib/reapproach";
import { DAY_NAMES, hourLabel } from "@/lib/sendTiming";
import { askSignIn } from "@/lib/session";
import { bankKey, useStore } from "@/lib/store";
import type { Contact } from "@/lib/types";
import { addDays, cn, dateFormat } from "@/lib/util";
import { BatchSchedule } from "./BatchSchedule";
import { PersonLinks } from "./PersonLinks";
import { Button, Empty, Modal, toast } from "./ui";

const MOVES: Record<Move, { title: string; hint: string; dot: string }> = {
  sooner: { title: "Follow up now", hint: "Someone keeps opening your email", dot: "bg-green" },
  content: { title: "Change what you say", hint: "They read it but don't answer: new wording, smaller ask", dot: "bg-amber" },
  timing: { title: "Change when you send", hint: "Few open it: another day and hour, and another subject for the next new person", dot: "bg-amber" },
  people: { title: "Try someone new", hint: "People here have had enough emails: someone else, on another team if you can", dot: "bg-blue" },
  wait: { title: "Give it time", hint: "Too early to change anything", dot: "bg-line-2" },
};
const md = dateFormat("en-US", { month: "numeric", day: "numeric" });
const LINK = "inline-flex h-7 items-center gap-1.5 rounded border border-line-2 bg-panel px-2.5 text-[12.5px] font-medium text-brass-ink hover:bg-hover";

/** Silent banks grouped by the one thing to change (lib/reapproach.ts); a row opens to its people and what was tried. */
export function ReapproachBanks({ silent, focus, onWording }: { silent: SilentBank[]; focus?: string; onWording: () => void }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(focus ? [focus] : []));
  const focused = silent.find((b) => b.key === focus);
  const [folded, setFolded] = useState<Set<Move>>(() => new Set(focused?.move === "wait" ? [] : ["wait"]));
  const [batch, setBatch] = useState<Contact[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (focus) document.getElementById(`silent-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus]);

  /** Each follow-up written into its Gmail thread, then the Schedule dialog on suggested times. */
  const followUp = async (b: SilentBank, list: Contact[]) => {
    if (askSignIn("draft and schedule emails")) return;
    setBusy(b.key);
    try {
      const { draftFollowUp } = await import("@/lib/followUpDraft");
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
      const ids = new Set(list.map((c) => c.id));
      const ready = useStore.getState().contacts.filter((c) => ids.has(c.id) && pendingFollowUpDraft(c));
      if (ready.length) setBatch(ready);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!silent.length) return <Empty title="No silent banks">Every bank you&apos;ve emailed has answered at least once, or you haven&apos;t emailed any yet.</Empty>;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      {MOVE_ORDER.map((m) => {
        const list = silent.filter((b) => b.move === m);
        if (!list.length) return null;
        const shut = folded.has(m);
        return (
          <section key={m} className="border-b border-line last:border-b-0">
            <button
              type="button"
              aria-expanded={!shut}
              onClick={() => setFolded((x) => { const n = new Set(x); if (!n.delete(m)) n.add(m); return n; })}
              className="flex w-full flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-2 text-left hover:bg-subtle"
            >
              {shut ? <ChevronRight className="size-4 self-center text-muted" /> : <ChevronDown className="size-4 self-center text-muted" />}
              <span className={cn("size-2 self-center rounded-full", MOVES[m].dot)} aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-ink">{MOVES[m].title}</h2>
              <span className="num text-[12px] text-muted">
                {list.length} {list.length === 1 ? "bank" : "banks"}
              </span>
              <span className="basis-full pl-10 text-[12px] text-muted sm:ml-auto sm:basis-auto sm:pl-0">{MOVES[m].hint}</span>
            </button>
            {!shut && (
              <ul className="divide-y divide-line border-t border-line">
                {list.map((b) => (
                  <BankRow
                    key={b.key}
                    b={b}
                    open={open.has(b.key)}
                    onToggle={() => setOpen((x) => { const n = new Set(x); if (!n.delete(b.key)) n.add(b.key); return n; })}
                    busy={busy === b.key}
                    onFollowUp={(l) => void followUp(b, l)}
                    onWording={onWording}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <Modal open={!!batch} onClose={() => setBatch(null)} title="Schedule follow-ups" wide>
        {batch && <BatchSchedule contacts={batch} onClose={() => setBatch(null)} />}
      </Modal>
    </div>
  );
}

function BankRow({ b, open, onToggle, busy, onFollowUp, onWording }: { b: SilentBank; open: boolean; onToggle: () => void; busy: boolean; onFollowUp: (list: Contact[]) => void; onWording: () => void }) {
  const followUpRules = useStore((s) => s.settings.followUp);
  const banks = useStore((s) => s.banks);
  const wording = useStore((s) => !!s.settings.timing?.wording);
  const stateOf = (p: SilentPerson) => personState(p, nextAction(p.c, followUpRules, banks[bankKey(p.c.bank, p.c.region)]));
  const rows = b.people.map((p) => ({ p, s: stateOf(p) }));
  const now = rows.filter((r) => r.s.now && (b.move !== "sooner" || r.p.hot)).map((r) => r.p.c);
  // Nobody to email today: when the next one can go.
  const soon = rows.find((r) => !r.p.finished && (b.move !== "sooner" || r.p.hot))?.s.text;
  const next = b.fresh.slice(0, 2);
  const enc = encodeURIComponent;
  return (
    <li id={`silent-${b.key}`} className="scroll-mt-28">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-[13px] hover:bg-subtle">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 text-left sm:w-56">
          {open ? <ChevronDown className="size-4 shrink-0 text-muted" /> : <ChevronRight className="size-4 shrink-0 text-muted" />}
          <span className="truncate font-semibold text-ink">{b.bank}</span>
          <span className="shrink-0 text-[12px] text-muted">{BANK_TYPE_SHORT[b.type]}</span>
        </button>
        <span className="min-w-0 basis-full pl-5.5 text-ink-2 sm:flex-1 sm:basis-0 sm:pl-0">{b.why}</span>
        <span className="flex items-center gap-2 pl-5.5 sm:pl-0">
          {b.move === "content" && !wording && (
            <Button size="sm" icon={<PenLine className="size-3.5" />} onClick={onWording}>
              See new wording
            </Button>
          )}
          {b.move !== "people" && b.move !== "wait" && !now.length && soon && <span className="num text-[12px] text-muted">{soon}</span>}
          {b.move === "people" ? (
            next.length ? (
              <Link href={`/drafts?ids=${next.map((c) => enc(c.id)).join(",")}`} className={LINK}>
                <PenLine className="size-3.5" aria-hidden="true" /> Write to {next.map((c) => c.firstName || c.name).join(" and ")}
              </Link>
            ) : (
              <Link href={`/find?banks=${enc(b.bank)}`} className={LINK}>
                <Search className="size-3.5" aria-hidden="true" /> Find people
              </Link>
            )
          ) : (
            b.move !== "wait" &&
            now.length > 0 && (
              <Button size="sm" loading={busy} disabled={busy} onClick={() => onFollowUp(now)}>
                Draft &amp; schedule {now.length === 1 ? now[0].firstName || now[0].name : now.length}
              </Button>
            )
          )}
        </span>
      </div>
      {open && (
        <div className="border-t border-line bg-subtle/60 px-4 pt-1.5 pb-2.5 sm:pl-10">
          <ul>
            {rows.map(({ p, s }) => (
              <li key={p.c.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1 text-[13px] lg:grid lg:grid-cols-[150px_90px_minmax(0,1fr)_110px_130px_auto]">
                <Link href={`/person?id=${enc(p.c.id)}`} className="font-medium text-ink hover:text-brass-ink hover:underline">
                  {p.c.name}
                </Link>
                <span className="text-[12px] text-muted">{teamOf(p.c) || "team unknown"}</span>
                <span className="num text-[12px] text-ink-2 max-lg:basis-full">
                  {p.touches.map((t) => `${md(t.at)} ${DAY_NAMES[t.wd]}${t.hour === undefined ? "" : ` ${hourLabel(t.hour)}`}`).join(", ")}
                </span>
                <span className="text-[12px] text-ink-2">{p.opened === undefined ? "opens not tracked" : p.opened ? `opened${p.opens > 1 ? ` ${p.opens}×` : ""}` : "no open seen"}</span>
                <span className={cn("text-[12px]", s.now ? "font-medium text-ink" : "text-muted")}>{s.text}</span>
                <PersonLinks c={p.c} />
              </li>
            ))}
          </ul>
          <p className="mt-1 flex flex-wrap gap-x-4 text-[12px] text-muted">
            <span>Already tried: {b.tried.slice(0, 6).join(", ")}{b.tried.length > 6 ? ` +${b.tried.length - 6} more` : ""}</span>
            {b.fresh.length > 0 && <span>Not emailed yet: {b.fresh.slice(0, 4).map((c) => `${c.name}${teamOf(c) ? ` (${teamOf(c)})` : ""}`).join(", ")}</span>}
            <Link href={`/bank?key=${enc(b.key)}`} className="font-medium text-brass-ink hover:underline">
              Open {b.bank}
            </Link>
          </p>
        </div>
      )}
    </li>
  );
}

/** Where one person stands, and whether a follow-up can go to them now. */
function personState(p: SilentPerson, a: ReturnType<typeof nextAction>): { text: string; now: boolean } {
  const q = pendingSend(p.c);
  if (q) return { text: `scheduled ${md(q.at)}`, now: false };
  if (p.finished) return { text: "all emails sent", now: false };
  const days = (Date.now() - Date.parse(p.lastAt)) / 86_400_000;
  if (a.kind === "follow_up" && (a.isDue || a.stage || (p.hot && days >= HOT_AFTER_DAYS))) return { text: `follow-up #${p.c.followUps + 1} ${a.isDue ? "due" : "ready"}`, now: !!p.c.email };
  if (p.hot) return { text: `follow-up #${p.c.followUps + 1} from ${md(addDays(p.lastAt, HOT_AFTER_DAYS))}`, now: false };
  return { text: a.due ? `follow-up #${p.c.followUps + 1} from ${md(a.due.toISOString())}` : "", now: false };
}
