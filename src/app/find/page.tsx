"use client";

import { useTaste } from "@/lib/tasteActions";
import { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Check, ExternalLink, History, RotateCcw, Search, Square, Trash2, UserPlus, X } from "lucide-react";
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
import { SENIORITY_LABEL, bankSearchPlan, searchHooksOf, type Seniority } from "@/lib/peopleSearch";
import { aiReady } from "@/lib/keys";
import { addChecked, startSearch, stopPeopleSearch, usePeopleRun, type FindRunRecord, type RunOptions, type RunPerson } from "@/lib/peopleRun";
import { EditContactButton } from "@/components/EditContact";

/**
 * Find people (owner, 2026-11-28/29). First time: a short setup, one step at a time (companies → who qualifies →
 * search hooks → checks → review). After that: "Use your last settings?" (`settings.findPeople`, synced). Running:
 * a progress bar and a live feed of who was found, then the results. The search itself is lib/peopleRun.ts through
 * the extension (LinkedIn's Company / School filters, rules not AI, each match checked on their profile). Without
 * the extension's LinkedIn people search, the old Google search is offered with a warning (components/FindClassic),
 * which also handles LinkedIn captures (#li=…) and ?classic=1.
 */
export default function FindPage() {
  return (
    <Suspense>
      <FindSwitch />
    </Suspense>
  );
}

/** Classic page for LinkedIn captures (#li=…) and the Google fallback (?classic=1); the new one otherwise. */
function FindSwitch() {
  const params = useSearchParams();
  const hash = useSyncExternalStore(
    (cb) => {
      window.addEventListener("hashchange", cb);
      return () => window.removeEventListener("hashchange", cb);
    },
    () => window.location.hash,
    () => "",
  );
  if (hash.startsWith("#li=") || params.get("classic") === "1") return <FindClassic />;
  return <FindInner />;
}

type Picked = Map<string, Record<string, number>>;
type Stage = "ask" | "setup" | "run";
const LEVELS: Seniority[] = ["intern", "analyst", "associate", "vp"];
const STEPS = ["Companies", "Who qualifies", "Search hooks", "Checks", "Review"] as const;
const DEFAULT_OPTS: RunOptions = { levels: ["analyst", "associate"], verify: true, findEmails: true };

function FindInner() {
  const params = useSearchParams();
  const router = useRouter();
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

  const taste = useTaste();
  const board = useMemo(
    () => outreachBoard(boardInputs({ contacts, tables, targets, coverage, banks, followUp: settings.followUp }), { cap: settings.followUp.livePerBank, taste, stars: starsOf(coverage) }),
    [contacts, tables, targets, coverage, banks, settings, taste],
  );
  const byKey = useMemo(() => new Map(board.map((r) => [r.key, r])), [board]);
  const saved = settings.findPeople;

  // ?banks=A|B (Bank coverage, Outreach) picks those; else your last setup.
  const [picked, setPicked] = useState<Picked>(() => {
    const fromUrl = (params.get("banks") ?? "").split("|").filter(Boolean);
    if (fromUrl.length) return new Map(board.filter((r) => fromUrl.some((n) => canonBank(n) === r.key)).map((r) => [r.key, defaultPick(r)]));
    return new Map(Object.entries(saved?.banks ?? {}).filter(([k]) => byKey.has(k)));
  });
  const [opts, setOpts] = useState<RunOptions>(() => (saved ? { levels: saved.levels, verify: saved.verify, findEmails: saved.findEmails, watch: saved.watch } : DEFAULT_OPTS));
  const [stage, setStage] = useState<Stage>(() => (run.running || run.results.length ? "run" : saved && !params.get("banks") ? "ask" : "setup"));
  const [step, setStep] = useState(0);

  const hooks = searchHooksOf(settings, rulesOf(settings));
  const hooksOn = hooks.filter((h) => h.on);
  const aiOn = useStore((s) => aiReady(s.settings));
  const chosen = [...picked.entries()].map(([key, offices]) => ({ r: byKey.get(key), offices })).filter((x): x is { r: BoardRow; offices: Record<string, number> } => !!x.r);
  const people = chosen.reduce((n, x) => n + Object.values(x.offices).reduce((a, b) => a + b, 0), 0);
  const offices = chosen.reduce((n, x) => n + Object.values(x.offices).filter((v) => v > 0).length, 0);
  // Search hooks are a bonus now: every bank gets team / level searches without them.
  const valid = [people > 0, opts.levels.length > 0, true, true, people > 0 && opts.levels.length > 0];
  const planLists = chosen.map(({ r, offices: o }) => bankSearchPlan(r.bank, r.offices.filter((x) => (o[x.office] ?? 0) > 0), hooks, opts.levels));
  const plans = { total: planLists.reduce((n, l) => n + l.length, 0), sample: planLists[0]?.[0]?.keywords };

  const go = async () => {
    setSettings((s) => ({ ...s, findPeople: { banks: Object.fromEntries(picked), levels: opts.levels, verify: opts.verify, findEmails: opts.findEmails, watch: opts.watch, at: new Date().toISOString() } }));
    if (!linkedinOn) {
      router.push(`/find?classic=1&banks=${encodeURIComponent(chosen.map((x) => x.r.bank).join("|"))}`);
      return;
    }
    try {
      await startSearch(
        chosen.map(({ r, offices: o }) => ({ bank: r.bank, offices: r.offices.map((x) => ({ office: x.office, team: x.team, need: o[x.office] ?? 0 })) })),
        opts,
      );
      setStage("run");
    } catch (e) {
      toast.err((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <ObjectHeader
        icon={<Search />}
        title="Find people"
        actions={
          stage !== "setup" && !run.running ? (
            <Button
              icon={<RotateCcw className="size-4" />}
              onClick={() => {
                setStep(0);
                setStage("setup");
              }}
            >
              {stage === "run" ? "New search" : "Change settings"}
            </Button>
          ) : undefined
        }
      />

      {stage === "ask" && saved && (
        <Card className="panel-in mx-auto max-w-2xl p-5">
          <h2 className="text-[16px] font-semibold">Use your last settings?</h2>
          <dl className="mt-3 grid grid-cols-[120px_minmax(0,1fr)] gap-y-1.5 text-[13px]">
            <dt className="text-muted">Companies</dt>
            <dd>
              {chosen.length ? chosen.map((x) => x.r.bank).slice(0, 6).join(", ") : "None of them still need people"}
              {chosen.length > 6 ? ` +${chosen.length - 6}` : ""} <span className="text-muted">({people} {people === 1 ? "person" : "people"} to find)</span>
            </dd>
            <dt className="text-muted">Levels</dt>
            <dd>{opts.levels.map((l) => SENIORITY_LABEL[l]).join(", ")}</dd>
            <dt className="text-muted">Search hooks</dt>
            <dd>{hooksOn.map((h) => h.label).join(", ") || "None on"}</dd>
            <dt className="text-muted">Checks</dt>
            <dd>{[opts.verify && "verify on their profile", opts.findEmails && "find emails"].filter(Boolean).join(", ") || "None"}</dd>
          </dl>
          {!linkedinOn && <LinkedInWarning extVersion={extVersion} />}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon={<Search className="size-4" />} disabled={!valid[4]} onClick={() => void go()}>
              Run with these
            </Button>
            <Button
              onClick={() => {
                setStep(0);
                setStage("setup");
              }}
            >
              Change settings
            </Button>
          </div>
        </Card>
      )}

      {stage === "setup" && (
        <Card>
          {/* The steps */}
          <ol className="flex flex-wrap border-b border-line">
            {STEPS.map((label, i) => (
              <li key={label} className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => (i <= step || valid.slice(0, i).every(Boolean)) && setStep(i)}
                  aria-current={i === step ? "step" : undefined}
                  className={cn("-mb-px flex w-full items-center gap-2 border-b-[3px] px-3 py-2.5 text-left text-[13px]", i === step ? "border-brass-strong font-semibold" : "border-transparent text-ink-2 hover:bg-subtle")}
                >
                  <span className={cn("num grid size-5 shrink-0 place-items-center rounded-full text-[11px]", i < step ? "bg-brass-strong text-white" : i === step ? "bg-brass-soft text-brass-ink" : "bg-hover text-muted")}>
                    {i < step ? <Check className="size-3" /> : i + 1}
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              </li>
            ))}
          </ol>

          <div key={step} className="panel-in p-4">
            {step === 0 && <Companies board={board} picked={picked} setPicked={setPicked} byKey={byKey} />}
            {step === 1 && (
              <Question title="Who should Coverage look for?" hint="Your rule is VPs and below; directors and up are always left out.">
                {LEVELS.map((l) => (
                  <Switch key={l} label={SENIORITY_LABEL[l]} checked={opts.levels.includes(l)} onChange={(on) => setOpts({ ...opts, levels: on ? [...opts.levels, l] : opts.levels.filter((x) => x !== l) })} />
                ))}
              </Question>
            )}
            {step === 2 && (
              <Question title="What do you have in common with them?" hint="Each hook that's on is one LinkedIn search per office, in this order. Schools go in LinkedIn's School filter.">
                {hooks.map((h) => (
                  <Switch
                    key={h.id}
                    label={h.label}
                    hint={h.keywords || "Anyone at the bank"}
                    checked={h.on}
                    onChange={(on) => setSettings((s) => ({ ...s, outreach: { ...rulesOf(s), searchHooks: searchHooksOf(s, rulesOf(s)).map((x) => (x.id === h.id ? { ...x, on } : x)) } }))}
                  />
                ))}
                <Link href="/settings?tab=email&sub=search" className="mt-2 inline-block text-[12px] text-brass-ink hover:underline">
                  Reorder, rename or add hooks →
                </Link>
              </Question>
            )}
            {step === 3 && (
              <Question title="How careful should it be?">
                <Switch label="Verify on their profile" hint="Only adds people whose LinkedIn Experience says they work there now (slower, but no ex-employees)" checked={opts.verify} onChange={(verify) => setOpts({ ...opts, verify })} />
                <Switch label="Then find their emails" hint="Apollo / Hunter, for the people added" checked={opts.findEmails} onChange={(findEmails) => setOpts({ ...opts, findEmails })} />
                <Switch label="Show the LinkedIn tab" hint="Watch it work (it runs on its own either way)" checked={!!opts.watch} onChange={(watch) => setOpts({ ...opts, watch })} />
                <div className="mt-3">{linkedinOn ? <p className="flex items-center gap-1.5 text-[12px] text-green"><Check className="size-3.5" /> LinkedIn people search is on.</p> : <LinkedInWarning extVersion={extVersion} />}</div>
              </Question>
            )}
            {step === 4 && (
              <Question title="Ready">
                <ul className="space-y-1 text-[13px]">
                  <li>
                    <b>{people}</b> people across <b>{offices}</b> office{offices === 1 ? "" : "s"} at {chosen.map((x) => x.r.bank).join(", ") || "no companies yet"}
                  </li>
                  <li>{opts.levels.map((l) => SENIORITY_LABEL[l]).join(", ") || "No levels picked"}</li>
                  <li>
                    {plans.total} LinkedIn keyword searches, 1–3 pages each (location is checked at the end, from where each person works)
                    {plans.sample && <span className="text-muted">, like &ldquo;{plans.sample}&rdquo;</span>}
                    {plans.total * 2 > 90 && <span className="text-amber"> · it reads up to 90 result pages a day, so a long list finishes tomorrow (banks that fill up early are skipped)</span>}
                  </li>
                  <li>When a bank&apos;s searches find nobody who works there, {aiOn ? "your AI model suggests new keywords" : "Coverage rewords them"} and tries again (twice at most)</li>
                  <li>{opts.verify ? "Each match checked on their profile before it's added" : "Added straight from the search results"}</li>
                </ul>
                {plans.total > 0 && (
                  <details className="mt-2 text-[12.5px]">
                    <summary className="cursor-pointer select-none text-brass-ink">See the searches</summary>
                    <div className="mt-1 space-y-2">
                      {chosen.map(({ r }, i) => (
                        <div key={r.key}>
                          <div className="font-medium text-ink">{r.bank}</div>
                          <ol className="list-decimal pl-5 text-ink-2">
                            {planLists[i].map((p) => (
                              <li key={p.url}>
                                {p.keywords} <span className="text-muted">· {p.label}, up to {p.pages} page{p.pages === 1 ? "" : "s"}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                {!linkedinOn && <LinkedInWarning extVersion={extVersion} />}
              </Question>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
            <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
              Back
            </Button>
            <span className="text-[12px] text-muted">{!valid[step] && (step === 0 ? "Pick at least one company" : step === 1 ? "Pick at least one level" : step === 2 ? "Turn on at least one hook" : "")}</span>
            {step < STEPS.length - 1 ? (
              <Button variant="primary" disabled={!valid[step]} onClick={() => setStep(step + 1)}>
                Next
              </Button>
            ) : (
              <Button variant="primary" icon={<Search className="size-4" />} disabled={!valid[4]} onClick={() => void go()}>
                {linkedinOn ? `Find ${people} people` : "Search Google instead"}
              </Button>
            )}
          </div>
        </Card>
      )}

      {stage === "run" && <Running />}
      {stage === "run" && <Results results={run.results} running={run.running} added={run.added} />}
      <SearchHistory />
    </div>
  );
}

function defaultPick(r: BoardRow): Record<string, number> {
  return Object.fromEntries(r.offices.map((o) => [o.office, o.missing]));
}

function Question({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl">
      <h2 className="text-[16px] font-semibold">{title}</h2>
      {hint && <p className="mt-0.5 text-[12px] text-muted">{hint}</p>}
      <div className="mt-3 divide-y divide-line">{children}</div>
    </div>
  );
}

function LinkedInWarning({ extVersion }: { extVersion?: string }) {
  return (
    <div className="mt-3 rounded border border-amber/30 bg-amber-soft p-3 text-[12.5px] text-ink-2">
      <div className="flex items-center gap-1.5 font-semibold text-ink">
        <AlertTriangle className="size-4 text-amber" /> Turn on LinkedIn people search
      </div>
      <p className="mt-1">Without it, Coverage can only search Google, whose results are often out of date or the wrong person (someone who left the bank, a different office).</p>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5">
        {!extVersion && <li>Install the Coverage extension (test build, 1.23.3 or later: it reports every page to this tab, reads on while a page has people at the bank, and tries new keywords).</li>}
        <li>In its Options, turn on “LinkedIn people search”.</li>
        <li>Stay signed in to LinkedIn in this browser, then reload this tab.</li>
      </ol>
      <p className="mt-1 text-muted">It searches LinkedIn the way you would and never connects with or messages anyone. LinkedIn forbids automated use, so it&apos;s at your own risk.</p>
    </div>
  );
}

/* ---------------- step 1: companies ---------------- */

function Companies({ board, picked, setPicked, byKey }: { board: BoardRow[]; picked: Picked; setPicked: (f: (m: Picked) => Picked) => void; byKey: Map<string, BoardRow> }) {
  const [q, setQ] = useState("");
  const list = board.filter((r) => !q.trim() || r.bank.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0));
  const toggle = (r: BoardRow) =>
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
      if (p) n.set(key, { ...p, [office]: Math.max(0, Math.min(5, need)) });
      return n;
    });
  const quick = (f: (r: BoardRow) => boolean) => setPicked(() => new Map(board.filter(f).map((r) => [r.key, defaultPick(r)])));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="flex max-h-[60vh] flex-col overflow-hidden rounded border border-line">
        <div className="space-y-2 border-b border-line p-2.5">
          <Input className="h-8" placeholder="Search banks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search banks" />
          <div className="flex flex-wrap gap-1.5 text-[12px]">
            <QuickChip onClick={() => quick((r) => r.missing > 0)}>Missing people</QuickChip>
            <QuickChip onClick={() => quick((r) => r.tier === "Bulge Bracket" && r.missing > 0)}>Bulge bracket</QuickChip>
            <QuickChip onClick={() => quick((r) => r.tier === "Elite Boutique" && r.missing > 0)}>Elite boutique</QuickChip>
            {picked.size > 0 && <QuickChip onClick={() => setPicked(() => new Map())}>Clear</QuickChip>}
          </div>
        </div>
        <div className="flex items-center justify-between border-b border-line bg-subtle px-3 py-1 text-[12px] text-muted">
          <span>{picked.size ? `${picked.size} picked` : "Pick one or more"}</span>
          <span>{list.filter((r) => r.missing > 0).length} need people</span>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {list.map((r, i) => {
            const on = picked.has(r.key);
            // Banks with room first, then a divider before the ones that already have enough people.
            const divider = r.missing === 0 && (i === 0 || list[i - 1].missing > 0);
            return (
              <li key={r.key}>
                {divider && <div className="border-b border-line bg-subtle px-3 py-1 text-[12px] font-semibold text-muted">Enough people already</div>}
                <button type="button" aria-pressed={on} onClick={() => toggle(r)} className={cn("flex w-full items-center gap-2.5 border-b border-line px-3 py-2 text-left hover:bg-subtle", on && "bg-brass-soft shadow-[inset_2px_0_0_var(--color-brass-strong)]")}>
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
      </div>
      <div className="max-h-[60vh] min-w-0 space-y-2 overflow-y-auto">
        {picked.size ? (
          [...picked.entries()].map(([key, offices]) => {
            const r = byKey.get(key);
            if (!r) return null;
            return (
              <div key={key} className="panel-in rounded border border-line p-3">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold">{r.bank}</span>
                  <span className="text-[12px] text-muted">{r.tier}</span>
                  <button type="button" aria-label={`Remove ${r.bank}`} onClick={() => toggle(r)} className="ml-auto grid size-7 place-items-center rounded text-muted hover:bg-hover hover:text-ink">
                    <X className="size-4" />
                  </button>
                </div>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {r.offices.map((o) => {
                    const need = offices[o.office] ?? 0;
                    return (
                      <div key={o.office} className={cn("flex items-center gap-2 rounded border px-2.5 py-1.5 text-[12.5px]", need ? "border-brass-strong/50 bg-brass-soft/50" : "border-line")}>
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">
                            {o.office} {o.team}
                          </span>
                          <span className="block text-[11.5px] text-muted">{o.full ? "Full: someone's talking to you here" : `${o.awaiting} emailed · ${o.found} found`}</span>
                        </span>
                        <span className="flex items-center gap-1" aria-label={`People to find at ${o.office}`}>
                          <button type="button" aria-label="Fewer" onClick={() => setNeed(key, o.office, need - 1)} className="grid size-6 place-items-center rounded border border-line-2 hover:bg-hover">
                            −
                          </button>
                          <span className="num w-4 text-center font-semibold">{need}</span>
                          <button type="button" aria-label="More" onClick={() => setNeed(key, o.office, need + 1)} className="grid size-6 place-items-center rounded border border-line-2 hover:bg-hover">
                            +
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        ) : (
          <Empty icon={<Search className="size-5" />} title="Pick companies on the left">
            Each one opens here with its offices and how many people to find. “Missing people” picks every bank that still needs someone.
          </Empty>
        )}
      </div>
    </div>
  );
}

function QuickChip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded border border-line-2 px-2 py-0.5 text-ink-2 hover:bg-hover">
      {children}
    </button>
  );
}

/* ---------------- running: progress + live feed ---------------- */

const STATE_MARK: Record<RunPerson["state"], { mark: string; cls: string }> = {
  added: { mark: "✓", cls: "text-green" },
  verifying: { mark: "…", cls: "text-brass-ink" },
  check: { mark: "?", cls: "text-amber" },
  skipped: { mark: "–", cls: "text-muted" },
};

function Running() {
  const run = usePeopleRun();
  const n = (s: RunPerson["state"]) => run.results.filter((r) => r.state === s).length;
  const verifying = n("verifying");
  // Searching is most of the work; checking profiles is the rest.
  // Moves every page: searches done, plus a share of the one being read (pages 1-4 of it).
  const searchPart = run.total ? Math.min(1, (run.searched + (run.current ? Math.min(0.9, (run.current.page - 1) / 4 + 0.1) : 0)) / run.total) : 0;
  const checked = run.results.filter((r) => r.state !== "skipped" && r.state !== "verifying").length;
  const toCheck = checked + verifying;
  const pct =
    run.phase === "done" ? 100 : run.phase === "searching" ? Math.round(searchPart * (run.opts.verify ? 80 : 100)) : run.phase === "verifying" ? 80 + Math.round((toCheck ? checked / toCheck : 1) * 20) : 98;
  const label =
    run.phase === "searching"
      ? `Search ${Math.min(run.searched + 1, run.total)} of ${run.total}${run.current ? ` · page ${run.current.page}` : ""} · ${run.pages} page${run.pages === 1 ? "" : "s"} read`
      : run.phase === "verifying"
        ? `Checking profiles: ${verifying} left`
        : run.phase === "emails"
          ? "Finding their emails"
          : run.running
            ? "Starting…"
            : `Done · ${run.pages} page${run.pages === 1 ? "" : "s"} read`;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-3">
        {run.running && (
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-brass-strong opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-brass-strong" />
          </span>
        )}
        <h2 className="text-[15px] font-semibold">{run.running ? "Coverage is running on LinkedIn" : "Search finished"}</h2>
        <span className="text-[12px] text-muted">{label}</span>
        {run.running ? (
          <Button size="sm" variant="ghost" className="ml-auto" icon={<Square className="size-3" />} onClick={() => void stopPeopleSearch().catch((e) => toast.err((e as Error).message))}>
            Stop
          </Button>
        ) : (
          run.added.length > 0 && (
            <Link href="/outreach" className="ml-auto text-[13px] font-medium text-brass-ink hover:underline">
              Draft and schedule them →
            </Link>
          )
        )}
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
        <div className="h-2 rounded-full bg-brass-strong transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
        <span className="text-green">{n("added")} added</span>
        <span className="text-brass-ink">{verifying} being checked</span>
        <span className="text-amber">{n("check")} for you to check</span>
        <span className="text-muted">{n("skipped")} left out</span>
      </div>
      {run.running && (
        <p className="mt-1 text-[12px] text-muted">
          You can use other Coverage pages in this tab while it runs; closing or reloading this tab stops it. Leave the LinkedIn tab alone. Everything found is saved under Search history as it goes, and it pings
          your laptop and phone when it&apos;s done.
        </p>
      )}
      {run.text && <p className="mt-2 truncate text-[12.5px] text-ink-2" aria-live="polite">{run.text}</p>}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {/* Every result page read, newest first: what was searched and what came of it */}
        <section>
          <h3 className="mb-1 text-[12px] font-semibold text-ink-2">Searches · pages read</h3>
          <ul className="h-48 overflow-y-auto rounded border border-line bg-subtle px-3 py-1.5 text-[12px]">
            {run.current && run.running && (
              <li className="flex gap-2 py-0.5 text-brass-ink">
                <span className="w-3 shrink-0 text-center">…</span>
                <span className="truncate">
                  {run.current.bank} · “{run.current.label}” · reading page {run.current.page}
                </span>
              </li>
            )}
            {run.log.map((l) => (
              <li key={`${l.at}:${l.keywords}:${l.page}`} className="panel-in flex gap-2 py-0.5">
                <span className={cn("w-3 shrink-0 text-center", l.taken ? "text-green" : l.atBank ? "text-ink-2" : "text-muted")}>{l.taken ? "✓" : "·"}</span>
                <span className="min-w-0 truncate" title={`${l.label}: ${l.next}`}>
                  {l.bank} · “{l.keywords}” p{l.page} · {l.cards} people, {l.atBank} at {l.bank}
                  {l.taken ? <span className="text-green">, {l.taken} taken</span> : ""} <span className="text-muted">→ {l.next}</span>
                </span>
              </li>
            ))}
            {!run.log.length && !run.current && <li className="py-0.5 text-muted">Waiting for the first results page…</li>}
          </ul>
        </section>
        {/* The live feed of people: newest first */}
        <section>
          <h3 className="mb-1 text-[12px] font-semibold text-ink-2">People</h3>
          <ul className="h-48 overflow-y-auto rounded border border-line bg-subtle px-3 py-1.5 text-[12px]" aria-live="polite">
            {run.results.slice(0, 60).map((r) => (
              <li key={`${r.slug}:${r.state}`} className="panel-in flex gap-2 py-0.5">
                <span className={cn("w-3 shrink-0 text-center", STATE_MARK[r.state].cls)}>{STATE_MARK[r.state].mark}</span>
                <span className="truncate">
                  {r.name} · {r.bank} {r.office} <span className="text-muted">· {r.why}</span>
                </span>
              </li>
            ))}
            {!run.results.length && <li className="py-0.5 text-muted">Nobody read yet.</li>}
          </ul>
        </section>
      </div>
    </Card>
  );
}

/* ---------------- results ---------------- */

const GROUPS: [RunPerson["state"], string][] = [
  ["added", "Added to your tracker"],
  ["verifying", "Checking their profile"],
  ["check", "For you to check"],
  ["skipped", "Left out"],
];

function Results({ results, running, added, runId, title = "Everyone it read" }: { results: RunPerson[]; running: boolean; added: string[]; runId?: string; title?: string }) {
  const [showSkipped, setShowSkipped] = useState(false);
  if (!results.length) return null;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h3 className="text-[14px] font-semibold">{title}</h3>
        {added.length > 0 && !running && (
          <Link href="/outreach" className="text-[13px] font-medium text-brass-ink hover:underline">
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
                      <><Link href={`/person?id=${encodeURIComponent(r.contactId)}`} className="font-semibold hover:underline">
                        {r.name}
                      </Link><EditContactButton id={r.contactId} name={r.name} className="ml-0.5 align-middle" /></>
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
                      <Button size="sm" icon={<UserPlus className="size-3.5" />} onClick={() => addChecked(r.slug, runId)}>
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

/* ---------------- search history ---------------- */

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Past runs (owner, 2026-12-04: "a search history so I can access past results"): saved while each run goes and
 * synced to your account, so leaving or reloading the tab never loses what was found.
 */
function SearchHistory() {
  const runs = useStore((s) => s.findRuns);
  const deleteFindRun = useStore((s) => s.deleteFindRun);
  const liveId = usePeopleRun((s) => s.runId);
  const [open, setOpen] = useState<string>();
  const [now] = useState(() => Date.now());
  const list = (runs ?? []).filter((r) => r.id !== liveId);
  if (!list.length) return null;
  const shown = list.find((r) => r.id === open);
  const count = (r: FindRunRecord, st: RunPerson["state"]) => r.results.filter((x) => x.state === st).length;
  return (
    <Card>
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <History className="size-4 text-muted" />
        <h3 className="text-[14px] font-semibold">Search history</h3>
        <span className="num text-[12px] text-muted">{list.length}</span>
      </div>
      <ul className="divide-y divide-line">
        {list.map((r) => {
          const cut = r.running; // saved mid-run and this tab isn't running it: the tab was closed or reloaded
          return (
            <li key={r.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-[13px]", open === r.id && "bg-brass-soft")}>
              <button type="button" className="font-semibold hover:underline" onClick={() => setOpen(open === r.id ? undefined : r.id)}>
                {when(r.at)}
              </button>
              <span className="min-w-0 flex-1 truncate text-ink-2">{r.banks.join(", ") || "Search"}</span>
              <span className="text-[12px] text-muted">
                <span className="text-green">{count(r, "added")} added</span> · <span className="text-amber">{count(r, "check")} to check</span> · {r.pages} page{r.pages === 1 ? "" : "s"}
                {cut ? (now - Date.parse(r.savedAt) < 3 * 60_000 ? " · still running in another tab" : " · stopped early (its tab was closed)") : ""}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setOpen(open === r.id ? undefined : r.id)}>
                {open === r.id ? "Hide" : "View"}
              </Button>
              <Button size="sm" variant="ghost" aria-label="Delete from history" icon={<Trash2 className="size-3.5" />} onClick={() => deleteFindRun(r.id)} />
            </li>
          );
        })}
      </ul>
      {shown && (
        <div className="border-t border-line p-3">
          {shown.text && <p className="mb-2 text-[12.5px] text-ink-2">{shown.text}</p>}
          <Results results={shown.results} running={false} added={shown.added} runId={shown.id} title={`Everyone it read · ${when(shown.at)}`} />
        </div>
      )}
    </Card>
  );
}
