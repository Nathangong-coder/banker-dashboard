"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, CircleHelp, Loader2 } from "lucide-react";
import Link from "@/components/Link";
import { StackedBars, Swatch } from "@/components/charts";
import { Tabs } from "@/components/crm";
import { Button, Card, Modal, Select, toast } from "@/components/ui";
import { DAY_ORDER, FEW, HOUR_ORDER, MIN_CROWD, MIN_STUDENTS, headline, pts, report, saysWhy, schoolNote, type Against, type Comparison as Result, type Duel, type Lift, type Part, type Reason, type Report, type SharedEmail, type What } from "@/lib/compare";
import { exampleEmails } from "@/lib/compareExample";
import { readShared, refreshShared, startSharing, stopSharing, yourShared, type PoolState } from "@/lib/compareRun";
import { schoolName } from "@/lib/schools";
import { signInHref, useSession } from "@/lib/session";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";

/**
 * Comparison (owner, 2026-12-27): your rate next to other students', what explains the gap, "Fellow …" school by school,
 * and two different emails to the same banker. Real once you share and at least MIN_STUDENTS others do (lib/server/pool.ts);
 * until then everything drawn is the made-up example, your side too: real emails against invented students would say
 * untrue things about you. Rules: lib/compare.ts.
 */
const WITH: { id: Against; label: string }[] = [
  { id: "all", label: "Compared with every student" },
  { id: "school", label: "Compared with your school" },
  { id: "others", label: "Compared with other schools" },
];
const COLOR: Record<What, string> = { replied: "var(--chart-3)", opened: "var(--chart-1)" };
const GRAY = "color-mix(in oklab, var(--muted) 38%, var(--panel))";
const p100 = (v: number) => `${Math.round(v * 100)}%`;
const word = (w: What) => (w === "replied" ? "Replied" : "Opened");
const link = "font-medium text-brass-ink hover:underline max-sm:min-h-9";
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Whether you share, and the numbers. Opening the page sends your latest emails if you do. */
function usePool() {
  const signedIn = useSession((s) => s.mode === "account");
  const sharing = useStore((s) => !!s.settings.shareCompare);
  const [state, setState] = useState<PoolState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (what: () => Promise<PoolState | undefined>) => {
    setBusy(true);
    setError("");
    try {
      const s = await what();
      if (s) setState(s);
      return !!s;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!signedIn || asked) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one request per visit
    setAsked(true);
    void run(sharing ? refreshShared : readShared);
  }, [signedIn, sharing, asked, run]);
  return { signedIn, state, error, busy, run };
}

export function Comparison() {
  const [what, setWhat] = useState<What>("replied");
  const [against, setAgainst] = useState<Against>("all");
  const [help, setHelp] = useState<"how" | "share" | null>(null);
  const pool = usePool();
  const real = pool.state?.report;
  const waiting = pool.signedIn && !pool.state && !pool.error;
  const example = useMemo(() => {
    if (real || waiting) return undefined;
    const e = exampleEmails();
    return report(e.mine, e.pool);
  }, [real, waiting]);
  const r: Report | undefined = real ?? example;
  const g = r?.gap[against][what];
  return (
    <>
      <Sharing pool={pool} onShow={() => setHelp("share")} />
      {waiting && (
        <Card className="flex items-center gap-2 p-6 text-[13px] text-muted" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading the numbers…
        </Card>
      )}
      {r && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="What to compare" className="inline-flex h-8 overflow-hidden rounded border border-line-2 bg-panel text-[13px] max-sm:h-11">
              {(["replied", "opened"] as const).map((w) => (
                <button key={w} type="button" aria-pressed={what === w} onClick={() => setWhat(w)} className={cn("border-l border-line-2 px-3 first:border-l-0", what === w ? "bg-brass-soft font-semibold text-brass-ink" : "text-ink-2 hover:bg-hover")}>
                  {word(w)}
                </button>
              ))}
            </div>
            <Select value={against} aria-label="Compared with" className="w-auto" onChange={(e) => setAgainst(e.target.value as Against)}>
              {WITH.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </Select>
            <Button className="sm:ml-auto" icon={<CircleHelp className="size-3.5" />} onClick={() => setHelp("how")}>
              How is this worked out?
            </Button>
          </div>

          {g ? (
            <>
              <Standing c={g.c} s={g.s} what={what} />
              <Why key={`${what}:${against}`} c={g.c} what={what} />
            </>
          ) : (
            <Card className="p-6 text-[13px] text-ink-2">
              {against !== "all"
                ? `Not enough students to split by school: it takes ${MIN_STUDENTS} others from yours and ${MIN_STUDENTS} from elsewhere, so nobody's own numbers can be worked out.`
                : what === "opened"
                  ? "None of your shared emails were tracked, or too few of the others' were. Opens need open tracking on when the email goes out."
                  : "Too few emails to compare yet."}
            </Card>
          )}
          <Ties schools={r.schools[what]} ties={r.ties[what]} what={what} />
          <SameBanker list={r.duels[what]} what={what} />
        </>
      )}

      <Modal open={help === "how"} onClose={() => setHelp(null)} title="How is this worked out?" wide>
        <HowItWorks />
      </Modal>
      <Modal open={help === "share"} onClose={() => setHelp(null)} title={pool.state?.on ? "What you share" : "What would be shared"} wide>
        {help === "share" && <WhatIsShared pool={pool} onDone={() => setHelp(null)} />}
      </Modal>
    </>
  );
}

/** The bar on top: whether the numbers are real, how many share, and the one thing to do about it. */
function Sharing({ pool: { signedIn, state, error, busy, run }, onShow }: { pool: ReturnType<typeof usePool>; onShow: () => void }) {
  const need = MIN_STUDENTS - (state?.others ?? 0);
  const example = "Every student, school and rate on this page is made up, yours too.";
  const stop = async () => {
    if (await run(stopSharing)) toast.ok("Stopped. Your emails are out of everyone's numbers.");
  };
  const bar = (tone: string, text: ReactNode, actions: ReactNode) => (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line px-4 py-2.5 text-[13px] text-ink", tone)} role="note">
      <p className="min-w-0 flex-1 basis-[280px]">{text}</p>
      {actions}
    </div>
  );
  if (signedIn && !state && !error) return null;
  if (state?.on)
    return bar(
      state.report ? "bg-panel" : "bg-amber-soft",
      state.report ? (
        <>
          <span className="font-semibold">Real numbers from {count(state.others, "other student")}.</span> You share {count(state.emails, "email")}.
        </>
      ) : (
        <>
          <span className="font-semibold">Example numbers.</span> You share {count(state.emails, "email")}. {state.emails ? (need > 0 ? `${count(state.others, "other student")} ${state.others === 1 ? "does" : "do"} too; the real page starts at ${MIN_STUDENTS}.` : "") : "It starts once your first emails are old enough to count."} {example}
        </>
      ),
      <>
        <button type="button" className={link} onClick={onShow}>
          What you share
        </button>
        <button type="button" className={link} disabled={busy} onClick={() => void stop()}>
          Stop sharing
        </button>
      </>,
    );
  return bar(
    "bg-amber-soft",
    <>
      <span className="font-semibold">Example numbers.</span> {example} {error ? <span className="text-red">{error}</span> : signedIn ? "Share yours to compare with real students." : "Sign in to compare with real students."}
    </>,
    signedIn ? (
      <Button size="sm" onClick={onShow}>
        Share my numbers…
      </Button>
    ) : (
      <button type="button" className={link} onClick={onShow}>
        What would be shared
      </button>
    ),
  );
}

const Title = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-2.5">
    <h3 className="text-[14px] font-semibold">{children}</h3>
    {right && <div className="sm:ml-auto">{right}</div>}
  </div>
);
const Keys = ({ items }: { items: [string, string][] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
    {items.map(([l, c]) => (
      <li key={l} className="flex items-center gap-1.5">
        <Swatch color={c} /> {l}
      </li>
    ))}
  </ul>
);

/* ---------------- where you stand ---------------- */

function Standing({ c, s, what }: { c: Result; s: NonNullable<Report["gap"]["all"]["replied"]>["s"]; what: What }) {
  const near = `color-mix(in oklab, ${COLOR[what]} 40%, var(--panel))`;
  const did = what === "replied" ? "answered" : "opened";
  return (
    <Card>
      <div className="grid grid-cols-[minmax(0,1fr)] divide-y divide-line lg:grid-cols-[340px_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
        <div className="p-5">
          <dl className="grid grid-cols-2 gap-4">
            <Figure title="You" color={COLOR[what]} rate={c.you.rate} note={`${c.you.n} of ${c.you.of} emails`} />
            <Figure title="Everyone else" color={GRAY} rate={c.others.rate} note={`${c.students} students`} />
          </dl>
          <p className="mt-4 text-[13px] text-ink-2">{headline(c, what)}</p>
        </div>
        <div className="min-w-0 p-5">
          <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", s ? "mb-8" : "mb-2")}>
            <h3 className="text-[14px] font-semibold">{s ? `Ahead of ${s.ahead} of ${s.of} students` : "Where you stand"}</h3>
            {s && (
              <span className="sm:ml-auto">
                <Keys items={[["You", COLOR[what]], ["Students near you", near], ["Everyone else", GRAY]]} />
              </span>
            )}
          </div>
          {s ? (
            <>
              <StackedBars
                buckets={s.bins.map((b) => String(Math.round(b.from * 100)))}
                series={[
                  { key: "them", label: "Other students", color: GRAY, values: s.bins.map((b) => (b.you ? 0 : b.others)) },
                  { key: "with", label: "Students near you", color: near, values: s.bins.map((b) => (b.you ? b.others : 0)) },
                  { key: "you", label: "You", color: COLOR[what], values: s.bins.map((b) => (b.you ? 1 : 0)) },
                ]}
                format={(v) => String(Math.round(v))}
                tick={(b) => `${b}%`}
                title={(b) => `${b}% to ${Number(b) + 5}% ${did}`}
                height={150}
                label={`Students at each share ${did}`}
              />
              <p className="mt-2 text-center text-[12px] text-muted">Share of a student&apos;s emails that were {did}</p>
            </>
          ) : (
            <p className="text-[13px] text-muted">This chart needs {MIN_CROWD} students. With fewer, it could give away how one of them is doing.</p>
          )}
        </div>
      </div>
    </Card>
  );
}

function Figure({ title, color, rate, note }: { title: string; color: string; rate: number; note: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[13px] text-ink-2">
        <Swatch color={color} /> {title}
      </dt>
      <dd className="num mt-0.5 text-[28px] leading-9 font-semibold text-ink">{p100(rate)}</dd>
      <dd className="text-[12px] text-muted">{note}</dd>
    </div>
  );
}

/* ---------------- why ---------------- */

const COLS = "grid-cols-[minmax(0,1fr)_84px_16px] sm:grid-cols-[minmax(220px,2fr)_minmax(0,4fr)_84px_16px]";

/** From everyone else's rate to yours, one reason at a time: each bar starts where the one above it ends. */
function Why({ c, what }: { c: Result; what: What }) {
  const [open, setOpen] = useState<string | null>(null);
  const starts = c.reasons.map((_, i) => c.others.rate + c.reasons.slice(0, i).reduce((s, r) => s + r.points, 0));
  const high = Math.max(c.you.rate, c.others.rate, ...starts, ...starts.map((s, i) => s + c.reasons[i].points));
  const x = (v: number) => `${(Math.max(0, v) / (high * 1.08)) * 100}%`;
  const total = (label: string, rate: number, color: string, first: boolean) => (
    <div className={cn("grid items-center gap-x-4 px-2 py-2.5 text-[13px] font-semibold", COLS, first ? "border-b border-line" : "")}>
      <span>{label}</span>
      <span className="relative h-5 max-sm:order-last max-sm:col-span-full max-sm:mt-1" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-r" style={{ width: x(rate), background: color }} />
      </span>
      <span className="num text-right">{p100(rate)}</span>
    </div>
  );
  const row = (r: Reason, i: number) => {
    const [a, b] = [starts[i], starts[i] + r.points];
    const none = Math.abs(r.points) < 0.005;
    return (
      <div key={r.id} className="border-b border-line">
        <button type="button" disabled={!r.parts.length} aria-expanded={r.parts.length ? open === r.id : undefined} onClick={() => setOpen(open === r.id ? null : r.id)} className={cn("group/row grid w-full items-center gap-x-4 rounded px-2 py-2.5 text-left text-[13px] enabled:hover:bg-subtle", COLS)}>
          <span className="min-w-0">
            <span className="font-semibold text-ink group-enabled/row:group-hover/row:underline">{r.title}</span>
            <span className="block text-[12px] text-ink-2">{saysWhy(r, c, what)}</span>
          </span>
          <span className="relative h-5 max-sm:order-last max-sm:col-span-full max-sm:mt-1" aria-hidden>
            <span className="absolute -inset-y-3 w-px bg-line-2" style={{ left: x(c.others.rate) }} />
            <span className="absolute inset-y-0 min-w-[2px] rounded-[2px]" style={{ left: x(Math.min(a, b)), width: `calc(${x(Math.max(a, b))} - ${x(Math.min(a, b))})`, background: none ? GRAY : r.id === "rest" ? `color-mix(in oklab, var(--muted) 60%, var(--panel))` : r.points > 0 ? "var(--green)" : "var(--red)" }} />
          </span>
          <span className={cn("num text-right", none || r.id === "rest" ? "text-muted" : cn("font-semibold", r.points > 0 ? "text-green" : "text-red"))}>{pts(r.points)}</span>
          {r.parts.length > 0 && <ChevronDown className={cn("size-4 text-muted transition-transform", open === r.id && "rotate-180")} aria-hidden />}
        </button>
        {open === r.id && <Parts r={r} what={what} />}
      </div>
    );
  };
  return (
    <Card>
      <Title right={<Keys items={[["Helps you", "var(--green)"], ["Costs you", "var(--red)"]]} />}>What makes the difference</Title>
      <div className="p-3">
        {total("Everyone else", c.others.rate, GRAY, true)}
        {c.reasons.map(row)}
        {total("You", c.you.rate, COLOR[what], false)}
      </div>
      {c.tryNext && (
        <p className="border-t border-line px-5 py-3 text-[13px] text-ink-2">
          <span className="font-semibold text-ink">Worth trying:</span> {c.tryNext.dim === "wording" ? `${c.tryNext.label.toLowerCase()} emails` : `sending ${c.tryNext.dim === "day" ? `on ${c.tryNext.label}s` : c.tryNext.label}`}. You do that {p100(c.tryNext.now)} of the time. With everything else the same, other students&apos; emails suggest it adds about {Math.max(1, Math.round(c.tryNext.points * 100))} {Math.round(c.tryNext.points * 100) <= 1 ? "point" : "points"}.{" "}
          <Link href={c.tryNext.dim === "wording" ? "/drafts" : "/settings?tab=email&sub=sending"} className="font-medium text-brass-ink hover:underline">
            {c.tryNext.dim === "wording" ? "Open drafts" : "Change your send times"}
          </Link>
        </p>
      )}
    </Card>
  );
}

const ORDER = [...HOUR_ORDER, ...DAY_ORDER, "Analyst", "Associate", "VP"];
/** The mix behind one reason: how much of it you do, how much others do, and how it goes for them. */
function Parts({ r, what }: { r: Reason; what: What }) {
  const dims = [...new Set(r.parts.map((p) => p.dim))];
  const cell = "num py-1 text-right";
  return (
    <div className="px-2 pt-1 pb-4 sm:max-w-[760px]">
      <table className="w-full text-[13px]">
        {dims.map((d, i) => {
          const list = r.parts.filter((p) => p.dim === d && (p.yours >= 0.01 || p.theirs >= 0.01));
          if (list.every((p) => ORDER.includes(p.label))) list.sort((a, b) => ORDER.indexOf(a.label) - ORDER.indexOf(b.label));
          return (
            <tbody key={d}>
              <tr className="border-b border-line text-[12px] text-muted">
                <th scope="col" className={cn("pb-1 text-left font-normal", i && "pt-4")}>{d}</th>
                <th scope="col" className="w-[17%] pb-1 text-right align-bottom font-normal">Your emails</th>
                <th scope="col" className="w-[17%] pb-1 text-right align-bottom font-normal">Theirs</th>
                <th scope="col" className="w-[20%] pb-1 text-right align-bottom font-normal">{word(what)}, theirs</th>
                <th scope="col" className="hidden w-[18%] pb-1 text-right align-bottom font-normal sm:table-cell">Effect on you</th>
              </tr>
              {list.map((p: Part) => (
                <tr key={p.label}>
                  <th scope="row" className="py-1 text-left font-normal text-ink">{p.label}</th>
                  <td className={cn(cell, "text-ink")}>{p100(p.yours)}</td>
                  <td className={cn(cell, "text-ink-2")}>{p100(p.theirs)}</td>
                  <td className={cn(cell, "text-ink-2")}>{p.rate === undefined ? "too few" : p100(p.rate)}</td>
                  <td className={cn(cell, "hidden sm:table-cell", Math.abs(p.points) < 0.005 ? "text-muted" : p.points > 0 ? "text-green" : "text-red")}>{Math.abs(p.points) < 0.005 ? "–" : pts(p.points)}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/* ---------------- "Fellow …", school by school ---------------- */

function Ties({ schools, ties, what }: { schools: Lift[]; ties: Report["ties"]["replied"]; what: What }) {
  const [tab, setTab] = useState<"school" | "tie">("school");
  const lifts = tab === "school" ? schools : ties.flatMap((t) => [t.you, t.others].filter((x): x is Lift => !!x));
  const none = !lifts.length;
  const max = Math.max(0.01, ...lifts.filter((l) => l.got.of >= FEW).flatMap((l) => [l.got.rate, l.plain]));
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-2 border-b border-line pr-2 pl-5">
        <h3 className="py-2.5 text-[14px] font-semibold">Naming what you share</h3>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "school", label: "Fellow …, by school" }, { id: "tie", label: "Every kind of tie" }]} className="border-b-0 max-sm:-ml-3 max-sm:w-[calc(100%+12px)] sm:ml-auto" />
      </div>
      <div className="p-5">
        <p className="mb-1 max-w-[88ch] text-[13px] text-ink-2">
          {tab === "tie" ? "Your ties next to everyone else's. Every school's own name counts as “same uni”." : none ? `A school shows up here once ${MIN_STUDENTS} of its students share.` : schoolNote(schools)}
        </p>
        <div className={none ? "hidden" : ""}>
        <div className="mb-4">
          <Keys items={[["A plain email to the same people", GRAY], ["Added by naming it", COLOR[what]]]} />
        </div>
        <div className="-mx-2">
          <div className={cn("grid items-end gap-x-3 px-2 pb-1.5 text-[12px] text-muted", LIFT)}>
            <span>{tab === "school" ? "School" : "What you share"}</span>
            <span className="hidden sm:block" />
            <span className="text-right">{word(what)}</span>
            <span className="text-right">Adds</span>
            <span className="hidden text-right sm:block">{tab === "school" ? "To alumni" : "Used in"}</span>
          </div>
          {tab === "school"
            ? schools.map((s) => <LiftRow key={s.key} l={s} label={s.label} sub={s.sub} max={max} what={what} bold={s.you} />)
            : ties.map((t) => (
                <div key={t.tie} className="border-t border-line py-1.5 first-of-type:border-t-0">
                  <div className="px-2 pt-1 text-[12px] font-semibold text-muted">{t.label}</div>
                  {t.you && <LiftRow l={t.you} label="You" max={max} what={what} bold />}
                  {t.others && <LiftRow l={t.others} label="Everyone else" max={max} what={what} />}
                </div>
              ))}
        </div>
        <p className="mt-3 max-w-[88ch] text-[12px] text-muted">
          {tab === "school"
            ? "To alumni = how many of that school's emails could name it. A school with fewer alumni in banking gets to use its name less. Pale = what it adds could still be luck."
            : "Used in = how many of the emails name it. Pale = could still be luck."}
        </p>
        </div>
      </div>
    </Card>
  );
}

const LIFT = "grid-cols-[minmax(0,1fr)_56px_76px] sm:grid-cols-[minmax(150px,210px)_minmax(0,1fr)_60px_80px_88px]";
function LiftRow({ l, label, sub, max, what, bold }: { l: Lift; label: string; sub?: string; max: number; what: What; bold?: boolean }) {
  const w = (v: number) => `${(v / (max * 1.02)) * 100}%`;
  const less = l.adds < 0;
  if (l.got.of < FEW)
    return (
      <div className="flex justify-between gap-3 px-2 py-1.5 text-[13px]">
        <span className={bold ? "font-semibold text-ink" : "text-ink"}>{label}</span>
        <span className="text-muted">
          Only {l.got.of} {l.got.of === 1 ? "email" : "emails"}: too few to tell
        </span>
      </div>
    );
  return (
    <div className={cn("grid items-center gap-x-3 rounded px-2 py-1.5 text-[13px]", LIFT, bold && "bg-brass-soft")} title={`${l.got.n} of ${l.got.of} emails from ${l.students} ${l.students === 1 ? "student" : "students"}. A plain email to the same people: ${p100(l.plain)}.`}>
      <span className={cn("min-w-0 truncate", bold ? "font-semibold text-ink" : "text-ink")}>
        {label}
        {sub && <span className="font-normal text-muted"> {sub}{bold ? ", you" : ""}</span>}
      </span>
      <span className={cn("flex h-5 gap-[2px] max-sm:order-last max-sm:col-span-full max-sm:mt-1", !l.sure && "opacity-60")} aria-hidden>
        <span className={cn("h-full", less && "rounded-r")} style={{ width: w(less ? l.got.rate : l.plain), background: GRAY }} />
        {less ? <span className="h-full rounded-r border border-dashed border-muted" style={{ width: w(-l.adds) }} /> : <span className="h-full rounded-r" style={{ width: w(l.adds), background: COLOR[what] }} />}
      </span>
      <span className="num text-right font-semibold">{p100(l.got.rate)}</span>
      <span className={cn("num text-right", l.sure ? "text-ink" : "text-muted")}>{pts(l.adds)}</span>
      <span className="num hidden text-right text-ink-2 sm:block">{p100(l.used)}</span>
    </div>
  );
}

/* ---------------- the same banker, two emails ---------------- */

function SameBanker({ list, what }: { list: Duel[]; what: What }) {
  const did = what === "replied" ? "answered" : "opened";
  return (
    <Card>
      <Title>Same banker, two different emails</Title>
      <div className="p-5">
        <p className="max-w-[88ch] text-[13px] text-ink-2">Two students wrote to the same person, and one thing about their emails was different. The bar counts the bankers who {did} only one of the two.</p>
        {list.length ? (
          <ul className="mt-2 divide-y divide-line">
            {list.map((d) => (
              <DuelRow key={d.id} d={d} did={did} color={COLOR[what]} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[13px] text-muted">Too few bankers got two emails that differ in one thing.</p>
        )}
      </div>
    </Card>
  );
}

function DuelRow({ d, did, color }: { d: Duel; did: string; color: string }) {
  const one = d.onlyA + d.onlyB;
  const ahead = d.wins[d.onlyA >= d.onlyB ? 0 : 1];
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-6 gap-y-2 py-3.5 text-[13px] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div>
        <p className="font-semibold">{d.title}</p>
        <p className="text-[12px] text-ink-2">{d.onlyA === d.onlyB ? "No difference so far." : d.p < 0.05 ? `${ahead} wins, and that is unlikely to be luck.` : `${ahead} is ahead, but it could still be luck.`}</p>
      </div>
      <div>
        <div className="mb-1 flex justify-between gap-4 text-[12px]">
          <span className="text-ink">
            {d.a} <span className="num font-semibold">{d.onlyA}</span>
          </span>
          <span className="text-ink">
            <span className="num font-semibold">{d.onlyB}</span> {d.b}
          </span>
        </div>
        <div className="relative flex h-5 gap-[2px]" aria-hidden>
          <span className="rounded-l" style={{ flexGrow: d.onlyA, flexBasis: 0, background: color }} />
          <span className="rounded-r" style={{ flexGrow: d.onlyB, flexBasis: 0, background: GRAY }} />
          {one > 0 && <span className="absolute -inset-y-1 left-1/2 w-[2px] -translate-x-1/2 bg-ink ring-1 ring-panel" />}
        </div>
        <p className="mt-1 text-[12px] text-muted">
          {d.pairs} bankers got one of each. {d.both} {did} both, {d.neither} neither.
        </p>
      </div>
    </li>
  );
}

/* ---------------- help ---------------- */

const Q = ({ q, children }: { q: string; children: ReactNode }) => (
  <section>
    <h4 className="text-[14px] font-semibold text-ink">{q}</h4>
    <div className="mt-1 max-w-[80ch] space-y-1.5 text-ink-2">{children}</div>
  </section>
);

function HowItWorks() {
  return (
    <div className="space-y-5 text-[13px]">
      <Q q="Where do the reasons come from?">
        <p>Coverage looks at the other students&apos; emails and works out what each thing is worth by itself: the bank, their title, the hour, the wording, the tie, the school. Then it looks at how your emails differ. Sending twice as many in the afternoon as everyone else, when afternoons get fewer replies, costs you points.</p>
        <p>The reasons always add up to the gap. “Everything else” is what none of them explain: your resume, your profile, or luck.</p>
      </Q>
      <Q q="How can “fellow bruin” be compared with “fellow wolverine”?">
        <p>Not by their rates: one school&apos;s alumni may sit at banks that answer more. So each is compared with a plain email to those same people, and only what naming the school adds is put side by side.</p>
      </Q>
      <Q q="And “same banker, two different emails”?">
        <p>It is the fairest test here, because the person is the same. Each banker counts once. The student is still different, so it can&apos;t rule out that one had the stronger resume or wrote first.</p>
      </Q>
      <Q q="Does this prove what works?">
        <p>No. It shows what goes with more replies among students who chose how to write. Trying it on your own emails (Analytics) is the proof.</p>
      </Q>
    </div>
  );
}

const NEVER = ["Your name or email address", "The banker's name, address or LinkedIn", "The bank's name (only its type)", "The words of any email or reply", "Notes, chats, your resume or your grades"];

/** The whole of what one email shares (your latest one if you have sent any), and the button that turns it on. */
function WhatIsShared({ pool, onDone }: { pool: ReturnType<typeof usePool>; onDone: () => void }) {
  const [yours] = useState(() => yourShared().map((x) => x.email));
  const last = yours[yours.length - 1];
  const e: SharedEmail = last ?? exampleEmails().mine[0];
  const on = !!pool.state?.on;
  const start = async () => {
    if (!(await pool.run(startSharing))) return;
    toast.ok("You're sharing. Thank you: every student makes the numbers better.");
    onDone();
  };
  const rows: [string, string][] = [
    ["Student", "A random code"],
    ["School", e.school === "other" ? "Other school" : schoolName(e.school)],
    ["Banker", "A scrambled code made from their address, only to see that two students wrote to the same person"],
    ["Kind of bank", e.bank],
    ["Title", e.level],
    ["Office", e.office],
    ["What you share", { same: "Same uni", other: "Other uni", background: "Background", none: "Nothing named" }[e.tie]],
    ["Wording", { tailored: "Tailored", template: "Template", other: "Other wording" }[e.wording]],
    ["Sent", `${e.day}, ${e.hour}`],
    ["Replied", e.replied ? "Yes" : "No"],
    ["Opened", e.opened === undefined ? "Not tracked" : e.opened ? "Yes" : "No"],
  ];
  return (
    <div className="space-y-5 text-[13px]">
      <div className="max-w-[80ch] space-y-1.5 text-ink-2">
        <p>{on ? `You share the kinds of your first emails, ${pool.state!.emails} so far, and new ones as you send them.` : `Your first emails, ${yours.length ? `${yours.length} so far, and new ones as you send them` : "as you send them"}: what kind each was and whether it was answered. Never what it said or who it was to.`}</p>
        <p>Other students only ever see totals, worked out on our server. A group with fewer than {MIN_STUDENTS} students is never shown. Stop any time and your emails are out of everyone&apos;s numbers at once.</p>
      </div>
      <section>
        <h4 className="mb-1 text-[14px] font-semibold">{last ? `One of your emails, as it ${on ? "is" : "would be"} shared` : `One email, as it ${on ? "is" : "would be"} shared`}</h4>
        <dl className="divide-y divide-line border-y border-line">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 py-1.5 sm:grid-cols-[160px_minmax(0,1fr)]">
              <dt className="text-muted">{k}</dt>
              <dd className="text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h4 className="mb-1 text-[14px] font-semibold">Never shared</h4>
        <ul className="list-disc space-y-0.5 pl-5 text-ink-2">
          {NEVER.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>
      <div className="-mx-4 -mb-4 flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-line bg-subtle px-4 py-3">
        {pool.error && <p className="mr-auto text-red">{pool.error}</p>}
        <Button onClick={onDone}>{on ? "Close" : "Not now"}</Button>
        {!on &&
          (pool.signedIn ? (
            <Button variant="primary" disabled={pool.busy} onClick={() => void start()}>
              {pool.busy ? "Sharing…" : "Share my numbers"}
            </Button>
          ) : (
            <a href={signInHref("/compare")} className="flex h-8 items-center rounded bg-brass-strong px-3 font-semibold text-white hover:bg-brass-hover">
              Sign in to share
            </a>
          ))}
      </div>
    </div>
  );
}
