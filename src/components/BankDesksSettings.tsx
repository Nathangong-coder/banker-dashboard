"use client";

import { useMemo, useState } from "react";
import { Search, TriangleAlert } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { Card, CardHeader, Checkbox, Input } from "./ui";
import { useBankViews, type BankView } from "./useBankViews";
import { OfficeTeamPicker, desksText, fromIds, officeOptions, pickIds, saveDeskPick, type OfficeTeams } from "./BankDeskPicker";

/**
 * Settings → Outreach rules → Offices & groups (owner, 2026-12-16): every bank you track with the office and groups
 * you're recruiting for there, in one list. The same pick as the bank page's "Desks here" and Outreach home's
 * "Pick one" (`coverage.deskPick`). A bank left on "Not picked" uses your usual desks; more than one office is warned.
 */
export function BankDesksSettings() {
  const { views } = useBankViews(true);
  const deskPick = useStore((s) => s.coverage.deskPick);
  const [q, setQ] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const rows = useMemo(() => {
    const list = views.filter((v) => !v.pe && !v.other);
    const several = (v: BankView) => !deskPick?.[v.r.key]?.length && new Set(v.desks.map((d) => d.office)).size > 1;
    return list
      .filter((v) => !q.trim() || v.r.name.toLowerCase().includes(q.trim().toLowerCase()))
      .filter((v) => !onlyOpen || several(v))
      .sort((a, b) => a.topRank - b.topRank || Number(several(b)) - Number(several(a)) || a.r.name.localeCompare(b.r.name))
      .map((v) => ({ v, several: several(v) }));
  }, [views, deskPick, q, onlyOpen]);
  const open = views.filter((v) => !v.pe && !v.other && !deskPick?.[v.r.key]?.length && new Set(v.desks.map((d) => d.office)).size > 1).length;
  return (
    <Card id="bank-desks">
      <CardHeader
        title="Offices & groups per bank"
        sub="The office and groups you're recruiting for at each bank. Most banks let you apply to one office. Outreach home, the bank pages and the Process tracker count only these."
      />
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2">
        <label className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a bank" className="h-8 w-48 pl-8" aria-label="Find a bank" />
        </label>
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <Checkbox checked={onlyOpen} onChange={setOnlyOpen} label="Only banks with more than one office" /> Only banks with more than one office ({open})
        </label>
      </div>
      <ul className="divide-y divide-line">
        {rows.map(({ v, several }) => (
          <BankRow key={v.r.key} v={v} several={several} />
        ))}
        {!rows.length && <li className="px-4 py-6 text-center text-[12.5px] text-muted">No bank matches.</li>}
      </ul>
    </Card>
  );
}

function BankRow({ v, several }: { v: BankView; several: boolean }) {
  const pick = useStore((s) => s.coverage.deskPick?.[v.r.key]);
  const value: OfficeTeams = pick?.length ? fromIds(pick) : { office: "", teams: [...new Set(v.desks.map((d) => d.team))] };
  const change = (next: OfficeTeams) => {
    // Saved as you pick: an office with at least one group; "Not picked" = your usual desks again.
    if (!next.office) return saveDeskPick(v.r.key, undefined);
    // No group ticked: the groups you usually go for there (else Generalist, pickIds' default).
    const usual = [...new Set(v.deskBase.filter((d) => d.office === next.office).map((d) => d.team))];
    saveDeskPick(v.r.key, pickIds(next.teams.length ? next : { ...next, teams: usual }));
  };
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1.5 px-4 py-2.5 md:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="min-w-0">
        <Link href={`/bank?key=${encodeURIComponent(v.r.key)}#desks`} className="block truncate text-[13px] font-semibold text-ink hover:underline">
          {v.r.name}
        </Link>
        <div className={several ? "flex items-center gap-1 text-[12px] text-amber" : "truncate text-[12px] text-muted"}>
          {several && <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />}
          {pick?.length ? "Your pick" : several ? `Several offices: ${desksText(v.desks)}` : `Usual: ${desksText(v.desks)}`}
          {v.topRank < 99 ? " · top 10" : ""}
        </div>
      </div>
      <OfficeTeamPicker value={value} onChange={change} offices={officeOptions(v)} compact />
    </li>
  );
}
