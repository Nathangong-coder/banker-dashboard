/**
 * What a firm's Workday portal says about your applications (owner, 2026-12-26: Applications tracker step 2). The
 * extension reads the rows of "My Applications" (extension/sites/workdayStatus.js) and hands over the page's own words;
 * everything decided about them is here: which portals to open, their status text → our steps, and which of your
 * applications a row is. It lands in `job.portalRead`, one more piece of evidence for lib/appRecords.ts.
 * Pure; `npm run check:portals`.
 */
import type { ApplyState, JobApplication, PortalRead, PortalState } from "./apply";
import type { AppRecord, AppStage } from "./appRecords";
import { canonBank } from "./banks";
import { boardOf, type Board } from "./jobFinder";
import { WORKDAY_SITES, workdayHome } from "./portals";
import { programKind, summerOf } from "./programs";

// ---------------------------------------------------------------- which portals

export interface PortalTarget {
  /** "host/site" */
  key: string;
  url: string;
  firm: string;
  bankKey: string;
}

const siteKey = (host: string, site: string) => `${host}/${site}`.toLowerCase();

/**
 * The Workday sites to read: for every firm with an application that isn't over, the sites of the jobs you track there
 * (a firm can have a campus site and a main one), else the board Find jobs learned, else Coverage's checked list.
 * Applications you haven't started don't count: there's nothing to see in the portal yet.
 */
export function portalTargets(records: Pick<AppRecord, "firm" | "bankKey" | "stage" | "jobIds">[], jobs: Pick<JobApplication, "id" | "company" | "url" | "applyUrl" | "portalUrl">[], boards: Board[]): PortalTarget[] {
  const out = new Map<string, PortalTarget>();
  for (const r of records) {
    if (r.stage === "to_apply" || r.stage === "rejected" || r.stage === "withdrawn") continue;
    const sites: { host: string; site: string }[] = [];
    const add = (b: Board | null | undefined) => b?.kind === "workday" && sites.push({ host: b.host, site: b.site });
    for (const j of jobs) if (r.jobIds.includes(j.id)) for (const link of [j.portalUrl, j.applyUrl, j.url]) if (link) add(boardOf(link));
    if (!sites.length) for (const b of boards) if (b.company && canonBank(b.company) === r.bankKey) add(b);
    if (!sites.length) {
      const w = WORKDAY_SITES.find((s) => s.names.some((n) => canonBank(n) === r.bankKey));
      if (w) sites.push({ host: w.host, site: w.site });
    }
    for (const s of sites) {
      const key = siteKey(s.host, s.site);
      if (!out.has(key)) out.set(key, { key, url: workdayHome(s.host, s.site), firm: r.firm, bankKey: r.bankKey });
    }
  }
  return [...out.values()];
}

/** The once-a-day check: only portals that have been read before (a site you never signed in to is left alone). */
export const dailyTargets = (targets: PortalTarget[], portals: Record<string, PortalState> | undefined) => targets.filter((t) => portals?.[t.key]?.at);

/** This browser's date, for "at most once a day". */
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ---------------------------------------------------------------- their words → our steps

/**
 * A Workday status in our steps. The words are each employer's own, so this goes by what they mean, most specific
 * first; null = not recognized (never guessed at). "Screen" is a recruiter reading your application, not a round.
 */
export function portalStage(text: string): AppStage | null {
  const t = text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (/\bnot (yet )?submitted\b|\bdraft\b|\bincomplete\b|not completed/.test(t)) return "in_progress";
  if (/withdr[ae]w|(offer|you|candidate) (was )?declined|declined (the |our )?offer/.test(t)) return "withdrawn";
  if (
    /no longer|\bno offer\b|not (been |currently |being |an? )*(selected|moving|progress|proceed|success|consider|under consider|in consider|retained|hired|offered|shortlisted|advanc|match|fit)|unsuccessful|reject|regret|\bdeclined\b|rescinded|another candidate|dispositioned|(position|requisition|job|role)( has been| is| was)? (filled|cancel)/.test(t)
  )
    return "rejected";
  if (/\boffer|\bhired\b|ready for hire|background check|pre-?employment|onboarding/.test(t)) return "offer";
  if (/super ?day|final[- ]round|final interview|assessment (centre|center)/.test(t)) return "superday";
  if (/hire ?vue|assessment|pymetrics|(video|digital|recorded|on-?demand) interview|\b(online|skills|aptitude) test|\btest\b/.test(t)) return "assessment";
  if (/interview|(first|second|1st|2nd)[- ]round/.test(t)) return "interview";
  if (/review|consider|process|progress|screen|evaluat|short-?list|pending|on hold|talent (pool|community)|\bactive\b/.test(t)) return "confirmed";
  if (/submitted|received|applied|thank you|application complete|^completed?$|^new$/.test(t)) return "submitted";
  return null;
}

/** A date as the portal writes it → ISO at noon, your time. Day-first only when the page's language says so. */
export function portalDate(text: string, lang = ""): string | undefined {
  const s = text.trim();
  let y = 0;
  let m = 0;
  let d = 0;
  const iso = s.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/);
  const num = s.match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d\d|\d\d)\b/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (num) {
    const [a, b] = [Number(num[1]), Number(num[2])];
    y = Number(num[3].length === 2 ? `20${num[3]}` : num[3]);
    const dayFirst = a > 12 || (b <= 12 && !!lang && !/^en(-us|-ca)?$/i.test(lang));
    [m, d] = dayFirst ? [b, a] : [a, b];
  } else if (/[a-z]{3}/i.test(s) && /\b20\d\d\b/.test(s)) {
    const t = new Date(s);
    if (Number.isNaN(t.getTime())) return undefined;
    [y, m, d] = [t.getFullYear(), t.getMonth() + 1, t.getDate()];
  }
  const t = new Date(y, m - 1, d, 12);
  return y > 2000 && t.getMonth() === m - 1 && t.getDate() === d ? t.toISOString() : undefined;
}

// ---------------------------------------------------------------- the rows

export interface PortalRow {
  title: string;
  req?: string;
  statusText: string;
  stage: AppStage;
  submittedAt?: string;
  url?: string;
  inactive?: boolean;
}

/** The rows as the extension sent them (from a web page: checked, capped, only text), with their status worked out. */
export function portalRows(raw: unknown, lang = ""): PortalRow[] {
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  return (Array.isArray(raw) ? raw : []).slice(0, 200).flatMap((r: Record<string, unknown> | null) => {
    const title = text(r?.title, 200);
    if (!r || !title) return [];
    const statusText = text(r.status, 120);
    const submittedAt = portalDate(text(r.date, 40), lang);
    const known = portalStage(statusText);
    const over = r.inactive === true;
    // Words we don't know: it's in their system, so it was submitted, and that's all we claim. Under Inactive it's
    // over one way or another, so the record asks you to look instead of saying how.
    const stage = known ?? "submitted";
    const req = text(r.req, 40);
    const href = text(r.href, 600);
    return [
      {
        title,
        statusText,
        stage,
        ...(req ? { req } : {}),
        ...(submittedAt ? { submittedAt } : {}),
        ...(/^https:\/\/[a-z0-9.-]+\.(myworkdayjobs|myworkdaysite)\.com\//i.test(href) ? { url: href } : {}),
        ...(over && stage !== "rejected" && stage !== "withdrawn" ? { inactive: true } : {}),
      },
    ];
  });
}

// ---------------------------------------------------------------- which application a row is

const GENERIC = new Set(["the", "and", "for", "of", "in", "at", "a", "program", "programme", "analyst", "summer", "intern", "interns", "internship", "opportunity", "full", "time", "early", "careers", "career", "campus", "us", "usa", "united", "states", "north", "america"]);
/** Shorthand people (and postings) use, spelled out so both sides compare. */
const SPELL: [RegExp, string][] = [
  [/\bibd?\b/g, "investment banking"],
  [/\bs ?& ?t\b/g, "sales trading"],
  [/\bm ?& ?a\b/g, "mergers acquisitions"],
  [/\bnew york( city)?\b/g, "nyc"],
  [/\bny\b/g, "nyc"],
  [/\bsan francisco\b/g, "sf"],
  [/\blos angeles\b/g, "la"],
  [/\btech\b/g, "technology"],
];
const words = (s: string) => {
  let t = s.toLowerCase();
  for (const [re, to] of SPELL) t = t.replace(re, to);
  return new Set(t.split(/[^a-z0-9]+/).filter((w) => w && !GENERIC.has(w) && !/^(20)?\d\d$/.test(w)));
};
const reqIn = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * How well a portal row fits one of your applications at that firm: null = it can't be this one. The req id in the
 * job's link settles it. Otherwise the same kind of program (an insight day's status never lands on the Summer Analyst
 * application), no different summer, and titles that share most of their words. No match is better than a wrong one:
 * unmatched rows are listed on the Status tab for you to track. A job whose title says nothing
 * specific ("Summer Analyst") fits any row of its kind, weakly, so a better match goes first.
 */
export function rowFit(row: Pick<PortalRow, "title" | "req">, j: JobApplication): number | null {
  const req = reqIn(row.req);
  if (req.length >= 4) {
    if (reqIn(j.portalRead?.req) === req) return 100;
    if ([j.applyUrl, j.url].some((u) => u && reqIn(u.split(/[?#]/)[0].split("/").pop()).includes(req))) return 100;
  }
  if (j.portalRead && !req && j.portalRead.title === row.title) return 90;
  const kind = programKind({ role: row.title });
  const ours = programKind(j);
  // "Investment Banking Analyst" can be the Summer Analyst posting under a shorter name; an insight program never is.
  const near = kind !== ours;
  if (near && (kind === "insight" || ours === "insight")) return null;
  const fullTime = (s: string) => /full[- ]?time/i.test(s);
  if (fullTime(row.title) !== fullTime(j.role)) return null;
  const theirs = summerOf({ role: row.title });
  const mine = summerOf(j);
  if (theirs && mine && theirs !== mine) return null;
  const a = words(row.title);
  const b = words(j.role);
  const same = [...a].filter((w) => b.has(w)).length;
  const year = theirs && mine ? 1 : 0;
  // "Summer Analyst" on either side: only the kind to go by, so only for real programs, not any two "other" jobs.
  if (!a.size || !b.size) return near || kind === "other" ? null : 1 + year;
  // When each says something the other doesn't (New York / San Francisco, Technology / Healthcare), they're two postings
  // unless nearly everything else agrees. When one just says more, sharing most of the shorter title is enough.
  const bothDiffer = same < a.size && same < b.size;
  if (bothDiffer ? same / Math.max(a.size, b.size) < 0.75 : same / Math.min(a.size, b.size) < 0.6) return null;
  return 10 * (same / Math.max(a.size, b.size)) + same + year - (near ? 5 : 0);
}

/** Each row's application, best fits first; a row and an application are only used once. */
export function matchRows(rows: PortalRow[], bankKey: string, jobs: JobApplication[]): { row: PortalRow; job?: JobApplication }[] {
  const mine = jobs.filter((j) => j.addedBy !== "ai" && canonBank(j.company) === bankKey);
  // The same posting twice (a submitted one and a draft someone left behind): the submitted one is the application.
  const order = (r: PortalRow) => (r.stage === "in_progress" ? 1 : 0);
  const fits = rows
    .flatMap((row) => mine.flatMap((job) => {
      const fit = rowFit(row, job);
      return fit === null ? [] : [{ row, job, fit }];
    }))
    .sort((x, y) => order(x.row) - order(y.row) || y.fit - x.fit);
  const taken = new Map<PortalRow, JobApplication>();
  const used = new Set<string>();
  for (const f of fits) {
    if (taken.has(f.row) || used.has(f.job.id)) continue;
    taken.set(f.row, f.job);
    used.add(f.job.id);
  }
  return rows.map((row) => ({ row, job: taken.get(row) }));
}

// ---------------------------------------------------------------- what a read changes

/** A row as `job.portalRead`: the same words as last time keep the day they were first seen. */
export function readOf(row: PortalRow, before: PortalRead | undefined, at: string): PortalRead {
  const same = before && before.statusText === row.statusText && before.stage === row.stage && !!before.inactive === !!row.inactive;
  return {
    at: same ? before.at : at,
    stage: row.stage,
    statusText: row.statusText,
    title: row.title,
    ...(row.req ? { req: row.req } : {}),
    // A narrow window shows no dates: keep the one read before.
    ...(row.submittedAt || before?.submittedAt ? { submittedAt: row.submittedAt ?? before?.submittedAt } : {}),
    ...(row.inactive ? { inactive: true } : {}),
  };
}

const sameRead = (a: PortalRead | undefined, b: PortalRead) => !!a && JSON.stringify({ ...a }) === JSON.stringify({ ...b });

/**
 * Your applications after one portal was read. Only `portalRead` changes on a job: its own status, the sheet and the
 * Process board stay yours. Jobs that didn't change stay the same objects, so nothing is synced for them.
 */
export function applyPortalRead(a: ApplyState, t: PortalTarget, rows: PortalRow[], at: string, note?: string): { apply: ApplyState; matched: number } {
  const matches = matchRows(rows, t.bankKey, a.jobs);
  const byJob = new Map(matches.flatMap((m) => (m.job ? [[m.job.id, m.row] as const] : [])));
  let changed = false;
  const jobs = a.jobs.map((j) => {
    const row = byJob.get(j.id);
    if (!row) return j;
    const next = readOf(row, j.portalRead, at);
    if (sameRead(j.portalRead, next)) return j;
    changed = true;
    return { ...j, portalRead: next };
  });
  const others = matches.filter((m) => !m.job).map(({ row }) => row).slice(0, 40);
  const state: PortalState = { firm: t.firm, at, triedAt: at, state: "read", count: rows.length, ...(note ? { note } : {}), ...(others.length ? { others } : {}) };
  return { apply: { ...a, ...(changed ? { jobs } : {}), portals: { ...a.portals, [t.key]: state } }, matched: byJob.size };
}

/** A portal that couldn't be read: why, keeping what the last read found. */
export function applyPortalMiss(a: ApplyState, t: PortalTarget, state: Exclude<PortalState["state"], "read">, note: string | undefined, at: string): ApplyState {
  const before = a.portals?.[t.key];
  const next: PortalState = { ...before, firm: t.firm, state, triedAt: at, note };
  if (!note) delete next.note;
  return { ...a, portals: { ...a.portals, [t.key]: next } };
}
