"use client";

import { AlertTriangle } from "lucide-react";
import { useStore } from "@/lib/store";
import { greetingCheck, nameCheck } from "@/lib/nameCheck";
import type { Contact } from "@/lib/types";
import { toast } from "@/components/ui";
import { cn } from "@/lib/util";

/**
 * "The saved name and the address disagree" (owner, 2026-12-16: Seamus McMorrow saved as "Sean"), with the two fixes:
 * use the address's name, or say the saved name is right. Also flags a draft that greets someone else ("Hi Sean").
 * `compact` = one short amber line for lists (the full text in its tooltip).
 */
export function NameWarning({ c, compact, className }: { c: Contact; compact?: boolean; className?: string }) {
  const update = useStore((s) => s.updateContact);
  const issue = nameCheck(c);
  const body = c.followUpDraft?.body ?? c.draft?.body ?? "";
  const greets = body ? greetingCheck(body, c) : undefined;
  if (!issue && !greets) return null;
  const fixName = () => {
    if (!issue) return;
    const before = { name: c.name, firstName: c.firstName, lastName: c.lastName };
    const first = issue.kind === "first" ? issue.suggest.first : c.firstName || c.name.split(" ")[0];
    const name = `${first} ${issue.suggest.last}`;
    update(c.id, { name, firstName: first, lastName: issue.suggest.last }, { at: new Date().toISOString(), type: "note", note: `Name changed from "${before.name}" to "${name}" (it didn't match ${c.email})` });
    toast.ok(`Saved as ${name}.${c.draft || c.followUpDraft ? " Redraft their email so it greets them right." : ""}`, [{ label: "Undo", onClick: () => update(c.id, before) }]);
  };
  const keep = () => update(c.id, { nameOk: c.email.trim().toLowerCase() });
  const text = [issue?.text, greets && `The draft says "Hi ${greets}".`].filter(Boolean).join(" ");
  if (compact)
    return (
      <span className={cn("inline-flex items-center gap-1 text-[12px] text-amber", className)} title={text}>
        <AlertTriangle className="size-3" aria-hidden="true" />
        {issue?.kind === "first" ? `Name? Address says ${issue.suggest.first}` : greets ? `Draft says "Hi ${greets}"` : `Last name? ${issue!.suggest.last}`}
      </span>
    );
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber/40 bg-amber-soft/40 px-3 py-2 text-[12.5px]", className)} role="status">
      <AlertTriangle className="size-4 shrink-0 text-amber" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-ink-2">{text}</span>
      {issue && (
        <button type="button" onClick={fixName} className="font-medium text-brass-ink hover:underline">
          Use {issue.kind === "first" ? `${issue.suggest.first} ${issue.suggest.last}` : `${c.firstName || c.name.split(" ")[0]} ${issue.suggest.last}`}
        </button>
      )}
      {issue && (
        <button type="button" onClick={keep} className="text-muted hover:text-ink hover:underline">
          The saved name is right
        </button>
      )}
    </div>
  );
}
