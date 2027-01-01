/**
 * One record per application (owner, 2026-12-01/02: "a system to track all applications & allow users to directly see
 * them… generalized, in the web app"; build order step 1 = "the unified record and table, using data Coverage already
 * has"). An application = firm + program kind + summer. Its status is worked out from every place Coverage already
 * learns something, like chats are (lib/chatEvidence.ts):
 *
 *   you        a status you set on Applications → Status (job.manual)            always wins
 *   email      the firm's emails Gmail scan filed on the job (confirmation, HireVue, interview, offer, rejection)
 *   portal     you checked the firm's portal and recorded the date (Check status)
 *   extension  the extension filled it ("Ready to review") or you pressed "I submitted it"
 *   sheet      the workbook's applications tab (Status / Submitted Date)
 *   board      where you dragged the bank on the Process board (bank level, this cycle's Summer Analyst only)
 *   tracker    the job's own status on My list (no date)
 *
 * Without a status you set, the furthest step any source shows is the status; an ending (rejected / withdrawn /
 * offer) wins when nothing dated after it says otherwise. When a source YOU control (sheet, board) disagrees with an
 * ending an email reported, or an offer and a rejection both appear, the record is flagged "check this" instead of
 * quietly picking one. Pure: no store, covered by `npm run check:apprecords`.
 */
import { canonBank } from "./banks";
import { programKind, summerOf, type ProgramKind } from "./programs";
import type { Application } from "./banks";
import type { JobApplication, JobStatus } from "./apply";
import { dateFormat } from "./util";

export type AppStage = "to_apply" | "in_progress" | "submitted" | "confirmed" | "assessment" | "interview" | "superday" | "offer" | "rejected" | "withdrawn";
export type AppSource = "you" | "email" | "portal" | "extension" | "sheet" | "board" | "tracker";

export const STAGES: { id: AppStage; label: string }[] = [
  { id: "to_apply", label: "To apply" },
  { id: "in_progress", label: "In progress" },
  { id: "submitted", label: "Submitted" },
  { id: "confirmed", label: "Confirmed" },
  { id: "assessment", label: "HireVue / test" },
  { id: "interview", label: "First round" },
  { id: "superday", label: "Superday" },
  { id: "offer", label: "Offer" },
  { id: "rejected", label: "Rejected" },
  { id: "withdrawn", label: "Withdrawn" },
];
export const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.id, s.label])) as Record<AppStage, string>;
export const SOURCE_LABEL: Record<AppSource, string> = {
  you: "You",
  email: "Email",
  portal: "Portal (checked by you)",
  extension: "Extension",
  sheet: "Spreadsheet",
  board: "Process board",
  tracker: "My list",
};

const RANK: Record<AppStage, number> = { to_apply: 0, in_progress: 1, submitted: 2, confirmed: 3, assessment: 4, interview: 5, superday: 6, offer: 7, rejected: 8, withdrawn: 8 };
export const isEnding = (s: AppStage) => s === "offer" || s === "rejected" || s === "withdrawn";
export const isOpen = (s: AppStage) => !isEnding(s);

export interface AppEvidence {
  source: AppSource;
  stage: AppStage;
  /** When it happened (undefined = no date: the sheet's status, a board placement, the job's own status). */
  at?: string;
  /** "Interview invite: Superday at Evercore", "Status: IN PROCESS (row 14)". */
  label: string;
}

export interface AppRecord {
  /** canonBank|kind|summer */
  key: string;
  firm: string;
  bankKey: string;
  program: string;
  kind: ProgramKind;
  summer?: number;
  stage: AppStage;
  /** The evidence the status came from. */
  from?: AppEvidence;
  evidence: AppEvidence[];
  /** Sources disagree: say what to check. */
  conflict?: string;
  /** Submitted on (the earliest date any source gives). */
  submittedAt?: string;
  jobIds: string[];
  sheet?: { sheet: string; row: number };
  /** The next thing to do, when the status implies one ("Do the HireVue"). */
  next?: string;
}

// ---------------------------------------------------------------- mapping each source to a stage

export const JOB_TO_STAGE: Record<JobStatus, AppStage> = {
  saved: "to_apply",
  applying: "in_progress",
  submitted: "submitted",
  confirmed: "confirmed",
  interview: "interview",
  offer: "offer",
  rejected: "rejected",
  withdrawn: "withdrawn",
};
/** The closest My list status for a stage (so Excel, the Process board's guess and the applied text follow a status you set). */
export const STAGE_TO_JOB: Record<AppStage, JobStatus> = {
  to_apply: "saved",
  in_progress: "applying",
  submitted: "submitted",
  confirmed: "confirmed",
  assessment: "confirmed",
  interview: "interview",
  superday: "interview",
  offer: "offer",
  rejected: "rejected",
  withdrawn: "withdrawn",
};

export function emailStage(kind: string, subject = ""): AppStage | undefined {
  if (kind === "confirmation") return "confirmed";
  if (kind === "assessment") return "assessment";
  if (kind === "interview") return /super ?day|final round|final-round/i.test(subject) ? "superday" : "interview";
  if (kind === "offer") return "offer";
  if (kind === "rejection") return "rejected";
  return undefined;
}

/** The applications tab's Status cell (the owner's words + what Coverage writes: IN PROCESS / INTERVIEWING / OFFER…). */
export function sheetStage(status: string, submitted: string): AppStage | undefined {
  const t = status.toLowerCase();
  if (/withdr/.test(t)) return "withdrawn";
  if (/reject|declin|denied|no longer|not (moving|selected)|ding/.test(t)) return "rejected";
  if (/offer|accept/.test(t)) return "offer";
  if (/super ?day|final/.test(t)) return "superday";
  if (/interview|first round|1st round/.test(t)) return "interview";
  if (/hirevue|assessment|test|pymetrics/.test(t)) return "assessment";
  if (/in process|applied|submitted|pending review|under review|received/.test(t)) return "submitted";
  if (/pending|in progress|started|draft/.test(t)) return "in_progress";
  if (submitted && !/oops|n\/a|tbd|^-$/i.test(submitted.trim()) && /\d/.test(submitted)) return "submitted";
  return undefined;
}

/** Process board columns (lib/processTracker.ts) that say something about the application. */
export function boardStage(column: string | undefined): AppStage | undefined {
  return ({ applied: "submitted", first: "interview", superday: "superday", offer: "offer", closed: "rejected" } as Record<string, AppStage>)[column ?? ""];
}

const day = (iso?: string) => (iso ? shortDay(iso) : "");
const shortDay = dateFormat("en-US", { month: "short", day: "numeric" });
const sheetDate = (s: string) => {
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
};

export function jobEvidence(j: JobApplication): AppEvidence[] {
  const out: AppEvidence[] = [];
  if (j.manual) out.push({ source: "you", stage: j.manual.stage, at: j.manual.at, label: `You set ${STAGE_LABEL[j.manual.stage]}` });
  for (const e of j.emails ?? []) {
    const st = emailStage(e.kind, e.subject);
    if (st) out.push({ source: "email", stage: st, at: e.at, label: e.subject || e.kind });
  }
  if (j.submittedAt && j.checkedAt) out.push({ source: "portal", stage: "submitted", at: j.submittedAt, label: `Submitted ${day(j.submittedAt)} (you checked ${day(j.checkedAt)})` });
  else if (j.submittedAt) out.push({ source: "extension", stage: "submitted", at: j.submittedAt, label: `Marked submitted ${day(j.submittedAt)}` });
  if (j.fill?.status === "ready") out.push({ source: "extension", stage: "in_progress", at: j.fill.at, label: "Filled up to the review page" });
  // The job's own status only adds something when nothing above explains it (an older status set by hand on My list).
  // With a status you set, the job's status is just that choice written back (STAGE_TO_JOB), so it's left out.
  const st = JOB_TO_STAGE[j.status];
  if (!j.manual && !out.some((e) => e.stage === st)) out.push({ source: "tracker", stage: st, label: `My list: ${STAGE_LABEL[st]}` });
  return out;
}

// ---------------------------------------------------------------- deciding

const ms = (e: AppEvidence) => (e.at ? Date.parse(e.at) : NaN);

export function decide(evidence: AppEvidence[]): { stage: AppStage; from?: AppEvidence; conflict?: string } {
  if (!evidence.length) return { stage: "to_apply" };
  const mine = evidence.filter((e) => e.source === "you").sort((a, b) => ms(b) - ms(a))[0];
  const auto = evidence.filter((e) => e.source !== "you");
  const endings = auto.filter((e) => isEnding(e.stage));
  const furthest = [...auto].filter((e) => !isEnding(e.stage)).sort((a, b) => RANK[b.stage] - RANK[a.stage] || ms(b) - ms(a))[0];
  // An ending counts unless something dated after it shows the process going on.
  const ending = endings.sort((a, b) => (ms(b) || 0) - (ms(a) || 0))[0];
  const laterActive = ending && auto.some((e) => !isEnding(e.stage) && e.at && ending.at && ms(e) > ms(ending) && RANK[e.stage] >= 3);
  let pick = ending && !laterActive ? ending : (furthest ?? ending);

  let conflict: string | undefined;
  const offer = endings.find((e) => e.stage === "offer");
  const reject = endings.find((e) => e.stage === "rejected");
  if (offer && reject) conflict = `${SOURCE_LABEL[offer.source]} says offer, ${SOURCE_LABEL[reject.source]} says rejected.`;
  // Something you keep up yourself (sheet, Process board) still shows it going while an email said it ended (or the reverse).
  if (!conflict && ending) {
    const yours = auto.find((e) => (e.source === "sheet" || e.source === "board") && isEnding(e.stage) !== true && RANK[e.stage] >= 2 && (!e.at || ms(e) >= ms(ending)));
    if (yours && ending.source === "email") conflict = `${SOURCE_LABEL[yours.source]} shows ${STAGE_LABEL[yours.stage]}, but an email ${day(ending.at)} says ${STAGE_LABEL[ending.stage].toLowerCase()}.`;
    const yourEnd = auto.find((e) => (e.source === "sheet" || e.source === "board") && isEnding(e.stage) && e.stage !== ending.stage);
    if (!conflict && yourEnd) conflict = `${SOURCE_LABEL[yourEnd.source]} shows ${STAGE_LABEL[yourEnd.stage]}, ${SOURCE_LABEL[ending.source]} shows ${STAGE_LABEL[ending.stage]}.`;
  }
  if (mine) {
    // You set it: that's the status. Newer news that disagrees is pointed out, not applied.
    const newer = auto.filter((e) => e.at && ms(e) > ms(mine) && e.stage !== mine.stage && (isEnding(e.stage) || RANK[e.stage] > RANK[mine.stage]));
    const n = newer.sort((a, b) => ms(b) - ms(a))[0];
    return { stage: mine.stage, from: mine, conflict: n ? `You set ${STAGE_LABEL[mine.stage]} on ${day(mine.at)}; since then ${SOURCE_LABEL[n.source].toLowerCase()} says ${STAGE_LABEL[n.stage].toLowerCase()} (${day(n.at)}).` : undefined };
  }
  if (!pick) pick = auto[0];
  return { stage: pick.stage, from: pick, conflict };
}

export function nextStep(stage: AppStage): string | undefined {
  return (
    {
      to_apply: "Apply",
      in_progress: "Finish and submit",
      submitted: "Check the portal for a confirmation",
      assessment: "Do the HireVue / test",
      interview: "Prep for the first round",
      superday: "Prep for the superday",
      offer: "Decide on the offer",
    } as Partial<Record<AppStage, string>>
  )[stage];
}

// ---------------------------------------------------------------- building every record

export interface RecordInput {
  jobs: JobApplication[];
  /** Workbook applications tab rows, per firm (TargetBank.applied). */
  sheetApps: { firm: string; apps: Application[] }[];
  /** Process board: bank key → column id (coverage.processAt for the target summer's board). */
  board: Record<string, string>;
  /** Bank key → display name, for board-only records. */
  bankNames?: Record<string, string>;
  /** Your target summer (lib/programs.ts#targetSummer): the board's placements belong to its Summer Analyst record. */
  targetSummer: number;
}

const keyOf = (bankKey: string, kind: ProgramKind, summer: number | undefined) => `${bankKey}|${kind}|${summer ?? ""}`;

export function buildRecords(input: RecordInput): AppRecord[] {
  const recs = new Map<string, AppRecord>();
  const get = (firm: string, program: string, kind: ProgramKind, summer: number | undefined) => {
    const bankKey = canonBank(firm) || firm.toLowerCase();
    // A posting with no year is this cycle's, so it meets the sheet row / board placement for the same program.
    const s = summer ?? (kind === "sa" ? input.targetSummer : undefined);
    const k = keyOf(bankKey, kind, s);
    let r = recs.get(k);
    if (!r) {
      r = { key: k, firm, bankKey, program, kind, summer: s, stage: "to_apply", evidence: [], jobIds: [] };
      recs.set(k, r);
    }
    return r;
  };

  for (const j of input.jobs) {
    if (j.addedBy === "ai") continue;
    const kind = programKind(j);
    const r = get(j.company, j.role, kind, summerOf(j));
    r.jobIds.push(j.id);
    if (j.sheetRef) r.sheet = j.sheetRef;
    r.evidence.push(...jobEvidence(j));
  }
  for (const { firm, apps } of input.sheetApps) {
    for (const a of apps) {
      const kind = programKind({ role: a.program });
      const r = get(firm, a.program || "Summer Analyst", kind, summerOf({ role: a.program }));
      r.sheet ??= { sheet: a.sheet, row: a.row };
      const st = sheetStage(a.status, a.submitted);
      if (st) r.evidence.push({ source: "sheet", stage: st, at: st === "submitted" ? sheetDate(a.submitted) : undefined, label: `${a.sheet} row ${a.row}: ${a.status || `submitted ${a.submitted}`}` });
    }
  }
  for (const [bankKey, column] of Object.entries(input.board)) {
    // Keys of the other summer's board look like "2027|ms"; only this cycle's board is about its SA application.
    if (bankKey.includes("|")) continue;
    const st = boardStage(column);
    if (!st) continue;
    const existing = [...recs.values()].find((r) => r.bankKey === bankKey && r.kind === "sa" && r.summer === input.targetSummer);
    const r = existing ?? get(input.bankNames?.[bankKey] ?? bankKey, "Summer Analyst", "sa", input.targetSummer);
    r.evidence.push({ source: "board", stage: st, label: `Process board: ${column}` });
  }

  for (const r of recs.values()) {
    const d = decide(r.evidence);
    r.stage = d.stage;
    r.from = d.from;
    r.conflict = d.conflict;
    const subs = r.evidence.filter((e) => e.at && RANK[e.stage] >= 2 && e.source !== "you").map((e) => e.at!);
    r.submittedAt = subs.sort()[0];
    r.next = nextStep(r.stage);
    r.evidence.sort((a, b) => (ms(a) || Infinity) - (ms(b) || Infinity));
  }
  // Conflicts first, then open applications by how far along, then endings.
  return [...recs.values()].sort((a, b) => Number(!!b.conflict) - Number(!!a.conflict) || Number(isEnding(a.stage)) - Number(isEnding(b.stage)) || RANK[b.stage] - RANK[a.stage] || a.firm.localeCompare(b.firm));
}

/** You sent this application in (whatever came of it). */
export const hasApplied = (r: Pick<AppRecord, "stage" | "submittedAt">) => !!r.submittedAt || !["to_apply", "in_progress", "withdrawn"].includes(r.stage);

/** How Coverage knows you applied, in a few words: "their email", "you marked it", "your spreadsheet". */
const HOW: Record<AppSource, string> = { email: "their email", portal: "you checked their portal", extension: "you marked it submitted", sheet: "your spreadsheet", board: "your Process board", tracker: "My list", you: "you set it" };
export const howKnown = (r: Pick<AppRecord, "evidence">) => {
  const e = r.evidence.filter((x) => RANK[x.stage] >= 2);
  return e.length ? HOW[(e.find((x) => x.source === "email") ?? e[0]).source] : "";
};

export function stageCounts(recs: AppRecord[]) {
  const out = { open: 0, interviewing: 0, offers: 0, closed: 0, check: 0 };
  for (const r of recs) {
    if (r.conflict) out.check++;
    if (r.stage === "offer") out.offers++;
    else if (isEnding(r.stage)) out.closed++;
    else {
      out.open++;
      if (RANK[r.stage] >= RANK.interview) out.interviewing++;
    }
  }
  return out;
}
