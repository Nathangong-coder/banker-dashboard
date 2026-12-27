"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, CircleHelp, Plus, Tags, Trash2, X } from "lucide-react";
import Link from "@/components/Link";
import { FillPie, Pie, SliceMark, StackedBars, Swatch } from "@/components/charts";
import { Tabs } from "@/components/crm";
import { Button, Card, Input, Modal, Select, toast } from "@/components/ui";
import { funnel } from "@/lib/analytics";
import { HELP, MIN_EMAILS, emailOpens, groupsOf, numbersOf, outcomes, sections, takeaway, weeksOf, type Group, type Rate, type Section } from "@/lib/emailInsights";
import { GROUPS, emailRows, tagDue, tagHelp, tagList, taggerKey, validRule, withTag, type EmailRow, type EmailTag, type RowKind, type TagRule } from "@/lib/emailTags";
import { segmentOf, tierIndex } from "@/lib/segments";
import { waitingByTie, withExpected } from "@/lib/tieCompare";
import type { Contact } from "@/lib/types";
import { useStore } from "@/lib/store";
import { askSignIn } from "@/lib/session";
import { cn, dateFormat, fmtDate, uid } from "@/lib/util";

/**
 * Analytics → Replies & opens (owner, 2026-12-27). Every section is the same card: one question, a few ways to split the
 * emails, a pie that fills up (blue = opened, green = replied) and the same numbers as rows. Opened and replied are always
 * drawn the same way, side by side. "What do these numbers mean?" opens the help next to the page; each section's
 * question mark opens it at that section. Numbers: lib/emailInsights.ts; tags: lib/emailTags.ts.
 */
const OPENED = "var(--chart-1)";
const REPLIED = "var(--chart-3)";
const pct = (r: Rate) => (r.of ? `${Math.round(r.rate * 100)}%` : "—");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const link = "font-medium text-brass-ink hover:underline";

const PERIODS = [
  { id: "all", label: "All time", days: 0 },
  { id: "90", label: "Last 90 days", days: 90 },
  { id: "30", label: "Last 30 days", days: 30 },
] as const;

export function RepliesAndOpens() {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const targets = useStore((s) => s.targets);
  const added = useStore((s) => s.coverage.added);
  const tracking = useStore((s) => s.tracking);
  const [now] = useState(() => Date.now());
  const [kind, setKind] = useState<RowKind>("first");
  const [only, setOnly] = useState("");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("all");
  const [help, setHelp] = useState<string | null>(null);

  const tags = useMemo(() => tagList(settings), [settings]);
  const all = useMemo(() => emailRows(contacts, settings, now), [contacts, settings, now]);
  const opens = useMemo(() => emailOpens(tracking.messages, tracking.mx), [tracking]);
  const tiers = useMemo(() => tierIndex(targets, added ?? []), [targets, added]);
  const list = useMemo(() => sections(kind, { settings, templates, tiers }), [kind, settings, templates, tiers]);
  const ofKind = useMemo(() => all.filter((r) => r.kind === kind), [all, kind]);
  const rows = useMemo(() => {
    const days = PERIODS.find((p) => p.id === period)!.days;
    return withTag(ofKind, only, tags).filter((r) => !days || !r.at || now - Date.parse(r.at) < days * 86_400_000);
  }, [ofKind, only, tags, period, now]);
  const waiting = useMemo(() => waitingByTie(contacts, settings), [contacts, settings]);
  const present = useMemo(() => new Set(ofKind.flatMap((r) => r.tags)), [ofKind]);
  const reset = () => {
    setOnly("");
    setPeriod("all");
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={kind} aria-label="Which emails" className="w-auto" onChange={(e) => (setKind(e.target.value as RowKind), setOnly(""))}>
          <option value="first">First emails</option>
          <option value="followup">Follow-ups</option>
        </Select>
        <Select value={period} aria-label="Sent when" className="w-auto" onChange={(e) => setPeriod(e.target.value as typeof period)}>
          {PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
        <Select value={only} aria-label="Only emails tagged" className="w-auto max-w-[240px]" onChange={(e) => setOnly(e.target.value)}>
          <option value="">Every kind of email</option>
          {GROUPS.filter((g) => tags.some((t) => t.group === g && present.has(t.id))).map((g) => (
            <option key={g} value={`group:${g}`}>
              Only {g}
            </option>
          ))}
          {tags
            .filter((t) => present.has(t.id))
            .map((t) => (
              <option key={t.id} value={t.id}>
                Only {t.label}
              </option>
            ))}
        </Select>
        <TagNow rows={ofKind} />
        <Button size="sm" icon={<CircleHelp className="size-3.5" />} className="ml-auto" aria-expanded={!!help} onClick={() => setHelp(help ? null : "chart")}>
          What do these numbers mean?
        </Button>
      </div>

      {rows.some((r) => r.outcome !== "upcoming") ? (
        <>
          <Totals rows={rows} opens={opens} kind={kind} onHelp={setHelp} />
          {list.map((x) => (
            <SectionCard key={`${kind}:${x.id}`} section={x} rows={rows} opens={opens} tags={tags} tiers={tiers} waiting={kind === "first" ? waiting : undefined} onHelp={() => setHelp(`s:${x.id}`)} />
          ))}
          <Weeks rows={rows} opens={opens} now={now} />
        </>
      ) : (
        <Card className="p-6 text-[13px] text-ink-2">
          No {kind === "first" ? "first emails" : "follow-ups"} match this.{" "}
          {(only || period !== "all") && (
            <button type="button" className={link} onClick={reset}>
              Show all of them
            </button>
          )}
        </Card>
      )}
      <OwnTags rows={all} />
      {help && <HelpPanel at={help} sections={list} tags={tags} onClose={() => setHelp(null)} />}
    </>
  );
}

/* ---------------- the totals ---------------- */

function Totals({ rows, opens, kind, onHelp }: { rows: EmailRow[]; opens: Map<string, boolean>; kind: RowKind; onHelp: (id: string) => void }) {
  const n = useMemo(() => numbersOf(rows, opens), [rows, opens]);
  const people = useMemo(() => [...new Set(rows.filter((r) => r.outcome !== "upcoming").map((r) => r.contact))], [rows]);
  const f = useMemo(() => funnel(people), [people]);
  const on = useStore((s) => !!s.settings.tracking?.on);
  const steps = [
    { label: "People emailed", n: f.emailed },
    { label: "Replied", n: f.replied },
    { label: "Had a chat", n: f.chatted },
    { label: "Referred you", n: f.referred },
  ];
  return (
    <Card>
      <div className="grid grid-cols-[minmax(0,1fr)] divide-y divide-line lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)] lg:divide-x lg:divide-y-0">
        <Ring
          title="Opened"
          rate={n.opened}
          note={n.opened.of ? `${n.opened.n} of ${plural(n.opened.of, "tracked email")}` : "No tracked emails yet"}
          onHelp={() => onHelp("opened")}
          slices={[
            { key: "yes", label: "Opened", color: OPENED, value: n.opened.n },
            { key: "no", label: "Not that we saw", color: "var(--line-2)", value: n.opened.of - n.opened.n },
          ]}
        >
          {!on ? (
            <Link href="/settings?tab=email&sub=sending" className={link}>
              Turn on open tracking
            </Link>
          ) : (
            <Link href="/tracking" className={link}>
              Every open, email by email
            </Link>
          )}
        </Ring>
        <Ring
          title="Replied"
          rate={n.replied}
          note={`${n.replied.n} of ${plural(n.replied.of, "email")}`}
          onHelp={() => onHelp("replied")}
          slices={[
            { key: "yes", label: "Replied", color: REPLIED, value: n.replied.n - n.quiet },
            { key: "quiet", label: "Replied, then went quiet", color: `color-mix(in srgb, ${REPLIED} 45%, var(--panel))`, value: n.quiet },
            { key: "no", label: "No answer", color: "var(--line-2)", value: n.replied.of - n.replied.n },
          ]}
        >
          {n.waiting > 0 && <span className="text-muted">{plural(n.waiting, "newer email")} not counted yet</span>}
        </Ring>
        <div className="p-5">
          <h3 className="text-[14px] font-semibold">What came of it</h3>
          <dl className="mt-3 space-y-3 text-[13px]">
            {steps.map((x) => (
              <div key={x.label}>
                <div className="flex justify-between">
                  <dt className="text-ink-2">{x.label}</dt>
                  <dd className="num font-semibold">{x.n}</dd>
                </div>
                <div className="mt-1 h-2 rounded-r bg-track" aria-hidden>
                  <div className="h-2 rounded-r bg-ink-2" style={{ width: `${f.emailed ? (x.n / f.emailed) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </dl>
          {kind === "followup" && <p className="mt-3 text-[12px] text-muted">People who got at least one follow-up.</p>}
        </div>
      </div>
    </Card>
  );
}

/** Opened and replied: the same ring, the same legend. */
function Ring({ title, rate, note, slices, onHelp, children }: { title: string; rate: Rate; note: string; slices: { key: string; label: string; color: string; value: number }[]; onHelp: () => void; children?: ReactNode }) {
  const f = (v: number) => plural(v, "email");
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 p-5">
      <Pie size={148} slices={slices} format={f} center={<span className="num text-[28px] font-semibold text-ink">{pct(rate)}</span>} />
      <div className="min-w-[150px] flex-1 text-[13px]">
        <h3 className="flex items-center gap-1 text-[14px] font-semibold">
          {title}
          <Ask label={`What counts as ${title.toLowerCase()}?`} onClick={onHelp} />
        </h3>
        <p className="text-[12px] text-muted">{note}</p>
        <ul className="mt-2 space-y-1">
          {slices.map(
            (s) =>
              (s.value > 0 || s.key === "yes") && (
                <li key={s.key} className="flex items-center gap-2 text-ink-2">
                  <Swatch color={s.color} />
                  <span className="flex-1">{s.label}</span>
                  <span className="num">{s.value}</span>
                </li>
              ),
          )}
        </ul>
        <p className="mt-2 text-[12px]">{children}</p>
      </div>
    </div>
  );
}

const Ask = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" title={label} aria-label={label} onClick={onClick} className="-m-1 rounded p-1.5 text-muted hover:bg-hover hover:text-ink">
    <CircleHelp className="size-3.5" />
  </button>
);

/* ---------------- one question ---------------- */

const SHOWN = 8;

function SectionCard({ section, rows, opens, tags, tiers, waiting, onHelp }: { section: Section; rows: EmailRow[]; opens: Map<string, boolean>; tags: EmailTag[]; tiers: Map<string, string>; waiting?: Map<string, Contact[]>; onHelp: () => void }) {
  const [lensId, setLens] = useState(section.lenses[0].id);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<Group | null>(null);
  const [every, setEvery] = useState(false);
  const lens = section.lenses.find((l) => l.id === lensId) ?? section.lenses[0];
  const { groups, left } = useMemo(() => {
    const g = groupsOf(lens, rows, opens);
    return lens.ties ? { ...g, groups: withExpected(g.groups, rows, outcomes(opens), (c) => segmentOf(c, "tier", tiers)) } : g;
  }, [lens, rows, opens, tiers]);
  const todo = lens.ties ? waiting : undefined;
  const unused = todo ? tags.filter((t) => t.category === "connection" && t.id !== "tie-none" && todo.get(t.id)?.length && !groups.some((g) => g.key === t.id)) : [];
  // A long list keeps the first rows and one "the rest" slice, so the pie stays readable.
  const top = every || groups.length <= SHOWN ? groups : groups.slice(0, SHOWN - 1);
  const rest = groups.slice(top.length);
  const restRows = useMemo(() => rest.flatMap((g) => g.rows), [rest]);
  const shown: Group[] = rest.length ? [...top, { key: "rest", label: `${rest.length} more`, ...numbersOf(restRows, opens), rows: restRows }] : top;
  const total = shown.reduce((a, g) => a + g.sent, 0) || 1;
  const best = shown.filter((g) => g.replied.of >= MIN_EMAILS);
  const bestOpen = Math.max(0, ...shown.filter((g) => g.opened.of >= MIN_EMAILS).map((g) => g.opened.rate));
  const bestReply = Math.max(0, ...best.map((g) => g.replied.rate));
  const at = shown.find((g) => g.key === hover);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-2 border-b border-line pr-2 pl-5">
        <h3 className="flex items-center gap-1 py-2.5 text-[14px] font-semibold">
          {section.title}
          <Ask label={`What does “${section.title}” compare?`} onClick={onHelp} />
        </h3>
        <Tabs value={lens.id} onChange={(id) => (setLens(id), setEvery(false), setHover(null))} tabs={section.lenses.map((l) => ({ id: l.id, label: l.label }))} className="border-b-0 max-sm:-ml-3 max-sm:w-[calc(100%+12px)] sm:ml-auto" />
      </div>
      {groups.length ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-8 gap-y-4 p-5 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="flex flex-col items-center">
            <FillPie
              key={lens.id}
              slices={shown.map((g) => ({ key: g.key, label: g.label, value: g.sent, fills: [g.opened.of ? g.opened.rate : undefined, g.replied.rate], pale: g.replied.of < MIN_EMAILS }))}
              colors={[OPENED, REPLIED]}
              hover={hover}
              onHover={setHover}
              onPick={(k) => setOpen(shown.find((g) => g.key === k) ?? null)}
              label={`${section.title}, ${lens.label}: ${shown.map((g) => `${g.label} ${g.sent} sent, ${pct(g.opened)} opened, ${pct(g.replied)} replied`).join("; ")}`}
            />
            <p className="mt-2 h-9 text-center text-[12px] leading-[18px] text-muted" aria-hidden>
              {at ? (
                <>
                  <span className="font-semibold text-ink">{at.label}</span>
                  <br />
                  {Math.round((at.sent / total) * 100)}% of these emails
                </>
              ) : (
                <>
                  Wider slice = more emails
                  <br />
                  Fuller slice = better rate
                </>
              )}
            </p>
          </div>
          <div className="min-w-0">
            <ul className="space-y-1 text-[13px] text-ink-2">
              {lens.notes ? lens.notes(groups).map((n) => <li key={n}>{n}</li>) : best.length < 2 || groups.length < 2 ? <li>{groups.length < 2 ? "Nothing to compare yet: every email here is in one group." : `Too few emails to compare yet: two groups need ${MIN_EMAILS} each.`}</li> : (["opened", "replied"] as const).map((w) => <li key={w}>{takeaway(groups, w)}</li>)}
            </ul>
            <table className="mt-3 w-full text-[13px]">
              <thead className="text-[12px] text-muted">
                <tr className="border-b border-line">
                  <th className="pb-2 text-left font-semibold">{lens.label}</th>
                  <th className="pb-2 pl-3 text-right font-semibold">Sent</th>
                  {todo && <th className="hidden pb-2 pl-3 text-right font-semibold md:table-cell">Not emailed</th>}
                  <th className="pb-2 pl-3 text-right font-semibold sm:w-[27%] sm:pl-6 sm:text-left">
                    <span className="inline-flex items-center gap-1.5">
                      <Swatch color={OPENED} /> Opened
                    </span>
                  </th>
                  <th className="pb-2 pl-3 text-right font-semibold sm:w-[27%] sm:pl-6 sm:text-left">
                    <span className="inline-flex items-center gap-1.5">
                      <Swatch color={REPLIED} /> Replied
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((g, i) => {
                  const from = shown.slice(0, i).reduce((a, x) => a + x.sent, 0) / total;
                  const head = g.under && g.under !== shown[i - 1]?.under;
                  return (
                    <Fragment key={g.key}>
                    {head && (
                      <tr>
                        <th colSpan={4} scope="colgroup" className="pt-3 pb-1 text-left text-[12px] font-semibold text-muted">
                          {g.under}
                        </th>
                      </tr>
                    )}
                    <tr className={cn("h-9 max-sm:h-11", hover === g.key && "bg-subtle", g.replied.of < MIN_EMAILS && "text-muted")} onMouseEnter={() => setHover(g.key)} onMouseLeave={() => setHover(null)}>
                      <td className="py-1.5">
                        <button type="button" className="flex items-center gap-2 text-left hover:underline" title={g.help} onClick={() => (g.key === "rest" ? setEvery(true) : setOpen(g))} onFocus={() => setHover(g.key)} onBlur={() => setHover(null)}>
                          <SliceMark from={from} to={from + g.sent / total} on={hover === g.key} />
                          {g.label}
                        </button>
                      </td>
                      <td className="num py-1.5 pl-3 text-right">{g.sent}</td>
                      {todo && <td className="num hidden py-1.5 pl-3 text-right md:table-cell">{todo.get(g.key)?.length ?? 0}</td>}
                      <RateCell r={g.opened} color={OPENED} best={bestOpen} none="not tracked" expect={g.expected?.opened} />
                      <RateCell r={g.replied} color={REPLIED} best={bestReply} none="too new" expect={g.expected?.replied} />
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {shown.some((g) => g.expected?.replied !== undefined || g.expected?.opened !== undefined) && (
              <p className="mt-3 flex items-center gap-2 text-[12px] text-muted">
                <span className="hidden h-4 w-[2px] shrink-0 bg-ink sm:block" aria-hidden />
                <span>
                  <span className="sm:hidden">“vs” is </span>
                  <span className="hidden sm:inline">The line is </span>
                  what similar people did when no tie was named.
                </span>
              </p>
            )}
            {unused.length > 0 && (
              <p className="mt-2 text-[12px] text-muted">
                In your tracker, never tried: {unused.map((t) => `${t.label} (${todo!.get(t.id)!.length})`).join(", ")}.
              </p>
            )}
            {left > 0 && <p className="mt-2 text-[12px] text-muted">{plural(left, "more email")} not shown: Coverage doesn&apos;t know this about {left === 1 ? "it" : "them"}.</p>}
            {every && groups.length > SHOWN && (
              <button type="button" className={cn(link, "mt-2 text-[12px]")} onClick={() => setEvery(false)}>
                Show fewer
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="p-5 text-[13px] text-muted">Coverage doesn&apos;t know this about any of these emails yet.</p>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.label ?? ""} wide>
        {open && (
          <>
            {open.help && <p className="mb-2 text-[13px] text-ink-2">{open.help}</p>}
            <p className="border-b border-line pb-3 text-[13px] text-muted">
              {plural(open.sent, "email")} sent. Opened {open.opened.of ? `${open.opened.n} of ${open.opened.of} tracked` : "not tracked"}. Replied {open.replied.n} of {open.replied.of}
              {open.waiting ? `, ${open.waiting} too new to count` : ""}.
            </p>
            {!!todo?.get(open.key)?.length && <NotEmailed people={todo.get(open.key)!} rate={open.replied} />}
            <EmailList rows={open.rows} tags={tags} opens={opens} />
          </>
        )}
      </Modal>
    </Card>
  );
}

/** The people with this tie you haven't written to, and what to expect if they answer like the others. */
function NotEmailed({ people, rate }: { people: Contact[]; rate: Rate }) {
  const about = Math.round(people.length * rate.rate);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3 text-[13px]">
      <p className="min-w-0 flex-1 basis-[260px]">
        <span className="font-semibold">{plural(people.length, "person", "people")} like this not emailed yet:</span> {people.slice(0, 4).map((c) => `${c.name} (${c.bank})`).join(", ")}
        {people.length > 4 ? ` and ${people.length - 4} more` : ""}.{rate.of >= MIN_EMAILS && about > 0 ? ` If they answer like the others, expect about ${plural(about, "reply", "replies")}.` : ""}
      </p>
      <Link href={`/drafts?ids=${people.map((c) => encodeURIComponent(c.id)).join(",")}`} className={link}>
        Write to them
      </Link>
    </div>
  );
}

/** Opened and replied, drawn the same way: a bar on a 0 to 100% track and the number. `expect` = the fair line for a tie. */
function RateCell({ r, color, best, none, expect }: { r: Rate; color: string; best: number; none: string; expect?: number }) {
  const few = r.of < MIN_EMAILS;
  if (!r.of) return <td className="py-1.5 pl-3 text-right text-[12px] text-muted sm:pl-6 sm:text-left">{none}</td>;
  return (
    <td className="py-1.5 pl-3 sm:pl-6" title={`${r.n} of ${r.of}. Likely between ${Math.round(r.lo * 100)}% and ${Math.round(r.hi * 100)}%${few ? ", too few emails to tell" : ""}.${expect === undefined ? "" : ` Similar people with no tie named: ${Math.round(expect * 100)}%.`}`}>
      <div className="flex items-center justify-end gap-2">
        <div className="relative hidden h-2.5 flex-1 rounded-r bg-track sm:block" aria-hidden>
          <div className={cn("h-2.5 rounded-r", few && "opacity-45")} style={{ width: `${r.rate * 100}%`, background: color }} />
          {expect !== undefined && <span className="absolute -top-1 h-[18px] w-[2px] -translate-x-1/2 bg-ink ring-2 ring-panel" style={{ left: `${expect * 100}%` }} />}
        </div>
        <span className={cn("num w-10 text-right", !few && best > 0 && r.rate === best && "font-semibold")}>
          {pct(r)}
          {expect !== undefined && <span className="block text-[11px] font-normal whitespace-nowrap text-muted sm:hidden">vs {Math.round(expect * 100)}%</span>}
        </span>
      </div>
    </td>
  );
}

/* ---------------- week by week ---------------- */

function Weeks({ rows, opens, now }: { rows: EmailRow[]; opens: Map<string, boolean>; now: number }) {
  const weeks = useMemo(() => weeksOf(rows, opens, 12, now), [rows, opens, now]);
  const day = (w: string) => dateFormat("en-US", { month: "short", day: "numeric" })(new Date(`${w}T12:00:00`));
  const series = [
    { key: "replied", label: "Replied", color: REPLIED, values: weeks.map((w) => w.replied) },
    { key: "opened", label: "Opened, no reply", color: OPENED, values: weeks.map((w) => w.opened) },
    { key: "silent", label: "Nothing seen yet", color: "var(--line-2)", values: weeks.map((w) => w.silent) },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-2.5">
        <h3 className="text-[14px] font-semibold">Week by week</h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2 sm:ml-auto">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <Swatch color={s.color} /> {s.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="p-5 pt-7">
        <StackedBars buckets={weeks.map((w) => w.week)} series={series} format={(v) => String(Math.round(v))} tick={day} title={(w) => `Week of ${day(w)}`} height={180} label="Emails sent each week" />
        <p className="mt-2 text-[12px] text-muted">Each bar is the emails you sent that week, and what has become of them since.</p>
      </div>
    </Card>
  );
}

/* ---------------- help ---------------- */

/** The help, next to the page so both can be read together. `at` = which answer to open ("replied", "s:who"). */
function HelpPanel({ at, sections, tags, onClose }: { at: string; sections: Section[]; tags: EmailTag[]; onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const [open, setOpen] = useState(at);
  const [seen, setSeen] = useState(at);
  const box = useRef<HTMLDivElement>(null);
  if (seen !== at) {
    setSeen(at);
    setOpen(at);
  }
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-help="${at}"]`);
    el?.scrollIntoView({ block: "start" });
    el?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const item = (id: string, q: string, body: ReactNode) => (
    <li key={id} className="border-b border-line">
      <button type="button" data-help={id} aria-expanded={open === id} onClick={() => setOpen(open === id ? "" : id)} className="flex w-full scroll-mt-9 items-center gap-2 px-4 py-3 text-left font-semibold hover:bg-subtle">
        <span className="flex-1">{q}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open === id && "rotate-180")} aria-hidden />
      </button>
      {open === id && <div className="space-y-2 px-4 pb-4 text-ink-2">{body}</div>}
    </li>
  );
  const groupsIn = (id: string) => (id === "who" ? tags.filter((t) => t.category === "connection") : id === "hook" ? tags.filter((t) => ["extra", "ask", "opener"].includes(t.category)) : id === "version" ? tags.filter((t) => ["approach", "followup", "yours"].includes(t.category)) : []);
  return (
    <aside ref={box} role="dialog" aria-label="What these numbers mean" className="panel-in fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-panel text-[13px] shadow-[0_0_24px_rgba(0,0,0,0.18)] sm:w-[400px]">
      <div className="flex items-center border-b border-line px-4 py-3">
        <h2 className="text-[16px] font-semibold">What these numbers mean</h2>
        <button type="button" onClick={onClose} aria-label="Close help" className="ml-auto rounded p-1.5 text-muted hover:bg-hover">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain pb-8">
        <h3 className="px-4 pt-4 pb-1 text-[12px] text-muted">Reading the page</h3>
        <ul>
          {HELP.map((h) =>
            item(
              h.id,
              h.q,
              h.a.map((p) => <p key={p}>{p}</p>),
            ),
          )}
        </ul>
        <h3 className="px-4 pt-6 pb-1 text-[12px] text-muted">What each comparison means</h3>
        <ul>
          {sections.map((s) =>
            item(
              `s:${s.id}`,
              s.title,
              <>
                <dl className="space-y-2">
                  {s.lenses.map((l) => (
                    <div key={l.id}>
                      <dt className="font-semibold text-ink">{l.label}</dt>
                      <dd>{l.help}</dd>
                    </div>
                  ))}
                </dl>
                {groupsIn(s.id).length > 0 && (
                  <dl className="space-y-2 border-t border-line pt-3">
                    {groupsIn(s.id).map((t) => (
                      <div key={t.id}>
                        <dt className="font-semibold text-ink">{t.label}</dt>
                        <dd>{tagHelp(t.id, settings)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </>,
            ),
          )}
        </ul>
      </div>
    </aside>
  );
}

/* ---------------- the emails behind a number ---------------- */

const OUTCOME: Record<EmailRow["outcome"], string> = { engaged: "Replied", quiet: "Replied, then quiet", none: "No answer", waiting: "Just sent", upcoming: "About to be sent" };

function EmailList({ rows, tags, opens }: { rows: EmailRow[]; tags: EmailTag[]; opens: Map<string, boolean> }) {
  const [n, setN] = useState(50);
  const label = new Map(tags.map((t) => [t.id, t.label]));
  const sorted = [...rows].sort((a, b) => Number(!!a.at) - Number(!!b.at) || (b.at ?? "").localeCompare(a.at ?? ""));
  return (
    <>
      <ul className="divide-y divide-line text-[13px]">
        {sorted.slice(0, n).map((r) => (
          <li key={`${r.contact.id}:${r.step}`} className="py-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <Link href={`/person?id=${encodeURIComponent(r.contact.id)}`} className="font-semibold text-ink hover:underline">
                {r.contact.name}
              </Link>
              <span className="text-ink-2">{r.contact.bank}</span>
              <span className="ml-auto text-muted">
                {opens.get(`${r.contact.id}:${r.step}`) && (r.outcome === "none" || r.outcome === "waiting") ? "Opened, no answer" : OUTCOME[r.outcome]}
                {r.at ? ` · ${r.step ? `follow-up #${r.step}, ` : ""}${fmtDate(r.at)}` : ""}
              </span>
            </div>
            <div className="mt-0.5 text-[12px] text-muted">{r.tags.map((t) => label.get(t)).filter(Boolean).join(" · ")}</div>
          </li>
        ))}
      </ul>
      {sorted.length > n && (
        <Button size="sm" className="mt-2" onClick={() => setN(n + 100)}>
          Show more ({sorted.length - n})
        </Button>
      )}
    </>
  );
}

/** How many sent emails are tagged, and "Tag them now" (else the background sync does it, a few at a time). */
function TagNow({ rows }: { rows: EmailRow[] }) {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const [busy, setBusy] = useState("");
  const due = useMemo(() => {
    const key = taggerKey(settings);
    return contacts.filter((c) => tagDue(c, key)).length;
  }, [contacts, settings]);
  const first = rows.filter((r) => r.outcome !== "upcoming");
  const tagged = first.filter((r) => r.tags.length).length;
  const run = async () => {
    if (askSignIn("read your sent emails")) return;
    setBusy("Reading Gmail…");
    try {
      const { tagSentEmails } = await import("@/lib/emailTagsRun");
      const r = await tagSentEmails({ onProgress: (d, t) => setBusy(`${d} of ${t}…`) });
      if (!r.read) toast.err("Coverage can't read your sent mail yet. Connect Google in Settings → Account and tick “View your email messages” (read-only), then try again.");
      else toast.ok(`Tagged ${r.emails} emails to ${r.people} people.${r.left > 0 ? ` ${r.left} people left: Gmail asked to slow down, so press it again in a minute.` : ""}`);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <span className="flex items-center gap-3 text-[12px] text-muted">
      {tagged < first.length && (
        <span title="Emails not tagged yet show up under Where they work and When you send only.">
          {tagged} of {first.length} emails read
        </span>
      )}
      {(due > 0 || busy) && (
        <Button size="sm" icon={<Tags className="size-3.5" />} loading={!!busy} disabled={!!busy} title="Reads the emails you already sent and tags them here. Nothing changes in Gmail." onClick={() => void run()}>
          {busy || "Tag sent emails now"}
        </Button>
      )}
    </span>
  );
}

/** Tags of your own: a name and words the email has. For a wording you changed yourself ("tailored - v2"). */
export function OwnTags({ rows }: { rows: EmailRow[] }) {
  const rules = useStore((s) => s.settings.emailTagRules);
  const setSettings = useStore((s) => s.setSettings);
  const [label, setLabel] = useState("");
  const [phrase, setPhrase] = useState("");
  const [category, setCategory] = useState<TagRule["category"]>("approach");
  const ok = validRule({ label, phrase });
  const [show, setShow] = useState(false);
  const save = (next: TagRule[]) => setSettings((s) => ({ ...s, emailTagRules: next }));
  const add = () => {
    if (!ok) return;
    save([{ id: uid("own"), label: label.trim().slice(0, 60), phrase: phrase.trim().slice(0, 300), category }, ...(rules ?? [])]);
    setLabel("");
    setPhrase("");
    toast.ok("Tag added. Drafts have it now; emails already sent are read again on the next sync, or press “Tag sent emails now”.");
  };
  return (
    <Card>
      <button type="button" aria-expanded={show} onClick={() => setShow(!show)} className="flex w-full items-center gap-2 px-5 py-2.5 text-left hover:bg-subtle">
        <span className="text-[14px] font-semibold">Name a new wording</span>
        {!!rules?.length && <span className="text-[12px] text-muted">{plural(rules.length, "tag")}</span>}
        <ChevronDown className={cn("ml-auto size-4 text-muted transition-transform", show && "rotate-180")} aria-hidden />
      </button>
      {show && (
      <div className="space-y-3 border-t border-line p-5 text-[13px]">
        <p className="text-ink-2">Changed your email? Give the new version a name and paste words only it has. “…” stands for anything in between.</p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label className="w-full sm:w-44">
            <span className="mb-1 block text-[12px] text-muted">Tag</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="tailored - v2" maxLength={60} />
          </label>
          <label className="min-w-0 flex-1 basis-64">
            <span className="mb-1 block text-[12px] text-muted">Words in the email</span>
            <Input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Your move from … to … caught my eye" maxLength={300} />
          </label>
          <label>
            <span className="mb-1 block text-[12px] text-muted">Counts as</span>
            <Select value={category} onChange={(e) => setCategory(e.target.value as TagRule["category"])}>
              <option value="approach">Approach (instead of tailored / template)</option>
              <option value="yours">An extra tag</option>
            </Select>
          </label>
          <Button type="submit" icon={<Plus className="size-3.5" />} disabled={!ok}>
            Add tag
          </Button>
        </form>
        {!!rules?.length && (
          <ul className="divide-y divide-line border-t border-line">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <span className="font-semibold">{r.label}</span>
                <span className="min-w-0 flex-1 truncate text-muted" title={r.phrase}>
                  “{r.phrase}”
                </span>
                <span className="num text-[12px] text-muted">{rows.filter((x) => x.tags.includes(r.id)).length} emails</span>
                <Button size="sm" variant="ghost" aria-label={`Remove ${r.label}`} icon={<Trash2 className="size-3.5" />} onClick={() => save(rules.filter((x) => x.id !== r.id))} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-[12px] text-muted">
          The email wording itself is in{" "}
          <Link href="/settings?tab=email" className={link}>
            Settings → Email
          </Link>
          .
        </p>
      </div>
      )}
    </Card>
  );
}
