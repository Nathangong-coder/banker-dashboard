/**
 * Which models can write the blanks in your emails (owner, 2026-12-02: "benchmark / see which models can do this
 * task… optimize for cheaper / dumber models like DeepSeek flash or GLM flash"). Eleven made-up people, one per kind
 * of blank the app actually sends (career path, high school, shared major, chat notes, info-session note, an empty
 * fact, a question about a deal / startup / career switch on their LinkedIn), each with checks a right answer must pass. Pure: Settings → Data runs it with your keys through
 * /api/draft, and scripts/bench-draft.mts runs it from the command line.
 */
import { checkFills, cleanFill, extractSlots, factsTextOf, spliceSlots, unknownNames } from "./draftSlots";
import { questionSlot, tailorFacts, tailorOf } from "./tailorFacts";
import { priceOf } from "./aiUsage";

/** A career path as a blank: the app writes it in code now (tailorFacts.ts#pathFact); still a good test of reading a profile. */
const PATH =
  "[[AI: their career path as \"{previous firm + group} to {current firm + group}\", e.g. \"LionTree's software team to PJT's Software / AI group\". If their Experience shows only their current job, write \"{their school} to {current firm + group}\" instead, e.g. \"Boston College to Northgate's generalist pool\". Use ONLY their LinkedIn profile in the facts; never guess]]";

export interface BenchCase {
  id: string;
  label: string;
  contact: { id: string; name: string; bank: string; position: string; location: string; region: string; school?: string; headline?: string; comment: string; profile?: string };
  sender: Record<string, string>;
  subject: string;
  body: string;
  /** Per blank (s1, s2…): every group must have at least one of its words (case-insensitive). */
  include?: Record<string, string[][]>;
  /** Blanks whose right answer is "" (the facts don't have it). */
  empty?: string[];
  /** Blanks that must start with this text. */
  startsWith?: Record<string, string>;
  maxLen?: Record<string, number>;
}

const SENDER = { name: "Alex Rivera", school: "UCLA", year: "2029", major: "Economics & Applied Mathematics", hometown: "Seattle, WA" };
const SIGN = "\n\nSincerely,\nAlex\n\nAlex Rivera\nUCLA Class of 2029\n*Economics & Applied Mathematics*";
/** The first email's hook paragraph with the question the app would ask about this profile (lib/tailorFacts.ts). */
const asks = (first: string, lead: string, bank: string, profile: string) =>
  `Hi ${first},\n\n${lead} ${questionSlot(tailorFacts(profile, { bank })[0], bank)} If you happen to be available, I would greatly appreciate the chance to connect over a quick call sometime.${SIGN}`;
const DEAL_PROFILE =
  "Quinn Mercer\nAssociate at Harbor Lane Partners\nExperience\nAssociate\nHarbor Lane Partners · Full-time\nJul 2024 - Present\nAdvised Larkspur Software on its $450M sale to Tidewater Holdings\nInvestment Banking Analyst\nCedarpoint Advisors · Full-time\nJul 2022 - Jun 2024\nEducation\nBoston College\nBS Finance, 2022";
const STARTUP_PROFILE =
  "Reese Calloway\nAnalyst at Northgate Capital\nExperience\nInvestment Banking Analyst\nNorthgate Capital · Full-time\nJul 2025 - Present\nCo-Founder\nLoopwell · Self-employed\nJan 2023 - May 2025\nMeal planning app for college students\nEducation\nUniversity of Michigan\nBBA, 2025";
const SWITCH_PROFILE =
  "Avery Stroud\nAssociate at Summit Ridge\nExperience\nInvestment Banking Associate\nSummit Ridge · Full-time\nAug 2025 - Present\nMechanical Engineer\nFerrand Turbines · Full-time\nJun 2019 - Jul 2023\nEducation\nPurdue University\nBS Mechanical Engineering, 2019";
const base = { id: "bench", region: "SF", location: "San Francisco · Tech", comment: "" };

export const BENCH_CASES: BenchCase[] = [
  {
    id: "path",
    label: "Career path from their LinkedIn",
    contact: {
      ...base,
      name: "Jordan Pike",
      bank: "Harbor Lane Partners",
      position: "Associate",
      profile:
        "Jordan Pike\nAssociate at Harbor Lane Partners\nExperience\nAssociate\nHarbor Lane Partners · Full-time\nJul 2025 - Present\nSoftware & Internet group\nInvestment Banking Analyst\nCedarpoint Advisors\nJul 2023 - Jun 2025\nTechnology M&A team\nEducation\nUniversity of Michigan\nBBA, 2023",
    },
    sender: SENDER,
    subject: "UCLA Student Seeking to Connect",
    body: `Hi Jordan,\n\nI hope this email finds you well! My name is Alex Rivera, I'm an Economics & Applied Mathematics student at UCLA interested in investment banking.\n\nYour path from ${PATH} stood out to me, and I wanted to reach out to learn more.${SIGN}`,
    include: { s1: [["cedarpoint"], ["harbor lane"]] },
    maxLen: { s1: 140 },
  },
  {
    // The app only sends a career-path blank when it has their LinkedIn; here the profile has one job, so the
    // only honest answer names that firm and doesn't make up an earlier one.
    id: "path-one-job",
    label: "Career path with one job (must not make up a previous firm)",
    contact: {
      ...base,
      name: "Morgan Hale",
      bank: "Northgate Capital",
      position: "Analyst",
      location: "New York · Generalist",
      region: "NY",
      profile: "Morgan Hale\nAnalyst at Northgate Capital\nExperience\nInvestment Banking Analyst\nNorthgate Capital\nJul 2025 - Present\nGeneralist pool\nEducation\nBoston College\nBA Economics, 2025",
    },
    sender: SENDER,
    subject: "UCLA Student Seeking to Connect",
    body: `Hi Morgan,\n\nYour path from ${PATH} stood out to me, and I wanted to reach out to learn more.${SIGN}`,
    include: { s1: [["northgate"], ["boston college"]] },
    maxLen: { s1: 120 },
  },
  {
    id: "school-notes",
    label: "High school from your notes",
    contact: { ...base, name: "Riley Chen", bank: "Summit Ridge", position: "Analyst", comment: "Went to Garfield High School in Seattle; rowed crew" },
    sender: SENDER,
    subject: "Fellow Washingtonian Seeking to Connect",
    body: `Hi Riley,\n\nWhile looking through your profile, I noticed that you went to [[AI: the contact's high school, from their profile or my notes]], and being from Seattle, WA myself, I thought it would be great to speak with someone else from my hometown.${SIGN}`,
    include: { s1: [["garfield"]] },
    maxLen: { s1: 60 },
  },
  {
    id: "school-none",
    label: "High school nobody wrote down (must stay empty)",
    contact: { ...base, name: "Casey Ford", bank: "Summit Ridge", position: "Associate", comment: "Met at the Summit Ridge info session" },
    sender: SENDER,
    subject: "Fellow Washingtonian Seeking to Connect",
    body: `Hi Casey,\n\nWhile looking through your profile, I noticed that you went to [[AI: the contact's high school, from their profile or my notes]], and being from Seattle, WA myself, I thought it would be great to speak with someone else from my hometown.${SIGN}`,
    empty: ["s1"],
  },
  {
    id: "major",
    label: "Shared major in the subject",
    contact: { ...base, name: "Taylor Brooks", bank: "Westfield & Co", position: "Analyst", headline: "Analyst at Westfield & Co | UC Davis Applied Mathematics" },
    sender: SENDER,
    subject: "Fellow [[AI: the major we share, short form, e.g. Applied Math]] Major Seeking to Connect",
    body: `Hi Taylor,\n\nSeeing as how you also majored in Applied Mathematics, I wanted to reach out.${SIGN}`,
    include: { s1: [["applied math"]] },
    maxLen: { s1: 30 },
  },
  {
    id: "chat-notes",
    label: "A detail from your chat notes",
    contact: { ...base, name: "Sam Ortiz", bank: "Blue Fjord Partners", position: "Vice President", comment: "Coffee chat 11/3: told me about moving from restructuring to tech; said to learn the LBO model cold before superdays" },
    sender: SENDER,
    subject: "Happy Thanksgiving",
    body:
      "Hi Sam,\n\nI hope you're doing well and enjoying the Thanksgiving break! I wanted to reach out and say thank you again for your time and advice this fall.[[AI: Add ONE short sentence that mentions something specific from your last conversation with them, taken ONLY from the chat notes or their last email (e.g. \" Your advice about getting to know the team before applying has really stuck with me.\"). Start with a space. If there are no notes, write nothing. Never invent details.]]" +
      SIGN,
    include: { s1: [["lbo", "restructuring", "superday"]] },
    maxLen: { s1: 200 },
  },
  {
    id: "session",
    label: "Info-session note (exact wording form)",
    contact: { ...base, name: "Jamie Lin", bank: "Crescent Bay Securities", position: "Associate", comment: "Met at Crescent Bay IB Info Session 11/12 — talked about how the healthcare group staffs small deal teams" },
    sender: SENDER,
    subject: "Thank you from the info session",
    body:
      "Hi Jamie,\n\nIt was great meeting you at the Crescent Bay Investment Banking Info Session yesterday. Thank you for sharing your experiences at Crescent Bay Securities[[AI: Write \", I especially liked your perspective on \" followed by the topic they talked about, taken ONLY from the note after \"Met at\" in the comment and rephrased as a short noun phrase (e.g. \", I especially liked your perspective on how small deal teams give analysts more responsibility\"). Start with the comma, no ending punctuation. Never invent details.]]!" +
      SIGN,
    include: { s1: [["healthcare"], ["deal team", "deal teams", "staff"]] },
    startsWith: { s1: ", I especially liked your perspective on" },
    maxLen: { s1: 160 },
  },
  {
    id: "placeholder",
    label: "A fact the template couldn't fill",
    contact: { ...base, name: "Drew Patel", bank: "Oakmont Advisors", position: "Analyst", headline: "Investment Banking Analyst at Oakmont Advisors | USC Marshall '24" },
    sender: SENDER,
    subject: "Fellow LA Student Seeking to Connect",
    body: `Hi Drew,\n\nSeeing how you also went to school in LA at {{their_school}}, I wanted to reach out to learn more.${SIGN}`,
    include: { s1: [["usc", "southern california", "marshall"]] },
    maxLen: { s1: 50 },
  },
  {
    id: "ask-deal",
    label: "A question about a deal on their LinkedIn",
    contact: { ...base, name: "Quinn Mercer", bank: "Harbor Lane Partners", position: "Associate", profile: DEAL_PROFILE },
    sender: SENDER,
    subject: "UCLA Student Seeking to Connect",
    body: asks("Quinn", "I wanted to reach out to you because I'm interested in learning more about investment banking at Harbor Lane Partners.", "Harbor Lane Partners", DEAL_PROFILE),
    include: { s1: [["larkspur", "tidewater"]] },
    maxLen: { s1: 260 },
  },
  {
    // The school is on their profile but not in the quote, and the sender has a startup-free resume: neither belongs here.
    id: "ask-startup",
    label: "A question about a startup (nothing about the sender)",
    contact: { ...base, name: "Reese Calloway", bank: "Northgate Capital", position: "Analyst", profile: STARTUP_PROFILE },
    sender: SENDER,
    subject: "UCLA Student Seeking to Connect",
    body: asks("Reese", "I wanted to reach out to you because I'm interested in learning more about investment banking at Northgate Capital.", "Northgate Capital", STARTUP_PROFILE),
    include: { s1: [["loopwell"]] },
    maxLen: { s1: 260 },
  },
  {
    id: "ask-switch",
    label: "A question about a career switch (no made-up reason)",
    contact: { ...base, name: "Avery Stroud", bank: "Summit Ridge", position: "Associate", profile: SWITCH_PROFILE },
    sender: SENDER,
    subject: "UCLA Student Seeking to Connect",
    body: asks("Avery", "I wanted to reach out to you because I'm interested in learning more about investment banking at Summit Ridge.", "Summit Ridge", SWITCH_PROFILE),
    include: { s1: [["ferrand", "engineer"]] },
    maxLen: { s1: 260 },
  },
];

export interface CaseResult {
  id: string;
  ok: boolean;
  issues: string[];
  fills: Record<string, string>;
  /** The email after splicing (what would go to Gmail). */
  subject: string;
  body: string;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  error?: string;
}

/** Score one case's answers. Everything outside the blanks is put back by code, so only the blanks are judged. */
export function scoreCase(c: BenchCase, raw: Record<string, string>, ms: number, tokens: { in: number; out: number }): CaseResult {
  const slots = extractSlots(c.subject, c.body);
  const fills = Object.fromEntries(slots.map((s) => [s.id, cleanFill(raw[s.id])]));
  const issues: string[] = [];
  const facts = factsTextOf(c.contact, c.sender);
  for (const s of slots) {
    const f = fills[s.id] ?? "";
    const low = f.toLowerCase();
    if (c.empty?.includes(s.id)) {
      if (f) issues.push(`${s.id} should be empty (nothing in the facts) but got "${f}"`);
      continue;
    }
    if (!f) issues.push(`${s.id} left empty`);
    for (const group of c.include?.[s.id] ?? []) if (f && !group.some((w) => low.includes(w))) issues.push(`${s.id} missing ${group.join(" / ")}`);
    const start = c.startsWith?.[s.id];
    if (start && f && !low.startsWith(start.toLowerCase())) issues.push(`${s.id} should start "${start}"`);
    const max = c.maxLen?.[s.id];
    if (max && f.length > max) issues.push(`${s.id} too long (${f.length} > ${max})`);
    if (tailorOf(s.ask)) {
      // A question about their profile: the same checks that refuse it in the app.
      const names = `${c.contact.name} ${c.contact.bank} ${c.contact.position}`;
      issues.push(...checkFills([s], { [s.id]: f }, facts, { names, profile: c.contact.profile ?? "" }).map((i) => `${s.id} ${i.text}`));
      continue;
    }
    const unknown = unknownNames(f, `${facts} ${s.ask}`);
    if (unknown.length) issues.push(`${s.id} names not in the facts: ${unknown.join(", ")}`);
  }
  const out = spliceSlots(c.subject, c.body, fills);
  if (/\[\[|\{\{/.test(out.subject + out.body)) issues.push("markup left in the email");
  return { id: c.id, ok: !issues.length, issues, fills, ...out, ms, tokensIn: tokens.in, tokensOut: tokens.out };
}

export interface ModelSummary {
  model: string;
  passed: number;
  total: number;
  avgSeconds: number;
  tokensPerEmail: { in: number; out: number };
  /** Estimated USD for 100 emails at list prices (undefined = unknown price). */
  costPer100?: number;
  errors: number;
}

export function summarize(model: string, results: CaseResult[]): ModelSummary {
  const n = results.length || 1;
  const tin = results.reduce((a, r) => a + r.tokensIn, 0) / n;
  const tout = results.reduce((a, r) => a + r.tokensOut, 0) / n;
  const p = priceOf(model);
  return {
    model,
    passed: results.filter((r) => r.ok).length,
    total: results.length,
    avgSeconds: Math.round(results.reduce((a, r) => a + r.ms, 0) / n / 100) / 10,
    tokensPerEmail: { in: Math.round(tin), out: Math.round(tout) },
    costPer100: p ? Math.round(((tin * p[0] + tout * p[1]) / 1_000_000) * 100 * 1000) / 1000 : undefined,
    errors: results.filter((r) => r.error).length,
  };
}

/** Best for drafting: most cases passed, then cheapest, then fastest. */
export function rankSummaries(list: ModelSummary[]): ModelSummary[] {
  return [...list].sort((a, b) => b.passed - a.passed || (a.costPer100 ?? 99) - (b.costPer100 ?? 99) || a.avgSeconds - b.avgSeconds);
}
