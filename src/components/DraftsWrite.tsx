"use client";

import { useMemo, useState } from "react";
import { Info, Link2, MailSearch, Sparkles, UserSearch } from "lucide-react";
import Link from "./Link";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { teamOf } from "@/lib/locationTeam";
import { locationMatches } from "@/lib/desks";
import { autoHook, hookFor, hooksOf } from "@/lib/hooks";
import { emailUsable } from "@/lib/outreach";
import { vpPlusWarning } from "@/lib/seniority";
import { byConnection, type PlannedConnection } from "@/lib/plannedConnection";
import { tasteRank } from "@/lib/taste";
import type { Contact, Template } from "@/lib/types";
import { cn } from "@/lib/util";
import { Button, Progress, Select } from "./ui";
import { ConnectionChip } from "./ConnectionChip";
import { EditContactButton, openContactEditor } from "./EditContact";
import { openEmailFinder } from "./FindEmail";
import { DeskSeats, TeamTag } from "./TeamSeats";
import type { BankView } from "./useBankViews";
import type { useTaste } from "@/lib/tasteActions";

/**
 * Step 1 of first-email drafts (owner, 2026-12-22: "the option to choose hook vs self-select is a good idea, but it
 * being a bubble-choice is very fugly. also hate the checkboxes below + how the people who i wrote as interesting
 * contacts (without email, perhaps also without linkedin) are just sort of shelved/hidden on the bottom").
 * Everyone at a bank is in one list, in place: people ready to write are included unless you skip them, and people who
 * can't be written yet say why with the one thing that fixes it (Find email, Add LinkedIn, Email anyway). How hooks
 * are chosen is a two-option switch in the toolbar, not two big cards.
 */
export type WriteMode = "auto" | "choose";

type Blocker = { kind: "email" | "senior" | "bad_email"; text: string };

export function DraftsWrite(p: {
  rows: Contact[];
  mode: WriteMode;
  setMode: (m: WriteMode) => void;
  plans: Map<string, PlannedConnection>;
  templates: Template[];
  viewOf: Map<string, BankView>;
  taste: ReturnType<typeof useTaste>;
  /** Blocked by your VP+ rule (no tie, not "email anyway"). */
  seniorBlocked: (c: Contact) => boolean;
  phase: null | { label: string; done: number; total: number };
  linkedinOn: boolean;
  onWrite: (ids: string[]) => void;
  onReadProfiles: (ids: string[]) => void;
}) {
  const { rows, mode, plans, viewOf, taste } = p;
  const s = useStore();
  const settings = s.settings;
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const blockerOf = (c: Contact): Blocker | null => {
    if (!c.email) return { kind: "email", text: "No email yet" };
    if (!emailUsable(c)) return { kind: "bad_email", text: "This email looks wrong" };
    if (p.seniorBlocked(c)) return { kind: "senior", text: `${c.position || "VP+"}: too senior to email first` };
    return null;
  };
  const ready = rows.filter((c) => !blockerOf(c));
  const going = ready.filter((c) => !skipped.has(c.id));
  const waiting = rows.length - ready.length;
  const noProfile = going.filter((c) => !c.profile?.text && c.linkedin);
  const toggle = (id: string) =>
    setSkipped((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const groups = useMemo(() => {
    const by = new Map<string, Contact[]>();
    for (const c of rows) by.set(canonBank(c.bank), [...(by.get(canonBank(c.bank)) ?? []), c]);
    return [...by].sort((a, b) => tasteRank(taste, a[0]) - tasteRank(taste, b[0]) || a[1][0].bank.localeCompare(b[1][0].bank));
  }, [rows, taste]);

  if (!rows.length)
    return (
      <div className="px-6 py-12 text-center text-[13px] text-ink-2">
        Everyone you&apos;ve found has a draft.{" "}
        <Link href="/outreach" className="font-medium text-brass-ink hover:underline">
          Find more people on Outreach
        </Link>
      </div>
    );

  return (
    <div>
      <div className="sticky top-14 z-10 flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-4 py-2 md:top-[92px]">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-muted" id="hook-mode">
            Hooks
          </span>
          <div role="radiogroup" aria-labelledby="hook-mode" className="inline-flex rounded border border-line-2 bg-subtle p-0.5">
            {(
              [
                ["auto", "Coverage picks"],
                ["choose", "I choose"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => p.setMode(m)}
                className={cn("h-7 rounded-[3px] px-3 text-[12.5px]", mode === m ? "bg-panel font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.12)]" : "text-ink-2 hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="group relative">
            <Info className="size-3.5 text-muted" aria-hidden="true" />
            <span role="tooltip" className="pointer-events-none absolute top-6 left-1/2 z-20 hidden w-72 -translate-x-1/2 rounded-md border border-line bg-panel p-2.5 text-[12px] leading-snug text-ink-2 shadow-[0_8px_16px_rgba(0,0,0,0.14)] group-hover:block">
              {mode === "auto"
                ? "Coverage picks each person's subject, hook and connection from your outreach rules and what it knows about them. With their LinkedIn read, the email also asks one question about something on it (a deal, a startup, a career switch, a club)."
                : "Pick each person's hook (and template, if you have several) in the list. The rest of the email is filled in the same way."}
            </span>
          </span>
        </div>
        <span className="text-[12.5px] text-muted">
          {going.length} to write
          {skipped.size > 0 && ` · ${skipped.size} skipped`}
          {waiting > 0 && ` · ${waiting} not ready yet`}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {p.phase ? (
            <div className="w-48">
              <div className="mb-0.5 text-[11.5px] text-ink-2">{p.phase.label}…</div>
              <Progress value={p.phase.done} max={p.phase.total} />
            </div>
          ) : (
            <>
              {mode === "auto" && p.linkedinOn && noProfile.length > 0 && (
                <Button size="sm" icon={<UserSearch className="size-3.5" />} title="So each email can ask about something on their profile" onClick={() => p.onReadProfiles(noProfile.map((c) => c.id))}>
                  Read {noProfile.length} LinkedIn first
                </Button>
              )}
              <Button size="sm" variant="primary" icon={<Sparkles className="size-3.5" />} disabled={!going.length} onClick={() => p.onWrite(going.map((c) => c.id))}>
                Write {going.length || ""} draft{going.length === 1 ? "" : "s"}
              </Button>
            </>
          )}
        </div>
      </div>

      {groups.map(([key, people]) => {
        const desks = viewOf.get(key)?.desks ?? [];
        const readyHere = people.filter((c) => !blockerOf(c)).length;
        const sub = new Map<string, Contact[]>();
        // Ready people first (strongest connection first), then the ones waiting on something, in place.
        const ordered = [...byConnection(people.filter((c) => !blockerOf(c)), (x) => plans.get(x.id)), ...people.filter((c) => blockerOf(c))];
        for (const c of ordered) {
          const label = [c.region !== "Other" ? c.region : "", teamOf(c)].join("|");
          sub.set(label, [...(sub.get(label) ?? []), c]);
        }
        return (
          <section key={key} aria-label={people[0].bank} className="border-b border-line last:border-b-0">
            <header className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 pt-3 pb-1">
              <Link href={`/bank?key=${encodeURIComponent(key)}`} className="text-[14px] font-semibold text-ink hover:underline">
                {people[0].bank}
              </Link>
              <span className="text-[12px] text-muted">
                {readyHere} ready{people.length > readyHere ? ` · ${people.length - readyHere} not yet` : ""}
              </span>
              {viewOf.get(key)?.tally && <DeskSeats tally={viewOf.get(key)!.tally} className="ml-auto self-center" />}
            </header>
            {[...sub].map(([label, list]) => {
              const outside = desks.length > 0 && !desks.some((d) => locationMatches(d.office, list[0]));
              return (
                <div key={label} className="pb-1">
                  <div className={cn("flex items-center gap-2 px-4 pt-1.5 pb-0.5 text-[12px] font-medium", outside ? "text-amber" : "text-ink-2")}>
                    <TeamTag office={label.split("|")[0] || undefined} team={label.split("|")[1] || undefined} />
                    {outside && <span className="font-normal">· not an office you&apos;re going for</span>}
                  </div>
                  <ul>
                    {list.map((c) => {
                      const blocker = blockerOf(c);
                      const off = !blocker && skipped.has(c.id);
                      const plan = plans.get(c.id);
                      return (
                        <li
                          key={c.id}
                          className={cn(
                            "group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2 md:grid-cols-[minmax(0,14rem)_minmax(0,12rem)_minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,14rem)_minmax(0,24rem)_minmax(0,1fr)_auto]",
                            "border-t border-line/60 first:border-t-0 hover:bg-subtle",
                          )}
                        >
                          <span className={cn("min-w-0", (off || blocker) && "opacity-60")}>
                            <span className="flex items-center gap-1">
                              <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="truncate text-[13px] font-semibold text-ink hover:underline">
                                {c.name}
                              </Link>
                              <EditContactButton id={c.id} name={c.name} />
                            </span>
                            <span className="block truncate text-[12px] text-muted">{c.position || "Title not set"}</span>
                          </span>
                          <span className={cn("hidden min-w-0 md:block", (off || blocker) && "opacity-60")}>
                            <ConnectionChip plan={plan} className="max-w-full" />
                          </span>
                          <span className={cn("col-span-2 min-w-0 md:col-span-1", off && "opacity-60")}>
                            {blocker ? (
                              <span className={cn("text-[12.5px]", blocker.kind === "senior" ? "text-amber" : "text-red")}>{blocker.text}</span>
                            ) : mode === "choose" ? (
                              <span className="flex flex-wrap gap-1.5">
                                <Select className="h-8 w-48" value={c.hookId ?? ""} onChange={(e) => s.updateContact(c.id, { hookId: e.target.value || undefined })} aria-label={`Hook for ${c.name}`}>
                                  <option value="">Hook: {autoHook(teamOf(c), settings).name} (their team)</option>
                                  {hooksOf(settings).map((h) => (
                                    <option key={h.id} value={h.id}>
                                      {h.name}
                                      {!h.text.trim() && !h.fallback ? " (empty)" : ""}
                                    </option>
                                  ))}
                                </Select>
                                {p.templates.length > 1 && (
                                  <Select className="h-8 w-44" value={c.templateId ?? ""} onChange={(e) => s.updateContact(c.id, { templateId: e.target.value || undefined })} aria-label={`Template for ${c.name}`}>
                                    <option value="">Template: Coverage picks</option>
                                    {p.templates.map((t) => (
                                      <option key={t.id} value={t.id}>
                                        {t.name}
                                      </option>
                                    ))}
                                  </Select>
                                )}
                              </span>
                            ) : (
                              <span className="block truncate text-[12.5px] text-ink-2">
                                <span className="text-muted">Hook </span>
                                {hookFor(c, settings).name}
                                {plan?.subject && (
                                  <>
                                    <span className="text-muted"> · Subject </span>
                                    {plan.subject}
                                  </>
                                )}
                              </span>
                            )}
                          </span>
                          <span className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-auto md:row-start-auto">
                            {blocker?.kind === "email" || blocker?.kind === "bad_email" ? (
                              <>
                                {!c.linkedin && (
                                  <Button size="sm" variant="ghost" icon={<Link2 className="size-3.5" />} onClick={() => openContactEditor(c.id)}>
                                    Add LinkedIn
                                  </Button>
                                )}
                                <Button size="sm" icon={<MailSearch className="size-3.5" />} onClick={() => openEmailFinder({ ids: [c.id] })}>
                                  Find email
                                </Button>
                              </>
                            ) : blocker?.kind === "senior" ? (
                              <Button size="sm" variant="ghost" title={vpPlusWarning(c, settings.outreach)?.text} onClick={() => s.updateContact(c.id, { seniorOk: new Date().toISOString() })}>
                                Email anyway
                              </Button>
                            ) : (
                              <Button size="sm" variant="ghost" aria-pressed={off} onClick={() => toggle(c.id)} className={cn(!off && "text-muted md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100")}>
                                {off ? "Include" : "Skip"}
                              </Button>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
