"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Plus, Puzzle, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { useExtension } from "@/lib/applyBridge";
import { SITE } from "@/lib/site";
import { aiReady, hasKey } from "@/lib/keys";
import { AiVault, KeyVault } from "@/components/KeyVault";
import { canonBank } from "@/lib/banks";
import { SECTORS, SECTORS_RECOMMENDED_MAX, firmOffice, sectorGroups, sectorsOf, type SectorId } from "@/lib/sectors";
import { uid, cn } from "@/lib/util";
import {
  CYCLE_LABEL,
  MARKETS,
  MARKET_FIRMS,
  OFFICES,
  TEAMS,
  YEAR_LABEL,
  boardsFrom,
  cycleName,
  activeCycles,
  cyclesFor,
  defaultTimeline,
  desksFrom,
  dropNoSponsor,
  firmGroups,
  firmsToAdd,
  gradYearFor,
  hooksFrom,
  marketsOf,
  monthLabel,
  newCycle,
  phaseOf,
  PHASE_LABEL,
  SETUP_STEPS,
  profileFrom,
  rulesFrom,
  sponsorshipOf,
  tasteFromSetup,
  withSectors,
  withTopFirms,
  workAuthAnswers,
  type RecruitingCycle,
  type RecruitingProfile,
  type SchoolYear,
  type SetupAnswers,
  type WorkAuth,
} from "@/lib/onboarding";
import { Button, Card, Field, Input, Select, Textarea, toast } from "@/components/ui";
import { UploadButton } from "@/components/WorkbookControls";
import { TopBanksEditor } from "@/components/TopBanks";
import { OfficeTeamPicker, pickIds } from "@/components/BankDeskPicker";
import { TASTE_MAX } from "@/lib/taste";
import { saveTaste, tasteOf } from "@/lib/tasteActions";
import { ResumeCard } from "@/components/ResumeCard";
import { useSession } from "@/lib/session";
import { checkLinkedIn } from "@/lib/validate";
import { startTour } from "@/components/Tour";

/**
 * Guided setup (owner, 2026-11-30: a friend needs "hella onboarding"; ask the year in school and what they're
 * recruiting for, keep each cycle apart; an international student gets sponsorship flags and firms from markets they
 * can work in; choose firms; recommend the Chrome extension). New empty accounts land here (Shell); anyone can
 * re-run it from the profile menu → Recruiting setup. Pure logic: lib/onboarding.ts.
 */
const STEPS = SETUP_STEPS;
// Step indexes (owner, 2026-11-30: resume + LinkedIn added; Connect requires Google).
const S = { you: 0, resume: 1, auth: 2, cycles: 3, firms: 4, offices: 5, story: 6, connect: 7 } as const;

function initialAnswers(): SetupAnswers {
  const s = useStore.getState().settings;
  const p = s.profile;
  const year: SchoolYear = s.recruiting?.year ?? "sophomore";
  const gradYear = s.recruiting?.gradYear ?? (Number(p.year.match(/20\d{2}/)?.[0]) || gradYearFor(year));
  return {
    name: p.name,
    school: p.school,
    nickname: p.schoolNickname,
    schoolCity: p.schoolCity,
    major: p.major,
    email: p.email,
    phone: p.phone,
    linkedin: p.linkedin,
    hometown: p.hometown,
    pitch: p.pitch,
    club: p.club,
    recruiting: s.recruiting ?? { year, gradYear, cycles: [], focus: 0, workAuth: "citizen", alsoWork: [] },
    top: tasteOf(useStore.getState())?.firms.map((f) => ({ name: f.name, teams: f.teams })) ?? [],
  };
}

/** Suggestions from each sector in turn (both sectors' top firms show, not only the first sector's 12). */
function interleave(lists: string[][]): string[] {
  const out: string[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i] && !out.includes(l[i])) out.push(l[i]);
  return out;
}

/** A cycle's suggested firms: the tier picks, plus the IB banks of markets you can work in, minus non-sponsors if you need one. */
function suggested(c: RecruitingCycle, rp: RecruitingProfile) {
  const sectors = sectorsOf(rp);
  const extra = sectors.includes("ib") ? marketsOf(rp).flatMap((m) => (MARKET_FIRMS[m] ?? []).filter((f) => f.tier !== "Private Equity" || sectors.includes("pe")).map((f) => f.name)) : [];
  return { ...c, firms: dropNoSponsor([...new Set([...c.firms, ...extra])], rp) };
}

export default function StartPage() {
  const router = useRouter();
  const contacts = useStore((s) => s.contacts.length);
  const workbook = useStore((s) => s.workbook);
  const fresh = contacts === 0 && !workbook;
  const resumeName = useStore((s) => s.resumeName);
  const demo = useSession((s) => s.mode === "demo");
  // Required to finish: Google (drafts, replies, calendar, the 9 PM text all need it). The demo can't connect anything.
  const googleOk = useStore((s) => !!s.settings.server?.email) || demo;
  // Autosave (owner, 2026-11-30): the draft is saved on every change, so leaving (Connect Google, installing the
  // extension, a reload, another page) brings you back to the same step. ?step=N (1-based) opens a step you reached.
  const [a, setA] = useState<SetupAnswers>(() => useStore.getState().settings.onboarding?.draft?.answers ?? initialAnswers());
  const [reached, setReached] = useState(() => Math.min(STEPS.length - 1, useStore.getState().settings.onboarding?.draft?.step ?? 0));
  const [step, setStepState] = useState(() => {
    const q = Number(new URLSearchParams(window.location.search).get("step")) - 1;
    return q >= 0 && q <= reached ? q : reached;
  });
  const setStep = (f: number | ((s: number) => number)) =>
    setStepState((s) => {
      const n = typeof f === "function" ? f(s) : f;
      setReached((r) => Math.max(r, n));
      return n;
    });
  const [savedAt, setSavedAt] = useState<string | null>(() => useStore.getState().settings.onboarding?.draft?.at ?? null);
  const saveNow = useCallback(
    (answers: SetupAnswers, at: number) => {
      const stamp = new Date().toISOString();
      useStore.getState().setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, draft: { answers, step: at, at: stamp } } }));
      setSavedAt(stamp);
    },
    [],
  );
  useEffect(() => {
    const t = setTimeout(() => saveNow(a, reached), 500);
    return () => clearTimeout(t);
  }, [a, reached, saveNow]);
  const [tab, setTab] = useState(0);
  const rp = a.recruiting;
  const setRp = (f: (r: RecruitingProfile) => RecruitingProfile) => setA((x) => ({ ...x, recruiting: f(x.recruiting) }));
  const setCycle = (i: number, f: (c: RecruitingCycle) => RecruitingCycle) => setRp((r) => ({ ...r, cycles: r.cycles.map((c, j) => (j === i ? f(c) : c)) }));
  const options = useMemo(() => activeCycles(cyclesFor(rp.year, rp.gradYear), rp), [rp]);

  /** Moving on from step 1 / 2: build the cycles the first time (or when the year changed), with suggested firms. */
  const ensureCycles = () =>
    setRp((r) => {
      const opts = activeCycles(cyclesFor(r.year, r.gradYear), r);
      const valid = r.cycles.filter((c) => opts.some((o) => o.summer === c.summer && o.kind === c.kind));
      if (valid.length) return { ...r, cycles: valid, focus: valid.some((c) => c.summer === r.focus) ? r.focus : valid[0].summer };
      const picks = opts.filter((o) => o.kind !== "freshman").slice(0, 2);
      const cycles = (picks.length ? picks : opts.slice(0, 1)).map((o) => suggested(newCycle(o.summer, o.kind, sectorsOf(r)), { ...r, cycles: [] }));
      return { ...r, cycles, focus: cycles[0]?.summer ?? 0 };
    });

  const next = () => {
    if (step === S.you && !a.name.trim()) return toast.err("Add your name: it goes in your email signature.");
    if (step === S.you && !a.school.trim()) return toast.err("Add your school: your emails and hooks use it.");
    if (step === S.resume) {
      const bad = checkLinkedIn(a.linkedin, true);
      if (bad) return toast.err(`LinkedIn: ${bad} It goes in your signature, and bankers look you up.`);
      if (!resumeName && !demo) return toast.err("Upload your resume: it's attached to every first email.");
    }
    if (step <= S.auth) ensureCycles();
    if (step === S.cycles && !rp.cycles.length) return toast.err("Pick at least one thing you're recruiting for.");
    if (step === S.firms && !a.top?.length) return toast.err("Pick at least one firm for your top 10.");
    setTab(0);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
    window.scrollTo({ top: 0 });
  };

  const finish = () => {
    if (!googleOk) return toast.err("Connect Google first: drafts, replies, your calendar and the 9 PM text all need it.");
    applySetup(a, fresh);
    useStore.getState().setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, draft: undefined } }));
    toast.ok("You're set up. Here's a quick tour, then each section's tour from Home.");
    router.push("/");
    setTimeout(() => startTour(), 400);
  };

  return (
    <div className="mx-auto max-w-[760px] pb-10">
      <div className="mb-3 flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded bg-brass-soft text-brass-ink">
          <Sparkles className="size-4" />
        </span>
        <h1 className="text-[18px] font-bold text-ink">Set up Coverage</h1>
        <span className="ml-auto text-[12px] text-muted" title="Saved as you go: leave any time and pick up here from the ? button or Home.">
          Step {step + 1} of {STEPS.length}
          {savedAt && " · Saved"}
        </span>
        {/* Required for a new account (owner: "not a skip for now"); an existing one can close it. */}
        {(!fresh || demo) && (
          <button
            type="button"
            className="text-[12px] text-muted underline hover:text-ink"
            title="Your answers are saved. Come back from the ? button in the header."
            onClick={() => {
              saveNow(a, reached);
              router.push("/");
            }}
          >
            Close
          </button>
        )}
      </div>
      {fresh && !demo && step === 0 && (
        <p className="mb-3 rounded bg-subtle px-3 py-2 text-[12.5px] text-ink-2">
          About 5 minutes. Coverage needs this to work: your emails, firms and reminders are built from it. It&apos;s saved as you go, so connecting Google or installing the
          extension brings you back to the same step.
        </p>
      )}
      <ol className="mb-3 grid grid-cols-8 gap-1" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => i <= reached && setStep(i)}
              disabled={i > reached}
              title={i <= reached ? `Go to: ${s}` : s}
              aria-label={s}
              aria-current={i === step ? "step" : undefined}
              className="group block w-full text-left disabled:cursor-default"
            >
              <span className={cn("block h-1.5 w-full rounded-full", i === step ? "bg-brass-strong" : i <= reached ? "bg-brass-strong/50 group-hover:bg-brass-strong/80" : "bg-track")} />
              <span className={cn("mt-1 hidden truncate text-[11px] md:block", i === step ? "font-semibold text-ink" : i <= reached ? "text-ink-2" : "text-muted")}>{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <Card className="p-5">
        <h2 className="mb-1 text-[16px] font-semibold text-ink">{STEPS[step]}</h2>
        {step === S.you && <AboutYou a={a} setA={setA} />}
        {step === S.resume && <ResumeStep a={a} setA={setA} />}
        {step === S.auth && <WorkAuthStep rp={rp} setRp={setRp} />}
        {step === S.cycles && <CyclesStep rp={rp} setRp={setRp} options={options} />}
        {step === S.firms && (
          <>
            <p className="mb-3 text-[13px] text-muted">
              Your top {TASTE_MAX} {sectorsOf(rp).every((x) => x === "ib") ? "banks" : "firms"}, most wanted first, and the teams you&apos;re after at each. They lead every list and your notifications; every other firm stays on your lists too.
            </p>
            <TopBanksEditor
              value={a.top ?? []}
              onChange={(top) => setA((x) => ({ ...x, top }))}
              defaultTeams={rp.cycles.find((c) => c.summer === rp.focus)?.teams ?? rp.cycles[0]?.teams ?? []}
              suggestions={[
                ...firmGroups(rp).filter((g) => g.recommended).flatMap((g) => g.firms.map((f) => f.name)),
                ...interleave(sectorsOf(rp).map((id) => sectorGroups([id]).flatMap((g) => g.firms.map((f) => f.name)))),
              ]}
            />
            <details className="mt-5 border-t border-line pt-3">
              <summary className="cursor-pointer text-[13px] font-semibold text-ink">Also keep an eye on… (by cycle, optional)</summary>
              <div className="mt-3">
                <FirmsStep rp={rp} tab={tab} setTab={setTab} setCycle={setCycle} setRp={setRp} />
              </div>
            </details>
          </>
        )}
        {step === S.offices && (
          <>
            <OfficesStep rp={rp} tab={tab} setTab={setTab} setCycle={setCycle} />
            <BankDesksStep a={a} setA={setA} rp={rp} />
          </>
        )}
        {step === S.story && <StoryStep a={a} setA={setA} fresh={fresh} />}
        {step === S.connect && <ToolsStep save={() => saveNow(a, reached)} />}
      </Card>

      <div className="mt-3 flex items-center gap-2">
        {step > 0 && (
          <Button icon={<ArrowLeft className="size-3.5" />} onClick={() => setStep((s) => s - 1)}>
            Back
          </Button>
        )}
        <div className="ml-auto">
          {step < STEPS.length - 1 ? (
            <Button variant="primary" onClick={next}>
              Next <ArrowRight className="ml-1 size-3.5" />
            </Button>
          ) : (
            <Button variant="primary" icon={<Check className="size-3.5" />} onClick={finish} disabled={!googleOk} title={googleOk ? undefined : "Connect Google above first"}>
              Finish and take the tour
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Writes the answers: profile, cycles, email rules (new accounts only), firms + boards + desks, My info's work authorization. */
function applySetup(a: SetupAnswers, fresh: boolean) {
  const st = useStore.getState();
  // Your top banks are in every cycle (boards, desks, firm lists) and become your recruiting taste.
  const rp = { ...a.recruiting, cycles: withTopFirms(a.recruiting.cycles, a.top) };
  const at = new Date().toISOString();
  if (a.top?.length) saveTaste(tasteFromSetup(a.top, rp.cycles));
  st.setSettings((s) => ({
    ...s,
    profile: profileFrom(a, s.profile),
    recruiting: rp,
    onboarding: { ...s.onboarding, doneAt: at },
    // A new account mustn't inherit the owner's UCLA / Seattle hooks or tech-deal sentence; an existing one keeps its own.
    ...(fresh ? { outreach: { ...rulesFrom(a), searchHooks: undefined }, hooks: hooksFrom(a) } : {}),
  }));
  // Each bank's office + groups you picked (setup's "Each bank" list) → the same pick the bank pages use.
  const picks = Object.entries(a.desks ?? {})
    .map(([name, d]) => [canonBank(name), pickIds(d)] as const)
    .filter((x): x is readonly [string, string[]] => !!x[0] && !!x[1]?.length);
  st.setCoverage((c) => ({
    ...c,
    ...(picks.length ? { deskPick: { ...(c.deskPick ?? {}), ...Object.fromEntries(picks) } } : {}),
    added: [...c.added, ...firmsToAdd(rp.cycles, [...st.targets, ...c.added])],
    processCycle: { ...(c.processCycle ?? {}), ...boardsFrom(rp.cycles) },
    plan: fresh || !c.plan?.length ? desksFrom(rp.cycles, () => uid("desk")) : c.plan,
  }));
  const auth = workAuthAnswers(rp.workAuth);
  st.setApply((ap) => ({
    ...ap,
    profile: {
      ...ap.profile,
      school: ap.profile.school || a.school,
      major: ap.profile.major || a.major,
      gradDate: ap.profile.gradDate || `${rp.gradYear}-06`,
      ...(auth && !ap.profile.authorized && !ap.profile.sponsorFuture ? auth : {}),
    },
  }));
}

// ── Steps ─────────────────────────────────────────────────────────────────────────────────────────────────────

function Chips({ options, value, onChange, labels }: { options: string[]; value: string[]; onChange: (v: string[]) => void; labels?: Record<string, string> }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={cn("h-8 rounded border px-2.5 text-[13px]", on ? "border-brass-strong bg-brass-soft font-medium text-brass-ink" : "border-line-2 bg-panel text-ink-2 hover:bg-hover")}
          >
            {on && <Check className="mr-1 inline size-3.5" />}
            {labels?.[o] ?? o}
          </button>
        );
      })}
    </div>
  );
}

function Note({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "amber" }) {
  return <p className={cn("mt-2 rounded px-3 py-2 text-[12.5px]", tone === "amber" ? "bg-amber-soft text-amber" : "bg-subtle text-muted")}>{children}</p>;
}

function AboutYou({ a, setA }: { a: SetupAnswers; setA: (f: (x: SetupAnswers) => SetupAnswers) => void }) {
  const set = (k: keyof SetupAnswers) => (e: React.ChangeEvent<HTMLInputElement>) => setA((x) => ({ ...x, [k]: e.target.value }));
  const rp = a.recruiting;
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">This goes in your email signature and decides which recruiting cycles you&apos;re in.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your name">
          <Input value={a.name} onChange={set("name")} autoComplete="name" />
        </Field>
        <Field label="School">
          <Input value={a.school} onChange={set("school")} placeholder="University of Michigan" />
        </Field>
        <Field label="Year in school">
          <Select
            className="w-full"
            value={rp.year}
            onChange={(e) => {
              const year = e.target.value as SchoolYear;
              setA((x) => ({ ...x, recruiting: { ...x.recruiting, year, gradYear: gradYearFor(year), cycles: [] } }));
            }}
          >
            {(Object.keys(YEAR_LABEL) as SchoolYear[]).map((y) => (
              <option key={y} value={y}>
                {YEAR_LABEL[y]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Graduation year" hint="Change it if you're graduating early or late.">
          <Input type="number" min={2025} max={2035} value={rp.gradYear} onChange={(e) => setA((x) => ({ ...x, recruiting: { ...x.recruiting, gradYear: Number(e.target.value) || x.recruiting.gradYear, cycles: [] } }))} />
        </Field>
        {cyclesFor(rp.year, rp.gradYear).some((c) => c.kind === "sophomore") && (
          <Field label="Sophomore internship" hint="It recruits on its own, earlier and lighter timeline, so Coverage keeps it apart from the junior summer analyst process.">
            <Select
              className="w-full"
              value={rp.sophomore ?? "looking"}
              onChange={(e) => setA((x) => ({ ...x, recruiting: { ...x.recruiting, sophomore: e.target.value as "looking" | "found", cycles: [] } }))}
            >
              <option value="looking">Still looking for one</option>
              <option value="found">I&apos;ve found one already</option>
            </Select>
          </Field>
        )}
        <Field label="Major">
          <Input value={a.major} onChange={set("major")} placeholder="Economics" />
        </Field>
        <Field label="School nickname (optional)" hint={`"Wolverine" makes subjects like "Fellow Wolverine Seeking to Connect".`}>
          <Input value={a.nickname} onChange={set("nickname")} />
        </Field>
        <Field label="School email">
          <Input type="email" value={a.email} onChange={set("email")} autoComplete="email" />
        </Field>
        <Field label="Hometown (optional)" hint="Bankers from the same place are a good reason to reach out.">
          <Input value={a.hometown} onChange={set("hometown")} placeholder="Vancouver, BC" />
        </Field>
      </div>
    </>
  );
}

/** Resume + LinkedIn (owner, 2026-11-30: "have it ask for more stuff (resume, linkedin url)"): both required. */
function ResumeStep({ a, setA }: { a: SetupAnswers; setA: (f: (x: SetupAnswers) => SetupAnswers) => void }) {
  const bad = a.linkedin.trim() ? checkLinkedIn(a.linkedin, true) : undefined;
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">Your resume goes on every first email (never on follow-ups). Your LinkedIn goes in your signature: bankers look you up before they reply.</p>
      <ResumeCard />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Your LinkedIn URL" error={bad}>
          <Input value={a.linkedin} onChange={(e) => setA((x) => ({ ...x, linkedin: e.target.value }))} placeholder="https://www.linkedin.com/in/your-name" />
        </Field>
        <Field label="Phone (optional)" hint="Shown in your signature; also where your 9 PM text goes.">
          <Input value={a.phone} onChange={(e) => setA((x) => ({ ...x, phone: e.target.value }))} autoComplete="tel" placeholder="+1 425 555 0123" />
        </Field>
      </div>
    </>
  );
}

function WorkAuthStep({ rp, setRp }: { rp: RecruitingProfile; setRp: (f: (r: RecruitingProfile) => RecruitingProfile) => void }) {
  const opts: [WorkAuth, string, string][] = [
    ["citizen", "I can work in the US without sponsorship", "US citizen or green card holder"],
    ["sponsor", "I'm international and will need sponsorship", "e.g. F-1: internships on CPT / OPT, a visa for full-time"],
    ["unsure", "Not sure yet", "Nothing is filtered; you can change it later"],
  ];
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">Some firms don&apos;t sponsor visas, so this changes which firms are worth your time.</p>
      <div className="grid gap-2">
        {opts.map(([v, label, hint]) => (
          <label key={v} className={cn("flex cursor-pointer items-start gap-3 rounded border px-3 py-2.5", rp.workAuth === v ? "border-brass-strong bg-brass-soft" : "border-line hover:bg-hover")}>
            <input type="radio" name="auth" className="mt-1 accent-brass-strong" checked={rp.workAuth === v} onChange={() => setRp((r) => ({ ...r, workAuth: v, cycles: [] }))} />
            <span>
              <span className="block text-[13px] font-medium text-ink">{label}</span>
              <span className="block text-[12px] text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      {rp.workAuth === "sponsor" && (
        <>
          <Note tone="amber">
            Many banks screen out anyone who will need sponsorship for the full-time offer, even for internships. Coverage
            flags firms reported not to sponsor (Deutsche Bank, Wells Fargo, the regional banks…) and leaves them out of
            your picks. Always confirm on each posting: policies change by year and program.
          </Note>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Where are you from?">
              <Input value={rp.homeCountry ?? ""} onChange={(e) => setRp((r) => ({ ...r, homeCountry: e.target.value, cycles: [] }))} placeholder="Canada" />
            </Field>
          </div>
        </>
      )}
      <div className="mt-3">
        <span className="mb-1 block text-[12px] text-muted">Could you also work in… (adds firms there to your picks)</span>
        <Chips options={MARKETS} value={rp.alsoWork} onChange={(v) => setRp((r) => ({ ...r, alsoWork: v, cycles: [] }))} />
      </div>
    </>
  );
}

function CyclesStep({ rp, setRp, options }: { rp: RecruitingProfile; setRp: (f: (r: RecruitingProfile) => RecruitingProfile) => void; options: { summer: number; kind: RecruitingCycle["kind"] }[] }) {
  const has = (o: { summer: number; kind: string }) => rp.cycles.some((c) => c.summer === o.summer && c.kind === o.kind);
  return (
    <>
      <SectorPicker rp={rp} setRp={setRp} />
      <h3 className="mt-5 mb-1 text-[14px] font-semibold text-ink">Cycles</h3>
      <p className="mb-3 text-[13px] text-muted">
        Each cycle is its own process: its own firms, timeline and board on the Process page. Tick every one you&apos;re
        going for, then pick the one you&apos;re working on now.
      </p>
      <div className="grid gap-2">
        {options.map((o) => {
          const on = has(o);
          const c = rp.cycles.find((x) => x.summer === o.summer && x.kind === o.kind);
          const t = c?.timeline ?? defaultTimeline(o.kind, o.summer);
          const ph = phaseOf({ ...o, timeline: t });
          return (
            <div key={`${o.kind}${o.summer}`} className={cn("rounded border px-3 py-2.5", on ? "border-brass-strong" : "border-line")}>
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="size-4 accent-brass-strong"
                  checked={on}
                  onChange={(e) =>
                    setRp((r) => {
                      const cycles = e.target.checked ? [...r.cycles, suggested(newCycle(o.summer, o.kind, sectorsOf(r)), r)].sort((x, y) => x.summer - y.summer) : r.cycles.filter((x) => !(x.summer === o.summer && x.kind === o.kind));
                      return { ...r, cycles, focus: cycles.some((x) => x.summer === r.focus) ? r.focus : (cycles[0]?.summer ?? 0) };
                    })
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">{cycleName(o)}</span>
                  <span className="block text-[12px] text-muted">
                    Typically: network from {monthLabel(t.network)}, applications {monthLabel(t.apps)}, interviews {monthLabel(t.interviews)} · now: {PHASE_LABEL[ph.phase]}
                  </span>
                </span>
                {on && (
                  <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
                    <input type="radio" name="focus" className="accent-brass-strong" checked={rp.focus === o.summer} onChange={() => setRp((r) => ({ ...r, focus: o.summer }))} />
                    Focus now
                  </label>
                )}
              </label>
            </div>
          );
        })}
      </div>
      {rp.year === "sophomore" && <Note>Sophomores usually run two at once: sophomore programs now, and the junior summer analyst roles that open in January. Keep them both ticked.</Note>}
    </>
  );
}

/**
 * The sectors you recruit for (owner, 2026-12-17): cards in your order; more than two = an amber note (it spreads your
 * networking thin). Changing them updates each cycle's suggested firms (`withSectors`).
 */
function SectorPicker({ rp, setRp }: { rp: RecruitingProfile; setRp: (f: (r: RecruitingProfile) => RecruitingProfile) => void }) {
  const chosen = sectorsOf(rp);
  const toggle = (id: SectorId) =>
    setRp((r) => {
      const now = sectorsOf(r);
      const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
      return next.length ? withSectors(r, next) : r;
    });
  return (
    <fieldset>
      <legend className="mb-1 text-[14px] font-semibold text-ink">Sectors</legend>
      <p className="mb-2 text-[13px] text-muted">
        Pick up to {SECTORS_RECOMMENDED_MAX}. Your firm lists, job searches and people searches cover only these, and your emails name the field.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {SECTORS.map((s) => {
          const on = chosen.includes(s.id);
          const n = s.groups.reduce((k, g) => k + g.firms.length, 0);
          return (
            <label key={s.id} className={cn("flex cursor-pointer items-start gap-2.5 rounded border px-3 py-2.5", on ? "border-brass-strong bg-brass-soft/40" : "border-line hover:bg-subtle")}>
              <input type="checkbox" className="mt-0.5 size-4 accent-brass-strong" checked={on} onChange={() => toggle(s.id)} disabled={on && chosen.length === 1} />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-ink">
                  {s.label}
                  {on && chosen.length > 1 && <span className="ml-1.5 text-[11.5px] font-normal text-muted">#{chosen.indexOf(s.id) + 1}</span>}
                </span>
                <span className="block text-[12px] text-muted">
                  {s.blurb} · {n} firms
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {chosen.length > SECTORS_RECOMMENDED_MAX && (
        <Note tone="amber">
          {chosen.length} sectors spread your networking thin: each needs its own stories, contacts and timeline. Most people do best with {SECTORS_RECOMMENDED_MAX}.
        </Note>
      )}
    </fieldset>
  );
}

function CycleTabs({ rp, tab, setTab }: { rp: RecruitingProfile; tab: number; setTab: (i: number) => void }) {
  if (rp.cycles.length < 2) return null;
  return (
    <div role="tablist" className="mb-3 flex gap-4 border-b border-line">
      {rp.cycles.map((c, i) => (
        <button key={c.summer + c.kind} role="tab" type="button" aria-selected={tab === i} onClick={() => setTab(i)} className={cn("-mb-px border-b-2 px-1 pb-2 text-[13px]", tab === i ? "border-brass-strong font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}>
          {cycleName(c)}
        </button>
      ))}
    </div>
  );
}

function FirmsStep({ rp, tab, setTab, setCycle, setRp }: { rp: RecruitingProfile; tab: number; setTab: (i: number) => void; setCycle: (i: number, f: (c: RecruitingCycle) => RecruitingCycle) => void; setRp: (f: (r: RecruitingProfile) => RecruitingProfile) => void }) {
  const [typed, setTyped] = useState("");
  const i = Math.min(tab, rp.cycles.length - 1);
  const c = rp.cycles[i];
  if (!c) return null;
  const picked = new Set(c.firms.map(canonBank));
  const toggle = (name: string, on: boolean) => setCycle(i, (x) => ({ ...x, firms: on ? [...x.firms, name] : x.firms.filter((f) => canonBank(f) !== canonBank(name)) }));
  const groups = firmGroups(rp);
  const listed = new Set(groups.flatMap((g) => g.firms.map((f) => canonBank(f.name))));
  const own = c.firms.filter((f) => !listed.has(canonBank(f)));
  const other = rp.cycles.find((x) => x !== c);
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">The firms you&apos;re going for in each cycle. They can differ: a firm in both shows on both boards.</p>
      <CycleTabs rp={rp} tab={i} setTab={setTab} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] text-ink-2">{c.firms.length} picked</span>
        {other && (
          <Button size="sm" variant="ghost" onClick={() => setCycle(i, (x) => ({ ...x, firms: [...new Set([...x.firms, ...other.firms])] }))}>
            Add {cycleName(other).split(" · ")[1]}&apos;s firms
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setCycle(i, (x) => ({ ...x, firms: [] }))}>
          Clear
        </Button>
      </div>
      <div className="grid gap-4">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[13px] font-semibold text-ink">{g.title}</span>
              {g.recommended && <span className="rounded bg-green-soft px-1.5 py-0.5 text-[11px] text-green">Recommended for you</span>}
              <button type="button" className="ml-auto text-[12px] text-brass-ink hover:underline" onClick={() => setCycle(i, (x) => ({ ...x, firms: dropNoSponsor([...new Set([...x.firms, ...g.firms.map((f) => f.name)])], rp) }))}>
                Add all
              </button>
            </div>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {g.firms.map((f) => {
                const sp = sponsorshipOf(f.name, rp);
                const warn = rp.workAuth === "sponsor" && sp.value === "no";
                return (
                  <label key={f.name} className="flex items-center gap-2 py-1 text-[13px]">
                    <input type="checkbox" className="size-4 accent-brass-strong" checked={picked.has(canonBank(f.name))} onChange={(e) => toggle(f.name, e.target.checked)} />
                    <span className={cn("min-w-0 flex-1 truncate", warn ? "text-muted" : "text-ink")}>
                      {f.name}
                      {firmOffice(f.name) && <span className="ml-1 text-[11.5px] text-muted">{firmOffice(f.name)}</span>}
                    </span>
                    {rp.workAuth === "sponsor" && (
                      <SponsorToggle firm={f.name} value={sp.value} yours={sp.yours} onChange={(v) => setRp((r) => ({ ...r, sponsorship: { ...r.sponsorship, [canonBank(f.name)]: v } }))} />
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        <div>
          <span className="mb-1.5 block text-[13px] font-semibold text-ink">Other firms</span>
          {own.map((f) => (
            <label key={f} className="flex items-center gap-2 py-1 text-[13px]">
              <input type="checkbox" className="size-4 accent-brass-strong" checked onChange={() => toggle(f, false)} />
              {f}
            </label>
          ))}
          <form
            className="mt-1 flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const n = typed.trim();
              if (n && !picked.has(canonBank(n))) toggle(n, true);
              setTyped("");
            }}
          >
            <div className="w-64">
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type a firm (bank, PE fund, boutique)" aria-label="Add a firm" />
            </div>
            <Button size="sm" type="submit" icon={<Plus className="size-3.5" />} disabled={!typed.trim()}>
              Add
            </Button>
          </form>
        </div>
      </div>
    </>
  );
}

function SponsorToggle({ firm, value, yours, onChange }: { firm: string; value?: "yes" | "no"; yours: boolean; onChange: (v: "yes" | "no") => void }) {
  if (value === "no")
    return (
      <button type="button" onClick={() => onChange("yes")} title={`${yours ? "You marked it" : "Reported"}: doesn't sponsor. Click if you know ${firm} does.`} className="inline-flex items-center gap-1 rounded bg-amber-soft px-1.5 py-0.5 text-[11px] text-amber">
        <AlertTriangle className="size-3" /> No sponsorship{yours ? "" : "?"}
      </button>
    );
  return (
    <button type="button" onClick={() => onChange("no")} title={`Mark ${firm} as not sponsoring`} className="text-[11px] text-muted hover:text-ink">
      {value === "yes" ? "Sponsors" : "Sponsors?"}
    </button>
  );
}

function OfficesStep({ rp, tab, setTab, setCycle }: { rp: RecruitingProfile; tab: number; setTab: (i: number) => void; setCycle: (i: number, f: (c: RecruitingCycle) => RecruitingCycle) => void }) {
  const i = Math.min(tab, rp.cycles.length - 1);
  const c = rp.cycles[i];
  if (!c) return null;
  const setT = (k: keyof RecruitingCycle["timeline"]) => (e: React.ChangeEvent<HTMLInputElement>) => setCycle(i, (x) => ({ ...x, timeline: { ...x.timeline, [k]: e.target.value } }));
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">Where and which groups, and when things happen. Bank coverage counts people per office and group from this.</p>
      <CycleTabs rp={rp} tab={i} setTab={setTab} />
      <span className="mb-1 block text-[12px] text-muted">Offices</span>
      <Chips options={OFFICES.filter((o) => o !== "Toronto" || rp.alsoWork.includes("Canada") || /canad/i.test(rp.homeCountry ?? "")).filter((o) => o !== "London" || rp.alsoWork.includes("UK"))} value={c.offices} onChange={(offices) => setCycle(i, (x) => ({ ...x, offices }))} />
      <span className="mt-3 mb-1 block text-[12px] text-muted">Groups</span>
      <Chips options={TEAMS} value={c.teams} onChange={(teams) => setCycle(i, (x) => ({ ...x, teams }))} />
      <span className="mt-4 mb-1 block text-[12px] text-muted">Timeline ({CYCLE_LABEL[c.kind]}; typical dates, change them to your school&apos;s)</span>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Start networking">
          <Input type="month" value={c.timeline.network ?? ""} onChange={setT("network")} />
        </Field>
        <Field label="Applications open">
          <Input type="month" value={c.timeline.apps ?? ""} onChange={setT("apps")} />
        </Field>
        <Field label="Interviews">
          <Input type="month" value={c.timeline.interviews ?? ""} onChange={setT("interviews")} />
        </Field>
      </div>
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setCycle(i, (x) => ({ ...x, timeline: defaultTimeline(x.kind, x.summer) }))}>
        Back to typical dates
      </Button>
    </>
  );
}

/**
 * Each bank you picked: one office (most banks let you apply to one) and the groups there. Starts from your top
 * banks' teams and your cycle's offices; skip any bank to use your usual desks (warned later when that's several).
 */
function BankDesksStep({ a, setA, rp }: { a: SetupAnswers; setA: (f: (x: SetupAnswers) => SetupAnswers) => void; rp: RecruitingProfile }) {
  const focus = rp.cycles.find((c) => c.summer === rp.focus) ?? rp.cycles[0];
  const offices = [...new Set(rp.cycles.flatMap((c) => c.offices))];
  const names = [...new Set([...(a.top ?? []).map((t) => t.name), ...(focus?.firms ?? [])].map((n) => n.trim()).filter(Boolean))].slice(0, 30);
  if (!names.length) return null;
  const valueOf = (name: string) =>
    a.desks?.[name] ?? { office: offices.length === 1 ? offices[0] : "", teams: a.top?.find((t) => t.name === name)?.teams ?? focus?.teams ?? [] };
  return (
    <div className="mt-6 border-t border-line pt-4">
      <h3 className="text-[14px] font-semibold text-ink">Each bank: office and groups</h3>
      <p className="mb-3 text-[12.5px] text-muted">
        Most banks let you apply to one office. Pick it and the groups you want there; leave a bank on &quot;Not picked&quot; to use the offices and groups above. Change any of them later in
        Settings → Outreach rules, or on the bank&apos;s page.
      </p>
      <ul className="space-y-2">
        {names.map((name) => (
          <li key={name} className="grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-center">
            <span className="truncate text-[13px] font-medium text-ink">{name}</span>
            <OfficeTeamPicker value={valueOf(name)} offices={offices.length ? offices : undefined} compact onChange={(d) => setA((x) => ({ ...x, desks: { ...(x.desks ?? {}), [name]: d } }))} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function StoryStep({ a, setA, fresh }: { a: SetupAnswers; setA: (f: (x: SetupAnswers) => SetupAnswers) => void; fresh: boolean }) {
  return (
    <>
      <p className="mb-3 text-[13px] text-muted">
        One or two sentences about your own experience go into your first emails. Coverage never writes experience you
        didn&apos;t give it: leave this blank and the email has no such sentence.
      </p>
      <Field label="Your background (optional)" hint={`e.g. "This summer I interned at a search fund, where I built models for two software acquisitions."`}>
        <Textarea rows={3} value={a.pitch} onChange={(e) => setA((x) => ({ ...x, pitch: e.target.value }))} />
      </Field>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Finance club (optional)">
          <Input value={a.club} onChange={(e) => setA((x) => ({ ...x, club: e.target.value }))} />
        </Field>
        <Field label="City your school is in (optional)">
          <Input value={a.schoolCity} onChange={(e) => setA((x) => ({ ...x, schoolCity: e.target.value }))} />
        </Field>
      </div>
      {!fresh && <Note>Your email hooks and outreach rules are kept as they are. Change them in Settings → Email.</Note>}
    </>
  );
}

/**
 * Everything here works without leaving setup (owner, 2026-11-30: "you can't do step 7/7 without leaving the setup
 * page"): keys are added in place, the Web Store opens in a new tab, and Connect Google comes back to this step
 * (the draft is saved first).
 */
function ToolsStep({ save }: { save: () => void }) {
  const ext = useExtension((s) => s.version);
  const settings = useStore((s) => s.settings);
  const google = !!settings.server?.email;
  const ai = aiReady(settings);
  const finder = hasKey(settings, "apollo") || hasKey(settings, "hunter");
  const workbook = useStore((s) => !!s.workbook);
  const [open, setOpen] = useState<"ai" | "finder" | null>(null);
  const [connecting, setConnecting] = useState(false);
  const linkBtn = "text-[12.5px] font-medium text-brass-ink hover:underline";
  return (
    <>
      <p className="mb-1 text-[13px] text-muted">
        Google is required to finish. The rest you can do here or in each section&apos;s tour after (Email sets up the AI key and a test draft; Your 9 PM text sets up WhatsApp).
      </p>
      <ToolRow
        done={google}
        title="Connect Google (required)"
        body={
          google
            ? `Connected (${settings.server?.email}).`
            : "Gmail drafts and scheduling, replies tracked, your calendar's coffee chats, the 9 PM text. Google's screen opens (if it says the app isn't verified: Advanced → Continue), then you're back on this step."
        }
        action={
          google ? null : (
            <Button
              size="sm"
              variant="primary"
              loading={connecting}
              onClick={async () => {
                save();
                setConnecting(true);
                try {
                  const { connectServer } = await import("@/lib/serverSync");
                  await connectServer(`/start?step=${SETUP_STEPS.length}`);
                } catch (e) {
                  toast.err((e as Error).message);
                  setConnecting(false);
                }
              }}
            >
              Connect
            </Button>
          )
        }
      />
      <ToolRow
        done={!!ext}
        title="Add the Coverage Chrome extension (recommended)"
        body={
          ext
            ? `Connected (v${ext}).`
            : "Finds bankers on LinkedIn from your own browser, adds people in one click and fills job applications. It opens in a new tab; come back here and press Check again."
        }
        action={
          ext ? null : (
            <div className="flex flex-col items-end gap-1">
              <a href={SITE.extension.chromeUrl || "/extension"} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded bg-brass-strong px-3 text-[12.5px] font-semibold text-white hover:bg-brass-hover">
                <Puzzle className="size-3.5" /> Add to Chrome
              </a>
              {/* A new extension can't reach a tab opened before it: reload (the setup reopens on this step). */}
              <button type="button" className="text-[11.5px] text-muted underline hover:text-ink" onClick={() => (save(), window.location.reload())}>
                Installed it? Check again
              </button>
            </div>
          )
        }
      />
      <ToolRow
        done={ai}
        title="Add an AI key"
        body="Drafts personal lines and reads replies. A free Google Gemini key works (aistudio.google.com → Get API key)."
        action={
          ai ? null : (
            <button type="button" className={linkBtn} aria-expanded={open === "ai"} onClick={() => setOpen(open === "ai" ? null : "ai")}>
              {open === "ai" ? "Close" : "Add here"}
            </button>
          )
        }
      >
        {open === "ai" && !ai && <AiVault />}
      </ToolRow>
      <ToolRow
        done={finder}
        title="Add an email finder"
        body="Apollo (free plan) finds bankers' work emails. Hunter works too (Settings → Data)."
        action={
          finder ? null : (
            <button type="button" className={linkBtn} aria-expanded={open === "finder"} onClick={() => setOpen(open === "finder" ? null : "finder")}>
              {open === "finder" ? "Close" : "Add here"}
            </button>
          )
        }
      >
        {open === "finder" && !finder && <KeyVault service="apollo" placeholder="Apollo API key" />}
      </ToolRow>
      <ToolRow done={workbook} title="Bring a recruiting spreadsheet (optional)" body="Already tracking people in Excel? Upload it and Coverage reads every contact. No spreadsheet is fine: start from Find people." action={<UploadButton label="Upload .xlsx" />} />
    </>
  );
}

function ToolRow({ done, title, body, action, children }: { done: boolean; title: string; body: React.ReactNode; action: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-line py-3 last:border-b-0">
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border", done ? "border-green bg-green text-white" : "border-line-2")}>{done && <Check className="size-3" />}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-ink">{title}</div>
        <div className="text-[12.5px] text-muted">{body}</div>
        {children && <div className="mt-2">{children}</div>}
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}
