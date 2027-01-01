/**
 * Application emails in Gmail → the job tracker + Gmail labels (owner, 2026-10-26). Pure: no store, no network, so
 * `npm run check:jobs` covers it.
 *
 * Gmail is searched for the emails firms send about applications ("Thank you for applying", Workday / Greenhouse /
 * Lever notifications…). Each one is classified (by the AI when you have a key, else by the fixed rules here): what
 * kind it is, the firm, the role and the summer it's for. Then:
 *   - a confirmation makes the tracked job **Off. applied** (`confirmed`); a job you submitted with no confirmation yet
 *     stays **Pend. applied** (`submitted`). A confirmation for a job you don't track adds it (you applied elsewhere).
 *   - interviews / rejections move the status forward (never back).
 *   - the email gets a Gmail label: "Applications/Summer 2027", "Applications/Summer 2028" (or "Applications/Year
 *     unclear"), so your inbox shows what you applied for too.
 */
import { STARTER_TARGETS, canonBank } from "./banks";
import { SECTOR_TARGETS } from "./sectors";
import { stageOf } from "./appStage";
import { programKind } from "./programs";
import type { JobApplication, JobStatus } from "./apply";

export type AppEmailKind = "confirmation" | "interview" | "assessment" | "rejection" | "offer" | "other";

export interface AppEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  text: string;
}

export interface AppEmailRead {
  id: string;
  kind: AppEmailKind;
  company: string;
  role: string;
  /** Summer the internship is for; undefined = the email doesn't say. */
  summer?: number;
}

/** Confirmation wording, for firms that write from their own address under a subject that doesn't say it ("… Application Update"). */
const RECEIVED_PHRASES = ["received your application", "application has been received", "application was received", "application has been submitted", "application was submitted", "thank you for applying", "thank you for your application", "thank you for submitting your application"];

/** Words in the email itself, for news whose subject and sender say nothing ("BMO Financial Group - U.S. Banking … - R260030865"). */
const NEWS_PHRASES = ["not be moving forward", "not be proceeding", "with other candidates", "regret to inform", "unable to offer you", "pleased to offer you", "round interview", "your candidacy"];

/**
 * The Gmail search for application emails (≤ 180 days; never your sent mail). `news` also searches the text for a no /
 * an offer / a round (the server's scan, which only believes a firm on your list).
 */
export function applicationQuery(days = 180, news = false): string {
  const subjects = [
    "thank you for applying",
    "thanks for applying",
    "application received",
    "we received your application",
    "we've received your application",
    "your application",
    "application submitted",
    "application confirmation",
    "application update",
    "application status",
    "thank you for your application",
    "thank you for your interest",
    "next steps",
    "interview",
    "assessment",
    "hirevue",
  ];
  const senders = [
    "myworkday.com",
    "myworkdayjobs.com",
    "greenhouse.io",
    "greenhouse-mail.io",
    "lever.co",
    "hire.lever.co",
    "icims.com",
    "taleo.net",
    "successfactors.com",
    "oraclecloud.com",
    "avature.net",
    "eightfold.ai",
    "smartrecruiters.com",
    "ashbyhq.com",
    "jobvite.com",
    "brassring.com",
    "hirevue.com",
    "tal.net",
    "joinhandshake.com",
    // Test and scheduling systems.
    "yello.co",
    "recsolu.com",
    "modernhire.com",
    "criteriacorp.com",
    "shl.com",
  ];
  return `newer_than:${days}d -in:sent -in:chats (${[...subjects.map((s) => `subject:"${s}"`), ...senders.map((d) => `from:${d}`), ...RECEIVED_PHRASES.map((s) => `"${s}"`), ...(news ? NEWS_PHRASES.map((s) => `"${s}"`) : [])].join(" OR ")})`;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The summer an email / posting is for. "Summer 2027", "2027 Summer Analyst", "Summer Analyst 2027" → 2027; "class of
 * 2028" / "graduating in 2028" → 2027 (the summer before senior year). Only years in a sane window; several different
 * summers named = unclear.
 */
export function summerOf(text: string, now = new Date()): number | undefined {
  const t = text.toLowerCase();
  const ok = (y: number) => y >= now.getFullYear() - 1 && y <= now.getFullYear() + 3;
  const summers = new Set<number>();
  for (const m of t.matchAll(/\bsummer\s+(?:analyst\s+|associate\s+|intern(?:ship)?\s+|internship program\s+|program\s+)?(20\d{2})\b|\b(20\d{2})\s+(?:[a-z&]+\s+){0,4}?summer\b|\bsummer\s+(?:[a-z&]+\s+){1,4}(20\d{2})\b/g)) {
    const y = Number(m[1] ?? m[2] ?? m[3]);
    if (ok(y)) summers.add(y);
  }
  if (summers.size === 1) return [...summers][0];
  if (summers.size > 1) return undefined;
  const grad = t.match(/\b(?:class of|graduat(?:e|es|ing|ion)(?: date)?(?: in| between)?|expected graduation:?)\s+(?:[a-z]+\s+)?(20\d{2})\b/);
  if (grad && ok(Number(grad[1]) - 1)) return Number(grad[1]) - 1;
  return undefined;
}

/** What kind of email it is, by fixed rules (used when there's no AI key; the AI does this better). News = lib/appStage.ts, the same rules the server texts by. */
export function kindOf(subject: string, text: string): AppEmailKind {
  const news = stageOf(subject, text);
  if (news) return news === "done" ? "other" : news;
  const t = `${subject}\n${text}`.toLowerCase();
  if (/\b(thank(?:s| you) for (?:applying|your application|submitting)|(?:we(?:'ve| have)? )?received your application|application (?:has been )?(?:received|submitted|complete)|successfully (?:applied|submitted))\b/.test(t)) return "confirmation";
  return "other";
}

/** Words that make a name a firm, not a person ("Solomon Partners", "BDO Capital Advisors", "Moelis & Company"). */
const FIRM_WORD = /\b(capital|partners?|group|bank|banc|securities|advisors?|advisory|holdings|llc|inc|ltd|lp|llp|co|company|corp|associates|financial|management|equity|investments?|ventures|asset|global|markets|trust|fund|recruiting|careers?)\b|&/i;
let known: Set<string> | undefined;
/** A firm on the built-in lists ("Goldman Sachs", "Piper Sandler", "Raymond James" read like people's names). */
export const isKnownFirm = (name: string) => (known ??= new Set([...STARTER_TARGETS, ...SECTOR_TARGETS].map((t) => canonBank(t.name)))).has(canonBank(name));

/** "Arne Kastner", "NATHAN GONG", "Jane Q. Doe": two or three name words, nothing that says firm, not a known firm. */
export function looksLikePerson(name: string, alsoFirm: (n: string) => boolean = () => false): boolean {
  const n = clean(name);
  return /^[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z]\.?)?(?:\s+[A-Za-z][A-Za-z'’-]*){1,2}$/.test(n) && !FIRM_WORD.test(n) && !isKnownFirm(n) && !alsoFirm(n);
}

/** The firm a subject names: "… with Solomon Partners", "BDO Capital Advisors | 2027 Summer Analyst …". */
export function subjectFirm(subject: string): string {
  const s = clean(subject.replace(/^\s*((re|fwd?|aw)\s*:\s*)+/i, ""));
  const m = s.match(/\b(?:at|with|to)\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,3})/);
  if (m) return clean(m[1]);
  const head = s.split(/\s+[|–—]\s+|\s+-\s+/)[0] ?? "";
  return head && head !== s && !/\d/.test(head) && head.split(" ").length <= 5 ? clean(head) : "";
}

/** The firm from the sender ("Goldman Sachs Recruiting <noreply@gs.com>", "Evercore via Workday <…@myworkday.com>"). */
export function companyOf(from: string, subject: string): string {
  // A bare address ("pnc@myworkday.com") has no display name (it used to come back as the firm).
  const name = /@/.test(from.replace(/<[^>]*>/, "")) ? "" : clean(from.replace(/<[^>]*>/, "").replace(/"/g, ""));
  const fromName = clean(name.replace(/\b(via|from)\b.*$/i, "").replace(/\b(recruiting|recruitment|careers?|talent( acquisition)?|campus|university|early careers?|hr|team|no[- ]?reply|notifications?|jobs?|hiring)\b/gi, "").replace(/[|,-]+$/, ""));
  // A person's name (a banker or recruiter replying in an interview thread, or you) is never the firm (2026-12-18).
  if (fromName && !/^(workday|greenhouse|lever|icims|taleo|do not reply|donotreply)$/i.test(fromName) && !(looksLikePerson(name) && subjectFirm(subject))) return fromName;
  const subj = subjectFirm(subject);
  if (subj) return subj;
  const addr = from.match(/([a-z0-9._+-]+)@([a-z0-9.-]+)/i);
  const local = (addr?.[1] ?? "").toLowerCase();
  const host = (addr?.[2] ?? "").toLowerCase();
  // An application system's address names the firm before the @ or in the subdomain (owner's inbox, 2026-12-01:
  // pnc@myworkday.com, stifel@talent.icims.com, noreply@evercore.tal.net).
  if (/(^|\.)(myworkday|myworkdayjobs|greenhouse|greenhouse-mail|lever|icims|taleo|tal|successfactors|oraclecloud|avature|eightfold|smartrecruiters|ashbyhq|jobvite|brassring|yello|hirevue)\.(com|net|io|co|ai)$/.test(host)) {
    const generic = /^(no-?reply|do-?not-?reply|notifications?|careers?|recruiting|talent|jobs|hr|info|support|mail|us|eu|www|wd\d+|ye)$/;
    const sub = host.split(".").length > 2 ? host.split(".")[0] : "";
    return [local.replace(/workday$/, ""), sub].find((x) => x.length > 2 && !generic.test(x)) ?? "";
  }
  const domain = host.split(".").slice(-2, -1)[0] ?? "";
  return /^(gmail|outlook|yahoo)$/i.test(domain) ? "" : domain;
}

/** The role named in the subject ("Thank you for applying to 2027 Summer Analyst - Investment Banking"). */
export function roleOf(subject: string): string {
  const m = subject.match(/(?:for|to)\s+(?:the\s+)?(?:position\s+(?:of\s+)?)?["“]?([^"”|]{4,120}?)["”]?(?:\s+(?:at|with|position|role)\b.*)?$/i);
  return clean(m?.[1] ?? "").replace(/^(?:your )?application\s*/i, "");
}

/**
 * The firm to file an email under: the read's firm unless it's a person's name (yours, or the sender's own name in
 * an interview thread: "NATHAN GONG", "Arne Kastner"), then the subject's firm, else "" (nothing gets added).
 */
export function firmOf(r: AppEmailRead, e: Pick<AppEmail, "from" | "subject">, myName = "", tracked: (n: string) => boolean = () => false): string {
  const c = clean(r.company);
  if (c && c.toLowerCase() !== clean(myName).toLowerCase() && !looksLikePerson(c, tracked)) return c;
  const subj = subjectFirm(e.subject);
  return subj && !looksLikePerson(subj, tracked) ? subj : "";
}

/** Scan-made jobs (no link) named after a person: refile under the firm in their emails' subjects. */
export function repairPersonJobs(jobs: JobApplication[], me: string): JobApplication[] {
  let out = jobs;
  for (const bad of jobs.filter((j) => !j.url && j.emails?.length)) {
    const firm = firmOf({ id: "", kind: "other", company: bad.company, role: "" }, { from: "", subject: bad.emails![0].subject }, me);
    if (!firm || canonBank(firm) === canonBank(bad.company)) continue;
    const home = out.find((j) => j.id !== bad.id && canonBank(j.company) === canonBank(firm));
    out = home
      ? out
          .filter((j) => j.id !== bad.id)
          .map((j) => (j.id === home.id ? { ...j, emails: [...(j.emails ?? []), ...bad.emails!.filter((x) => !(j.emails ?? []).some((y) => y.id === x.id))].slice(-20) } : j))
      : out.map((j) => (j.id === bad.id ? { ...j, company: firm } : j));
  }
  return out;
}

/** What the scan calls an application whose email never says which program. */
export const UNNAMED_ROLE = "Application";
/** An email that names no program but is about an early one (a diversity line in the footer doesn't count). */
const EARLY_PROGRAM = /\b(?:(?:early )?insights? (?:day|days|week|program|programme|series|event)|sophomore|freshman|first[- ]year|spring week|externship|fellowship|explor(?:e|atory) program|leadership (?:summit|forum))\b/i;
/** The program kind to store on an application whose email names no program; undefined = your Summer Analyst one. */
export const unnamedProgram = (e: Pick<AppEmail, "subject" | "text">): "insight" | undefined => (EARLY_PROGRAM.test(`${e.subject}\n${e.text.slice(0, 2500)}`) ? "insight" : undefined);

/** The rules-only read of an email (no AI). */
export function ruleRead(e: AppEmail): AppEmailRead {
  return { id: e.id, kind: kindOf(e.subject, e.text), company: companyOf(e.from, e.subject), role: roleOf(e.subject), summer: summerOf(`${e.subject}\n${e.text}`) };
}

/** The Gmail label for an application email. */
export function labelFor(summer?: number): string {
  return summer ? `Applications/Summer ${summer}` : "Applications/Year unclear";
}

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["the", "and", "for", "program", "analyst", "summer", "intern", "internship"].includes(w)));

/** The tracked job an email is about: same firm, then the closest role (and the same summer when both are known). */
export function matchJob(r: AppEmailRead, jobs: JobApplication[]): JobApplication | undefined {
  const firm = canonBank(r.company);
  if (!firm) return undefined;
  const same = jobs
    .filter((j) => canonBank(j.company) === firm || (j.company.length > 3 && r.company.toLowerCase().includes(j.company.toLowerCase())))
    // A new confirmation isn't the insight program you'd already applied to there.
    .filter((j) => r.kind !== "confirmation" || programKind(j) !== "insight" || (r.role ? programKind({ role: r.role }) !== "sa" : ["saved", "applying", "submitted"].includes(j.status)))
    // A no ends only the application it's about: an insight day's, or another summer's, isn't the Summer Analyst one's.
    .filter((j) => r.kind !== "rejection" || !((r.role && j.role && (programKind({ role: r.role }) === "insight") !== (programKind(j) === "insight")) || (r.summer && j.summer && r.summer !== j.summer)));
  if (same.length <= 1) return same[0];
  const want = words(r.role);
  const score = (j: JobApplication) => {
    const have = words(j.role);
    let s = [...want].filter((w) => have.has(w)).length;
    if (r.summer && j.summer === r.summer) s += 2;
    if (r.summer && j.summer && j.summer !== r.summer) s -= 5;
    if (j.status === "submitted") s += 1; // waiting for exactly this email
    return s;
  };
  return [...same].sort((a, b) => score(b) - score(a))[0];
}

const RANK: Record<JobStatus, number> = { saved: 0, applying: 1, submitted: 2, confirmed: 3, interview: 4, offer: 6, rejected: 5, withdrawn: 5 };
const KIND_STATUS: Partial<Record<AppEmailKind, JobStatus>> = { confirmation: "confirmed", interview: "interview", assessment: "confirmed", rejection: "rejected", offer: "offer" };

/** What an email changes on its job: status only moves forward; a rejection or offer ends it either way. */
export function statusAfter(cur: JobStatus, kind: AppEmailKind): JobStatus {
  const next = KIND_STATUS[kind];
  if (!next) return cur;
  if (next === "rejected" || next === "offer") return cur === "offer" ? cur : next;
  return RANK[next] > RANK[cur] ? next : cur;
}

/**
 * The verification / activation link in an email from an application site: only an https link on that same site (its
 * registrable domain; Workday's family of domains for Workday) worded like a verification. Pure, for check:jobs.
 */
export function pickVerificationLink(html: string, text: string, siteHost: string): string | null {
  const base = siteHost.split(".").slice(-2).join(".");
  // Workday sends from myworkday.com while the site is myworkdayjobs.com / myworkdaysite.com.
  const family = /^myworkday(jobs|site)?\.com$/.test(base) ? ["myworkday.com", "myworkdayjobs.com", "myworkdaysite.com", "workday.com"] : [base];
  const links = [...html.matchAll(/href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((x) => ({ url: x[1].replace(/&amp;/g, "&"), label: x[2].replace(/<[^>]+>/g, " ") }));
  for (const u of text.match(/https:\/\/[^\s<>"')]+/g) ?? []) links.push({ url: u, label: "" });
  for (const l of links) {
    let u: URL;
    try {
      u = new URL(l.url);
    } catch {
      continue;
    }
    const onSite = family.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
    if (u.protocol === "https:" && onSite && /verif|activat|confirm|validate|registration/i.test(`${u.pathname}${u.search} ${l.label}`)) return u.href;
  }
  return null;
}
