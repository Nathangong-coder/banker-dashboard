"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ExternalLink, Loader2, MailPlus, Undo2 } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader, QueueGroup } from "@/components/crm";
import { useApplyAsks } from "@/components/useApplyAsks";
import { Button, Card, Input, toast } from "@/components/ui";
import { draftApplied, markAsked, skipAsk, unskipAsk } from "@/lib/askActions";
import { asksDue, type AskPerson, type AskRow } from "@/lib/applyAsks";
import { composeApplied } from "@/lib/applyEmail";
import { askSignIn } from "@/lib/session";
import { useStore } from "@/lib/store";
import { cn, dateFormat } from "@/lib/util";

/**
 * Application emails (owner, 2027-01-01: "when I applied to a firm and need a referral from a person"): the firms you
 * applied to where nobody you know has heard it from you, one at a time. Pick who (the best one is picked), read the
 * email, put it in Gmail drafts. Nothing is sent from here. Who's due is lib/applyAsks.ts; the words lib/applyEmail.ts.
 */
const day = dateFormat("en-US", { month: "short", day: "numeric" });

export default function ApplicationEmailsPage() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}

function Page() {
  const q = useSearchParams();
  const [now] = useState(() => Date.now());
  const rows = useApplyAsks(now);
  const due = asksDue(rows);
  // undefined = nothing picked yet: the link's firm, else the first one due.
  const [picked, setPicked] = useState<string | null>(() => q.get("firm"));
  const id = q.get("id");
  const fromLink = id ? rows.find((r) => r.people.some((p) => p.c.id === id))?.key : undefined;
  const open = rows.find((r) => r.key === picked) ?? rows.find((r) => r.key === fromLink) ?? due[0];
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const take = (text: string, run: () => () => void) => setUndo({ text, run: run() });

  const of = (...s: AskRow["state"][]) => rows.filter((r) => s.includes(r.state));
  const groups: [string, AskRow[]][] = [
    ["To send", due],
    ["Told, waiting for an answer", of("waiting")],
    ["Nobody you've talked to there", of("nobody")],
    ["Done", of("done")],
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ObjectHeader icon={<MailPlus />} title="Application emails" sub="You applied: tell someone you know there and ask for a referral." />
      {undo && (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2 text-[12.5px] text-ink-2" role="status">
          {undo.text}
          <button
            type="button"
            className="ml-auto inline-flex items-center gap-1 font-medium text-brass-ink hover:underline"
            onClick={() => {
              undo.run();
              setUndo(null);
            }}
          >
            <Undo2 className="size-3.5" /> Undo
          </button>
        </div>
      )}
      {!rows.length ? (
        <Card className="px-6 py-10 text-center">
          <div className="text-[14px] font-semibold text-ink">No applications waiting on a decision.</div>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-muted">When you apply to a bank&rsquo;s summer analyst program, it shows up here with who you know there.</p>
          <Link href="/applications?tab=status&view=applied" className="mt-3 inline-block text-[13px] font-medium text-brass-ink hover:underline">
            See where you&rsquo;ve applied
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <Card className="overflow-hidden pb-1">
            {groups.map(([title, list]) =>
              list.length ? (
                <QueueGroup key={title} title={title} count={list.length}>
                  <ul className="divide-y divide-line border-y border-line">
                    {list.map((r) => (
                      <li key={r.key}>
                        <button
                          type="button"
                          aria-current={open?.key === r.key ? "true" : undefined}
                          onClick={() => {
                            setPicked(r.key);
                            // On a phone the email is under the list.
                            requestAnimationFrame(() => document.getElementById("ask-panel")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
                          }}
                          className={cn("block w-full px-4 py-2 text-left hover:bg-subtle max-md:min-h-11", open?.key === r.key && "bg-brass-soft")}
                        >
                          <span className="block truncate text-[13px] font-semibold text-ink">
                            {r.firm}
                            {r.pick && <span className="font-normal text-muted"> · {r.pick.c.name}</span>}
                          </span>
                          <span className="block truncate text-[12px] text-muted">{r.why}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </QueueGroup>
              ) : null,
            )}
          </Card>
          {open && <Firm key={open.key} r={open} startWith={open.people.some((p) => p.c.id === id) ? id : null} take={take} />}
        </div>
      )}
    </div>
  );
}

const noteOf = (p: AskPerson) => (p.answered ? "wrote back" : p.told ? `told ${day(p.told)}` : p.emailedSince ? `${p.why} · you emailed ${day(p.emailedSince)}, without saying you applied` : p.why);

function Firm({ r, startWith, take }: { r: AskRow; startWith: string | null; take: (text: string, run: () => () => void) => void }) {
  const [id, setId] = useState(() => startWith ?? r.pick?.c.id ?? r.people[0]?.c.id ?? "");
  const p = r.people.find((x) => x.c.id === id) ?? r.people[0];
  const [all, setAll] = useState(false);
  const shown = all ? r.people : r.people.slice(0, 6);
  return (
    <Card id="ask-panel" className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold text-ink">
            <Link href={`/bank?key=${encodeURIComponent(r.key)}`} className="hover:underline">
              {r.firm}
            </Link>
          </h2>
          <p className="text-[12.5px] text-muted">{r.why}</p>
        </div>
        {r.skipped ? (
          <Button size="sm" onClick={() => take(`${r.firm} is back on the list.`, () => unskipAsk(r.key))}>
            Put back
          </Button>
        ) : (
          r.state !== "done" && (
            <Button size="sm" onClick={() => take(`${r.firm}: no application email needed.`, () => skipAsk(r.key))}>
              Not needed here
            </Button>
          )
        )}
      </div>
      {!p ? (
        <p className="text-[13px] text-ink-2">
          Nobody at {r.firm} has written back or talked to you yet.{" "}
          <Link href={`/bank?key=${encodeURIComponent(r.key)}#desks`} className="font-medium text-brass-ink hover:underline">
            Who you have there
          </Link>
        </p>
      ) : (
        <>
          <fieldset className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <legend className="mb-1 text-[12px] font-semibold text-muted">{r.people.length > 1 ? `Who to ask (one is enough)` : "Who to ask"}</legend>
            {shown.map((x) => (
              <label key={x.c.id} className={cn("flex cursor-pointer items-center gap-2.5 rounded border px-3 py-1.5 max-md:min-h-11", x.c.id === p.c.id ? "border-brass-strong bg-brass-soft" : "border-line hover:bg-subtle")}>
                <input type="radio" name={`ask-${r.key}`} checked={x.c.id === p.c.id} onChange={() => setId(x.c.id)} className="size-4 shrink-0 accent-brass-strong" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {x.c.name}
                    {x.c.position && <span className="font-normal text-muted"> · {x.c.position}</span>}
                  </span>
                  <span className="block text-[12px] text-muted">
                    {noteOf(x)}
                    {!x.c.email && " · no email address"}
                  </span>
                </span>
              </label>
            ))}
            {r.people.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className="justify-self-start text-[12.5px] font-medium text-brass-ink hover:underline">
                Show {r.people.length - shown.length} more
              </button>
            )}
          </fieldset>
          <Composer key={p.c.id} r={r} p={p} take={take} />
        </>
      )}
    </Card>
  );
}

function Composer({ r, p, take }: { r: AskRow; p: AskPerson; take: (text: string, run: () => () => void) => void }) {
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const write = (referral: boolean) => composeApplied({ c: p.c, firm: r.firm, summer: r.summer, referral, settings, templates });
  const [referral, setReferral] = useState(true);
  const [e, setE] = useState(() => ({ to: p.c.email, ...write(true) }));
  const [edited, setEdited] = useState(false);
  const [resume, setResume] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const first = p.c.firstName || p.c.name.split(" ")[0];

  const toGmail = async () => {
    if (askSignIn("put this email in your Gmail drafts")) return;
    if (!e.to.trim()) return toast.err(`Add ${first}'s email address first.`);
    setBusy(true);
    try {
      await draftApplied(r.key, p.c, { ...e, to: e.to.trim(), resume });
      setDone(true);
    } catch (x) {
      toast.err((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line pt-4">
      {r.draft?.contactId === p.c.id && !done && <p className="text-[12.5px] text-ink-2">You put a draft to {first} in Gmail on {day(r.draft.at)}. Saving again writes over it.</p>}
      <label className="grid gap-1 text-[12px] text-muted">
        To
        <Input value={e.to} onChange={(x) => setE({ ...e, to: x.target.value })} inputMode="email" placeholder="their email address" />
      </label>
      <label className="grid gap-1 text-[12px] text-muted">
        Subject
        <Input value={e.subject} onChange={(x) => setE({ ...e, subject: x.target.value, threadId: undefined })} />
        {e.threadId && <span>A reply in your thread with {first}.</span>}
      </label>
      <label className="grid gap-1 text-[12px] text-muted">
        Email
        <textarea
          value={e.body}
          onChange={(x) => {
            setE({ ...e, body: x.target.value });
            setEdited(true);
          }}
          rows={17}
          className="rounded border border-line-2 bg-panel p-3 text-[13px] leading-relaxed text-ink focus:border-brass-strong focus:outline-none max-md:text-[16px]"
        />
      </label>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink">
        <label className={cn("flex items-center gap-2 max-md:min-h-11", edited && "text-muted")} title={edited ? "You've edited the email: change that sentence by hand" : undefined}>
          <input
            type="checkbox"
            checked={referral}
            disabled={edited}
            onChange={(x) => {
              setReferral(x.target.checked);
              setE({ ...e, body: write(x.target.checked).body });
            }}
            className="size-4 accent-brass-strong"
          />
          Ask them to put in a word
        </label>
        <label className="flex items-center gap-2 max-md:min-h-11">
          <input type="checkbox" checked={resume} onChange={(x) => setResume(x.target.checked)} className="size-4 accent-brass-strong" />
          Attach my resume
        </label>
      </div>
      {done ? (
        <p className="flex flex-wrap items-center gap-2 rounded border border-line bg-green-soft px-3 py-2 text-[13px] text-ink" role="status">
          <Check className="size-4 text-green" aria-hidden="true" /> In your Gmail drafts. It stays on your list until it&rsquo;s sent.
          <a href="https://mail.google.com/mail/u/0/#drafts" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brass-ink hover:underline">
            Open Gmail drafts <ExternalLink className="size-3.5" />
          </a>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => void toGmail()} disabled={busy} icon={busy ? <Loader2 className="size-3.5 animate-spin" /> : <MailPlus className="size-3.5" />}>
            Put in Gmail drafts
          </Button>
          {!p.told && (
            <Button onClick={() => take(`${p.c.name}: marked as told.`, () => markAsked(r.key, p.c.id))} icon={<Check className="size-3.5" />}>
              I already told {first}
            </Button>
          )}
          <span className="text-[12px] text-muted">Nothing is sent from here.</span>
        </div>
      )}
    </div>
  );
}
