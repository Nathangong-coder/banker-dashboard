"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, UserPlus } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { deskChoices, deskId, deskLabel, type Desk } from "@/lib/bankDesks";
import { blocker, deskPlace, includeByDefault, parseBulk, pickDesk, reviewRows, type BulkRow } from "@/lib/bulkContacts";
import type { Contact } from "@/lib/types";
import type { BankView } from "./useBankViews";
import { Button, Checkbox, Input, Select, Textarea, toast } from "./ui";

const OFFICES = ["SF", "LA", "NY", "Texas", "CHI"];
const NO_DESK = "";
/** Opens the box when the page is already showing (a link to `#add-people` on the same page). */
export const OPEN_EVENT = "coverage:add-people";

type Override = { name?: string; email?: string; title?: string; desk?: string; include?: boolean };

const deskFrom = (id: string): Desk | null => {
  if (!id) return null;
  const [office, team] = id.split("|");
  return { office, team: team ?? "" };
};

/**
 * "Add people" under a bank's desks (owner, 2026-12-04: "bulk-create contacts based on their emails (I can also type
 * their names)… under the bank desks, making it easier to assign desks"). Paste addresses and / or names, one per line
 * (lib/bulkContacts.ts reads them), review: name (guessed from first.last addresses, else typed), title, desk, and
 * who's already here (unticked, with why), then Add: each goes through actions.ts#addManualContact (a row on the
 * bank's tab when a spreadsheet is open), office / team marked as set by you. Typed addresses count as checked, so
 * they land in that desk's "Ready to email". Undo on the toast removes them again. Opens from `/bank?key=…#add-people`.
 */
export function BulkAddPeople({ v }: { v: BankView }) {
  const contacts = useStore((s) => s.contacts);
  const hasWorkbook = useStore((s) => !!s.workbook);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [ov, setOv] = useState<Record<string, Override>>({});
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // `#add-people` (or the Add contact form's "paste them on its page" link, which fires OPEN_EVENT) opens the box.
  useEffect(() => {
    const show = () => {
      setOpen(true);
      requestAnimationFrame(() => box.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    };
    const go = () => {
      if (window.location.hash === "#add-people") show();
    };
    const first = requestAnimationFrame(go);
    window.addEventListener("hashchange", go);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("hashchange", go);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, []);

  // The bank's name as your contacts there spell it (so the row lands on the right tab), else the firm's name.
  const bank = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of v.r.allContacts) if (c.bank) n.set(c.bank, (n.get(c.bank) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? v.r.name;
  }, [v.r]);
  const options = useMemo(() => {
    const list: Desk[] = [];
    const add = (d: Desk) => {
      if (d.office && !list.some((x) => deskId(x) === deskId(d))) list.push(d);
    };
    v.desks.forEach(add);
    deskChoices(v.deskBase, v.r.allContacts, OFFICES).forEach(add);
    return list;
  }, [v]);
  const [forAll, setForAll] = useState(() => {
    const d = v.tally.desks.find((x) => x.open > 0)?.desk ?? v.desks[0] ?? options[0];
    return d ? deskId(d) : NO_DESK;
  });

  const entries = useMemo(() => parseBulk(text), [text]);
  const rows = useMemo(() => {
    const applied = entries.map((e) => {
      const o = ov[e.key];
      return o ? { ...e, name: o.name ?? e.name, nameFrom: o.name !== undefined ? ("typed" as const) : e.nameFrom, email: o.email ?? e.email, title: o.title ?? e.title } : e;
    });
    return reviewRows(applied, bank, contacts);
  }, [entries, ov, bank, contacts]);
  const fallback = deskFrom(forAll);
  const deskOf = (r: BulkRow) => {
    const o = ov[r.key]?.desk;
    if (o !== undefined) return o;
    const d = pickDesk(r, options, fallback);
    return d ? deskId(d) : NO_DESK;
  };
  const included = (r: BulkRow) => ov[r.key]?.include ?? includeByDefault(r);
  const ready = rows.filter((r) => included(r) && !blocker(r));
  const counts = {
    dup: rows.filter((r) => r.dup).length,
    noName: rows.filter((r) => included(r) && !r.error && !r.name.trim()).length,
    bad: rows.filter((r) => r.error).length,
  };
  // Desks rows point at that aren't one of the bank's (an office written on the line).
  const allDesks = [...options];
  for (const r of rows) {
    const d = deskFrom(deskOf(r));
    if (d && !allDesks.some((x) => deskId(x) === deskId(d))) allDesks.push(d);
  }
  const set = (key: string, patch: Override) => setOv((m) => ({ ...m, [key]: { ...m[key], ...patch } }));

  const add = async () => {
    if (!ready.length) return;
    setBusy(true);
    try {
      const { addManualContact } = await import("@/lib/actions");
      const added: { c: Contact; desk: Desk | null; key: string }[] = [];
      const failed: string[] = [];
      for (const r of ready) {
        const desk = deskFrom(deskOf(r));
        const place = deskPlace(desk?.office ?? "");
        try {
          const c = addManualContact(
            { name: r.name, bank, linkedin: "", email: r.email, position: r.title, location: place.location, team: desk?.team ?? "", region: place.region, comment: "" },
            hasWorkbook,
          );
          added.push({ c, desk, key: r.key });
        } catch (e) {
          failed.push(`${r.name || r.email}: ${(e as Error).message}`);
        }
      }
      const at = new Date().toISOString();
      if (added.length)
        useStore.getState().updateContacts(
          added.map(({ c, desk }) => ({
            id: c.id,
            patch: { ...(desk?.office ? { regionSource: "manual" as const } : {}), ...(desk?.team ? { teamSource: "manual" as const } : {}) },
            event: { at, type: "note" as const, note: `Added from a pasted list on the ${v.r.name} page${desk ? ` (${deskLabel(desk)})` : ""}` },
          })),
        );
      if (failed.length) toast.err(`Not added: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? ` (+${failed.length - 3} more)` : ""}`);
      if (added.length) {
        const ids = added.map((x) => x.c.id);
        const noEmail = added.filter((x) => !x.c.email).map((x) => x.c.id);
        const n = added.length;
        toast.ok(`Added ${n} ${n === 1 ? "person" : "people"} at ${v.r.name}.${hasWorkbook ? " Each has a row on the bank's tab: save the spreadsheet to write them." : ""}`, [
          {
            label: "Undo",
            onClick: () => {
              useStore.getState().deleteContacts(ids, { rows: false });
              toast.info(`Removed the ${n} you just added.`);
            },
          },
          ...(noEmail.length
            ? [
                {
                  label: `Find ${noEmail.length} email${noEmail.length === 1 ? "" : "s"}`,
                  onClick: () => {
                    void import("@/lib/actions")
                      .then(({ enrichContacts }) => enrichContacts(noEmail))
                      .then((r) => toast.ok(`Found ${r.found} of ${r.attempted} emails.${r.errors[0] ? ` ${r.errors[0]}` : ""}`))
                      .catch((e) => toast.err((e as Error).message));
                  },
                },
              ]
            : []),
        ]);
        // Keep the lines with someone not added (left out, already here, no name) so nothing typed is lost.
        const done = new Set(added.map((x) => x.key));
        const keepLines = new Set(entries.filter((e) => !done.has(e.key)).map((e) => e.line));
        setText(
          text
            .split(/\r?\n/)
            .filter((_, i) => keepLines.has(i + 1))
            .join("\n"),
        );
        setOv((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !done.has(k))));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="add-people" ref={box} className="scroll-mt-28 border-t border-line">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-hover">
        {open ? <ChevronDown className="size-3.5 text-muted" aria-hidden="true" /> : <ChevronRight className="size-3.5 text-muted" aria-hidden="true" />}
        <UserPlus className="size-4 text-muted" aria-hidden="true" />
        <span className="text-[13px] font-semibold text-ink">Add people</span>
        <span className="truncate text-[12px] text-muted">Paste emails or names, one per line, and pick their desk</span>
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
            <label className="block">
              <span className="mb-1 block text-[12px] text-muted">Emails and / or names</span>
              <Textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={"jane.doe@firm.com\nJohn Roe <john.roe@firm.com>\nAnn Lee, ann.lee@firm.com, Analyst, NY Generalist\nPriya Shah"}
                spellCheck={false}
              />
              <span className="mt-1 block text-[11.5px] text-muted">Office / team words on a line (&ldquo;SF Tech&rdquo;) pick that person&apos;s desk. A Gmail To: line works too.</span>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-muted">Desk for all</span>
              <Select className="w-full" value={forAll} onChange={(e) => setForAll(e.target.value)}>
                {options.map((d) => (
                  <option key={deskId(d)} value={deskId(d)}>
                    {deskLabel(d)}
                  </option>
                ))}
                <option value={NO_DESK}>No desk (set later)</option>
              </Select>
              <span className="mt-1 block text-[11.5px] text-muted">Change any row below.</span>
            </label>
          </div>

          {rows.length > 0 && (
            <>
              <div className="overflow-x-auto rounded border border-line">
                <table className="w-full min-w-[720px] text-[12.5px]">
                  <thead className="bg-subtle text-left text-[12px] font-semibold text-muted">
                    <tr>
                      <th className="w-8 px-2 py-1.5">
                        <Checkbox
                          checked={rows.length > 0 && rows.every(included)}
                          onChange={(x) => setOv((m) => Object.fromEntries(rows.map((r) => [r.key, { ...m[r.key], include: x }])))}
                          label="Pick all"
                        />
                      </th>
                      <th className="px-2 py-1.5">Name</th>
                      <th className="px-2 py-1.5">Email</th>
                      <th className="px-2 py-1.5">Title</th>
                      <th className="px-2 py-1.5">Desk</th>
                      <th className="px-2 py-1.5">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const why = blocker(r);
                      const on = included(r);
                      return (
                        <tr key={r.key} className={on ? "border-t border-line" : "border-t border-line text-muted"}>
                          <td className="px-2 py-1">
                            <Checkbox checked={on} onChange={(x) => set(r.key, { include: x })} label={`Add ${r.name || r.email}`} />
                          </td>
                          <td className="px-2 py-1">
                            <Input
                              className={r.nameFrom === "email" ? "h-7 italic" : "h-7"}
                              value={r.name}
                              placeholder="Type their name"
                              aria-invalid={on && !r.name.trim()}
                              title={r.nameFrom === "email" ? "Read from the address: check it" : undefined}
                              onChange={(e) => set(r.key, { name: e.target.value })}
                            />
                          </td>
                          <td className="px-2 py-1">
                            <Input className="h-7" type="email" value={r.email} placeholder="Find it later" aria-invalid={!!r.error} onChange={(e) => set(r.key, { email: e.target.value })} />
                          </td>
                          <td className="px-2 py-1">
                            <Input className="h-7" value={r.title} placeholder="Analyst" onChange={(e) => set(r.key, { title: e.target.value })} />
                          </td>
                          <td className="px-2 py-1">
                            <Select className="h-7 w-full" value={deskOf(r)} onChange={(e) => set(r.key, { desk: e.target.value })} aria-label={`Desk for ${r.name || r.email}`}>
                              {allDesks.map((d) => (
                                <option key={deskId(d)} value={deskId(d)}>
                                  {deskLabel(d)}
                                </option>
                              ))}
                              <option value={NO_DESK}>No desk</option>
                            </Select>
                          </td>
                          <td className="px-2 py-1 text-[12px]">
                            {r.error ? (
                              <span className="text-red">{r.error}</span>
                            ) : r.dup ? (
                              <span className="text-amber">
                                {r.dup.reason}
                                {r.dup.id && (
                                  <>
                                    {" · "}
                                    <Link href={`/person?id=${encodeURIComponent(r.dup.id)}`} className="text-brass-ink hover:underline">
                                      Open
                                    </Link>
                                  </>
                                )}
                              </span>
                            ) : on && why ? (
                              <span className="text-red">{why}</span>
                            ) : r.warning ? (
                              <span className="text-amber">{r.warning}</span>
                            ) : r.nameFrom === "email" ? (
                              <span className="text-muted">Name read from the address</span>
                            ) : (
                              <span className="text-muted">Line {r.line}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" loading={busy} disabled={!ready.length} icon={<UserPlus className="size-3.5" />} onClick={() => void add()}>
                  Add {ready.length} {ready.length === 1 ? "person" : "people"}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setText("");
                    setOv({});
                  }}
                >
                  Clear
                </Button>
                <span className="num text-[12px] text-muted">
                  {rows.length} read
                  {counts.dup ? ` · ${counts.dup} already here` : ""}
                  {counts.noName ? ` · ${counts.noName} need${counts.noName === 1 ? "s" : ""} a name` : ""}
                  {counts.bad ? ` · ${counts.bad} with a bad address` : ""}
                  {hasWorkbook ? " · each gets a row on the bank's tab" : ""}
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
