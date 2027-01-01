"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, CircleHelp, Loader2, Plus, Trash2, X } from "lucide-react";
import Link from "@/components/Link";
import { StackedBars, Swatch } from "@/components/charts";
import { Tabs } from "@/components/crm";
import { ChartPicker, Legend, OPENED, REPLIED, ResultsView, SILENT, WeeksView, day, pct, useChartView, type ChartView } from "@/components/EmailCharts";
import { Button, Card, Input, Modal, Select, toast } from "@/components/ui";
import { HELP, MIN_EMAILS, answerTime, coldPath, emailOpens, groupsOf, howLong, inScope, numbersOf, outcomes, sections, starts, takeaway, weeksOf, type Group, type Rate, type Scope, type Section } from "@/lib/emailInsights";
import { EMAIL_KINDS } from "@/lib/emailTimeline";
import { GROUPS, everyEmail, isCold, tagDue, tagHelp, tagList, taggerKey, validRule, withTag, type EmailRow, type EmailTag, type TagRule } from "@/lib/emailTags";
import { segmentOf, tierIndex } from "@/lib/segments";
import { waitingByTie, withExpected } from "@/lib/tieCompare";
import type { Contact } from "@/lib/types";
import { useStore } from "@/lib/store";
import { useSession } from "@/lib/session";
import { cn, fmtDate, uid } from "@/lib/util";

/**
 * Analytics → Cold emails, Thank-yous, All emails (owner, 2026-12-27; split 2027-01-01: "this should be purely analytics for
 * cold-email"). One page drawn for three sets of emails. Every section is the same card: one question, a few ways to split the
 * emails, and the groups drawn in the way you picked (components/EmailCharts.tsx; no split pies: the owner didn't like
 * them). Opened and replied are always drawn alike. "What do these numbers mean?" opens the help next to the page; each
 * section's question mark opens it at that section. Numbers: lib/emailInsights.ts; tags: lib/emailTags.ts.
 */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const link = "font-medium text-brass-ink hover:underline";

const PERIODS = [
  { id: "all", label: "All time", days: 0 },
  { id: "90", label: "Last 90 days", days: 90 },
  { id: "30", label: "Last 30 days", days: 30 },
] as const;

export type Page = "cold" | "thanks" | "all";
const NOUN: Record<Scope, string> = { first: "first emails", followup: "follow-ups", thanks: "thank-yous", all: "emails" };

export function RepliesAndOpens({ page }: { page: Page }) {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const targets = useStore((s) => s.targets);
  const added = useStore((s) => s.coverage.added);
  const tracking = useStore((s) => s.tracking);
  const [now] = useState(() => Date.now());
  const [cold, setCold] = useState<"first" | "followup">("first");
  const kind: Scope = page === "cold" ? cold : page;
  const [only, setOnly] = useState("");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("all");
  const [help, setHelp] = useState<string | null>(null);
  const [view, setView] = useChartView();

  const tags = useMemo(() => tagList(settings), [settings]);
  const all = useMemo(() => everyEmail(contacts, settings, now), [contacts, settings, now]);
  const opens = useMemo(() => emailOpens(tracking.messages, tracking.mx, all), [tracking, all]);
  const tiers = useMemo(() => tierIndex(targets, added ?? []), [targets, added]);
  const list = useMemo(() => sections(kind, { settings, templates, tiers }), [kind, settings, templates, tiers]);
  const ofKind = useMemo(() => all.filter((r) => inScope(r, kind)), [all, kind]);
  const recent = useCallback(
    (r: EmailRow) => {
      const days = PERIODS.find((p) => p.id === period)!.days;
      return !days || !r.at || now - Date.parse(r.at) < days * 86_400_000;
    },
    [period, now],
  );
  const rows = useMemo(() => withTag(ofKind, only, tags).filter(recent), [ofKind, only, tags, recent]);
  const waiting = useMemo(() => waitingByTie(contacts, settings), [contacts, settings]);
  const present = useMemo(() => new Set(ofKind.flatMap((r) => r.tags)), [ofKind]);
  const reset = () => {
    setOnly("");
    setPeriod("all");
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {page === "cold" && (
          <Select value={cold} aria-label="Which emails" className="w-auto" onChange={(e) => (setCold(e.target.value as typeof cold), setOnly(""))}>
            <option value="first">First emails</option>
            <option value="followup">Follow-ups</option>
          </Select>
        )}
        <Select value={period} aria-label="Sent when" className="w-auto" onChange={(e) => setPeriod(e.target.value as typeof period)}>
          {PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
        {page === "cold" && (
          <Select value={only} aria-label="Only emails tagged" className="w-auto max-w-[240px]" onChange={(e) => setOnly(e.target.value)}>
            <option value="">Every wording</option>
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
        )}
        <TagNow />
        <span className="ml-auto">
          <ChartPicker value={view} onChange={setView} />
        </span>
        <Button icon={<CircleHelp className="size-3.5" />} aria-expanded={!!help} onClick={() => setHelp(help ? null : "chart")}>
          What do these numbers mean?
        </Button>
      </div>

      {rows.some((r) => r.outcome !== "upcoming") ? (
        <>
          <Overview rows={rows} opens={opens} kind={kind} now={now} onHelp={setHelp} />
          {page === "cold" && !only && <LeftOut rows={all.filter((r) => !isCold(r)).filter(recent)} onHelp={() => setHelp("which")} />}
          {page === "all" && <People rows={rows} now={now} onHelp={() => setHelp("starts")} />}
          <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-3", view === "results" && "xl:grid-cols-2")}>
            {list.map((x, i) => (
              <SectionCard key={`${kind}:${x.id}`} section={x} view={view} now={now} rows={rows} opens={opens} tags={tags} tiers={tiers} waiting={kind === "first" ? waiting : undefined} onHelp={() => setHelp(`s:${x.id}`)} className={cn(view === "results" && (x.id === "who" || (i === list.length - 1 && list.filter((y) => y.id !== "who").length % 2 === 1)) && "xl:col-span-2")} />
            ))}
          </div>
        </>
      ) : (
        <Card className="p-6 text-[13px] text-ink-2">
          {only || period !== "all" ? `No ${NOUN[kind]} match this.` : `No ${NOUN[kind]} yet. They show up here by themselves once Coverage has read your sent mail.`}{" "}
          {(only || period !== "all") && (
            <button type="button" className={link} onClick={reset}>
              Show all of them
            </button>
          )}
        </Card>
      )}
      {page === "cold" && <OwnTags rows={all} />}
      {help && <HelpPanel scope={kind} at={help} sections={list} tags={tags} onClose={() => setHelp(null)} />}
    </>
  );
}

/* ---------------- the totals ---------------- */

function Overview({ rows, opens, kind, now, onHelp }: { rows: EmailRow[]; opens: Map<string, boolean>; kind: Scope; now: number; onHelp: (id: string) => void }) {
  const n = useMemo(() => numbersOf(rows, opens), [rows, opens]);
  const facts = useMemo(() => factsOf(rows, kind, now), [rows, kind, now]);
  const weeks = useMemo(() => weeksOf(rows, opens, 12, now), [rows, opens, now]);
  const on = useStore((s) => !!s.settings.tracking?.on);
  const series = [
    { key: "replied", label: "Replied", color: REPLIED, values: weeks.map((w) => w.replied) },
    { key: "opened", label: "Opened, no reply", color: OPENED, values: weeks.map((w) => w.opened) },
    { key: "silent", label: "Nothing seen yet", color: SILENT, values: weeks.map((w) => w.silent) },
  ];
  return (
    <Card>
      <div className="grid grid-cols-[minmax(0,1fr)] divide-y divide-line lg:grid-cols-[320px_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
        <div className="flex flex-col p-5">
          <div className="grid grid-cols-2 gap-4">
            <Figure title="Opened" color={OPENED} rate={n.opened} note={n.opened.of ? `${n.opened.n} of ${n.opened.of} tracked` : "none tracked yet"} onHelp={() => onHelp("opened")} />
            <Figure title="Replied" color={REPLIED} rate={n.replied} note={`${n.replied.n} of ${plural(n.replied.of, "email")}`} onHelp={() => onHelp("replied")} />
          </div>
          <dl className="mt-5 divide-y divide-line border-t border-line text-[13px]">
            {facts.map(([label, v]) => (
              <div key={label} className="flex justify-between py-1.5">
                <dt className="text-ink-2">{label}</dt>
                <dd className="num font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-3 text-[12px]">
            <Link href={on ? "/tracking" : "/settings?tab=email&sub=sending"} className={link}>
              {on ? "Every open, email by email" : "Turn on open tracking"}
            </Link>
            {n.waiting > 0 && <span className="text-muted">{n.waiting} too new to count</span>}
          </p>
        </div>
        <div className="min-w-0 p-5">
          <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-1">
            <h3 className="text-[14px] font-semibold">Emails sent each week</h3>
            <Legend className="sm:ml-auto" />
          </div>
          <StackedBars buckets={weeks.map((w) => w.week)} series={series} format={(v) => String(Math.round(v))} tick={day} title={(w) => `Week of ${day(w)}`} height={200} label="Emails sent each week" />
        </div>
      </div>
    </Card>
  );
}

/** The few facts next to the two numbers. */
function factsOf(rows: EmailRow[], kind: Scope, now: number): [string, ReactNode][] {
  const sent = rows.filter((r) => r.outcome !== "upcoming");
  const people = new Set(sent.map((r) => r.contact.id)).size;
  const t = answerTime(sent);
  const usual: [string, ReactNode] = ["Usual time to answer", t === undefined ? "—" : howLong(t)];
  if (kind === "first") {
    const f = coldPath(sent, now);
    return [
      ["People emailed cold", f.emailed],
      ["Answered the first email", f.atOnce],
      ["Answered a follow-up", f.later],
      ["Answered, then had a chat", f.chatted],
      ["Answered, then referred you", f.referred],
    ];
  }
  if (kind === "followup") return [["People followed up with", people], usual];
  if (kind === "thanks") return [["People thanked", people], usual, ["Referred you after it", new Set(sent.filter((r) => r.contact.referral?.at && r.at && r.contact.referral.at > r.at).map((r) => r.contact.id)).size]];
  return [["Emails sent", sent.length], ["People", people], usual];
}

/** What isn't cold, so nobody has to wonder whether it was counted. */
function LeftOut({ rows, onHelp }: { rows: EmailRow[]; onHelp: () => void }) {
  const count = (...k: EmailRow["kind"][]) => rows.filter((r) => k.includes(r.kind)).length;
  const parts = [
    [count("answer", "checkin"), "email", "emails", " once you were in touch"],
    [count("thanks", "interview"), "thank-you", "thank-yous", ""],
    [count("holiday"), "holiday note", "holiday notes", ""],
    [count("session", "intro"), "email", "emails", " after an event or introduction"],
  ] as const;
  const said = parts.filter((p) => p[0]).map(([n, one, many, rest]) => plural(n, one, many) + rest);
  if (!said.length) return null;
  return (
    <p className="px-1 text-[13px] text-ink-2">
      Not cold, so not counted here: {said.join(", ")}.{" "}
      <Link href="/analytics?tab=all" className={link}>
        See all emails
      </Link>
      <span className="ml-1 inline-block align-middle">
        <Ask label="Which emails are cold?" onClick={onHelp} />
      </span>
    </p>
  );
}

/** All emails: how each relationship started and how far it went, and how fast each kind is answered. */
function People({ rows, now, onHelp }: { rows: EmailRow[]; now: number; onHelp: () => void }) {
  const list = useMemo(() => starts(rows, now), [rows, now]);
  const speed = useMemo(() => EMAIL_KINDS.map((k) => ({ ...k, rows: rows.filter((r) => r.kind === k.id && r.answeredAt) })).filter((k) => k.rows.length), [rows]);
  // A share of a handful of people says nothing: just the count.
  const share = (n: number, of: number, phone = true) => (
    <td className={cn("num py-2 pl-3 text-right whitespace-nowrap text-ink-2", !phone && "max-sm:hidden")}>
      {n}
      <span className="ml-1.5 inline-block w-9 text-muted max-sm:hidden">{of < MIN_EMAILS ? "" : `${Math.round((100 * n) / of)}%`}</span>
    </td>
  );
  const th = (label: string, more = "pl-3 text-right!") => <th className={cn("pb-1.5 align-bottom text-[12px] font-normal! text-muted", more)}>{label}</th>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
      <Card className="p-5">
        <h3 className="mb-3 flex items-center gap-1 text-[14px] font-semibold">
          How you got in touch
          <Ask label="How is this counted?" onClick={onHelp} />
        </h3>
        <div className="relative overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line">
                {th("First contact", "text-left!")}
                {th("People")}
                {th("Wrote back", "pl-3 text-right! sm:pr-[42px]")}
                {th("Had a chat", "pl-3 text-right! sm:pr-[42px] max-sm:hidden")}
                {th("Referred you", "pl-3 text-right! sm:pr-[42px]")}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((x) => (
                <tr key={x.id}>
                  <td className="py-2 text-ink">{x.label}</td>
                  <td className="num py-2 pl-3 text-right font-semibold">{x.people}</td>
                  {share(x.replied, x.people)}
                  {share(x.chatted, x.people, false)}
                  {share(x.referred, x.people)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="p-5">
        <h3 className="mb-3 text-[14px] font-semibold">How fast they answer</h3>
        {speed.length ? (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line">
                {th("Your email", "text-left!")}
                {th("Answers")}
                {th("Usual time")}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {speed.map((k) => (
                <tr key={k.id} title={k.help}>
                  <td className="py-2 text-ink">{k.label}</td>
                  <td className="num py-2 pl-3 text-right text-ink-2">{k.rows.length}</td>
                  <td className="num py-2 pl-3 text-right font-semibold whitespace-nowrap">{howLong(answerTime(k.rows) ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[13px] text-muted">Nobody has answered yet.</p>
        )}
      </Card>
    </div>
  );
}

/** Opened and replied: the same figure twice. */
function Figure({ title, color, rate, note, onHelp }: { title: string; color: string; rate: Rate; note: string; onHelp: () => void }) {
  return (
    <div>
      <h3 className="flex items-center gap-1.5 text-[13px] text-ink-2">
        <Swatch color={color} /> {title}
        <Ask label={`What counts as ${title.toLowerCase()}?`} onClick={onHelp} />
      </h3>
      <p className="num mt-0.5 text-[28px] leading-9 font-semibold text-ink">{pct(rate)}</p>
      <p className="text-[12px] text-muted">{note}</p>
    </div>
  );
}

const Ask = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" title={label} aria-label={label} onClick={onClick} className="-m-1 rounded p-1.5 text-muted hover:bg-hover hover:text-ink">
    <CircleHelp className="size-3.5" />
  </button>
);

/* ---------------- one question ---------------- */

const SHOWN = 9;

function SectionCard({ section, view, now, rows, opens, tags, tiers, waiting, onHelp, className }: { section: Section; view: ChartView; now: number; rows: EmailRow[]; opens: Map<string, boolean>; tags: EmailTag[]; tiers: Map<string, string>; waiting?: Map<string, Contact[]>; onHelp: () => void; className?: string }) {
  const [lensId, setLens] = useState(section.lenses[0].id);
  const [open, setOpen] = useState<Group | null>(null);
  const [every, setEvery] = useState(false);
  const lens = section.lenses.find((l) => l.id === lensId) ?? section.lenses[0];
  const { groups, left } = useMemo(() => {
    const g = groupsOf(lens, rows, opens);
    return lens.ties ? { ...g, groups: withExpected(g.groups, rows, outcomes(opens), (c) => segmentOf(c, "tier", tiers)) } : g;
  }, [lens, rows, opens, tiers]);
  const todo = lens.ties ? waiting : undefined;
  const unused = todo ? tags.filter((t) => t.category === "connection" && t.id !== "tie-none" && todo.get(t.id)?.length && !groups.some((g) => g.key === t.id)) : [];
  // A long list keeps the first rows and one "the rest" row.
  const top = every || groups.length <= SHOWN ? groups : groups.slice(0, SHOWN - 1);
  const rest = groups.slice(top.length);
  const restRows = useMemo(() => rest.flatMap((g) => g.rows), [rest]);
  const shown: Group[] = rest.length ? [...top, { key: "rest", label: `${rest.length} more`, ...numbersOf(restRows, opens), rows: restRows }] : top;
  const enough = shown.filter((g) => g.replied.of >= MIN_EMAILS).length > 1;
  const View = view === "weeks" ? WeeksView : ResultsView;

  return (
    <Card className={className}>
      <div className="flex flex-wrap items-center gap-x-2 border-b border-line pr-2 pl-5">
        <h3 className="flex items-center gap-1 py-2.5 text-[14px] font-semibold">
          {section.title}
          <Ask label={`What does “${section.title}” compare?`} onClick={onHelp} />
        </h3>
        <Tabs value={lens.id} onChange={(id) => (setLens(id), setEvery(false))} tabs={section.lenses.map((l) => ({ id: l.id, label: l.label }))} className="border-b-0 max-sm:-ml-3 max-sm:w-[calc(100%+12px)] sm:ml-auto" />
      </div>
      {groups.length ? (
        <div className="p-5">
          <ul className="mb-4 space-y-1 text-[13px] text-ink-2">
            {lens.notes ? lens.notes(groups).map((n) => <li key={n}>{n}</li>) : !enough ? <li>{groups.length < 2 ? "Nothing to compare yet: every email here is in one group." : `Too few emails to compare yet: two groups need ${MIN_EMAILS} each.`}</li> : (["opened", "replied"] as const).map((w) => <li key={w}>{takeaway(groups, w)}</li>)}
          </ul>
          <View key={lens.id} lens={lens} groups={shown} opens={opens} now={now} todo={todo} onPick={(g) => (g.key === "rest" ? setEvery(true) : setOpen(g))} />
          <div>
            {shown.some((g) => g.expected?.replied !== undefined || g.expected?.opened !== undefined) && (
              <p className={cn("mt-3 text-[12px] text-muted", view === "weeks" && "max-sm:hidden")}>{view === "results" ? "“vs”" : "The upright line"} is what similar people did when no tie was named.</p>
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

/* ---------------- help ---------------- */

/** The help, next to the page so both can be read together. `at` = which answer to open ("replied", "s:who"). */
function HelpPanel({ at, scope, sections, tags, onClose }: { at: string; scope: Scope; sections: Section[]; tags: EmailTag[]; onClose: () => void }) {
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
  const groupsIn = (id: string) => (scope === "thanks" || scope === "all" ? [] : id === "who" ? tags.filter((t) => t.category === "connection") : id === "hook" ? tags.filter((t) => ["extra", "ask", "opener"].includes(t.category)) : id === "version" ? tags.filter((t) => ["approach", "followup", "yours"].includes(t.category)) : []);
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
          {HELP.filter((h) => !h.only || h.only.includes(scope)).map((h) =>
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
  const kinds = new Map(EMAIL_KINDS.map((k) => [k.id, k.label]));
  const sorted = [...rows].sort((a, b) => Number(!!a.at) - Number(!!b.at) || (b.at ?? "").localeCompare(a.at ?? ""));
  return (
    <>
      <ul className="divide-y divide-line text-[13px]">
        {sorted.slice(0, n).map((r) => (
          <li key={r.key} className="py-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <Link href={`/person?id=${encodeURIComponent(r.contact.id)}`} className="font-semibold text-ink hover:underline">
                {r.contact.name}
              </Link>
              <span className="text-ink-2">{r.contact.bank}</span>
              <span className="ml-auto text-muted">
                {opens.get(r.key) && (r.outcome === "none" || r.outcome === "waiting") ? "Opened, no answer" : r.later ? "Answered a follow-up" : OUTCOME[r.outcome]}
                {r.answeredAt && r.at ? ` after ${howLong(Date.parse(r.answeredAt) - Date.parse(r.at))}` : ""}
                {r.at ? ` · ${r.step ? `follow-up #${r.step}, ` : ""}${fmtDate(r.at)}` : ""}
              </span>
            </div>
            <div className="mt-0.5 text-[12px] text-muted">{isCold(r) ? r.tags.map((t) => label.get(t)).filter(Boolean).join(" · ") : kinds.get(r.kind)}</div>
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

/**
 * Reads the emails you already sent, by itself, whenever some aren't read yet: opening this page is enough. Shows how
 * far it is, and what to do when Coverage can't read your sent mail. Nothing to press unless you sync by hand only.
 */
function TagNow() {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const signedIn = useSession((s) => s.mode === "account" || s.mode === "legacy");
  const key = taggerKey(settings);
  const due = useMemo(() => contacts.filter((c) => tagDue(c, key)).length, [contacts, key]);
  const [state, setState] = useState<"idle" | "busy" | "no-access" | "stopped">("idle");
  const [at, setAt] = useState<[number, number] | null>(null);
  const [why, setWhy] = useState("");
  const byHand = settings.syncEvery === "manual";
  const run = useCallback(async () => {
    setState("busy");
    try {
      const { tagSentEmails } = await import("@/lib/emailTagsRun");
      const r = await tagSentEmails({ onProgress: (d, t) => setAt([d, t]) });
      setState(!r.read ? "no-access" : r.left > 0 ? "stopped" : "idle");
      setWhy(r.left > 0 ? "Gmail asked to slow down" : "");
    } catch (e) {
      setState("stopped");
      setWhy((e as Error).message.replace(/\.$/, ""));
    }
    setAt(null);
  }, []);
  // Once per visit, and again when you name a new wording (the key changes).
  const asked = useRef("");
  useEffect(() => {
    if (!signedIn || byHand || !due || asked.current === key) return;
    asked.current = key;
    void run();
  }, [signedIn, byHand, due, key, run]);

  if (!signedIn || (!due && state !== "busy")) return null;
  return (
    <p className="flex items-center gap-2 text-[12px] text-muted" role="status">
      {state === "busy" ? (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Reading the emails you sent{at ? `: ${at[0]} of ${plural(at[1], "person", "people")}` : "…"}
        </>
      ) : state === "no-access" ? (
        <span>
          Coverage can&apos;t read the emails you sent yet, so it can&apos;t tell what they said.{" "}
          <Link href="/settings?tab=account" className={link}>
            Connect Google
          </Link>{" "}
          and tick “View your email messages” (read-only).
        </span>
      ) : (
        <>
          {plural(due, "person", "people")} still to read{state === "stopped" && why ? `: ${why}` : ""}.
          <button type="button" className={link} title="Reads the emails you already sent and tags them here. Nothing changes in Gmail." onClick={() => void run()}>
            {state === "stopped" ? "Go on now" : "Read them now"}
          </button>
        </>
      )}
    </p>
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
    toast.ok("Tag added. Drafts have it now; the emails you already sent are being read again.");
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
