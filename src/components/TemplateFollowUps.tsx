"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Send } from "lucide-react";
import Link from "@/components/Link";
import { Button, Checkbox, Empty, Menu, toast } from "@/components/ui";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import { useTaste } from "@/lib/tasteActions";
import { todoItems } from "@/lib/todoList";
import { splitQueues } from "@/lib/queues";
import { bankKey, useStore } from "@/lib/store";
import { nextAction, pendingFollowUpDraft } from "@/lib/followups";
import { followUpFor } from "@/lib/timingRun";
import { templateCheck } from "@/lib/templateCheck";
import { draftFollowUp } from "@/lib/followUpDraft";
import { scheduleDrafts } from "@/lib/outreachRun";
import { cn, fmtDate, pool } from "@/lib/util";
import type { Contact } from "@/lib/types";

/**
 * Follow-ups as your template says, word for word (owner, 2026-11-27: "within 2 clicks schedule generic follow-ups,
 * very easy to check the AI isn't tweaking"). Moved from Outreach home to stage 4's Follow-ups page on 2026-12-19
 * (the 7 stages: first emails are stage 2, follow-ups stage 4).
 */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function TemplateFollowUps() {
  const rows = useDueFollowUps();
  const templates = useStore((s) => s.templates);
  return <FollowUps rows={rows} templates={templates} />;
}

/**
 * The follow-ups the tab lists: Send emails' queue (lib/queues.ts#splitQueues `send`, due now), so the tab, the bar's
 * count and Today's "N follow-ups due" line are the same people; anyone with an email on its way is on Scheduled.
 */
function useDueFollowUps() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const reminders = useStore((s) => s.coverage.reminders);
  const taste = useTaste();
  const [now] = useState(() => Date.now());
  return useMemo(() => {
    const { send } = splitQueues(todoItems(contacts, banks, fu, reminders, now, taste), contacts, now);
    return send
      .filter((i) => !i.soon && i.c)
      .map((i) => ({ c: i.c!, a: nextAction(i.c!, fu, banks[bankKey(i.c!.bank, i.c!.region)], new Date(now)) }))
      .sort((x, y) => (x.a.due?.getTime() ?? 0) - (y.a.due?.getTime() ?? 0));
  }, [contacts, banks, fu, reminders, taste, now]);
}
type DueRow = ReturnType<typeof useDueFollowUps>[number];

/* ---------------- follow-ups: your template, word for word ---------------- */

function FollowUps({ rows, templates }: { rows: DueRow[]; templates: ReturnType<typeof useStore.getState>["templates"] }) {
  const settings = useStore((s) => s.settings);
  const tracking = useStore((s) => s.tracking);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState(50);
  const [peek, setPeek] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  // No address on file = can't be drafted (listed so the count matches; their row says so).
  const toDraft = rows.filter(({ c }) => !off.has(c.id) && !!c.email && pendingFollowUpDraft(c)?.step !== c.followUps + 1);
  const toSchedule = rows.filter(({ c }) => !off.has(c.id) && pendingFollowUpDraft(c)?.step === c.followUps + 1);

  const draftAll = async () => {
    setBusy("draft");
    let ok = 0;
    const errs: string[] = [];
    // Your template only: no AI, no smart mention (lib/followUpDraft.ts templateOnly).
    await pool(toDraft, 2, async ({ c }) => {
      try {
        if (await draftFollowUp(c, { mailtoFallback: false, templateOnly: true })) ok++;
      } catch (e) {
        errs.push(`${c.name}: ${(e as Error).message}`);
      }
    });
    setBusy(null);
    if (errs.length) toast.err(errs.slice(0, 3).join("; "));
    if (ok) toast.ok(`${ok} follow-up${ok > 1 ? "s" : ""} in Gmail, word for word your template. Check any below, then schedule.`);
  };
  const scheduleAll = async () => {
    setBusy("schedule");
    try {
      const s = await scheduleDrafts(toSchedule.map(({ c }) => c.id));
      if (s.overlap.length) toast.info(`Left out (already in Gmail's Scheduled folder): ${s.overlap.slice(0, 4).join(", ")}`);
      toast.ok(s.mode === "coverage" ? `Scheduled ${s.n} follow-ups (at least 6 days after your last email, inside your send window).` : s.note ?? `${s.n} scheduling in Gmail… (see Scheduled).`);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-ink">{rows.length ? `${plural(rows.length, "follow-up")} due` : "No follow-ups due"}</div>
          <div className="text-[12.5px] text-muted">Your follow-up template with only their name and details filled in. No AI touches these. Untick anyone to leave them out.</div>
        </div>
        <Button size="sm" loading={busy === "draft"} disabled={!toDraft.length || !!busy} onClick={() => void draftAll()}>
          Draft {toDraft.length || ""} in Gmail
        </Button>
        <Button variant="primary" icon={<Send className="size-4" />} loading={busy === "schedule"} disabled={!toSchedule.length || !!busy} onClick={() => void scheduleAll()}>
          Schedule {toSchedule.length || ""}
        </Button>
      </div>
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.slice(0, shown).map(({ c, a }) => {
            const fu = pendingFollowUpDraft(c);
            const mine = fu?.step === c.followUps + 1 ? fu : undefined;
            const t = followUpFor(c, { templates, settings, tracking }).template;
            const check = mine?.body && t ? templateCheck(t.body, mine.body, c, settings) : null;
            const late = a.lateDays ? `${a.lateDays} day${a.lateDays === 1 ? "" : "s"} late` : a.due ? `Due ${fmtDate(a.due.toISOString())}` : "Due now";
            return (
              <li key={c.id} className="px-4 py-2.5">
                <div className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 md:grid-cols-[1rem_7rem_minmax(0,1fr)_10rem_auto]">
                  <Checkbox checked={!off.has(c.id)} onChange={(v) => setOff((x) => { const n = new Set(x); if (v) n.delete(c.id); else n.add(c.id); return n; })} label={`Include ${c.name}`} />
                  <span className={cn("text-[12.5px] max-md:hidden", a.lateDays ? "font-medium text-red" : "text-ink-2")}>{late}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px]">
                      <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold text-ink hover:underline">
                        {c.name}
                      </Link>
                      <span className="text-muted"> · {c.bank}</span>
                    </span>
                    <span className="block truncate text-[12px] text-muted">Follow-up #{c.followUps + 1}<span className="md:hidden"> · {late}</span></span>
                  </span>
                  <span className="text-[12.5px] max-md:hidden">
                    {check ? (
                      check.exact ? (
                        <span className="inline-flex items-center gap-1 text-green">
                          <Check className="size-3.5" /> In Gmail, word for word
                        </span>
                      ) : (
                        <span className="text-amber">In Gmail, edited</span>
                      )
                    ) : mine ? (
                      <span className="text-ink-2">In Gmail</span>
                    ) : !c.email ? (
                      <span className="text-amber">No email address</span>
                    ) : (
                      <span className="text-muted">Not drafted yet</span>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    {(mine?.body || t) && (
                      <Button size="sm" variant="ghost" onClick={() => setPeek(peek === c.id ? null : c.id)} aria-expanded={peek === c.id}>
                        {peek === c.id ? "Hide" : "Read it"}
                      </Button>
                    )}
                    <Menu
                      label={`More for ${c.name}`}
                      items={[
                        { label: "Open their record", onClick: () => router.push(`/person?id=${encodeURIComponent(c.id)}`) },
                        ...(c.mail?.messages?.at(-1)?.threadId ?? c.threadId ? [{ label: "Open the thread in Gmail", onClick: () => window.open(gmailThreadUrl((c.mail?.messages?.at(-1)?.threadId ?? c.threadId)!), "_blank") }] : []),
                      ]}
                    />
                  </span>
                </div>
                {peek === c.id && t && (
                  <div className="md:pl-[8.75rem]">
                    <FollowUpCheck c={c} templateBody={t.body} drafted={mine?.body} />
                  </div>
                )}
              </li>
            );
          })}
          {rows.length > shown && (
            <li className="px-4 py-2 text-center">
              <Button size="sm" onClick={() => setShown(rows.length)}>
                Show {rows.length - shown} more (ticked too, unless you untick them)
              </Button>
            </li>
          )}
        </ul>
      ) : (
        <Empty icon={<Check className="size-5" />} title="No follow-ups due">
          New ones show up 5 days after your last email. Every follow-up so far is on <Link href="/followups" className="text-brass-ink hover:underline">Follow-ups</Link>.
        </Empty>
      )}
    </div>
  );
}

/** The email with what Coverage filled in highlighted: everything else is your template's own words. */
function FollowUpCheck({ c, templateBody, drafted }: { c: Contact; templateBody: string; drafted?: string }) {
  const settings = useStore((s) => s.settings);
  const r = templateCheck(templateBody, drafted ?? "", c, settings);
  return (
    <div className="mt-2 rounded border border-line bg-subtle p-3 text-[13px]">
      <div className="mb-2 text-[12px] text-muted">
        {drafted ? (r.exact ? "Exactly your template. Highlighted = filled in by Coverage." : "This differs from your template (edited in Gmail or here). Below is what your template gives.") : "What drafting will put in Gmail. Highlighted = filled in by Coverage."}
      </div>
      {/\{\{\s*\w+\s*\}\}/.test(r.expected) && (
        <div className="mb-2 text-[12px] text-amber">
          Something isn&apos;t filled in yet ({[...new Set(r.expected.match(/\{\{\s*\w+\s*\}\}/g))].join(", ")}): add it in Settings → Profile or their record. Drafting stops until it is.
        </div>
      )}
      <div className="whitespace-pre-wrap text-ink-2">
        {r.parts.map((part, i) =>
          part.filled ? (
            <mark key={i} className="rounded-sm bg-brass-soft px-0.5 text-brass-ink" title={`Filled in: ${part.filled}`}>
              {part.text}
            </mark>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </div>
      {drafted && !r.exact && (
        <details className="mt-2 text-[12px]">
          <summary className="cursor-pointer text-muted">What&apos;s in Gmail</summary>
          <div className="mt-1 whitespace-pre-wrap text-ink-2">{drafted}</div>
        </details>
      )}
    </div>
  );
}
