/**
 * The owner's outreach rules (docs/outreach-rules.md, Part A): who to email, how the first email is built, and the
 * experiments every first email is tagged with.
 *
 * A first email is 3 short paragraphs:
 *   1. "I hope your week is going well! My name is …, I'm a … student at … interested in investment banking." + the tech
 *      hook (only for Tech/TMT people; base intro + {{my_pitch}}).
 *   2. One affinity / career-path hook + the ask ({{outreach_hook}} {{base_ask}}, where the base ask is {{outreach_ask}}).
 *   3. The close ({{outreach_close}}), then the sign-off and signature.
 * At most 2 hooks per email (tech + one affinity). A tailored email = "Your path from {their job before} to {bank} stood
 * out to me" + the tie in the same sentence, read from their LinkedIn Experience by code (lib/tailorFacts.ts#pathFact);
 * without a captured profile it's the template wording. A question about something on their profile takes the path's
 * place only for someone you turned it on for (Drafts step 2), never a third hook.
 */
import type { Contact, Experiment, Settings } from "./types";
import { canonBank } from "./banks";
import { hookFor } from "./hooks";
import { fieldForPerson, sectorsOf } from "./sectors";
import { currentTitle, isVpPlus } from "./titles";
import { pathFact, questionSlot, tailorFacts, type TailorFact } from "./tailorFacts";

/* ---------------- affinity (your own rules: Settings → Outreach rules) ---------------- */

/**
 * What you might have in common with someone, in priority order: a volunteer activity > a sport > hometown > heritage >
 * your school / grad school > schools in your city > your school system > your state > nothing (standard).
 */
export type Affinity = "volunteer" | "sports" | "hometown" | "heritage" | "school" | "grad" | "city" | "system" | "state" | "standard";
export type SchoolGroup = "school" | "grad" | "city" | "system" | "state";

/** Comma-separated words or phrases; "a+b" means both must appear. */
export type MatchList = string;

export interface OutreachRules {
  /** Your undergrad, as people write it (the subject uses Settings → Profile → school nickname, e.g. "Fellow Bruin"). */
  school: { match: MatchList };
  /** Your grad / business school, if any ("Anderson" → "a fellow Bruin from Anderson"). */
  grad: { name: string; match: MatchList };
  /** Other schools in your city ("Fellow LA Student", "went to school in LA"). */
  city: { label: string; match: MatchList };
  /** Your school system ("Fellow UC Student", "went to a UC"). */
  system: { label: string; match: MatchList };
  /** Other schools in your state ("Fellow California Student"). */
  state: { label: string; match: MatchList };
  /**
   * Where you grew up: high schools, towns and the area's names ("Orange County, OC, Irvine, Newport Beach"). The
   * subject is "Fellow {demonym}"; the hook uses Settings → Profile → hometown.
   */
  hometown: { demonym: string; match: MatchList };
  /**
   * Sports you played. When their profile mentions the same sport: "I noticed that you also played baseball. As someone
   * who {mine}, …" and the subject "Fellow {label} Seeking to Connect". An entry with no `mine` is off.
   */
  sports: { match: MatchList; label: string; mine: string }[];
  /** A heritage you share, read only from your own notes (Comment column), never guessed from a name. Empty = off. */
  heritage: { word: string };
  /** Volunteer experiences of yours that make a hook when their profile mentions the same thing. */
  volunteer: { match: MatchList; mine: string; theirs: string }[];
  /** Ties that make an MD / Head / Partner OK to email (otherwise the rule is VPs and below). */
  seniorExceptions: ("school" | "grad" | "hometown" | "sports" | "heritage" | "city" | "system" | "state")[];
  /** Turn the VP+ rule off: VP / MD / Head / Partner can be emailed without a tie (still shown as senior). */
  allowSenior?: boolean;
  /** LinkedIn people search: your hooks, ranked (lib/peopleSearch.ts). Undefined = from the rules above. */
  searchHooks?: import("./peopleSearch").SearchHook[];
  /** When you last confirmed them (Settings → Email → Search hooks); unset = the Outreach page reminds you. */
  searchHooksAt?: string;
  /** Your own tailored emails: the AI matches how they personalize (never their facts). */
  tailoredExamples?: string[];
}

/** The owner's rules (docs/outreach-rules.md): UCLA, Anderson, LA schools, the UCs, California, Seattle / Washington. */
export const DEFAULT_OUTREACH_RULES: OutreachRules = {
  school: { match: "UCLA, University of California Los Angeles, University of California, Los Angeles, Bruin, Bruins" },
  grad: { name: "Anderson", match: "UCLA Anderson, Anderson School, Anderson grad, Anderson MBA" },
  city: {
    label: "LA",
    match: "USC, University of Southern California, LMU, Loyola Marymount, Occidental, Cal State LA, Cal State Los Angeles, Cal State Long Beach, Cal State Northridge, CSULB, CSUN",
  },
  system: {
    label: "UC",
    match: "UC Berkeley, Berkeley, Berkley, UCSD, UC San Diego, UCI, UC Irvine, UC Davis, UCSB, UC Santa Barbara, UCSC, UC Santa Cruz, UCR, UC Riverside, UC Merced, University of California",
  },
  state: {
    label: "California",
    match: "Stanford, Santa Clara, Pepperdine, Caltech, Claremont, Pomona College, Harvey Mudd, University of San Francisco, USF, San Diego State, SDSU, San Jose State, Cal Poly, Chapman, University of San Diego",
  },
  hometown: {
    demonym: "Washingtonian",
    match: "University of Washington, Washington State University, Washington State, Seattle, Bellevue, Redmond, Kirkland, Tacoma, Spokane, Gonzaga",
  },
  heritage: { word: "Chinese" },
  volunteer: [
    { match: "tutor+volunteer, tutoring+volunteer", mine: "tutoring SAT math to underprivileged children", theirs: "volunteer tutoring experience" },
    { match: "soup kitchen", mine: "working at a soup kitchen", theirs: "volunteer experience" },
  ],
  // Off until "mine" is filled in: a hook never claims something you didn't write yourself.
  sports: [{ match: "baseball", label: "Baseball Player", mine: "" }],
  seniorExceptions: ["school", "grad", "hometown"],
};

/** Saved rules, with defaults for anything added since they were saved (e.g. sports). */
export const rulesOf = (s?: Pick<Settings, "outreach">): OutreachRules => (s?.outreach ? { ...DEFAULT_OUTREACH_RULES, ...s.outreach, sports: s.outreach.sports ?? DEFAULT_OUTREACH_RULES.sports } : DEFAULT_OUTREACH_RULES);

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
/**
 * A list's phrases. Lists are comma-separated, but a school's own name can have a comma: "University of California,
 * Los Angeles" stays one phrase (owner, 2026-12-04: split in two, "University of California" made every written-out
 * UC campus a Bruin and a bare "Los Angeles" in a headline counted as UCLA). Fixes saved rules too, no migration.
 */
function listPhrases(list: MatchList): string[] {
  const items = list.split(",").map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) {
    if (/\bUniversity of California$/i.test(items[i]) && i + 1 < items.length && /^(Los Angeles|Berkeley|San Diego|Irvine|Davis|Santa Barbara|Santa Cruz|Riverside|Merced|San Francisco)$/i.test(items[i + 1])) {
      out.push(`${items[i]}, ${items[i + 1]}`);
      i++;
    } else out.push(items[i]);
  }
  return out;
}
/** The first phrase of the list found in the text (as written there), or undefined. "a+b" needs both parts. */
export function findMatch(list: MatchList, text: string): string | undefined {
  for (const phrase of listPhrases(list)) {
    const parts = phrase.split("+").map((x) => x.trim()).filter(Boolean);
    const hits = parts.map((part) => text.match(new RegExp(`\\b${escape(part)}\\b`, "i"))?.[0]);
    if (hits.length && hits.every(Boolean)) return hits[0];
  }
  return undefined;
}

export interface AffinityInfo {
  kind: Affinity;
  /** The shared-school group, kept for the heritage subject line ("Fellow Chinese Bruin") and E4. */
  school?: SchoolGroup;
  /** Their school's name as written, for "your time at {school}" / "graduated from {school}". Empty = the AI fills it. */
  schoolName?: string;
  heritage: boolean;
  volunteer?: OutreachRules["volunteer"][number];
  /** The sport you share, and the word as their profile writes it ("Baseball"). */
  sport?: OutreachRules["sports"][number] & { word: string };
  /** What matched for a hometown tie ("Irvine", "Orange County"), when it's a place rather than a school. */
  place?: string;
  /** They volunteer in some other way: no hook, flag it for the owner. */
  volunteerOther?: boolean;
}

/** What the sheet notes and the captured profile say about their education and background (never their name). */
function evidence(c: Pick<Contact, "school" | "comment" | "headline" | "profile">) {
  const profile = c.profile?.text ?? "";
  return {
    education: [c.school ?? "", c.comment ?? "", c.headline ?? "", profileEducation(profile)].join(" \n "),
    all: [c.school ?? "", c.comment ?? "", c.headline ?? "", profile].join(" \n "),
  };
}

/** The captured profile's Education section (1,500 chars from its heading; without one, from the word "Education"), or "". */
function profileEducation(profile: string) {
  // The heading first: "education" in a post or a job line higher up used to hide a school listed further down.
  const heading = profile.search(/^[ \t]*education[ \t]*$/im);
  const edu = heading >= 0 ? heading : profile.search(/\beducation\b/i);
  return edu >= 0 ? profile.slice(edu, edu + 1500) : "";
}

/** Where a fact behind a hook was read: a sheet column, the LinkedIn headline, or the captured profile. */
export type EvidenceField = "school" | "comment" | "headline" | "profileEducation" | "profile";
export const EVIDENCE_LABEL: Record<EvidenceField, string> = {
  school: "School field",
  comment: "Comment column (your notes)",
  headline: "LinkedIn headline",
  profileEducation: "LinkedIn profile, Education section",
  profile: "LinkedIn profile",
};

/**
 * Which field the tie affinityOf picked was read from, and the text that matched (for showing it, not deciding it):
 * the same lists and the same fields in the same order as affinityOf, one field at a time. Undefined for standard,
 * or when a "a+b" phrase was only matched across two fields.
 */
export function affinityEvidence(
  c: Pick<Contact, "school" | "comment" | "headline" | "profile">,
  a: AffinityInfo,
  rules: OutreachRules = DEFAULT_OUTREACH_RULES,
): { field: EvidenceField; text: string } | undefined {
  const profile = c.profile?.text ?? "";
  const eduFields: [EvidenceField, string][] = [
    ["school", c.school ?? ""],
    ["comment", c.comment ?? ""],
    ["headline", c.headline ?? ""],
    ["profileEducation", profileEducation(profile)],
  ];
  const allFields: [EvidenceField, string][] = [...eduFields.slice(0, 3), ["profile", profile]];
  const first = (list: MatchList, fields: [EvidenceField, string][]) => {
    for (const [field, text] of fields) {
      const hit = findMatch(list, text);
      if (hit) return { field, text: hit };
    }
    return undefined;
  };
  switch (a.kind) {
    case "volunteer":
      return a.volunteer ? first(a.volunteer.match, allFields) : undefined;
    case "sports":
      return a.sport ? first(a.sport.match, allFields) : undefined;
    case "hometown":
      return first(rules.hometown.match, allFields);
    case "heritage": {
      const word = rules.heritage.word.trim();
      const hit = word ? (c.comment ?? "").match(new RegExp(`\\b${escape(word)}\\b`, "i"))?.[0] : undefined;
      return hit ? { field: "comment", text: hit } : undefined;
    }
    case "standard":
      return undefined;
    default: {
      const hit = first(rules[a.kind].match, eduFields);
      if (hit || a.kind !== "grad" || !rules.grad.name.trim()) return hit;
      const bare = (c.comment ?? "").match(new RegExp(`\\b${escape(rules.grad.name.trim())}\\b`, "i"))?.[0];
      return bare ? { field: "comment", text: bare } : undefined;
    }
  }
}

const looksLikeSchool = (t: string) => /\b(university|college|school|institute)\b/i.test(t);

/**
 * Pick the hook by the rules' priority. Hometown people get the hometown hook, never the heritage one. Heritage is only
 * ever taken from the owner's own notes (the Comment column), never guessed from a name.
 */
export function affinityOf(c: Pick<Contact, "school" | "comment" | "headline" | "profile">, rules: OutreachRules = DEFAULT_OUTREACH_RULES): AffinityInfo {
  const ev = evidence(c);
  const groups: SchoolGroup[] = ["grad", "school", "city", "system", "state"];
  let school: SchoolGroup | undefined;
  let schoolName: string | undefined;
  for (const g of groups) {
    const hit = findMatch(rules[g].match, ev.education);
    if (hit) {
      school = g;
      schoolName = hit;
      break;
    }
  }
  // Your own Comment note naming your grad school alone ("Anderson", Ryan Weir at Citi, owner 2026-12-16) means
  // that school: the note is yours, so the short name is enough there (headlines / profiles still need the full list).
  if (!school && rules.grad.name.trim() && new RegExp(`\\b${escape(rules.grad.name.trim())}\\b`, "i").test(c.comment ?? "")) {
    school = "grad";
    schoolName = rules.grad.name.trim();
  }
  const word = rules.heritage.word.trim();
  const heritage = !!word && new RegExp(`\\b${escape(word)}\\b`, "i").test(c.comment ?? "");
  const volunteer = rules.volunteer.find((v) => v.mine.trim() && findMatch(v.match, ev.all));
  const volunteerOther = !volunteer && /\bvolunteer(?:ing|ed)?\b/i.test(ev.all);
  const base = { school, schoolName, heritage, volunteerOther };
  if (volunteer) return { ...base, kind: "volunteer", volunteer };
  for (const sp of rules.sports ?? []) {
    const word = sp.mine.trim() ? findMatch(sp.match, ev.all) : undefined;
    if (word) return { ...base, kind: "sports", sport: { ...sp, word } };
  }
  const home = findMatch(rules.hometown.match, ev.all);
  if (home) {
    const named = ev.all.match(/[A-Z][A-Za-z.' ]{2,40} High School/)?.[0];
    return { ...base, kind: "hometown", schoolName: looksLikeSchool(home) ? home : (named?.trim() ?? ""), place: looksLikeSchool(home) ? undefined : home };
  }
  if (heritage) return { ...base, kind: "heritage" };
  return { ...base, kind: school ?? "standard" };
}

/* ---------------- seniority ---------------- */

// Words in any case; "MD" only in capitals so "md" inside ordinary text doesn't count.
const TOP = [/\b(managing director|co-head|global head|group head|head|partner|chairman|vice chair(?:man)?|chair)\b/gi, /\bMD\b/g];
const FORMER = /\b(former|formerly|ex|previously|incoming)\b[\s-]*(?:\w+\s){0,3}$/i;

/** MD / Head / Partner / Group Head (the current role, not a "former" one). These are skipped unless there's an exception. */
export function isTopSenior(title: string | undefined): boolean {
  if (!title) return false;
  return TOP.some((re) => [...title.matchAll(re)].some((m) => !FORMER.test(title.slice(Math.max(0, (m.index ?? 0) - 40), m.index))));
}

/** VP / Director / ED / Principal (allowed, rank lower) and the approved MD+ exceptions get the senior wording. */
export function isSeniorWording(title: string | undefined): boolean {
  const t = currentTitle(title);
  return isTopSenior(title) || ["Vice President", "Senior Vice President", "Director", "Executive Director", "Associate Director", "Principal", "Managing Director", "Partner"].includes(t ?? "");
}

const TIE_LABEL: Record<OutreachRules["seniorExceptions"][number], (r: OutreachRules) => string> = {
  school: () => "your school",
  grad: (r) => r.grad.name || "your grad school",
  hometown: (r) => r.hometown.demonym || "your hometown",
  sports: () => "a shared sport",
  heritage: (r) => r.heritage.word || "heritage",
  city: (r) => `${r.city.label} schools`,
  system: (r) => `${r.system.label} schools`,
  state: (r) => `${r.state.label} schools`,
};

/** The tie that lets an MD+ be emailed (Settings → Outreach rules → senior exceptions), or undefined. */
export function seniorException(c: Pick<Contact, "school" | "comment" | "headline" | "profile" | "location">, rules: OutreachRules = DEFAULT_OUTREACH_RULES): string | undefined {
  const a = affinityOf(c, rules);
  const ok = new Set(rules.seniorExceptions);
  if (a.school && ok.has(a.school)) return a.schoolName || TIE_LABEL[a.school](rules);
  if (ok.has("hometown") && (a.kind === "hometown" || findMatch(rules.hometown.match, c.location ?? ""))) return TIE_LABEL.hometown(rules);
  if (ok.has("sports") && a.kind === "sports" && a.sport) return a.sport.word;
  if (ok.has("heritage") && a.heritage) return TIE_LABEL.heritage(rules);
  return undefined;
}

/** Why an MD+ shouldn't be emailed (undefined = fine). */
export function seniorSkipReason(c: Pick<Contact, "position" | "headline" | "school" | "comment" | "profile" | "location"> & { seniorOk?: string }, rules: OutreachRules = DEFAULT_OUTREACH_RULES): string | undefined {
  const title = c.position || c.headline;
  if (!isTopSenior(title)) return undefined;
  if (rules.allowSenior || c.seniorOk) return undefined;
  if (seniorException(c, rules)) return undefined;
  const ties = rules.seniorExceptions.map((t) => TIE_LABEL[t](rules)).join(" / ");
  return `${title} (MD / Head / Partner${ties ? `, no ${ties} tie` : ""})`;
}

/* ---------------- experiments ---------------- */

export const OUTREACH_EXPERIMENT_IDS = { ask: "exp_e1_ask", close: "exp_e2_close", tailored: "exp_e3_tailored", journey: "exp_e4_journey" } as const;

/**
 * E5 (owner, 2026-12-13): does the tracking image cost replies or get emails blocked? 90% of first emails carry it,
 * 10% don't; compare reply and bounce rates in the lab. Ships off: turn it on in Settings → Email → Experiments.
 */
export const TRACKING_EXPERIMENT_ID = "exp_e5_tracked";
export const TRACKING_EXPERIMENT: Experiment = {
  id: TRACKING_EXPERIMENT_ID,
  name: "E5 · Open tracking on vs off",
  kind: "custom",
  mode: "alternate",
  status: "ended",
  startedAt: "2026-12-13T00:00:00.000Z",
  arms: [
    { id: "tracked", label: "Tracking image", weight: 90 },
    { id: "untracked", label: "No tracking image", weight: 10 },
  ],
};
/** The contact's E5 arm, if their first email was part of it. */
export const trackingArmOf = (c: Pick<Contact, "trial">): "tracked" | "untracked" | undefined => c.trial?.arms?.[TRACKING_EXPERIMENT_ID] as "tracked" | "untracked" | undefined;

/** E1–E4 from the owner's outreach (tagged on every first email, read from replies). Weights are target shares. */
export const OUTREACH_EXPERIMENTS: Experiment[] = [
  {
    id: OUTREACH_EXPERIMENT_IDS.ask,
    name: "E1 · Ask lead-in",
    kind: "custom",
    mode: "alternate",
    status: "running",
    startedAt: "2026-10-01T00:00:00.000Z",
    arms: [
      { id: "A", label: "E1-A “I know that as a …”", weight: 50 },
      { id: "B", label: "E1-B “If you happen to be available…”", weight: 50 },
    ],
  },
  {
    id: OUTREACH_EXPERIMENT_IDS.close,
    name: "E2 · Close",
    kind: "custom",
    mode: "alternate",
    status: "running",
    startedAt: "2026-10-01T00:00:00.000Z",
    arms: [
      { id: "1", label: "E2-1 “…look forward to hearing from you soon!”", weight: 50 },
      { id: "2", label: "E2-2 “…hope we get a chance to connect!”", weight: 50 },
    ],
  },
  {
    id: OUTREACH_EXPERIMENT_IDS.tailored,
    name: "E3 · Tailored vs template hook",
    kind: "custom",
    mode: "alternate",
    status: "running",
    startedAt: "2026-10-01T00:00:00.000Z",
    arms: [
      { id: "tailored", label: "Tailored (career path)", weight: 80 },
      { id: "template", label: "Template", weight: 20 },
    ],
  },
  {
    id: OUTREACH_EXPERIMENT_IDS.journey,
    name: "E4 · “Shaped that journey” (Bruin / UC / LA)",
    kind: "custom",
    mode: "alternate",
    status: "running",
    startedAt: "2026-10-01T00:00:00.000Z",
    arms: [
      { id: "A", label: "E4-A “…shaped that journey”", weight: 70 },
      { id: "B", label: "E4-B control (“…reach out to learn more”)", weight: 30 },
    ],
  },
];

/**
 * Weighted assignment by target share: the arm furthest below its share of the drafts so far gets the next one
 * (80/20 gives 4 tailored then 1 template, and stays on target in any batch size). Equal weights = least used.
 */
export function pickWeighted<T extends { id: string; weight?: number }>(arms: T[], counts: Map<string, number>): T {
  const total = arms.reduce((n, a) => n + (counts.get(a.id) ?? 0), 0) + 1;
  const weightSum = arms.reduce((n, a) => n + (a.weight ?? 1), 0);
  const deficit = (a: T) => ((a.weight ?? 1) / weightSum) * total - (counts.get(a.id) ?? 0);
  return [...arms].sort((a, b) => deficit(b) - deficit(a) || Math.random() - 0.5)[0];
}

/* ---------------- composing the email ---------------- */

const CALL = "I would greatly appreciate the chance to connect over a quick call sometime and have attached my resume for reference.";

/** School ties that get the "shaped that journey" line (E4). */
const JOURNEY = new Set<Affinity>(["school", "grad", "city", "system"]);

/** "Greenhill-Mizuho" for the merged Greenhill / Mizuho M&A business (people list either name). */
export function emailBankName(c: Pick<Contact, "bank" | "position" | "team">): string {
  const k = canonBank(c.bank);
  if (k === "greenhill" || (k === "mizuho" && /\bM&A\b/.test(`${c.position} ${c.team ?? ""}`))) return "Greenhill-Mizuho";
  return c.bank;
}

/** "a UC", "an SEC school", "an Ivy": acronyms go by how the first letter is said, words by their first letter. */
const article = (w: string) => (/^[A-Z]{2,}\b/.test(w) ? (/^[AEFHILMNORSX]/.test(w) ? "an" : "a") : /^[aeiou]/i.test(w) ? "an" : "a");

export interface OutreachPlan {
  affinity: AffinityInfo;
  subject: string;
  /** Paragraph 2's hook (may already contain the ask, for volunteer hooks). */
  hook: string;
  ask: string;
  close: string;
  /** Whether paragraph 1 carries the tech hook. */
  techHook: boolean;
  /** Experiment arms that actually shaped this email (what gets recorded). */
  arms: Record<string, string>;
  /** What on their LinkedIn the hook is built on: their career path, or what you chose to ask about (undefined = template wording). */
  tailor?: TailorFact;
  /** Things the owner should look at before sending. */
  flags: string[];
}

const factCache = new WeakMap<object, Map<string, TailorFact[]>>();
/**
 * What could be asked about for this person, best first ("Use another" lists the rest). Never for a VP or above
 * without a real tie ("Email them anyway" isn't one). Cached per captured profile: tables plan every contact.
 */
export function tailorCandidates(c: Contact, s: Settings): TailorFact[] {
  if (!c.profile?.text?.trim()) return [];
  const rules = rulesOf(s);
  const title = c.position || c.headline;
  if ((isVpPlus(title) || isSeniorWording(title)) && !seniorException(c, rules)) return [];
  const key = [c.bank, rules.school.match, s.profile.club].join("|");
  const cached = factCache.get(c.profile) ?? new Map<string, TailorFact[]>();
  factCache.set(c.profile, cached);
  let facts = cached.get(key);
  if (!facts) cached.set(key, (facts = tailorFacts(c.profile.text, { bank: c.bank, isMySchool: (x) => !!findMatch(rules.school.match, x), myClub: s.profile.club })));
  return facts;
}

/** Their career path to this bank ("real estate private equity at Alder Row to Northgate"), from their Experience. */
export function pathOf(c: Contact, s: Settings, a: AffinityInfo = affinityOf(c, rulesOf(s))) {
  const own = (k?: string) => k === "school" || k === "grad";
  return pathFact(c.profile?.text, { bank: c.bank, to: emailBankName(c), mySchool: own(a.kind) || own(a.school) });
}

/** What you chose to ask this person about on Drafts (while it's still on their profile); nobody is asked by default. */
export function tailorPick(c: Contact, s: Settings): TailorFact | undefined {
  const mine = c.draftMeta?.tailor?.picked ? c.draftMeta.tailor.id : undefined;
  return mine ? tailorCandidates(c, s).find((f) => f.id === mine) : undefined;
}

/**
 * Build paragraph 2 + 3 for a first email from the contact, your outreach rules, and the experiment arms already
 * assigned to them (`c.trial.arms`; missing arms use the majority arm). Arms that couldn't apply are corrected, e.g.
 * E1-A on a two-hook email becomes E1-B, so results reflect what was really sent.
 */
export function composeOutreach(c: Contact, s: Settings): OutreachPlan {
  const X = OUTREACH_EXPERIMENT_IDS;
  const rules = rulesOf(s);
  const want = c.trial?.arms ?? {};
  const a = affinityOf(c, rules);
  const flags: string[] = [];
  // Built on their path to this bank, or on what you chose to ask about. Volunteer, sport and hometown hooks have no
  // career-path clause: a question there would be an extra hook, so they stay as they are.
  const asked = a.kind !== "volunteer" && (isSeniorWording(c.position) || !["sports", "hometown"].includes(a.kind)) ? tailorPick(c, s) : undefined;
  const route = pathOf(c, s, a);
  const tailoredOk = !!asked || !!route;
  // Paragraph 1's tech hook comes from the Hooks (Tech/TMT/software teams); a volunteer email carries only the volunteer hook.
  const techHook = !!hookFor(c, s).text && a.kind !== "volunteer";
  const senior = isSeniorWording(c.position);
  const arms: Record<string, string> = {};
  const p = s.profile;
  const my = { school: p.school || "my school", nick: p.schoolNickname || `${p.school || "school"} student`, home: p.hometown || "my hometown" };
  const bank = emailBankName(c);
  // The field you're recruiting for at their firm (owner, 2026-12-17): "private equity" at Blackstone for a PE recruiter.
  const field = fieldForPerson(c.bank, sectorsOf(s.recruiting));
  const own = (k?: SchoolGroup) => k === "school" || k === "grad";

  // E3: tailored only with something read from their profile; otherwise it's the template wording, untagged.
  const tailored = tailoredOk && (want[X.tailored] ?? "tailored") === "tailored";
  if (tailoredOk && !["volunteer", "sports", "hometown"].includes(a.kind) && !senior) arms[X.tailored] = tailored ? "tailored" : "template";
  if (!c.profile?.text?.trim()) flags.push("No LinkedIn profile captured: the template hook was used. Capture their profile to write a career-path hook.");
  else if (!tailoredOk && !["volunteer", "sports", "hometown"].includes(a.kind)) flags.push(`Their LinkedIn doesn't show a job before ${bank}, or doesn't show them there now: the template hook was used.`);
  if (a.volunteerOther) flags.push("Their profile mentions volunteering (none of your volunteer hooks match): no volunteer hook. Worth a look.");

  const theirSchool = (label: string) => a.schoolName || `[[AI: the ${label} school they attended, from the facts]]`;
  // "…how your time at UC Davis shaped that journey" would repeat a path that already starts at that school.
  const journeyA = tailored && (!!asked || !route?.school) && JOURNEY.has(a.kind) && !senior && (want[X.journey] ?? "A") === "A";
  if (tailored && (!!asked || !route?.school) && JOURNEY.has(a.kind) && !senior) arms[X.journey] = journeyA ? "A" : "B";

  const fact = tailored ? asked : undefined;
  const path = route?.name ?? "";
  const ask1 = (lead: string) => `${lead} ${questionSlot(fact!, bank)}`;
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

  const { city, system, state, grad, hometown, heritage } = rules;
  const fellow: Partial<Record<Affinity, string>> = {
    school: `Fellow ${my.nick} Seeking to Connect`,
    grad: `Fellow ${my.nick} Seeking to Connect`,
    city: `Fellow ${city.label} Student Seeking to Connect`,
    system: `Fellow ${system.label} Student Seeking to Connect`,
    state: `Fellow ${state.label} Student Seeking to Connect`,
  };
  const why: Partial<Record<Affinity, string>> = {
    school: `seeing how you also went to ${my.school}`,
    grad: `seeing how you're a fellow ${my.nick} from ${grad.name}`,
    city: `seeing how you also went to school in ${city.label}`,
    system: `seeing how you also went to ${article(system.label)} ${system.label}`,
    state: `seeing how you also went to school in ${state.label}`,
  };
  const shaped: Partial<Record<Affinity, string>> = {
    school: `as a fellow ${my.nick}, I'd love to hear how your time at ${my.school} shaped that journey.`,
    grad: `as a fellow ${my.nick}, I'd love to hear how your time at ${my.school} shaped that journey.`,
    system: `as a fellow ${system.label} student, I'd love to hear how your time at ${theirSchool(system.label)} shaped that journey.`,
    city: `as a fellow ${city.label} student, I'd love to hear how your time at ${theirSchool(city.label)} shaped that journey.`,
  };
  const standardSubject = `${my.school} Student Seeking to Connect`;
  const homeSubject = hometown.demonym.trim()
    ? `Fellow ${hometown.demonym.trim()} Seeking to Connect`
    : p.hometown
      ? `${my.school} Student from ${p.hometown.split(",")[0].trim()} Seeking to Connect`
      : standardSubject;

  let hook: string;
  let subject: string;
  if (a.kind === "volunteer" && a.volunteer) {
    const at = own(a.school) ? `journey at ${my.school}` : `journey to ${bank}`;
    hook = `One of my most meaningful high school experiences was ${a.volunteer.mine}. I'd love to learn more about your ${a.volunteer.theirs || "volunteer experience"} and ${at}. If you happen to be available, I would love the chance to connect for a quick call. I can send my availability, and I've attached my resume for your reference.`;
    subject = fellow[a.school ?? "standard"] ?? standardSubject;
  } else if (senior) {
    // VP / Director / approved exception: the seniority line folds into the hook, humble and bare-bones.
    const plain = `I know you are extremely busy as a {{position}}, but I felt that you would have differentiated insights into building a career in ${field}.`;
    hook = fact
      ? ask1(plain)
      : tailored
        ? `I know you are extremely busy as a {{position}}, but your path from ${path} really stood out to me and made me feel that you would have differentiated insights into building a career in ${field}.`
        : plain;
    subject =
      a.kind === "hometown"
        ? homeSubject
        : a.kind === "sports" && a.sport?.label.trim()
          ? `Fellow ${a.sport.label.trim()} Seeking to Connect`
          : (fellow[a.school ?? "standard"] ?? standardSubject);
  } else if (a.kind === "sports" && a.sport) {
    const sport = /^[A-Z]{2,}$/.test(a.sport.word) ? a.sport.word : a.sport.word.toLowerCase();
    hook = `While looking through your profile, I noticed that you also played ${sport}. As someone who ${a.sport.mine.trim().replace(/[.!]+$/, "")}, I would love to hear about your journey to ${bank}.`;
    subject = a.sport.label.trim() ? `Fellow ${a.sport.label.trim()} Seeking to Connect` : standardSubject;
    flags.push(`Sports hook: their profile mentions "${a.sport.word}". Check they actually played it before sending.`);
  } else if (a.kind === "hometown") {
    if (a.schoolName) {
      hook = `While looking through your profile, I noticed that you graduated from ${a.schoolName}. Being from ${my.home} myself, I thought it would be great to speak with someone else who lived in my hometown.`;
    } else {
      // Only a place matched ("Orange County", "Irvine"): that may be where they live now, so don't claim they grew up there.
      hook = `While looking through your profile, I noticed your ties to ${a.place || my.home}. Being from ${my.home} myself, I thought it would be great to speak with someone else from my hometown.`;
      flags.push(`Hometown hook from "${a.place}" in their profile: check it's where they grew up, not just where they work now.`);
    }
    subject = homeSubject;
  } else if (a.kind === "heritage") {
    const word = heritage.word;
    hook = fact
      ? ask1(`Being ${word} myself, I wanted to reach out to learn more.`)
      : tailored
        ? `Being ${word} myself, your path from ${path} really stood out, and I wanted to reach out to learn more.`
        : `Being ${word} myself, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at ${bank}.`;
    const shared = own(a.school) ? `Fellow ${word} ${my.nick}` : a.school === "system" ? `Fellow ${word} ${system.label} Student` : a.school === "city" ? `Fellow ${word} ${city.label} Student` : "";
    subject = shared ? `${shared} Seeking to Connect` : `${word} Student Seeking to Connect`;
  } else if (a.kind === "standard") {
    const plain = `I wanted to reach out to you because I'm interested in learning more about ${field} at ${bank}.`;
    hook = fact ? ask1(plain) : tailored ? `Your path from ${path} stood out to me, and I wanted to reach out to learn more.` : plain;
    subject = standardSubject;
  } else {
    // E4 keeps its two wordings either way: "shaped that journey" or "reach out to learn more".
    hook = fact
      ? ask1(journeyA ? cap(shaped[a.kind]!).replace("that journey.", "your journey.") : `${cap(why[a.kind]!)}, I wanted to reach out to learn more.`)
      : journeyA
        ? `Your path from ${path} really stood out to me, and ${shaped[a.kind]}`
        : tailored
          ? `Your path from ${path} stood out to me, and ${why[a.kind]}, I wanted to reach out to learn more.`
          : `${why[a.kind]![0].toUpperCase()}${why[a.kind]!.slice(1)}, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at ${bank} after graduation.`;
    subject = fellow[a.kind]!;
  }

  // E1 (wording: owner, 2026-12-27): "A" only on short emails (one hook) and never after the senior line (it already says they're busy).
  let ask = "";
  if (a.kind !== "volunteer") {
    const askA = (want[X.ask] ?? "A") === "A" && !techHook && !senior;
    arms[X.ask] = askA ? "A" : "B";
    ask = askA
      ? `I know that as a {{position}}, you must place a lot of value on your time, but if you happen to be available, ${CALL}`
      : `If you happen to be available, ${CALL}`;
  }
  const closeArm = want[X.close] ?? "1";
  arms[X.close] = closeArm === "2" ? "2" : "1";
  const close = closeArm === "2" ? "Thank you for your time; hope we get a chance to connect!" : "Thank you for your time, and I look forward to hearing from you soon!";

  // Only what the hook really says: a volunteer, sport or hometown hook has no path in it.
  const built = fact ?? (route && hook.includes(route.name) ? route : undefined);
  return { affinity: a, subject, hook, ask, close, techHook, arms, tailor: built, flags };
}

/**
 * Arms for the running outreach experiments, assigned when the draft text is written (the text depends on them).
 * A contact keeps arms it already has, so re-drafting doesn't move them. `tally` = drafts per arm so far (trialTally).
 */
export function assignOutreachArms(c: Contact, s: Settings, tally: Map<string, Map<string, number>>): Record<string, string> {
  const ids = new Set<string>(Object.values(OUTREACH_EXPERIMENT_IDS));
  // E5 (open tracking on / off): first emails only, and only while tracking is on.
  if (s.tracking?.on && !c.sentAt) ids.add(TRACKING_EXPERIMENT_ID);
  const arms = { ...(c.trial?.arms ?? {}) };
  for (const e of s.experiments ?? []) {
    if (!ids.has(e.id) || e.status !== "running" || !e.arms.length || arms[e.id]) continue;
    const counts = tally.get(e.id) ?? new Map<string, number>();
    const a = e.mode === "wave" ? (e.arms.find((x) => x.id === e.currentArm) ?? e.arms[0]) : pickWeighted(e.arms, counts);
    arms[e.id] = a.id;
  }
  return arms;
}

/** Record what composeOutreach actually used (and count it), dropping arms that didn't apply to this email. */
export function settleOutreachArms(assigned: Record<string, string>, used: Record<string, string>, tally: Map<string, Map<string, number>>) {
  const ids = new Set<string>(Object.values(OUTREACH_EXPERIMENT_IDS));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(assigned)) {
    if (ids.has(k)) continue;
    out[k] = v;
    // E5 isn't part of the email's wording, so it's counted here (the 90 / 10 split needs the tally).
    if (k === TRACKING_EXPERIMENT_ID) {
      const m = tally.get(k) ?? new Map<string, number>();
      m.set(v, (m.get(v) ?? 0) + 1);
      tally.set(k, m);
    }
  }
  for (const [k, v] of Object.entries(used)) {
    out[k] = v;
    const m = tally.get(k) ?? new Map<string, number>();
    m.set(v, (m.get(v) ?? 0) + 1);
    tally.set(k, m);
  }
  return out;
}

/* ---------------- checks before drafting ---------------- */

/**
 * Only verified addresses get a draft. Addresses from the owner's sheet, typed by hand, or seen in Gmail count as
 * verified; an enricher's only when that provider verified it (Apollo "verified", Hunter "valid").
 */
export function emailVerified(c: Pick<Contact, "email" | "emailSource" | "emailStatus"> & { sentAt?: string }): boolean {
  if (!c.email) return false;
  if (c.emailSource === "apollo") return c.emailStatus === "verified";
  if (c.emailSource === "hunter") return /^valid\b/.test(c.emailStatus ?? "");
  // A Hunter / Apollo guess that was saved into the sheet reads back as a sheet address, but its status still says
  // what it was (owner, 2026-12-16: Ryan Weir at Citi, "hunter score 85", drafted as if checked). Not checked until
  // it's verified, you use it anyway, or an email to it already went out.
  if (guessedStatus(c.emailStatus) && !c.sentAt) return false;
  return true;
}

/** "hunter score 85", "extrapolated", "guessed": the address came from a lookup that didn't verify it. */
export function guessedStatus(status?: string): boolean {
  const s = (status ?? "").toLowerCase();
  if (!s || /^valid\b|\bverified\b/.test(s)) return false;
  return /\bhunter score\b|extrapolat|guess|likely|unavailable|accept_all|catch.?all/.test(s);
}

/** An unverified address you chose to use anyway (lib/emailFind.ts): drafts go ahead, with a warning. */
export function emailAcceptedOnly(c: Pick<Contact, "email" | "emailSource" | "emailStatus" | "emailAccepted"> & { sentAt?: string }): boolean {
  return !!c.email && !emailVerified(c) && !!c.emailAccepted && c.emailAccepted.toLowerCase() === c.email.toLowerCase();
}

/**
 * An address nobody verified (a Hunter / Apollo pattern guess, an Apollo match it marks unverified, a guess saved
 * into the sheet) that isn't known to be bad. Owner, 2026-12-16: "if you can't get Apollo to get an email… you can
 * guess. Just warn the user". These draft and schedule, always with `emailWarning`'s line.
 */
export function emailGuessed(c: Pick<Contact, "email" | "emailSource" | "emailStatus"> & { sentAt?: string }): boolean {
  if (!c.email || emailVerified(c)) return false;
  return !/invalid|bounce|disposable|undeliverable|mismatch|discard/i.test(c.emailStatus ?? "");
}

/** Can Coverage draft / schedule to this address: verified, your "use it anyway", or a guess (warned). */
export function emailUsable(c: Pick<Contact, "email" | "emailSource" | "emailStatus" | "emailAccepted"> & { sentAt?: string }): boolean {
  return emailVerified(c) || emailAcceptedOnly(c) || emailGuessed(c);
}

/** The one warning every drafting screen shows for an address nobody verified (undefined = verified). */
export function emailWarning(c: Pick<Contact, "email" | "emailSource" | "emailStatus" | "emailAccepted"> & { sentAt?: string }): string | undefined {
  if (!c.email || emailVerified(c)) return undefined;
  const where = c.emailStatus ? ` (${c.emailStatus})` : "";
  if (emailAcceptedOnly(c)) return `Unverified address you chose to use${where}. A bounce means it was wrong.`;
  if (emailGuessed(c)) return `Guessed address, not verified${where}. A bounce means it was wrong.`;
  return `This address looks bad${where}. Find another one first.`;
}

/** Their LinkedIn headline names a different current employer (e.g. they left banking for a startup). */
export function leftFirm(c: Pick<Contact, "bank" | "headline">): string | undefined {
  const current = (c.headline ?? "").split(/\s[|•·]\s/)[0];
  const m = current.match(/(?:\bat\b|@)\s+(.+?)\s*$/i);
  const employer = m?.[1]?.trim();
  if (!employer || employer.length < 2 || !c.bank) return undefined;
  const x = canonBank(employer);
  const y = canonBank(c.bank);
  return x === y || x.includes(y) || y.includes(x) ? undefined : employer;
}

// Send times: lib/sendWindow.ts (a window in Settings; it replaced the fixed NY 5 PM / else 7 PM PT rule).

/**
 * A Find people search for the people a rule is about, e.g. hometown → `site:linkedin.com/in "{bank}" "investment banking"
 * ("Orange County" OR Irvine OR …)`. Kept under ~30 words (Google drops the rest); "a+b" phrases use their first part.
 */
export function ruleQuery(match: MatchList): string | undefined {
  const words = listPhrases(match)
    .map((x) => x.split("+")[0].trim())
    .filter((x) => x.length > 1);
  const terms: string[] = [];
  let count = 6; // site:… "{bank}" "investment banking"
  for (const w of [...new Set(words)]) {
    const n = w.split(/\s+/).length + 1;
    if (count + n > 30) break;
    terms.push(/\s/.test(w) ? `"${w}"` : w);
    count += n;
  }
  if (!terms.length) return undefined;
  return `site:linkedin.com/in "{bank}" "investment banking" (${terms.join(" OR ")})`;
}
