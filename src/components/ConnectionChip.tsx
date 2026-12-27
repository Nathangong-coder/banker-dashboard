"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link2 } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { rulesOf } from "@/lib/outreach";
import { plannedConnection, type PlannedConnection, type Strength } from "@/lib/plannedConnection";
import type { Contact } from "@/lib/types";

/**
 * The connection the first email will lean on, as one line of small text ("Fellow Bruin · strong") with a dot for its
 * strength (DESIGN.md B-3: plain text, not a pill). Click = what it's based on, the subject, and how Coverage picks it.
 */

const DOT: Record<Strength, string> = { strong: "bg-green", medium: "bg-blue", weak: "bg-line-2" };

/** Plans for many contacts at once (tables, desk lists): one pass, recomputed only when contacts or settings change. */
export function useConnectionPlans(list: Contact[]): Map<string, PlannedConnection> {
  const settings = useStore((s) => s.settings);
  const contacts = useStore((s) => s.contacts);
  return useMemo(() => {
    const out = new Map<string, PlannedConnection>();
    for (const c of list) {
      const p = plannedConnection(c, settings, contacts);
      if (p) out.set(c.id, p);
    }
    return out;
  }, [list, settings, contacts]);
}

/** One contact's plan (undefined once they've been emailed). */
export function useConnectionPlan(c: Contact | undefined): PlannedConnection | undefined {
  const settings = useStore((s) => s.settings);
  const contacts = useStore((s) => s.contacts);
  return useMemo(() => (c ? plannedConnection(c, settings, contacts) : undefined), [c, settings, contacts]);
}

export function StrengthDot({ strength, className }: { strength: Strength; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT[strength], className)} />;
}

/** The chip. `plan` from useConnectionPlans / useConnectionPlan; nothing is shown without one. */
export function ConnectionChip({ plan, className }: { plan?: PlannedConnection; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !anchor?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const away = (e: Event) => !panel.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", away);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", away);
    };
  }, [open, anchor]);
  if (!plan) return null;
  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (open) return setOpen(false);
    const r = anchor?.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom;
      const up = below < 320 && r.top > below;
      setPos({ ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }), left: Math.max(8, Math.min(r.left, window.innerWidth - 348)) });
    }
    setOpen(true);
  };
  return (
    <>
      <button
        ref={setAnchor}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        title={`Planned connection: ${plan.label} (${plan.strength}).${plan.tailor ? ` ${plan.tailor.kind === "path" ? "Career path" : "Asks about"}: ${plan.tailor.fact}.` : ""} Click for why.`}
        className={cn("inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded text-left text-[12px] text-ink-2 hover:text-ink hover:underline", className)}
      >
        <StrengthDot strength={plan.strength} />
        <span className="truncate">{plan.label}</span>
        <span className="text-muted">· {plan.strength}</span>
        {plan.mention && <span className="text-muted">· chat</span>}
        {/* In a narrow column this part gives way first, so the connection itself stays readable. */}
        {plan.tailor && plan.tailor.kind !== "path" && <span className="min-w-0 shrink-[999] truncate text-muted">· question</span>}
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label="Planned connection"
            style={{ position: "fixed", top: pos.top, bottom: pos.bottom, left: pos.left, maxHeight: "70vh" }}
            className="z-[70] w-[340px] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-line bg-panel p-3 text-[12px] shadow-[0_0_7px_rgba(0,0,0,0.14),0_5px_5px_rgba(0,0,0,0.14)]"
            onClick={(e) => e.stopPropagation()}
          >
            <ConnectionDetails plan={plan} />
          </div>,
          document.body,
        )}
    </>
  );
}

/** What the plan is based on (the popover, and the person page's About card). */
export function ConnectionDetails({ plan, showHow = true }: { plan: PlannedConnection; showHow?: boolean }) {
  const [how, setHow] = useState(false);
  return (
    <div className="space-y-2 text-[12px] text-ink-2">
      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
        <Link2 className="size-3.5 text-muted" aria-hidden />
        {plan.label}
        <span className="inline-flex items-center gap-1 font-normal text-muted">
          · <StrengthDot strength={plan.strength} /> {plan.strength}
        </span>
      </div>
      <div>
        <div className="text-muted">Based on</div>
        {plan.evidence.length ? (
          <ul className="mt-0.5 space-y-0.5">
            {plan.evidence.map((e) => (
              <li key={`${e.field}:${e.text}`}>
                “{e.text}” in {e.source}
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-0.5">Nothing shared found in their school, your notes, their headline or their LinkedIn profile.</div>
        )}
      </div>
      <div>
        <div className="text-muted">Subject</div>
        <div className="mt-0.5 text-ink">{plan.subject}</div>
        {plan.draftSubject && <div className="mt-0.5 text-muted">Your draft says: {plan.draftSubject}</div>}
      </div>
      {plan.tailor && (
        <div>
          <div className="text-muted">{plan.tailor.kind === "path" ? "Career path" : "Asks about"}</div>
          <div className="mt-0.5 text-ink">{plan.tailor.fact}</div>
          <div className="mt-0.5">
            “{plan.tailor.quote.replace(/\n/g, " · ")}” in {plan.tailor.source}
          </div>
        </div>
      )}
      <ul className="space-y-0.5">
        <li>
          {plan.tailor && plan.tailor.kind !== "path"
            ? "Hook: asks one question about their LinkedIn profile (you turned it on)"
            : plan.tailored
              ? "Hook: tailored (“your path from … to …”, from their LinkedIn profile; about 1 in 5 get the template wording instead)"
              : plan.hasProfile
                ? "Hook: template wording"
                : "Hook: template wording (no LinkedIn profile captured, so no career-path hook)"}
        </li>
        <li>{plan.techHook ? `Team hook: ${plan.techHook} (paragraph 1)` : "Team hook: none (their team has no hook)"}</li>
        {plan.seniorWording && <li>Senior wording: the “I know you are extremely busy” line</li>}
        {plan.mention && (
          <li>
            Mentions your chat with{" "}
            <Link href={`/person?id=${encodeURIComponent(plan.mention.contactId)}`} className="text-brass-ink hover:underline">
              {plan.mention.name}
            </Link>{" "}
            ({plan.mention.rating}/10)
          </li>
        )}
      </ul>
      {plan.held && <div className="text-red">Held back: {plan.held}</div>}
      {plan.flags.length > 0 && (
        <ul className="space-y-0.5 text-amber">
          {plan.flags.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      {showHow && (
        <div className="border-t border-line pt-2">
          <button type="button" onClick={() => setHow((x) => !x)} className="text-[12px] font-medium text-brass-ink hover:underline" aria-expanded={how}>
            {how ? "Hide" : "How Coverage picks the connection"}
          </button>
          {how && <HowItPicks />}
        </div>
      )}
    </div>
  );
}

/** The person page's About field (nothing once they've been emailed). */
export function PlannedConnectionField({ c }: { c: Contact }) {
  const plan = useConnectionPlan(c);
  if (!plan) return null;
  return (
    <div>
      <dt className="text-[12px] text-muted">Planned connection</dt>
      <dd className="mt-0.5">
        <ConnectionDetails plan={plan} />
      </dd>
    </div>
  );
}

/** The short explainer: the priority order (from your rules), where each fact comes from, where to change it. */
export function HowItPicks() {
  const settings = useStore((s) => s.settings);
  const r = rulesOf(settings);
  const nick = settings.profile.schoolNickname || settings.profile.school || "your school";
  const order = [
    "a volunteer activity you share",
    r.sports.some((x) => x.mine.trim()) ? "a sport you both played" : "",
    r.hometown.demonym ? `${r.hometown.demonym} (your hometown)` : "your hometown",
    r.heritage.word ? `${r.heritage.word} heritage` : "",
    r.grad.name ? `${r.grad.name}` : "",
    `fellow ${nick}`,
    `${r.city.label} schools`,
    `${r.system.label} schools`,
    `${r.state.label} schools`,
    "standard",
  ].filter(Boolean);
  return (
    <div className="mt-1.5 space-y-1.5 text-ink-2">
      <p>The first tie that applies wins, in this order: {order.join(" > ")}.</p>
      <p>
        Schools and places are looked up in their School field, your Comment column, their LinkedIn headline and the Education section of a captured
        LinkedIn profile (volunteering, sports and hometown read the whole profile). Each list of schools and places is yours to edit.
      </p>
      <p>{r.heritage.word ? `Heritage is only ever taken from your own Comment notes, never guessed from a name.` : "Heritage is off (no word set)."}</p>
      <p>
        With their LinkedIn profile captured, the hook says “your path from [the job before] to [their bank] stood out to me” plus what you share. You can ask a
        question about their profile instead, one person at a time, on Drafts. Without a profile it’s the template wording.
      </p>
      <p>Strong = a personal tie or your own school; medium = a wider school group (or a good chat with someone at the bank); weak = standard.</p>
      <Link href="/settings?tab=outreach" className="inline-block font-medium text-brass-ink hover:underline">
        Edit in Settings → Outreach rules
      </Link>
    </div>
  );
}
