/**
 * What a tailored first email is built on, read from their LinkedIn text. Pure and without AI.
 *
 * `pathFact` (owner, 2026-12-27: "this is my idea of a tailored first outreach email") = "your path from {what they did
 * at the firm before} to {bank}", written by code from the Experience section. This is what a tailored email says.
 *
 * `tailorFacts` = things to ask a question about, only when you turn that on for someone: it finds deals, a startup, a
 * career switch, clubs and causes in the captured profile, each with the exact words it came from (`quote`), best first.
 * The AI only turns ONE of them into a question (`questionSlot`), draftSlots.ts#checkFills refuses an answer that says
 * anything the quote doesn't, and `plainQuestion` is the question written by code when that happens or there's no AI.
 *
 * Only the sections about them are read (About, Experience, Education, Volunteering, Projects, Organizations): Activity,
 * Recommendations and "People also viewed" are other people's words. Groups that give away religion, politics, ethnicity,
 * health or orientation are never picked (outreach rules: a background is only ever taken from your own notes).
 * `npm run check:tailor` covers it.
 */
import { canonBank } from "./banks";

export type FactKind = "path" | "deal" | "startup" | "switch" | "school_activity" | "club" | "cause";

export interface TailorFact {
  /** Stable for the same words on the same profile. */
  id: string;
  kind: FactKind;
  /** What it is, in a few words made only from the profile: "Co-founded Loopwell". */
  fact: string;
  /** The exact words on their profile (one or two neighbouring lines). */
  quote: string;
  /** Where on the profile: "LinkedIn profile, Experience". */
  source: string;
  score: number;
  /** The name to use in a question written without AI (a firm, a club, a cause). */
  name: string;
  /** Their job there, for a career switch: "software engineer". */
  role?: string;
}

/** What a draft keeps about the fact it asks about (`contact.draftMeta.tailor`). */
export interface TailorPick extends Pick<TailorFact, "id" | "kind" | "fact" | "quote" | "source"> {
  /** The words as they stand in the email ("path from … to …", or the question). */
  text: string;
  /** Written by code, not the AI (no AI key, or its answer was refused: `refused` says why). */
  plain?: boolean;
  refused?: string;
  /** You picked it ("Use another"): writing the email again keeps it. */
  picked?: boolean;
}

/* ---------------- the profile's text ---------------- */

const SECTIONS: [RegExp, string][] = [
  [/^about$/i, "About"],
  [/^experience$/i, "Experience"],
  [/^education$/i, "Education"],
  [/^volunteer(?:ing| experience)$/i, "Volunteering"],
  [/^projects$/i, "Projects"],
  [/^organizations$/i, "Organizations"],
];
/** Headings that end a section: what follows isn't about them, or isn't something to ask about. */
const OTHER = /^(activity|posts|featured|skills|top skills|interests|recommendations|received|given|languages|courses|publications|patents|test scores|causes|services|highlights|analytics|resources|honors & awards|licenses & certifications|people also viewed|people you may know|more profiles for you|explore .*profiles.*|you might like|similar profiles|suggested for you)$/i;

/** One line per line, spaces collapsed, a line LinkedIn repeats (its screen-reader copy) kept once. */
const linesOf = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter((l, i, all) => l !== all[i - 1]);

const norm = (t: string) => ` ${linesOf(t).join(" ").toLowerCase().replace(/[“”"’‘`]/g, "'").replace(/[\s/]+/g, " ").trim()} `;

/** Are these words on the profile, exactly as quoted (whole words; only spacing and quote marks may differ)? */
export function quoteInProfile(quote: string, profile: string): boolean {
  const q = norm(quote);
  if (q.trim().length < 3) return false;
  const at = norm(profile);
  for (let i = at.indexOf(q.trim()); i >= 0; i = at.indexOf(q.trim(), i + 1)) if (!/[a-z0-9]/.test(at[i - 1] ?? " ") && !/[a-z0-9]/.test(at[i + q.trim().length] ?? " ")) return true;
  return false;
}

function sectionsOf(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur: string[] | undefined;
  for (const l of linesOf(text)) {
    const s = SECTIONS.find(([re]) => re.test(l))?.[1];
    if (s) out.set(s, (cur = [...(out.get(s) ?? [])]));
    else if (OTHER.test(l)) cur = undefined;
    else cur?.push(l);
  }
  return out;
}

/* ---------------- jobs (Experience, Volunteering, Organizations) ---------------- */

const YEAR = "(?:[A-Z][a-z]{2,8}\\.? )?(?:19|20)\\d\\d";
const DATES = new RegExp(`^${YEAR}(?:\\s*[-–—]\\s*(?:present|${YEAR}))?(?:\\s*·.*)?$`, "i");
const TYPE = "full-time|part-time|internship|contract|self-employed|seasonal|apprenticeship|freelance|permanent";
const WITH_TYPE = new RegExp(`^(.+?)\\s*·\\s*(?:${TYPE})\\b`, "i");
const TYPE_LINE = new RegExp(`^(?:${TYPE})$`, "i");
/** "Full-time · 3 yrs 2 mos" under a company with several roles. */
const GROUP_LINE = new RegExp(`^(?:(?:${TYPE})\\s*·\\s*)?\\d+\\s*(?:yrs?|mos?)\\b(?:\\s*\\d+\\s*mos?)?$`, "i");
const TITLEISH = /\b(analyst|associate|intern|engineer|developer|manager|director|president|vp|founder|consultant|fellow|member|chair|captain|treasurer|secretary|officer|assistant|researcher|scientist|attorney|clerk|accountant|auditor|teacher|tutor|mentor|volunteer|coordinator|lead|head|partner|principal|specialist|advisor)\b/i;

interface Role {
  title: string;
  company: string;
  current: boolean;
  /** Title + company as the profile's own neighbouring lines (just the title inside a grouped company). */
  quote: string;
  desc: string[];
}

function rolesOf(lines: string[]): Role[] {
  const heads: { from: number; date: number; title: string; company: string; quote: string }[] = [];
  let group = "";
  let lastDate = -1;
  lines.forEach((l, i) => {
    if (GROUP_LINE.test(l) && i > 0 && !DATES.test(l)) {
      group = lines[i - 1];
      return;
    }
    if (!DATES.test(l) || i === 0) return;
    let j = i - 1;
    if (TYPE_LINE.test(lines[j])) j--;
    const prev = lines[j];
    if (!prev || j <= lastDate) return;
    const typed = prev.match(WITH_TYPE);
    const head =
      !typed && group && TITLEISH.test(prev)
        ? { from: j, title: prev, company: group, quote: prev }
        : j - 1 > lastDate
          ? { from: j - 1, title: lines[j - 1], company: (typed?.[1] ?? prev.split(" · ")[0]).trim(), quote: `${lines[j - 1]}\n${prev}` }
          : undefined;
    if (!head) return;
    if (head.company !== group) group = "";
    heads.push({ ...head, date: i });
    lastDate = i;
  });
  const isName = (t: string) => t.length > 1 && t.length <= 90 && !/[.!?;]$/.test(t) && !DATES.test(t);
  return heads
    .map((h, k) => ({ title: h.title, company: h.company, current: /present/i.test(lines[h.date]), quote: h.quote, desc: lines.slice(h.date + 1, heads[k + 1]?.from ?? lines.length) }))
    .filter((r) => isName(r.title) && isName(r.company));
}

/* ---------------- what counts ---------------- */

/** Never asked about: it would say something about their religion, politics, background, health or orientation. */
const SENSITIVE =
  /\b(church|ministr\w*|christian\w*|catholic|jewish|hillel|chabad|muslim|islam\w*|hindu|sikh|buddhis\w*|bible|fellowship of|faith|temple|mosque|synagogue|missionar\w*|republicans?|democrats?|democratic|conservatives?|liberals?|political|campaign for|senat\w*|congress\w*|pro-(?:life|choice)|asian|chinese|korean|japanese|vietnamese|taiwanese|filipin\w*|indian|pakistani|south asian|hispanic|latin[oaxe]s?|black|african|arab|persian|iranian|israel\w*|native american|lgbt\w*|queer|pride|gay|transgender|cancer|disabilit\w*|mental health|addiction|recovery|suicide|abuse|survivors?|immigrants?|refugees?)\b/i;
/** Text that isn't safe to put inside a prompt or an email. */
const UNSAFE = /\[\[|\]\]|\{\{|\}\}|https?:\/\/|\bignore (?:all|any|previous|the above)\b|\b(?:system prompt|instructions?:)/i;

const DEAL = /\b(advis(?:ed|ing|or)\b|represent(?:ed|ing)\b|(?:sell|buy)-side\b|sale (?:of|to)\b|acqui(?:sition|red|ring)\b|merger\b|divestiture\b|carve-?out\b|take-private\b|IPO\b|initial public offering\b|recapitali[sz]ation\b|restructuring of\b|financing (?:for|of)\b)/i;
const NOT_PUBLIC = /\b(confidential|undisclosed|not (?:yet )?announced|unannounced|pending|ongoing|live (?:deal|transaction)|potential|proposed|codename|project [A-Z])/i;
/** Capitalized finance words that don't name a company. */
const GENERIC = new Set(
  "advised advising advisor represented representing executed worked supported assisted built led sell-side buy-side sale acquisition merger ipo m&a tmt fig llc inc corp ltd lp group company series ceo cfo us usa u.s north south america american europe technology software healthcare consumer industrials energy financial capital investment banking analyst associate excel powerpoint dcf lbo lbos pe vc spac the a an and on in for of to its with by at as i ev ebitda arr".split(" "),
);

const STARTUP = /\b(co-?\s?founder|founder|founding (?:engineer|member|team member|designer|partner))\b/i;
const CLUBBY = /\b(club|society|association|chapter|fraternity|student|union|council|team|consulting group|investment (?:fund|group)|newspaper|debate|mock trial)\b/i;
const LEADER = /\b(founder|president|vp|vice president|captain|chair|director|head|lead|treasurer|editor)\b/i;
const FINANCE = /\b(investment bank\w*|banking|bankers?|m&a|private equity|venture|capital markets|equity research|hedge fund|asset management|wealth|trading|financ\w*|restructuring|valuation|leveraged|summer analyst|investments?|capital|securities|treasury|credit|portfolio|fund)\b|\bIB\b/i;
/** Lines of work a move into banking is worth asking about. */
const OTHER_WORK =
  /\b(software|engineer\w*|developer|programmer|data scien\w*|product (?:manager|designer)|attorney|lawyer|law clerk|paralegal|consultant|consulting|audit\w*|accountant|assurance|tax (?:associate|consultant)|army|navy|marine corps|air force|coast guard|lieutenant|nurse|clinical|scientist|research (?:assistant|associate)|teacher|teach for america|journalist|reporter|architect|pilot|professional (?:athlete|\w+ player)|chef)\b/i;

const clip = (t: string, max = 220) => (t.length <= max ? t : t.slice(0, max).replace(/\s+\S*$/, "").replace(/[,;:\s]+$/, ""));
const unbullet = (t: string) => t.replace(/^[-–—•·*▪◦]+\s*/, "").replace(/\s*…?\s*see more$/i, "").trim();
const lowerRole = (t: string) => t.split(/\s+/).map((w) => (/^[A-Z0-9&]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");

/** A company named in a deal line (not their own firm, not a finance word, not the sentence's first word). */
function namesParty(line: string, own: string): boolean {
  const mine = new Set(own.toLowerCase().split(/[^a-z0-9&]+/).filter(Boolean));
  return [...line.matchAll(/\b[A-Z][A-Za-z0-9&'.-]*/g)].some((m) => {
    const w = m[0].toLowerCase().replace(/['.]s?$/, "");
    return (m.index ?? 0) > 0 && w.length > 2 && !GENERIC.has(w) && !mine.has(w);
  });
}

const BASE: Record<FactKind, number> = { path: 100, deal: 90, startup: 85, switch: 80, school_activity: 75, club: 60, cause: 50 };

export interface FactOpts {
  /** Their firm: never "a company they dealt with", and the job there is the one they switched into. */
  bank?: string;
  /** Is this your school? Then an activity there is a shared school activity. */
  isMySchool?: (school: string) => boolean;
  /** Your own club (Settings → Profile): the same one on their profile goes first. */
  myClub?: string;
}

/** Everything on the profile worth one question, best first. Each `quote` is checked against the text it came from. */
export function tailorFacts(profile: string | undefined, opts: FactOpts = {}): TailorFact[] {
  if (!profile?.trim()) return [];
  const bank = opts.bank ?? "";
  const sections = sectionsOf(profile);
  const found: TailorFact[] = [];
  const add = (kind: FactKind, fact: string, quote: string, section: string, name: string, extra: { role?: string; bonus?: number } = {}) => {
    const q = quote.split("\n").map((l) => l.trim()).join("\n");
    if (!name.trim() || UNSAFE.test(`${q} ${name}`) || SENSITIVE.test(`${q} ${name}`) || !quoteInProfile(q, profile)) return;
    const id = `${kind}:${norm(q).trim().replace(/[^a-z0-9]+/g, "-").slice(0, 80)}`;
    if (found.some((f) => f.id === id || (f.name.toLowerCase() === name.toLowerCase() && f.kind === kind && kind !== "deal"))) return;
    found.push({ id, kind, fact, quote: q, source: `LinkedIn profile, ${section}`, score: BASE[kind] + (extra.bonus ?? 0), name: name.trim(), ...(extra.role ? { role: extra.role } : {}) });
  };
  const deals = (lines: string[], company: string, section: string) => {
    for (const raw of lines)
      for (const part of unbullet(raw).split(/(?<=[a-z0-9)]\.)\s+(?=[A-Z])/)) {
        const line = part.trim().replace(/\.$/, "");
        if (line.length < 20 || !DEAL.test(line) || NOT_PUBLIC.test(line) || !namesParty(line, `${company} ${bank}`)) continue;
        add("deal", company ? `A deal they worked on at ${company}` : "A deal they worked on", clip(line), section, clip(line, 140));
      }
  };

  const roles = rolesOf(sections.get("Experience") ?? []);
  for (const r of roles) if (!CLUBBY.test(r.company)) deals(r.desc, r.company, "Experience");
  deals(sections.get("Projects") ?? [], "", "Projects");

  for (const r of roles) {
    if (CLUBBY.test(r.company)) clubRole(r, "Experience");
    else if (STARTUP.test(r.title)) {
      const co = /co-?\s?founder/i.test(r.title);
      const early = /founding/i.test(r.title);
      add("startup", early ? `${r.title} at ${r.company}` : `${co ? "Co-founded" : "Founded"} ${r.company}`, r.quote, "Experience", r.company, { role: early ? lowerRole(r.title) : co ? "co-founder" : "founder" });
    }
  }

  // The job they left for banking: the latest one in another line of work that comes before (below) a finance job.
  const isFinance = (r: Role) => (!!bank && canonBank(r.company) === canonBank(bank)) || FINANCE.test(r.title) || (FINANCE.test(r.company) && !OTHER_WORK.test(r.title));
  const into = roles.findIndex(isFinance);
  const from = into < 0 ? undefined : roles.slice(into + 1).find((r) => !r.current && !isFinance(r) && !CLUBBY.test(r.company) && !STARTUP.test(r.title) && OTHER_WORK.test(`${r.title} ${r.company}`));
  // A role inside a grouped company has no company next to it, so its quote couldn't show the whole fact: left out.
  if (from && from.quote.includes("\n")) {
    const intern = /\bintern(?:ship)?\b/i.test(from.quote);
    add("switch", `${from.title} at ${from.company} before ${bank || "banking"}`, from.quote, "Experience", from.company, { role: lowerRole(from.title), bonus: intern ? -18 : 0 });
  }

  function clubRole(r: Role, section: string) {
    add("club", `${r.title}, ${r.company}`, r.quote, section, r.company, { role: lowerRole(r.title), bonus: LEADER.test(r.title) ? 6 : 0 });
  }
  for (const r of rolesOf(sections.get("Organizations") ?? [])) clubRole(r, "Organizations");

  // Education: "Activities and societies: Bruin Blockchain (VP), Club Tennis" under each school.
  const edu = sections.get("Education") ?? [];
  let school = "";
  edu.forEach((l, i) => {
    if (/\b(university|college|institute|school|academy)\b/i.test(l) && !/^activities/i.test(l)) school = l;
    else if (i === 0 || (DATES.test(edu[i - 1]) && !/^(activities|grade|gpa)/i.test(l) && /^[A-Z]/.test(l) && l.length < 60 && DATES.test(edu[i + 2] ?? ""))) school = l;
    const m = l.match(/^activities and societies:\s*(.+)$/i);
    if (!m) return;
    const mine = !!school && !!opts.isMySchool?.(school);
    for (const item of m[1].split(/\s*[;,](?![^(]*\))\s*/)) {
      const q = unbullet(item).replace(/\.$/, "");
      const name = q.replace(/\s*\(.*$/, "").replace(/\s[-–—|]\s.*$/, "").trim();
      if (name.length < 4 || name.length > 80 || !/[A-Z]/.test(name) || /\b(dean'?s list|gpa|honors?|scholar\w*|cum laude|intramurals?)\b/i.test(name)) continue;
      add(mine ? "school_activity" : "club", `${name}${school ? ` at ${school}` : ""}`, q, `Education${school ? ` (${school})` : ""}`, name, { bonus: LEADER.test(q) ? 4 : 0 });
    }
  });

  for (const r of rolesOf(sections.get("Volunteering") ?? [])) add("cause", `Volunteering with ${r.company}`, r.quote, "Volunteering", r.company, { role: lowerRole(r.title) });

  const club = opts.myClub?.trim().toLowerCase() ?? "";
  for (const f of found) if (club.length > 3 && (f.kind === "club" || f.kind === "school_activity") && f.name.toLowerCase().includes(club)) f.score = 95;
  return found.map((f, i) => ({ f, i })).sort((a, b) => b.f.score - a.f.score || a.i - b.i).map((x) => x.f).slice(0, 8);
}

/* ---------------- the career path ---------------- */

/** Lines of work that read right after "your path from": "real estate private equity at …". Anything else = the firm alone. */
const FIELD_OF: [RegExp, string][] = [
  [/^software (?:engineer(?:ing)?|developer|development)$/i, "software engineering"],
  [/^(mechanical|electrical|civil|chemical|aerospace|industrial|data) engineer(?:ing)?$/i, "$1 engineering"],
  [/^data (?:scientist|science)$/i, "data science"],
  [/^product (?:manager|management)$/i, "product management"],
  [/^(management |strategy )?consult(?:ant|ing)$/i, "$1consulting"],
  [/^(?:audit|auditor|assurance|audit (?:&|and) assurance)$/i, "audit"],
  [/^(?:accountant|accounting)$/i, "accounting"],
  [/^tax$/i, "tax"],
  [/^(?:paralegal|attorney|lawyer|law)$/i, "law"],
];
const SECTOR = "real estate|technology|tech|software|healthcare|consumer|industrials?|energy|infrastructure|renewables|media|TMT|FIG|financial institutions|growth|middle market|global|corporate|public|private|strategic";
const FIELD =
  "investment banking|private equity|growth equity|venture capital|private credit|equity research|credit research|asset management|wealth management|investment management|portfolio management|capital markets|equity capital markets|debt capital markets|leveraged finance|restructuring|M&A|mergers (?:&|and) acquisitions|sales (?:&|and) trading|corporate finance|corporate development|corporate strategy|business development|transaction advisory|transaction services|financial advisory|valuation|finance|financial planning (?:&|and) analysis|FP&A|risk management|credit|banking|commercial banking|corporate banking|real estate|private wealth management";
const FIELD_RE = new RegExp(`^(?:(?:${SECTOR})(?: (?:&|and) (?:${SECTOR}))? )?(?:${FIELD})$`, "i");
const RANK =
  /\b(?:incoming|former|summer|fall|autumn|winter|spring|off-?cycle|sophomore|junior|senior|sr|jr|lead|(?:19|20)\d\d|intern(?:ship)?|co-?op|analyst|associate|vice president|assistant|vp|avp|svp|director|manager(?! ?ment)|fellow|trainee|program|full-?time|part-?time|i{1,3}|[123])\b\.?/gi;

/** "Real Estate Private Equity Analyst" → "real estate private equity"; a bare "Summer Analyst" → "". */
function fieldOf(title: string): string {
  for (const part of title.split(/\s*[,|()–—:;/]\s*|\s+-\s+/)) {
    const known = FIELD_OF.find(([re]) => re.test(part.replace(/\b(?:senior|junior|lead|staff|associate|summer|intern(?:ship)?)\b/gi, "").replace(/\s+/g, " ").trim()));
    const bare = part.replace(/\b(?:senior|junior|lead|staff|associate|summer|intern(?:ship)?)\b/gi, "").replace(/\s+/g, " ").trim();
    if (known) return bare.replace(known[0], known[1]).toLowerCase().trim();
    const field = part.replace(RANK, " ").replace(/\s+/g, " ").trim();
    if (FIELD_RE.test(field)) return lowerRole(field);
  }
  return "";
}

const INTERNISH = /\b(?:intern(?:ship)?|summer|off-?cycle|co-?op)\b/i;
const firmName = (t: string) => t.replace(/,?\s+(?:inc|llc|ltd|l\.?p|llp|corp)\.?$/i, "").trim();

/**
 * "your path from real estate private equity at Alder Row to Northgate": their last job before this bank (a full-time
 * one before an internship; never a club, a campus job or a second current job), or their school when this is their
 * first. Undefined when the profile doesn't show them at the bank now, or shows nothing before it. `mySchool` = the
 * email already says you went to the same school, so a path that starts there would say it twice.
 */
export function pathFact(profile: string | undefined, opts: FactOpts & { mySchool?: boolean } & { bank: string; to?: string }): (TailorFact & { school?: boolean }) | undefined {
  if (!profile?.trim() || !opts.bank) return undefined;
  const to = opts.to ?? opts.bank;
  const sections = sectionsOf(profile);
  const roles = rolesOf(sections.get("Experience") ?? []);
  const here = (r: Role) => canonBank(r.company) === canonBank(opts.bank);
  const at = roles.findIndex((r) => here(r) && r.current);
  if (at < 0) return undefined;
  const safe = (t: string) => !UNSAFE.test(t) && !SENSITIVE.test(t);
  const make = (from: string, quote: string, section: string, name: string, school = false) => ({
    id: "path", kind: "path" as const, fact: `${from[0].toUpperCase()}${from.slice(1)} to ${to}`, quote, source: `LinkedIn profile, ${section}`, score: BASE.path, name: `${from} to ${to}`, ...(school ? { school } : {}),
  });

  const before = roles.slice(at + 1).filter((r) => !here(r) && !r.current && (!CLUBBY.test(r.company) || /full-time/i.test(r.quote)) && !/\bstudent\b/i.test(r.title) && (FINANCE.test(`${r.title} ${r.company}`) || OTHER_WORK.test(r.title)) && safe(r.quote) && safe(r.company) && quoteInProfile(r.quote, profile) && quoteInProfile(r.company, profile));
  const job = before.find((r) => !INTERNISH.test(r.quote)) ?? before[0];
  if (job) {
    const field = fieldOf(job.title);
    const firm = firmName(job.company);
    // A role inside a grouped company has no company next to it: the source says which one.
    return make(field ? `${field} at ${firm}` : firm, job.quote, job.quote.includes(job.company) ? "Experience" : `Experience (${job.company})`, firm);
  }
  if (opts.mySchool) return undefined;
  const school = (sections.get("Education") ?? []).find((l) => /\b(?:university|college|institute of technology)\b|^(?:UCLA|USC|NYU|MIT|UC [A-Z][a-z]+)\b/i.test(l) && l.length <= 70 && !/^activities|[.!?]$/i.test(l) && !DATES.test(l));
  return school && safe(school) ? make(school, school, "Education", school, true) : undefined;
}

/* ---------------- the question ---------------- */

const inline = (quote: string) => quote.replace(/\n/g, " / ").replace(/["“”]/g, "'");
const LEAD = "Ask ONE short question about this from their LinkedIn profile: ";

/** The blank for the AI: the quote is the only thing it may write about. */
export function questionSlot(f: Pick<TailorFact, "fact" | "quote">, bank: string): string {
  return (
    `[[AI: ${LEAD}"${inline(f.quote)}" (${inline(f.fact)}). Write ONE sentence under 40 words, starting with what you saw ` +
    `(e.g. "I saw that you …"), that ends with a question mark. Name only what the quote says${bank ? ` and ${bank}` : ""}: no other firm, deal, number, ` +
    `industry, school or reason, even if the facts have it. Nothing about the sender's own experience]]`
  );
}

/** The quote and fact a blank asks about, or undefined for any other blank. */
export function tailorOf(ask: string): { quote: string; fact: string } | undefined {
  if (!ask.startsWith(LEAD)) return undefined;
  const m = ask.slice(LEAD.length).match(/^"([^"]+)" \((.+?)\)\. Write ONE/);
  return m ? { quote: m[1], fact: m[2] } : undefined;
}

/** The question without AI: only the profile's own words, never a claim about you. */
export function plainQuestion(f: TailorFact): string {
  const an = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");
  switch (f.kind) {
    case "deal":
      return `I saw this deal on your profile: "${f.name.replace(/["“”]/g, "'")}". What was the most interesting part of working on it?`;
    case "startup":
      return f.role === "founder" || f.role === "co-founder"
        ? `I saw that you ${f.role === "founder" ? "founded" : "co-founded"} ${f.name}. What did building it teach you that you still use today?`
        : `I saw that you were ${an(f.role ?? "")} ${f.role} at ${f.name}. What did it teach you that you still use today?`;
    case "switch":
      return `I saw that you were ${an(f.role ?? "")} ${f.role} at ${f.name} earlier in your career. What led you to make the move?`;
    case "cause":
      return `I saw that you have volunteered with ${f.name}. How did you first get involved?`;
    default:
      return `I saw ${f.name} on your profile. What did you take away from being a part of it?`;
  }
}
