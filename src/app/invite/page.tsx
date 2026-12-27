"use client";

import Link from "@/components/Link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Contact } from "@/lib/types";
import { CallInvite, repliedToSchedule } from "@/components/Scheduling";
import { Input } from "@/components/ui";

/**
 * Send a calendar invite (owner, 2026-12-24: "functionality to send a calendar invite in the proper IB format", on
 * the phone home and the computer). Pick who (people who replied and still need a call first), then the same invite
 * form as a person's page: their time zone, phone, date and time, and a preview of the event in your format
 * ("Nathan <> Rohan Coffee Chat" / "Nathan (425-…) to call Rohan (415-…) at 2:30 PM PT"; Settings → Email →
 * Scheduling). ?id=<contact> opens straight on the form; &at=<ISO>&tz=<zone> fills in the time (Smart reply).
 */
export default function InvitePage() {
  return (
    <Suspense>
      <Invite />
    </Suspense>
  );
}

function Invite() {
  // useSearchParams, not window.location: a link inside the app draws the page before the address bar changes.
  const params = useSearchParams();
  const contacts = useStore((s) => s.contacts);
  const [id, setId] = useState(() => params.get("id") ?? "");
  const [done, setDone] = useState(false);
  const [agreed] = useState(() => {
    const at = params.get("at") ?? "";
    const tz = params.get("tz") ?? "";
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz || "none" });
    } catch {
      return undefined;
    }
    return Number.isNaN(Date.parse(at)) ? undefined : { id: params.get("id"), at, tz };
  });
  const c = contacts.find((x) => x.id === id);
  const waiting = useMemo(() => repliedToSchedule(contacts), [contacts]);
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const hits = t ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(t)).slice(0, 12) : waiting;

  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-2">
        {c && (
          <button type="button" onClick={() => (setId(""), setDone(false))} aria-label="Back" className="-ml-2 grid size-11 shrink-0 place-items-center text-muted">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <h1 className="text-[22px] leading-tight font-bold text-ink">{c ? `Invite ${c.firstName || c.name.split(" ")[0]}` : "Calendar invite"}</h1>
      </div>
      {c ? (
        done ? (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <p className="rounded-xl border border-line bg-green-soft p-4 text-[15px] text-ink">Done. It&apos;s on your calendar{c.call?.invited ? ` and ${c.name} was emailed the invite` : ""}.</p>
            <Link href="/" className="flex min-h-12 items-center justify-center rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink">
              Back home
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-panel p-4">
            <CallInvite c={c} initial={agreed?.id === c.id ? agreed : undefined} onClose={() => setDone(true)} />
          </div>
        )
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <div className="relative">
            <Search className="absolute top-3.5 left-3 size-4 text-muted" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or bank" aria-label="Who is the invite for" className="h-12 pl-9 text-[16px]" />
          </div>
          {!t && <h2 className="text-[13px] font-semibold text-muted">Replied, no call set up yet</h2>}
          <People list={hits} onPick={(x) => setId(x.id)} empty={t ? "Nobody by that name." : "Nobody's waiting on a call. Search above for anyone else."} />
        </div>
      )}
    </div>
  );
}

function People({ list, onPick, empty }: { list: Contact[]; onPick: (c: Contact) => void; empty: string }) {
  if (!list.length) return <p className="rounded-xl border border-line bg-panel px-4 py-3 text-[14px] text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
      {list.map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => onPick(c)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-hover">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium text-ink">{c.name}</span>
              <span className="block truncate text-[12.5px] text-muted">{[c.bank, c.position].filter(Boolean).join(" · ")}</span>
            </span>
            <ChevronRight className="size-4 text-muted" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
