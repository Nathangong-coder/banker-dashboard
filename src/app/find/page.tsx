"use client";

import { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ExternalLink, Search, Square, UserPlus, X } from "lucide-react";
import Link from "@/components/Link";
import { ObjectHeader } from "@/components/crm";
import { Badge, Button, Card, Empty, Input, Switch, toast } from "@/components/ui";
import { FindClassic } from "@/components/FindClassic";
import { useStore } from "@/lib/store";
import { canonBank } from "@/lib/banks";
import { cn } from "@/lib/util";
import { useExtension } from "@/lib/applyBridge";
import { rulesOf } from "@/lib/outreach";
import { boardInputs, outreachBoard, starsOf, type BoardRow } from "@/lib/outreachBoard";
import { SENIORITY_LABEL, searchHooksOf, type Seniority } from "@/lib/peopleSearch";
import { addChecked, startSearch, stopPeopleSearch, usePeopleRun, type RunPerson } from "@/lib/peopleRun";

/**
 * Find people (owner, 2026-11-28: "super buggy… using Serper to scrape LinkedIn results then AI to filter is a very
 * bad idea"; "interactive: a moving panel when you choose companies, who qualifies as toggle switches, not a text box,
 * not Google queries; run = intelligent search in a headless LinkedIn browser, with a 'Coverage is running' warning").
 * Left: companies (ranked like the Outreach home). Middle: one panel per company you pick, sliding in, with its
 * offices and how many people each still needs. Right: who qualifies, as switches. Run = lib/peopleRun.ts through the
 * extension (LinkedIn's own Company / School filters, rules not AI, each match checked on their profile). A LinkedIn
 * capture from the extension or bookmarklet (#li=…) still opens the classic review screen (components/FindClassic).
 */
export default function FindPage() {
  const hash = useSyncExternalStore(
    (cb) => {
      window.addEventListener("hashchange", cb);
      return () => window.removeEventListener("hashchange", cb);
    },
    () => window.location.hash,
    () => "",
  );
  if (hash.startsWith("#li=")) return <FindClassic />;
  return (
    <Suspense>
      <FindInner />
    </Suspense>
  );
}

type Pick = { offices: Record<string, number> };
const LEVELS: Seniority[] = ["intern", "analyst", "associate", "vp"];

function FindInner() {
  const params = useSearchParams();
  const contacts = useStore((s) => s.contacts);
  const tables = useStore((s) => s.tables);
  const targets = useStore((s) => s.targets);
  const coverage = useStore((s) => s.coverage);
  const banks = useStore((s) => s.banks);
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const linkedinOn = useExtension((s) => !!s.features.linkedinPeople);
  const extVersion = useExtension((s) => s.version);
  const run = usePeopleRun();

  const board = useMemo(
    () => outreachBoard(boardInputs({ contacts, tables, targets, coverage, banks, followUp: settings.followUp }), { cap: settings.followUp.livePerBank, stars: starsOf(coverage) }),
    [contacts, tables, targets, coverage, banks, settings],
  );
  const byKey = useMemo(() => new Map(board.map((r) => [r.key, r])), [board]);

  // Companies picked, each with its offices and how many to find there. ?banks=A|B (from Bank coverage) pre-picks.
  const [picked, setPicked] = useState<Map<string, Pick>>(() => {
    const m = new Map<string, Pick>();
    for (const name of (params.get("banks") ?? "").split("|").filter(Boolean)) {
      const r = board.find((x) => x.key === canonBank(name));
      if (r) m.set(r.key, defaultPick(r));
    }
    return m;
  });
  const [q, setQ] = useState("");
  const toggleBank = (r: BoardRow) =>
    setPicked((m) => {
      const n = new Map(m);
      if (n.has(r.key)) n.delete(r.key);
      else n.set(r.key, defaultPick(r));
      return n;
    });
  const setNeed = (key: string, office: string, need: number) =>
    setPicked((m) => {
      const n = new Map(m);
      const p = n.get(key);
      if (p) n.set(key, { offices: { ...p.offices, [office]: Math.max(0, Math.min(5, need)) } });
      return n;
    });

  // Who qualifies (kept for the session in the run store; hooks are saved to Settings).
  const opts = run.opts;
  const setOpts = (p: Partial<typeof opts>) => run.set({ opts: { ...opts, ...p } });
  const rules = rulesOf(settings);
  const hooks = searchHooksOf(settings, rules);
  const setHook = (id: string, on: boolean) => setSettings((s) => ({ ...s, outreach: { ...rulesOf(s), searchHooks: searchHooksOf(s, rulesOf(s)).map((h) => (h.id === id ? { ...h, on } : h)) } }));

  const list = board.filter((r) => !q.trim() || r.bank.toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = [...picked.entries()].map(([key, p]) => ({ r: byKey.get(key), p })).filter((x): x is { r: BoardRow; p: Pick } => !!x.r);
  const offices = chosen.reduce((n, x) => n + Object.values(x.p.offices).filter((v) => v > 0).length, 0);
  const people = chosen.reduce((n, x) => n + Object.values(x.p.offices).reduce((a, b) => a + b, 0), 0);
  const searches = offices * hooks.filter((h) => h.on).length;

  const go = async () => {
    try {
      const n = await startSearch(
        chosen.map(({ r, p }) => ({ bank: r.bank, offices: r.offices.map((o) => ({ office: o.office, team: o.team, need: p.offices[o.office] ?? 0 })) })),
        opts,
      );
      toast.ok(`Running ${n} LinkedIn searches in a background tab.`);
    } catch (e) {
      toast.err((e as Error).message);
    }
  };

  const quick = (f: (r: BoardRow) => boolean) => setPicked(new Map(board.filter(f).map((r) => [r.key, defaultPick(r)])));

  return (
    <div className="space-y-3">
      <ObjectHeader
        icon={<Search className="size-[18px]" />}
        title="Find people"
        actions={
          <Button variant="primary" icon={<Search className="size-4" />} disabled={!linkedinOn || !people || run.running} onClick={() => void go()}>
            {run.running ? "Running…" : `Find ${people || ""} people`}
          </Button>
        }
        meta={
          <>
            {chosen.length} compan{chosen.length === 1 ? "y" : "ies"} · {offices} office{offices === 1 ? "" : "s"} · about {searches} LinkedIn search{searches === 1 ? "" : "es"} · runs in your browser, up to 60 searches a day
          </>
        }
      />

      {run.running && (
        <div role="status" className="sticky top-14 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-brass-strong/40 bg-brass-soft px-3 py-2 text-[13px] md:top-[100px]">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-brass-strong opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-brass-strong" />
          </span>
          <span className="font-semibold">Coverage is running on LinkedIn.</span>
          <span className="min-w-0 flex-1 truncate text-ink-2">{run.text}</span>
          {run.total > 0 && run.phase === "searching" && (
            <span className="num text-muted">
              {run.searched}/{run.total}
            </span>
          )}
          <span className="hidden text-[12px] text-muted lg:inline">Keep this tab open; don&apos;t use the LinkedIn tab it opened.</span>
          <Button size="sm" variant="ghost" icon={<Square className="size-3" />} onClick={() => void stopPeopleSearch().catch((e) => toast.err((e as Error).message))}>
            Stop
          </Button>
        </div>
      )}

      {!linkedinOn && (
        <Card className="p-4 text-[13px]">
          <div className="font-semibold">Turn on LinkedIn people search</div>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-ink-2">
            {!extVersion && <li>Install the Coverage extension (test build, 1.21.0 or later).</li>}
            <li>In its Options, turn on “LinkedIn people search”.</li>
            <li>Stay signed in to LinkedIn in this browser, then reload this tab.</li>
          </ol>
          <p className="mt-2 text-[12px] text-muted">
            It searches LinkedIn the way you would, in a background tab, and never connects with or messages anyone. LinkedIn forbids automated use, so it&apos;s at your own risk.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_300px]">
        {/* Companies */}
        <Card className="flex max-h-[70vh] flex-col overflow-hidden">
          <div className="space-y-2 border-b border-line p-2.5">
            <Input className="h-8" placeholder="Search banks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search banks" />
            <div className="flex flex-wrap gap-1.5 text-[12px]">
              <QuickChip onClick={() => quick((r) => r.missing > 0)}>Missing people</QuickChip>
              <QuickChip onClick={() => quick((r) => r.tier === "Bulge Bracket" && r.missing > 0)}>Bulge bracket</QuickChip>
              <QuickChip onClick={() => quick((r) => r.tier === "Elite Boutique" && r.missing > 0)}>Elite boutique</QuickChip>
              {picked.size > 0 && <QuickChip onClick={() => setPicked(new Map())}>Clear</QuickChip>}
            </div>
          </div>
          <ul className="flex-1 overflow-y-auto">
            {list.map((r) => {
              const on = picked.has(r.key);
              return (
                <li key={r.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleBank(r)}
                    className={cn("flex w-full items-center gap-2.5 border-b border-line px-3 py-2 text-left hover:bg-subtle", on && "bg-brass-soft shadow-[inset_2px_0_0_var(--color-brass-strong)]")}
                  >
                    <span className={cn("grid size-4 shrink-0 place-items-center rounded border", on ? "border-brass-strong bg-brass-strong text-white" : "border-line-2")}>{on && <Check className="size-3" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{r.bank}</span>
                      <span className="block text-[12px] text-muted">{r.tier ?? "Bank"}</span>
                    </span>
                    <span className="num text-[12px] text-ink-2">{r.missing ? `${r.missing} missing` : "full"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* The picked companies, as panels that slide in */}
        <div className="min-w-0 space-y-2">
          {chosen.length ? (
            chosen.map(({ r, p }) => (
              <Card key={r.key} className="panel-in p-3">
                <div className="flex items-center gap-2">
                  <Link href={`/bank?key=${encodeURIComponent(r.key)}`} className="text-[14px] font-semibold hover:underline">
                    {r.bank}
                  </Link>
                  <span className="text-[12px] text-muted">{r.tier}</span>
                  <button type="button" aria-label={`Remove ${r.bank}`} onClick={() => toggleBank(r)} className="ml-auto grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
                    <X className="size-4" />
                  </button>
                </div>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {r.offices.map((o) => {
                    const need = p.offices[o.office] ?? 0;
                    return (
                      <div key={o.office} className={cn("flex items-center gap-2 rounded border px-2.5 py-1.5 text-[12.5px]", need ? "border-brass-strong/50 bg-brass-soft/50" : "border-line")}>
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">
                            {o.office} {o.team}
                          </span>
                          <span className="block text-[11.5px] text-muted">{o.full ? "Someone's live here" : `${o.awaiting} emailed · ${o.found} found`}</span>
                        </span>
                        <span className="flex items-center gap-1" aria-label={`People to find at ${o.office}`}>
                          <button type="button" aria-label="Fewer" onClick={() => setNeed(r.key, o.office, need - 1)} className="grid size-6 place-items-center rounded border border-line-2 hover:bg-hover">
                            −
                          </button>
                          <span className="num w-4 text-center font-semibold">{need}</span>
                          <button type="button" aria-label="More" onClick={() => setNeed(r.key, o.office, need + 1)} className="grid size-6 place-items-center rounded border border-line-2 hover:bg-hover">
                            +
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))
          ) : (
            <Card>
              <Empty icon={<Search className="size-5" />} title="Pick companies on the left">
                Each one opens here with its offices and how many people to find. “Missing people” picks every bank that still needs someone.
              </Empty>
            </Card>
          )}
        </div>

        {/* Who qualifies */}
        <Card className="p-3 lg:col-span-2 xl:col-span-1">
          <h3 className="text-[14px] font-semibold">Who qualifies</h3>
          <div className="mt-2 text-[12px] font-semibold text-muted">Level</div>
          <div className="divide-y divide-line">
            {LEVELS.map((l) => (
              <Switch key={l} label={SENIORITY_LABEL[l]} checked={opts.levels.includes(l)} onChange={(on) => setOpts({ levels: on ? [...opts.levels, l] : opts.levels.filter((x) => x !== l) })} />
            ))}
          </div>
          <div className="mt-3 text-[12px] font-semibold text-muted">Search hooks, in your order</div>
          <div className="divide-y divide-line">
            {hooks.map((h) => (
              <Switch key={h.id} label={h.label} hint={h.keywords || "Anyone at the bank"} checked={h.on} onChange={(on) => setHook(h.id, on)} />
            ))}
          </div>
          <Link href="/settings?tab=email&sub=search" className="mt-1 inline-block text-[12px] text-brass-ink hover:underline">
            Reorder or edit hooks →
          </Link>
          <div className="mt-3 text-[12px] font-semibold text-muted">Checks</div>
          <div className="divide-y divide-line">
            <Switch label="Verify on their profile" hint="Only adds people whose LinkedIn Experience says they work there now" checked={opts.verify} onChange={(verify) => setOpts({ verify })} />
            <Switch label="Then find their emails" hint="Apollo / Hunter, for the people added" checked={opts.findEmails} onChange={(findEmails) => setOpts({ findEmails })} />
            <Switch label="Show the LinkedIn tab" hint="Watch it work (it still runs on its own)" checked={!!opts.watch} onChange={(watch) => setOpts({ watch })} />
          </div>
        </Card>
      </div>

      <Results results={run.results} running={run.running} added={run.added} />
    </div>
  );
}

function defaultPick(r: BoardRow): Pick {
  return { offices: Object.fromEntries(r.offices.map((o) => [o.office, o.missing])) };
}

function QuickChip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded border border-line-2 px-2 py-0.5 text-ink-2 hover:bg-hover">
      {children}
    </button>
  );
}

const GROUPS: [RunPerson["state"], string][] = [
  ["added", "Added to your tracker"],
  ["verifying", "Checking their profile"],
  ["check", "For you to check"],
  ["skipped", "Left out"],
];

function Results({ results, running, added }: { results: RunPerson[]; running: boolean; added: string[] }) {
  const [showSkipped, setShowSkipped] = useState(false);
  if (!results.length) return running ? <Card className="p-4 text-[13px] text-muted">People show up here as each search comes back.</Card> : null;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h3 className="text-[14px] font-semibold">This run</h3>
        {added.length > 0 && !running && (
          <Link href={`/outreach`} className="text-[13px] font-medium text-brass-ink hover:underline">
            Draft and schedule them on Outreach →
          </Link>
        )}
      </div>
      {GROUPS.map(([state, label]) => {
        const rows = results.filter((r) => r.state === state);
        if (!rows.length) return null;
        const hidden = state === "skipped" && !showSkipped;
        return (
          <div key={state} className="border-b border-line last:border-0">
            <button type="button" onClick={() => state === "skipped" && setShowSkipped((v) => !v)} className="flex w-full items-center gap-2 bg-subtle px-4 py-1.5 text-left text-[12px] font-semibold text-ink-2">
              {label} <span className="num font-normal text-muted">{rows.length}</span>
              {state === "skipped" && <span className="ml-auto font-normal text-brass-ink">{hidden ? "Show" : "Hide"}</span>}
            </button>
            {!hidden && (
              <ul className="divide-y divide-line">
                {rows.map((r) => (
                  <li key={r.slug} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-[13px]">
                    {r.contactId ? (
                      <Link href={`/person?id=${encodeURIComponent(r.contactId)}`} className="font-semibold hover:underline">
                        {r.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{r.name}</span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-[12px] text-muted">
                      {r.title}
                      {r.location ? ` · ${r.location}` : ""}
                    </span>
                    <span className="text-[12px] text-ink-2">
                      {r.bank} {r.office}
                    </span>
                    <span className={cn("w-full text-[12px] sm:w-auto", state === "added" ? "text-green" : state === "check" ? "text-amber" : "text-muted")}>{r.why}</span>
                    <a href={r.linkedin} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-brass-ink hover:underline">
                      LinkedIn <ExternalLink className="size-3" />
                    </a>
                    {state === "check" && (
                      <Button size="sm" icon={<UserPlus className="size-3.5" />} onClick={() => addChecked(r.slug)}>
                        Add
                      </Button>
                    )}
                    {state === "added" && <Badge tone="green">Added</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </Card>
  );
}
