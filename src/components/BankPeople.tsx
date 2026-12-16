"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import Link from "@/components/Link";
import { regionInfo, STATUS_LABEL, type Contact } from "@/lib/types";
import { teamOf } from "@/lib/locationTeam";
import { cn } from "@/lib/util";
import { EditContactButton } from "./EditContact";
import { lastTouch, OffSheetHere, order, PersonMenu } from "./BankDetail";
import type { BankView } from "./useBankViews";

/**
 * Everyone at a bank in one table (owner, 2026-12-15: the bank page had "too much info"; the desks above now list
 * everyone you're working with, so this is the reference list: folded by default, passed-on people included and
 * greyed). Each row's ⋯ = Done by hand / Not them / Mark live / Move on now / Bring back (BankDetail#PersonMenu).
 */
export function BankPeople({ v }: { v: BankView }) {
  const [open, setOpen] = useState(false);
  const people = [...v.r.allContacts].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
  return (
    <section className="min-w-0 self-start rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-subtle">
        {open ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
        <Users className="size-[18px] text-muted" aria-hidden="true" />
        <h2 className="text-[14px] font-semibold text-ink">Everyone at {v.r.name}</h2>
        <span className="num text-[12px] text-muted">{people.length}</span>
      </button>
      <OffSheetHere bank={v.r.name} className="mx-4 mb-3" />
      {open &&
        (people.length ? (
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-[13px]">
              <thead className="bg-subtle text-left text-[12px] text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-1.5 font-semibold">Name</th>
                  <th className="px-2 py-1.5 font-semibold">Office · team</th>
                  <th className="px-2 py-1.5 font-semibold">Status</th>
                  <th className="px-2 py-1.5 font-semibold">Last</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {people.map((c) => (
                  <tr key={c.id} className={cn(c.status === "ignored" && "text-muted")}>
                    <td className="px-4 py-1.5">
                      <span className="inline-flex items-center gap-0.5">
                        <Link href={`/person?id=${encodeURIComponent(c.id)}`} className={cn("font-medium hover:underline", c.status === "ignored" ? "text-muted" : "text-ink hover:text-brass-ink")}>
                          {c.name}
                        </Link>
                        <EditContactButton id={c.id} name={c.name} />
                      </span>
                      <div className="truncate text-[12px] text-muted">{c.position || c.email || "no email"}</div>
                    </td>
                    <td className="px-2 py-1.5 text-ink-2">{placeTeam(c)}</td>
                    <td className="px-2 py-1.5">{c.status === "ignored" ? "Passed on" : STATUS_LABEL[c.status]}</td>
                    <td className="num px-2 py-1.5 text-[12px] text-muted">{lastTouch(c)}</td>
                    <td className="px-1 py-1.5">
                      <PersonMenu c={c} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="border-t border-line px-4 py-3 text-[13px] text-muted">Nobody found here yet.</p>
        ))}
    </section>
  );
}

const placeTeam = (c: Contact) => [c.region !== "Other" ? regionInfo(c.region).short : c.location, teamOf(c)].filter(Boolean).join(" · ") || "—";
