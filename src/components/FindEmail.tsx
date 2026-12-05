"use client";

import { useMemo, useState } from "react";
import { create } from "zustand";
import { KeyRound, Search, ShieldCheck, UserPlus } from "lucide-react";
import Link from "@/components/Link";
import { useStore } from "@/lib/store";
import { usableKeys } from "@/lib/keys";
import { askSignIn } from "@/lib/session";
import { emailAcceptedOnly, emailVerified } from "@/lib/outreach";
import { detectRegion } from "@/lib/region";
import { anywayPatch, creditNote, enrichPatch, keysLine, lineFor, lookupPerson, outcomeOf, parseLookup, rowActions, statusWord, trackedMatch, verifiedPatch, type EnrichResult, type FindSource, type Outcome } from "@/lib/emailFind";
import { acceptAddress, domainFor, lookupEmails, personFor, saveResult, verifyAndSave } from "@/lib/emailFindRun";
import type { Contact } from "@/lib/types";
import { Button, Field, Input, Modal, Textarea, toast } from "./ui";

/**
 * Finding emails, made easy to see and refine (owner, 2026-12-04: "hard for me to go from name / LinkedIn to the
 * email… call Apollo's API directly, with multiple keys"). Rules: lib/emailFind.ts; calls: lib/emailFindRun.ts.
 * - `FindEmailInline`: the person page's "Find email" under the Email field (outcome in words, Use it anyway, Check it
 *   with Hunter, Try again with a LinkedIn link / spelling / the firm's domain).
 * - `openEmailFinder` + `EmailFinderHost` (mounted in Shell): the "Find emails" box for many people at once, opened
 *   from Spreadsheet → Contacts, a bank's desk "Need an email" list and + New.
 */

/** "4 Apollo keys · 1 Hunter key · Manage keys" (the vault on Settings → Data, several keys per service). */
export function KeysNote({ className = "" }: { className?: string }) {
  const apollo = useStore((s) => usableKeys(s.settings, "apollo").length);
  const hunter = useStore((s) => usableKeys(s.settings, "hunter").length);
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted ${className}`}>
      <KeyRound className="size-3.5" aria-hidden="true" />
      <span className="num">{keysLine({ apollo, hunter })}</span>
      <span aria-hidden="true">·</span>
      <Link href="/settings?tab=data#apollo" className="font-medium text-brass-ink hover:underline">
        {apollo || hunter ? "Manage keys" : "Add a key"}
      </Link>
    </span>
  );
}

const useHunter = () => useStore((s) => usableKeys(s.settings, "hunter").length > 0);
const SOURCE: Record<FindSource, string> = { apollo: "Apollo", hunter: "Hunter" };

const ready = (what: string) => {
  if (askSignIn(what)) return false;
  const s = useStore.getState().settings;
  if (!usableKeys(s, "apollo").length && !usableKeys(s, "hunter").length) {
    toast.err("Add an Apollo or Hunter API key first.", [{ label: "Add a key", href: "/settings?tab=data#apollo" }]);
    return false;
  }
  return true;
};

// ---- Person page ----------------------------------------------------------------------------------------------------

type Refine = { linkedin: string; firstName: string; lastName: string; domain: string };

/**
 * "Find email" under a person's Email field, when there's no address or it isn't verified. A verified match is saved
 * at once (as Find emails always did); anything else is said in words with what you can do about it.
 */
export function FindEmailInline({ c }: { c: Contact }) {
  const hunter = useHunter();
  const [busy, setBusy] = useState<"find" | "verify" | null>(null);
  const [out, setOut] = useState<{ o: Outcome; r: EnrichResult } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [refining, setRefining] = useState(false);
  const [refine, setRefine] = useState<Refine>({ linkedin: "", firstName: "", lastName: "", domain: "" });
  const verified = !!c.email && emailVerified(c);
  const accepted = emailAcceptedOnly(c);
  if (verified && !out) return null;

  const refined = (): Partial<Contact> => (refine.linkedin.trim() && !c.linkedin ? { linkedin: refine.linkedin.trim() } : {});
  const find = async () => {
    if (!ready("find emails")) return;
    setBusy("find");
    setSaid(null);
    try {
      const { results, errors } = await lookupEmails([personFor(c, refine)]);
      const r = results.get(c.id);
      if (!r) throw new Error(errors[0] ?? "No answer from the lookup.");
      const o = outcomeOf(r);
      setOut({ o, r });
      if (r.email) {
        saveResult(c.id, r);
        if (refined().linkedin) useStore.getState().updateContact(c.id, refined());
        setSaid(`Saved ${r.email} (${SOURCE[r.source ?? "apollo"]}, verified).`);
        setRefining(false);
      } else if (o.state !== "unverified") setRefining(true);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const anyway = () => {
    if (!out?.o.email) return;
    acceptAddress(c.id, { email: out.o.email, source: out.o.source ?? "apollo", status: out.o.status }, refined());
    setSaid(`Using ${out.o.email}. Not verified: drafts warn about it, and a bounce means it was a wrong guess.`);
  };
  const verify = async (email: string) => {
    if (askSignIn("check addresses")) return;
    setBusy("verify");
    try {
      const v = await verifyAndSave(c.id, email, refined());
      setSaid(v.ok ? `${v.text}. Saved.` : v.text);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const acts = out ? rowActions(out.o, { tracked: true, hunter }) : [];
  return (
    <div className="mt-1 grid gap-1.5">
      {c.email && !verified && (
        <p className={accepted ? "text-[12px] text-amber" : "text-[12px] text-red"}>
          Not verified ({c.emailSource ?? "unknown"}: {statusWord(c.emailStatus)}).{accepted ? " You chose to use it anyway." : " No drafts until it is."}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" icon={<Search className="size-3.5" />} loading={busy === "find"} disabled={!!busy} onClick={() => void find()} title="Apollo first, then Hunter. Uses about 1 Apollo credit.">
          {out ? "Look up again" : "Find email"}
        </Button>
        {c.email && !verified && hunter && !out && (
          <Button size="sm" variant="ghost" icon={<ShieldCheck className="size-3.5" />} loading={busy === "verify"} disabled={!!busy} onClick={() => void verify(c.email)} title="Hunter's email verifier: 1 Hunter credit">
            Check it with Hunter
          </Button>
        )}
      </div>
      {out && (
        <div className="rounded border border-line bg-subtle px-2.5 py-2 text-[12px]">
          <p className={out.o.state === "found" ? "text-green" : out.o.state === "unverified" ? "text-amber" : "text-ink-2"}>{out.o.text}</p>
          {out.o.steps.length > 1 && (
            <ul className="mt-1 list-disc pl-4 text-muted">
              {out.o.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
          {said && <p className="mt-1 font-medium text-ink">{said}</p>}
          {!said && acts.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {acts.includes("anyway") && out.o.email && (
                <Button size="sm" onClick={anyway}>
                  Use it anyway
                </Button>
              )}
              {acts.includes("verify") && out.o.email && (
                <Button size="sm" variant="ghost" icon={<ShieldCheck className="size-3.5" />} loading={busy === "verify"} disabled={!!busy} onClick={() => void verify(out.o.email!)} title="Hunter's email verifier: 1 Hunter credit">
                  Check it with Hunter
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {!out && said && <p className="text-[12px] text-ink-2">{said}</p>}
      {out && out.o.state !== "found" && (
        <button type="button" onClick={() => setRefining(!refining)} aria-expanded={refining} className="justify-self-start text-[12px] font-medium text-brass-ink hover:underline">
          Try again with…
        </button>
      )}
      {refining && out && out.o.state !== "found" && (
        <div className="grid gap-2 rounded border border-line px-2.5 py-2">
          <Field label="Their LinkedIn link">
            <Input className="h-7" value={refine.linkedin} placeholder={c.linkedin || "linkedin.com/in/…"} onChange={(e) => setRefine({ ...refine, linkedin: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="First name">
              <Input className="h-7" value={refine.firstName} placeholder={c.firstName} onChange={(e) => setRefine({ ...refine, firstName: e.target.value })} />
            </Field>
            <Field label="Last name">
              <Input className="h-7" value={refine.lastName} placeholder={c.lastName} onChange={(e) => setRefine({ ...refine, lastName: e.target.value })} />
            </Field>
          </div>
          <Field label="The firm's email domain" hint="What comes after @ in their colleagues' addresses.">
            <Input className="h-7" value={refine.domain} placeholder="gs.com" onChange={(e) => setRefine({ ...refine, domain: e.target.value })} />
          </Field>
          <Button size="sm" variant="primary" className="justify-self-start" icon={<Search className="size-3.5" />} loading={busy === "find"} disabled={!!busy || !Object.values(refine).some((v) => v.trim())} onClick={() => void find()}>
            Run again
          </Button>
        </div>
      )}
      <KeysNote />
    </div>
  );
}

// ---- The "Find emails" box ------------------------------------------------------------------------------------------

const useFinder = create<{ open: boolean; text: string; bank: string; nonce: number }>(() => ({ open: false, text: "", bank: "", nonce: 0 }));

/** Open the box, pre-filled with these tracked people (one line each) and / or text; `bank` = the bank for lines without one. */
export function openEmailFinder(opts: { ids?: string[]; text?: string; bank?: string } = {}) {
  const contacts = useStore.getState().contacts;
  const lines = (opts.ids ?? []).map((id) => contacts.find((c) => c.id === id)).filter((c): c is Contact => !!c).map(lineFor);
  useFinder.setState((s) => ({ open: true, text: [...lines, opts.text ?? ""].filter(Boolean).join("\n"), bank: opts.bank ?? "", nonce: s.nonce + 1 }));
}

export function EmailFinderHost() {
  const open = useFinder((s) => s.open);
  const nonce = useFinder((s) => s.nonce);
  const close = () => useFinder.setState({ open: false });
  return (
    <Modal open={open} onClose={close} title="Find emails" wide>
      {open && <EmailFinderBox key={nonce} />}
    </Modal>
  );
}

type RowState = { r: EnrichResult; o: Outcome; done?: string; note?: string; chosen?: { email: string; source: FindSource; status?: string; accepted: boolean } };

function EmailFinderBox() {
  const contacts = useStore((s) => s.contacts);
  const hasWorkbook = useStore((s) => !!s.workbook);
  const apollo = useStore((s) => usableKeys(s.settings, "apollo").length);
  const hunter = useStore((s) => usableKeys(s.settings, "hunter").length);
  const [text, setText] = useState(() => useFinder.getState().text);
  const [bank, setBank] = useState(() => useFinder.getState().bank);
  const [state, setState] = useState<Record<string, RowState>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const rows = useMemo(
    () =>
      parseLookup(text).map((e) => {
        const c = trackedMatch(e, contacts);
        // A line's own firm / domain win; else the tracked person's, the box's bank, and the domain Coverage knows for it.
        const lp = lookupPerson(e, c, { bank, domain: (b) => domainFor(b, c?.region) });
        return { e, c, person: lp.person ? { ...lp.person, id: e.key } : undefined, why: lp.why };
      }),
    [text, contacts, bank],
  );
  const toRun = rows.filter((x) => x.person && !state[x.e.key]);
  const set = (key: string, patch: Partial<RowState>) => setState((m) => ({ ...m, [key]: { ...m[key], ...patch } }));

  const run = async () => {
    if (!toRun.length || !ready("find emails")) return;
    setBusy("run");
    setProgress({ done: 0, total: toRun.length });
    try {
      const { results, errors } = await lookupEmails(
        toRun.map((x) => x.person!),
        (done, total) => setProgress({ done, total }),
      );
      const next: Record<string, RowState> = {};
      let saved = 0;
      for (const x of toRun) {
        const r = results.get(x.e.key);
        if (!r) continue;
        const o = outcomeOf(r);
        const row: RowState = { r, o };
        // Same rule as Find emails always had: a verified address on someone you track is saved without a click.
        if (r.email && x.c) {
          saveResult(x.c.id, r);
          if (x.e.linkedin && !x.c.linkedin) useStore.getState().updateContact(x.c.id, { linkedin: x.e.linkedin });
          row.done = "Saved";
          saved++;
        }
        next[x.e.key] = row;
      }
      setState((s) => ({ ...s, ...next }));
      if (errors.length) toast.err(errors[0], /key|credit/i.test(errors[0]) ? [{ label: "Manage keys", href: "/settings?tab=data#apollo" }] : undefined);
      const found = Object.values(next).filter((x) => x.r.email).length;
      toast.ok(`Found ${found} verified of ${Object.keys(next).length}.${saved ? ` Saved ${saved} on people you track.` : ""}`);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const anyway = (x: (typeof rows)[number], st: RowState) => {
    if (!st.o.email) return;
    const cand = { email: st.o.email, source: st.o.source ?? ("apollo" as const), status: st.o.status };
    if (x.c) {
      acceptAddress(x.c.id, cand);
      set(x.e.key, { done: "Using it (not verified)" });
    } else set(x.e.key, { chosen: { ...cand, accepted: true }, note: "Add them to use it" });
  };
  const verify = async (x: (typeof rows)[number], st: RowState) => {
    if (!st.o.email || askSignIn("check addresses")) return;
    setBusy(x.e.key);
    try {
      // Saved on someone you track when valid; for someone new it's kept for Add.
      const v = await verifyAndSave(x.c?.id, st.o.email);
      if (!v.ok) set(x.e.key, { note: v.text });
      else if (x.c) set(x.e.key, { done: "Checked by Hunter: saved", note: v.text });
      else set(x.e.key, { chosen: { email: st.o.email, source: "hunter", status: v.emailStatus, accepted: false }, note: v.text });
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  /** Add someone you don't track yet (with the verified / chosen address, else none). */
  const add = async (x: (typeof rows)[number], st: RowState): Promise<boolean> => {
    const name = x.e.name || st.r.name || "";
    const firm = x.e.bank || bank || st.r.firm || "";
    if (!name || !firm) {
      set(x.e.key, { note: !name ? "Type their name on the line to add them" : "Add their bank on the line to add them" });
      return false;
    }
    try {
      const { addManualContact } = await import("@/lib/actions");
      const c = addManualContact({ name, bank: firm, linkedin: x.e.linkedin || st.r.linkedin || "", email: "", position: st.r.title ?? "", location: "", team: "", region: detectRegion(st.r.location ?? ""), comment: "" }, hasWorkbook);
      const email = st.r.email ? enrichPatch(c, st.r) : st.chosen ? (st.chosen.accepted ? anywayPatch(st.chosen) : verifiedPatch(st.chosen.email, st.chosen.status ?? "valid")) : {};
      useStore.getState().updateContact(c.id, { ...email, headline: st.r.headline }, { at: new Date().toISOString(), type: "note", note: `Added from Find emails${"email" in email ? ` with ${email.email}` : ""}` });
      set(x.e.key, { done: `Added${"email" in email ? "" : " (no email)"}` });
      return true;
    } catch (e) {
      set(x.e.key, { note: (e as Error).message });
      return false;
    }
  };
  const addable = rows.filter((x) => !x.c && state[x.e.key] && !state[x.e.key].done && (state[x.e.key].r.email || state[x.e.key].chosen));
  const addAll = async () => {
    setBusy("add");
    let n = 0;
    for (const x of addable) if (await add(x, state[x.e.key])) n++;
    setBusy(null);
    if (n) toast.ok(`Added ${n} ${n === 1 ? "person" : "people"} with their email.${hasWorkbook ? " Save the spreadsheet to write them." : ""}`);
  };

  const credits = creditNote(toRun.length, { apollo, hunter });
  return (
    <div className="grid gap-3 p-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
        <Field label="LinkedIn links and / or names, one per line" hint="“Jane Doe, Goldman Sachs” · a linkedin.com/in/… link · add “@gs.com” to say the firm's domain. Edit a line and run again to refine it.">
          <Textarea rows={6} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} placeholder={"https://www.linkedin.com/in/jane-doe-1a2b3c/\nJohn Roe, Morgan Stanley\nPriya Shah, Evercore, @evercore.com"} />
        </Field>
        <div className="grid content-start gap-2">
          <Field label="Bank for lines without one">
            <Input value={bank} placeholder="Goldman Sachs" onChange={(e) => setBank(e.target.value)} />
          </Field>
          <KeysNote />
        </div>
      </div>

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full min-w-[760px] text-[12.5px]">
            <thead className="bg-subtle text-left text-[12px] font-semibold text-muted">
              <tr>
                <th className="px-2 py-1.5">Person</th>
                <th className="px-2 py-1.5">Email</th>
                <th className="px-2 py-1.5">What happened</th>
                <th className="px-2 py-1.5 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const st = state[x.e.key];
                const acts = st ? rowActions(st.o, { tracked: !!x.c, hunter: hunter > 0 }) : [];
                const shown = st?.chosen?.email ?? st?.o.email;
                const ok = !!st?.r.email || (!!st?.chosen && !st.chosen.accepted);
                return (
                  <tr key={x.e.key} className="border-t border-line align-top">
                    <td className="px-2 py-1.5">
                      <div className="font-medium text-ink">
                        {x.c ? (
                          <Link href={`/person?id=${encodeURIComponent(x.c.id)}`} className="hover:text-brass-ink hover:underline">
                            {x.c.name}
                          </Link>
                        ) : (
                          x.e.name || st?.r.name || <span className="text-muted">Name from LinkedIn</span>
                        )}
                      </div>
                      <div className="text-[12px] text-muted">
                        {x.c ? `Tracked · ${x.c.bank}` : `New${x.e.bank || bank || st?.r.firm ? ` · ${x.e.bank || bank || st?.r.firm}` : ""}`}
                        {x.e.nameFrom === "linkedin" && !x.c ? " · name read from the link" : ""}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      {shown ? (
                        <>
                          <div className="num break-all text-ink">{shown}</div>
                          <div className={ok ? "text-[12px] text-green" : "text-[12px] text-amber"}>
                            {ok ? "Verified" : st?.chosen?.accepted ? "Not verified · your call" : "Not verified"} · {SOURCE[st?.chosen?.source ?? st?.o.source ?? "apollo"]}
                          </div>
                        </>
                      ) : st ? (
                        <span className="text-muted">None</span>
                      ) : (
                        <span className="text-muted">{x.why ? "—" : "Not run yet"}</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-[12px]">
                      {!st ? (
                        <span className={x.why ? "text-red" : "text-muted"}>{x.why ?? `Line ${x.e.line}`}</span>
                      ) : (
                        <>
                          <span className={st.o.state === "found" ? "text-ink-2" : st.o.state === "unverified" ? "text-amber" : "text-ink-2"} title={st.o.steps.join("\n")}>
                            {st.o.state === "found" ? st.o.steps.find((s) => /verified/.test(s)) ?? st.o.text : st.o.steps.join(". ") || st.o.text}
                          </span>
                          {st.note && <div className="mt-0.5 text-ink">{st.note}</div>}
                          {acts.includes("retry") && !st.done && <div className="mt-0.5 text-muted">Edit the line (spelling, their LinkedIn link, @firm.com) and run again.</div>}
                        </>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap">
                      {st?.done ? (
                        <span className="text-[12px] font-medium text-green">{st.done}</span>
                      ) : st ? (
                        <span className="inline-flex flex-wrap justify-end gap-1">
                          {acts.includes("anyway") && !st.chosen && (
                            <Button size="sm" onClick={() => anyway(x, st)} title="Save it although it isn't verified (drafts warn about it)">
                              Use anyway
                            </Button>
                          )}
                          {acts.includes("verify") && !(st.chosen && !st.chosen.accepted) && (
                            <Button size="sm" variant="ghost" icon={<ShieldCheck className="size-3.5" />} loading={busy === x.e.key} disabled={!!busy && busy !== x.e.key} onClick={() => void verify(x, st)} title="Hunter's email verifier: 1 Hunter credit">
                              Verify with Hunter
                            </Button>
                          )}
                          {acts.includes("add") && (
                            <Button size="sm" icon={<UserPlus className="size-3.5" />} disabled={!!busy} onClick={() => void add(x, st)} title={ok || st.chosen ? "Add them to your contacts with this address" : "Add them to your contacts without an email"}>
                              {ok || st.chosen ? "Add" : "Add without email"}
                            </Button>
                          )}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Search className="size-3.5" />} loading={busy === "run"} disabled={!toRun.length || (!!busy && busy !== "run")} onClick={() => void run()}>
          {progress ? `${progress.done}/${progress.total} looked up` : `Find ${toRun.length} email${toRun.length === 1 ? "" : "s"}`}
        </Button>
        {addable.length > 0 && (
          <Button icon={<UserPlus className="size-3.5" />} loading={busy === "add"} disabled={!!busy && busy !== "add"} onClick={() => void addAll()}>
            Add {addable.length} found
          </Button>
        )}
        <span className="text-[12px] text-muted">
          {credits ||
            (toRun.length
              ? "Add an Apollo or Hunter key to look them up."
              : rows.length
                ? "Everything here has been looked up. Edit a line to run it again."
                : "Paste people above.")}
          {rows.length ? ` · ${rows.filter((x) => x.c).length} tracked, ${rows.filter((x) => !x.c).length} new` : ""}
        </span>
      </div>
    </div>
  );
}
