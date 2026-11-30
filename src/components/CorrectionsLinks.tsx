"use client";

import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import type { Contact } from "@/lib/types";
import { Button, Card, Empty, Input, Select, toast } from "./ui";

/**
 * Corrections → Referrals and → Email addresses (owner, 2026-11-29: Corrections part 2). Who referred you and to whom,
 * and which addresses belong to whom, each with where Coverage got it from and a way to change it. What you set wins:
 * a referral you remove stops counting everywhere (Bank coverage, Analytics, the 9 PM text, the Referral? cell on the
 * next save), and an address you remove is never learned again (`notAliases`).
 */
const now = () => new Date().toISOString();
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");
const REF_SOURCE = { gmail: "Found in Gmail, confirmed by you", sheet: "Ticked in your spreadsheet (date guessed)", manual: "Set by you" } as const;
const EMAIL_SOURCE = { sheet: "From your spreadsheet", apollo: "Found by Apollo", hunter: "Found by Hunter", manual: "Typed by you", gmail: "Found in your Gmail" } as const;

function PersonCell({ c }: { c: Contact }) {
  return (
    <div className="min-w-0">
      <Link href={`/person?id=${encodeURIComponent(c.id)}`} className="font-semibold text-ink hover:underline">
        {c.name}
      </Link>
      <span className="text-[12px] text-muted"> · {c.bank}</span>
    </div>
  );
}

export function ReferralsTab() {
  const contacts = useStore((s) => s.contacts);
  const update = useStore((s) => s.updateContact);
  const [adding, setAdding] = useState("");
  const referrers = useMemo(() => contacts.filter((c) => c.referral).sort((a, b) => (b.referral!.at ?? "").localeCompare(a.referral!.at ?? "")), [contacts]);
  const referred = useMemo(() => contacts.filter((c) => c.referredBy).sort((a, b) => b.referredBy!.at.localeCompare(a.referredBy!.at)), [contacts]);
  const byId = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const candidates = useMemo(() => contacts.filter((c) => !c.referral).sort((a, b) => a.name.localeCompare(b.name)), [contacts]);

  const notReferral = (c: Contact) => {
    update(c.id, { referral: undefined }, { at: now(), type: "note", note: "Not a referral (Corrections)" });
    toast.ok(`${c.name} no longer counts as a referral.`);
  };
  const addReferral = () => {
    const c = byId.get(adding);
    if (!c) return;
    update(c.id, { referral: { at: now(), source: "manual" } }, { at: now(), type: "note", note: "Referred you (set in Corrections)" });
    setAdding("");
    toast.ok(`${c.name} counts as a referral.`);
  };
  const setReferrer = (c: Contact, id: string) => {
    if (id === "") return update(c.id, { referredBy: undefined }, { at: now(), type: "note", note: "Referred by: cleared (Corrections)" });
    const r = byId.get(id);
    if (!r) return;
    update(c.id, { referredBy: { contactId: r.id, name: r.name, at: c.referredBy?.at ?? now() } }, { at: now(), type: "note", note: `Referred by ${r.name} (Corrections)` });
  };

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <span className="text-[14px] font-semibold text-ink">They referred you · {referrers.length}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <Select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Person who referred you" className="w-48">
              <option value="">Add someone…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.bank}
                </option>
              ))}
            </Select>
            <Button size="sm" icon={<Plus className="size-3.5" />} disabled={!adding} onClick={addReferral}>
              Add
            </Button>
          </div>
        </div>
        {referrers.length === 0 ? (
          <Empty title="No referrals yet" />
        ) : (
          <ul className="divide-y divide-line">
            {referrers.map((c) => {
              const r = c.referral!;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px]">
                  <div className="min-w-0 flex-1">
                    <PersonCell c={c} />
                    <div className="text-[12px] text-muted">
                      {REF_SOURCE[r.source ?? "manual"]}
                      {r.at ? ` · ${day(r.at)}` : ""}
                      {r.to?.length ? ` · to ${r.to.map((t) => t.name).join(", ")}` : ""}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => notReferral(c)}>
                    Not a referral
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <div className="border-b border-line px-4 py-2.5 text-[14px] font-semibold text-ink">People you were referred to · {referred.length}</div>
        {referred.length === 0 ? (
          <Empty title="Nobody linked to a referrer yet" />
        ) : (
          <ul className="divide-y divide-line">
            {referred.map((c) => {
              const sameBank = contacts.filter((x) => x.id !== c.id && canonBank(x.bank) === canonBank(c.bank));
              const cur = c.referredBy!;
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px]">
                  <div className="min-w-0 flex-1">
                    <PersonCell c={c} />
                    <div className="text-[12px] text-muted">Since {day(cur.at)}</div>
                  </div>
                  <label className="flex items-center gap-1.5 text-[12px] text-muted">
                    Referred by
                    <Select value={cur.contactId ?? ""} onChange={(e) => setReferrer(c, e.target.value)} aria-label={`Who referred you to ${c.name}`} className="w-44">
                      <option value="">{cur.contactId ? "Nobody" : cur.name || "Nobody"}</option>
                      {[...(cur.contactId && !sameBank.some((x) => x.id === cur.contactId) && byId.get(cur.contactId) ? [byId.get(cur.contactId)!] : []), ...sameBank].map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function AddressesTab() {
  const contacts = useStore((s) => s.contacts);
  const update = useStore((s) => s.updateContact);
  const [q, setQ] = useState("");
  const [onlyExtra, setOnlyExtra] = useState(true);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return contacts
      .filter((c) => (!onlyExtra || c.aliases?.length || c.mail?.otherPerson) && (!t || `${c.name} ${c.bank} ${c.email} ${(c.aliases ?? []).join(" ")}`.toLowerCase().includes(t)))
      .sort((a, b) => (b.aliases?.length ?? 0) - (a.aliases?.length ?? 0) || a.name.localeCompare(b.name));
  }, [contacts, q, onlyExtra]);

  const removeAlias = (c: Contact, a: string) => {
    update(c.id, { aliases: (c.aliases ?? []).filter((x) => x !== a), notAliases: [...new Set([...(c.notAliases ?? []), a.toLowerCase()])], mail: undefined }, { at: now(), type: "note", note: `${a} isn't theirs (Corrections)` });
    toast.ok(`${a} removed from ${c.name}. Coverage won't learn it again.`);
  };
  const makePrimary = (c: Contact, a: string) => {
    update(c.id, { email: a, emailSource: "manual", aliases: [...(c.aliases ?? []).filter((x) => x !== a), ...(c.email ? [c.email] : [])], mail: undefined }, { at: now(), type: "note", note: `Main address set to ${a} (Corrections)` });
  };
  const addAlias = (c: Contact, raw: string) => {
    const a = raw.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(a)) return toast.err("That doesn't look like an email address.");
    if (a === c.email.toLowerCase() || c.aliases?.includes(a)) return;
    update(c.id, { aliases: [...(c.aliases ?? []), a], notAliases: c.notAliases?.filter((x) => x !== a), mail: undefined }, { at: now(), type: "note", note: `Also writes from ${a} (Corrections)` });
  };
  const clearEmail = (c: Contact) => {
    update(c.id, { email: "", emailSource: undefined, notAliases: [...new Set([...(c.notAliases ?? []), c.email.toLowerCase()])], mail: undefined }, { at: now(), type: "note", note: `${c.email} isn't theirs (Corrections)` });
    toast.ok(`Address removed from ${c.name}.`);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <div className="w-64">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, bank or address" aria-label="Search addresses" />
        </div>
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
          <input type="checkbox" className="accent-brass-strong" checked={onlyExtra} onChange={(e) => setOnlyExtra(e.target.checked)} />
          Only people with more than one address, or one that looks wrong
        </label>
        <span className="ml-auto text-[12px] text-muted">{rows.length} people</span>
      </div>
      {rows.length === 0 ? (
        <Empty title="Everyone has one address">Turn off the filter to see everyone.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {rows.slice(0, 150).map((c) => (
            <li key={c.id} className="grid gap-2 px-4 py-2.5 text-[13px] md:grid-cols-[220px_minmax(0,1fr)]">
              <PersonCell c={c} />
              <div className="space-y-1">
                {c.email ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.email}</span>
                    <span className="text-[12px] text-muted">Main · {EMAIL_SOURCE[c.emailSource ?? "sheet"]}</span>
                    {c.mail?.otherPerson && <span className="text-[12px] text-amber">Gmail shows it as {c.mail.otherPerson}&apos;s</span>}
                    <button type="button" onClick={() => clearEmail(c)} className="text-[12px] text-red hover:underline">
                      Not theirs
                    </button>
                  </div>
                ) : (
                  <div className="text-[12px] text-muted">No main address</div>
                )}
                {(c.aliases ?? []).map((a) => (
                  <div key={a} className="flex flex-wrap items-center gap-2">
                    <span>{a}</span>
                    <span className="text-[12px] text-muted">Also theirs (learned from Gmail or added by you)</span>
                    <button type="button" onClick={() => makePrimary(c, a)} className="text-[12px] text-brass-ink hover:underline">
                      Make main
                    </button>
                    <button type="button" aria-label={`${a} isn't theirs`} onClick={() => removeAlias(c, a)} className="inline-flex items-center gap-0.5 text-[12px] text-red hover:underline">
                      <X className="size-3" /> Not theirs
                    </button>
                  </div>
                ))}
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const input = e.currentTarget.elements.namedItem("addr") as HTMLInputElement;
                    addAlias(c, input.value);
                    input.value = "";
                  }}
                >
                  <Input name="addr" placeholder="Add another address" className="h-7 w-56 text-[12px]" aria-label={`Another address for ${c.name}`} />
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
