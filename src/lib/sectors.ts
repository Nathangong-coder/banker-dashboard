/**
 * Sectors you recruit for (owner, 2026-12-17: "make it so not just banking is on there … each section separated – MM,
 * BB, EB for IB, PE with KKR / top bulge, MM, LMM, VC T1, T2, local, and the same for hedge fund, asset management and
 * quant (a list of like 15 for each). Recommend a max of 2 sections … only search for what they're recruiting for").
 *
 * A sector = the firms you can pick (grouped by tier, ~15 a group), the word searches and emails use for the field
 * ("private equity" instead of "investment banking"), the people-search level words, and the job-search terms. The
 * firm lists are a hand-picked starting point (`SECTORS_REVIEWED`), never a verdict: you add or remove firms in setup,
 * and your tier (Corrections) beats the list. Pure.
 */
import { STARTER_TARGETS, canonBank, type TargetBank } from "./banks";

export type SectorId = "ib" | "pe" | "vc" | "hf" | "am" | "quant";
export const SECTORS_REVIEWED = "2026-12-17";
/** More than this spreads networking too thin (owner: "recommend that users choose a max of 2 sections"). */
export const SECTORS_RECOMMENDED_MAX = 2;

export interface SectorFirm {
  name: string;
  /** Local funds only: the office they're in (setup shows the ones in your offices first). */
  office?: string;
}
export interface SectorGroup {
  id: string;
  title: string;
  /** The TargetBank tier for firms of this group (IB keeps BB / EB / MM; other sectors use the sector's tier). */
  tier: string;
  firms: SectorFirm[];
  /** Firms tied to a city: shown for your offices. */
  local?: boolean;
}
export interface Sector {
  id: SectorId;
  label: string;
  short: string;
  /** The tier name firms of this sector carry (Process lanes, Bank coverage groups). */
  tier: string;
  /** The field as searches and emails say it: "interested in private equity", "private equity Blackstone". */
  field: string;
  /** People-search level words ("private equity associate"). */
  levels: { analyst: string; associate: string; intern: string; vp: string };
  /** Job-search terms, best first. */
  jobTerms: string[];
  /** What a person there does, in a few words (setup's card). */
  blurb: string;
  groups: SectorGroup[];
}

const names = (list: string[], office?: string): SectorFirm[] => list.map((name) => ({ name, office }));
const starter = (tier: string) => names(STARTER_TARGETS.filter((t) => t.tier === tier).map((t) => t.name));

export const SECTORS: Sector[] = [
  {
    id: "ib",
    label: "Investment banking",
    short: "IB",
    tier: "Investment Bank",
    field: "investment banking",
    levels: { analyst: "investment banking analyst", associate: "investment banking associate", intern: "investment banking summer analyst", vp: "investment banking vice president" },
    jobTerms: ["investment banking summer analyst", "summer analyst", "finance summer internship"],
    blurb: "M&A and capital raising advice: bulge brackets, elite boutiques, middle market",
    groups: [
      { id: "ib-bb", title: "Bulge Bracket", tier: "Bulge Bracket", firms: starter("Bulge Bracket") },
      { id: "ib-eb", title: "Elite Boutique", tier: "Elite Boutique", firms: starter("Elite Boutique") },
      {
        id: "ib-mm",
        title: "Middle Market",
        tier: "Middle Market",
        firms: [...starter("Middle Market"), ...names(["TD Cowen", "Truist Securities", "Macquarie Capital", "Canaccord Genuity", "Needham & Company", "Citizens JMP"])],
      },
    ],
  },
  {
    id: "pe",
    label: "Private equity",
    short: "PE",
    tier: "Private Equity",
    field: "private equity",
    levels: { analyst: "private equity analyst", associate: "private equity associate", intern: "private equity summer analyst", vp: "private equity vice president" },
    jobTerms: ["private equity summer analyst", "private equity intern", "investment analyst intern"],
    blurb: "Buying and growing companies: mega funds, upper middle market, middle and lower middle market",
    groups: [
      {
        id: "pe-mega",
        title: "Mega funds",
        tier: "Private Equity",
        firms: names(["Blackstone", "KKR", "Apollo Global Management", "Carlyle", "TPG", "Warburg Pincus", "Bain Capital", "Advent International", "Hellman & Friedman", "Silver Lake", "Thoma Bravo", "Vista Equity Partners", "Clayton Dubilier & Rice", "Leonard Green & Partners", "General Atlantic"]),
      },
      {
        id: "pe-umm",
        title: "Upper middle market",
        tier: "Private Equity",
        firms: names(["Veritas Capital", "Platinum Equity", "Roark Capital", "American Securities", "Francisco Partners", "Stone Point Capital", "GTCR", "Madison Dearborn Partners", "Berkshire Partners", "Welsh, Carson, Anderson & Stowe", "Thomas H. Lee Partners", "New Mountain Capital", "Genstar Capital", "Onex", "Searchlight Capital"]),
      },
      {
        id: "pe-mm",
        title: "Middle market",
        tier: "Private Equity",
        firms: names(["Audax Group", "H.I.G. Capital", "Gryphon Investors", "Alpine Investors", "Kelso & Company", "Arsenal Capital Partners", "Odyssey Investment Partners", "Wind Point Partners", "TA Associates", "Summit Partners", "Vector Capital", "Sentinel Capital Partners", "Great Hill Partners", "LLR Partners", "Trivest Partners"]),
      },
      {
        id: "pe-lmm",
        title: "Lower middle market",
        tier: "Private Equity",
        firms: names(["The Riverside Company", "Shore Capital Partners", "Huron Capital", "Gauge Capital", "Align Capital Partners", "CenterOak Partners", "Incline Equity Partners", "Mill Point Capital", "Rotunda Capital Partners", "Blue Point Capital Partners", "Kinderhook Industries", "Pfingsten Partners", "Prairie Capital", "Trive Capital", "Hidden Harbor Capital Partners"]),
      },
    ],
  },
  {
    id: "vc",
    label: "Venture capital",
    short: "VC",
    tier: "Venture Capital",
    field: "venture capital",
    levels: { analyst: "venture capital analyst", associate: "venture capital associate", intern: "venture capital intern", vp: "venture capital principal" },
    jobTerms: ["venture capital intern", "venture capital summer analyst", "investment team intern"],
    blurb: "Investing in startups: tier 1, tier 2, seed and early stage, local funds",
    groups: [
      {
        id: "vc-t1",
        title: "Tier 1",
        tier: "Venture Capital",
        firms: names(["Sequoia Capital", "Andreessen Horowitz", "Accel", "Benchmark", "Lightspeed Venture Partners", "Kleiner Perkins", "Founders Fund", "Greylock", "Index Ventures", "General Catalyst", "Bessemer Venture Partners", "GV", "Khosla Ventures", "NEA", "Thrive Capital"]),
      },
      {
        id: "vc-t2",
        title: "Tier 2",
        tier: "Venture Capital",
        firms: names(["Redpoint Ventures", "Battery Ventures", "Felicis", "FirstMark Capital", "Spark Capital", "CRV", "Menlo Ventures", "Emergence Capital", "IVP", "Union Square Ventures", "Bain Capital Ventures", "Insight Partners", "Ribbit Capital", "8VC", "Lux Capital"]),
      },
      {
        id: "vc-seed",
        title: "Seed & early stage",
        tier: "Venture Capital",
        firms: names(["Y Combinator", "First Round Capital", "SV Angel", "Floodgate", "Precursor Ventures", "Pear VC", "Uncork Capital", "BoxGroup", "Lerer Hippeau", "Initialized Capital", "Hustle Fund", "Afore Capital", "Village Global", "Susa Ventures", "Homebrew"]),
      },
      {
        id: "vc-local",
        title: "Local funds",
        tier: "Venture Capital",
        local: true,
        firms: [
          ...names(["Upfront Ventures", "Crosscut Ventures", "M13", "Mucker Capital", "Science Inc.", "Fika Ventures", "Bonfire Ventures"], "LA"),
          ...names(["RRE Ventures", "Primary Venture Partners", "Work-Bench", "Greycroft"], "NY"),
          ...names(["Hyde Park Venture Partners", "Pritzker Group Venture Capital", "Jump Capital", "OCA Ventures", "Chicago Ventures"], "Chicago"),
          ...names(["S3 Ventures", "LiveOak Venture Partners", "Next Coast Ventures"], "Texas"),
          ...names(["Madrona Venture Group", "Pioneer Square Labs", "Voyager Capital"], "Seattle"),
          ...names([".406 Ventures", "Flybridge", "Underscore VC"], "Boston"),
        ],
      },
    ],
  },
  {
    id: "hf",
    label: "Hedge funds",
    short: "HF",
    tier: "Hedge Fund",
    field: "hedge funds",
    levels: { analyst: "hedge fund analyst", associate: "investment analyst", intern: "hedge fund summer analyst", vp: "portfolio manager" },
    jobTerms: ["hedge fund summer analyst", "investment analyst intern", "investment research intern"],
    blurb: "Public-market investing: multi-manager platforms, fundamental and macro, credit",
    groups: [
      {
        id: "hf-multi",
        title: "Multi-manager platforms",
        tier: "Hedge Fund",
        firms: names(["Citadel", "Millennium Management", "Point72", "Balyasny Asset Management", "ExodusPoint Capital", "Schonfeld Strategic Advisors", "Verition Fund Management", "Hudson Bay Capital", "Walleye Capital", "Eisler Capital", "Jain Global", "Marshall Wace", "Brevan Howard", "Sculptor Capital", "Capula Investment Management"]),
      },
      {
        id: "hf-fund",
        title: "Fundamental & macro",
        tier: "Hedge Fund",
        firms: names(["Bridgewater Associates", "Elliott Management", "Viking Global Investors", "Tiger Global Management", "Coatue Management", "Lone Pine Capital", "D1 Capital Partners", "Maverick Capital", "Third Point", "Pershing Square Capital Management", "Baupost Group", "Davidson Kempner Capital Management", "King Street Capital Management", "Farallon Capital Management", "Appaloosa Management"]),
      },
      {
        id: "hf-credit",
        title: "Credit & distressed",
        tier: "Hedge Fund",
        firms: names(["Oaktree Capital Management", "Silver Point Capital", "Centerbridge Partners", "Canyon Partners", "Anchorage Capital Group", "Diameter Capital Partners", "Sixth Street", "HPS Investment Partners", "Blue Owl Capital", "Monarch Alternative Capital", "Angelo Gordon", "Cerberus Capital Management", "Fortress Investment Group", "Marathon Asset Management", "Ares Management"]),
      },
    ],
  },
  {
    id: "am",
    label: "Asset management",
    short: "AM",
    tier: "Asset Management",
    field: "asset management",
    levels: { analyst: "investment analyst", associate: "research associate", intern: "asset management summer analyst", vp: "portfolio manager" },
    jobTerms: ["asset management summer analyst", "investment management intern", "equity research intern"],
    blurb: "Managing funds for investors: the largest managers, active and boutique managers",
    groups: [
      {
        id: "am-large",
        title: "Largest managers",
        tier: "Asset Management",
        firms: names(["BlackRock", "Vanguard", "Fidelity Investments", "State Street Global Advisors", "J.P. Morgan Asset Management", "Goldman Sachs Asset Management", "Capital Group", "PIMCO", "T. Rowe Price", "Invesco", "Franklin Templeton", "Wellington Management", "Nuveen", "Morgan Stanley Investment Management", "Northern Trust Asset Management"]),
      },
      {
        id: "am-active",
        title: "Active & boutique",
        tier: "Asset Management",
        firms: names(["Dodge & Cox", "Artisan Partners", "Harris Associates", "GMO", "Neuberger Berman", "MFS Investment Management", "Janus Henderson Investors", "Lazard Asset Management", "William Blair Investment Management", "Causeway Capital Management", "Hotchkis & Wiley", "Brandes Investment Partners", "TCW Group", "Loomis Sayles", "Columbia Threadneedle Investments"]),
      },
    ],
  },
  {
    id: "quant",
    label: "Quant trading",
    short: "Quant",
    tier: "Quant Trading",
    field: "quantitative trading",
    levels: { analyst: "quantitative trader", associate: "quantitative researcher", intern: "quantitative trading intern", vp: "senior quantitative researcher" },
    jobTerms: ["quantitative trading intern", "quantitative research intern", "trading intern"],
    blurb: "Trading with math and code: prop shops and market makers, quant funds",
    groups: [
      {
        id: "quant-prop",
        title: "Prop trading & market makers",
        tier: "Quant Trading",
        firms: names(["Jane Street", "Citadel Securities", "Hudson River Trading", "Jump Trading", "Optiver", "IMC Trading", "Susquehanna International Group", "DRW", "Tower Research Capital", "Five Rings", "Virtu Financial", "Akuna Capital", "Old Mission Capital", "Flow Traders", "XTX Markets"]),
      },
      {
        id: "quant-funds",
        title: "Quant funds",
        tier: "Quant Trading",
        firms: names(["Two Sigma", "D. E. Shaw", "Renaissance Technologies", "AQR Capital Management", "Man Group", "WorldQuant", "Cubist Systematic Strategies", "PDT Partners", "Voleon Group", "Squarepoint Capital", "Qube Research & Technologies", "G-Research", "Engineers Gate", "Radix Trading", "Arrowstreet Capital"]),
      },
    ],
  },
];

const BY_ID = new Map(SECTORS.map((s) => [s.id, s]));
export const sectorById = (id: SectorId) => BY_ID.get(id)!;

/** Your sectors; none chosen (accounts from before this) = investment banking. */
export function sectorsOf(rp?: { sectors?: SectorId[] } | null): SectorId[] {
  const own = (rp?.sectors ?? []).filter((s) => BY_ID.has(s));
  return own.length ? own : ["ib"];
}

/** Every built-in firm: canonBank key → its sector, group and tier (the first list a name appears in wins). */
const FIRMS = new Map<string, { sector: SectorId; group: SectorGroup; rank: number; name: string }>();
for (const s of SECTORS)
  s.groups.forEach((g, rank) => {
    for (const f of g.firms) {
      const k = canonBank(f.name);
      if (!FIRMS.has(k)) FIRMS.set(k, { sector: s.id, group: g, rank, name: f.name });
    }
  });

/** Every built-in firm as a target (tier from its group). */
export const SECTOR_TARGETS: TargetBank[] = [...FIRMS.values()].map((f) => ({ name: f.name, tier: f.group.tier, source: "starter" }));

const TIER_SECTOR: Record<string, SectorId> = {
  "Bulge Bracket": "ib",
  "Elite Boutique": "ib",
  "Middle Market": "ib",
  "Investment Bank": "ib",
  "Private Equity": "pe",
  "Venture Capital": "vc",
  "Hedge Fund": "hf",
  "Asset Management": "am",
  "Quant Trading": "quant",
};

/** A firm's sector: the built-in lists, else its tier (yours / your sheet's), else undefined. */
export function sectorOfFirm(name: string, tier?: string): SectorId | undefined {
  const own = tier ? TIER_SECTOR[tier] : undefined;
  return own ?? FIRMS.get(canonBank(name))?.sector;
}

/** The field as written in searches and emails for this firm ("investment banking" when unknown). */
export const fieldFor = (name: string, tier?: string) => sectorById(sectorOfFirm(name, tier) ?? "ib").field;

/**
 * The field an email to someone at this firm names ({{field}}): the firm's sector when it's one you recruit for, else
 * your first sector's. Someone recruiting only for banking always says "investment banking" (the owner's emails are
 * unchanged), and your own pitch is never rewritten.
 */
export function fieldForPerson(bank: string, mine: SectorId[]): string {
  const at = sectorOfFirm(bank);
  return sectorById(at && mine.includes(at) ? at : (mine[0] ?? "ib")).field;
}

/** Prestige inside its sector from the group order (mega funds 1, upper middle market 0.85…); undefined = not listed. */
export function sectorPrestige(name: string): number | undefined {
  const f = FIRMS.get(canonBank(name));
  if (!f || f.sector === "ib") return undefined;
  return f.group.local ? 0.6 : Math.max(0.45, 1 - f.rank * 0.15);
}

/**
 * The firm picker's groups for your sectors, in your order. With one sector the titles are the tiers ("Bulge Bracket");
 * with several they carry the sector ("PE · Mega funds"). Local funds list your offices' cities first, then the rest.
 */
export function sectorGroups(sectors: SectorId[], offices: string[] = []): { id: string; title: string; firms: TargetBank[]; sector: SectorId }[] {
  const many = sectors.length > 1;
  return sectors.flatMap((id) => {
    const s = sectorById(id);
    return s.groups.map((g) => {
      const firms = g.local ? [...g.firms].sort((x, y) => Number(!offices.includes(x.office ?? "")) - Number(!offices.includes(y.office ?? ""))) : g.firms;
      return {
        id: g.id,
        sector: id,
        title: many ? `${s.short} · ${g.title}` : g.title,
        firms: firms.map((f) => ({ name: f.name, tier: g.tier, source: "setup" })),
      };
    });
  });
}

/** Where a local fund is (setup shows it next to the name). */
export const firmOffice = (name: string) => {
  const f = FIRMS.get(canonBank(name));
  return f?.group.local ? f.group.firms.find((x) => canonBank(x.name) === canonBank(name))?.office : undefined;
};

/**
 * A new cycle's suggested firms for your sectors: IB as before (junior / full-time = bulge bracket + elite boutiques,
 * earlier = bulge bracket); every other sector = its first group (mega funds, tier 1, the largest platforms).
 */
export function defaultFirmsFor(kind: "freshman" | "sophomore" | "junior" | "fulltime", sectors: SectorId[]): string[] {
  const out: string[] = [];
  for (const id of sectors) {
    const s = sectorById(id);
    if (id === "ib") {
      const tiers = kind === "junior" || kind === "fulltime" ? ["Bulge Bracket", "Elite Boutique"] : ["Bulge Bracket"];
      out.push(...STARTER_TARGETS.filter((t) => tiers.includes(t.tier ?? "")).map((t) => t.name));
    } else out.push(...s.groups[0].firms.map((f) => f.name));
  }
  return [...new Set(out)];
}

/** Built-in firms of a sector (to take them off a cycle when you drop the sector; firms you typed stay). */
export const sectorFirmKeys = (id: SectorId) => new Set([...FIRMS].filter(([, f]) => f.sector === id).map(([k]) => k));

/** Job-search terms for your sectors (first sector's best term first). */
export function jobTermsFor(sectors: SectorId[]): string[] {
  const out: string[] = [];
  const lists = sectors.map((id) => sectorById(id).jobTerms);
  for (let i = 0; i < 3; i++) for (const l of lists) if (l[i] && !out.includes(l[i])) out.push(l[i]);
  return out;
}

/** Role words that make a posting count for a sector (beyond investment banking's own). */
export const ROLE_WORDS: Record<SectorId, RegExp> = {
  ib: /\b(investment bank(ing)?|ib|m&a|mergers|advisory|corporate finance|capital markets|leveraged finance|restructuring|financial sponsors|corporate (and|&) investment bank(ing)?|cib|banking)\b/,
  pe: /\b(private equity|buyout|growth equity|private capital|investment (analyst|associate|team)|investing)\b/,
  vc: /\b(venture|vc|investment (analyst|associate|team)|investing|startup investing)\b/,
  hf: /\b(hedge fund|investment (analyst|research)|research analyst|long[/ ]short|equity analyst|investing|credit analyst|portfolio)\b/,
  am: /\b(asset management|investment management|portfolio|equity research|fixed income|investment (analyst|research)|research analyst|fund)\b/,
  quant: /\b(quant\w*|trading|trader|market making|research (intern|analyst)|algorithmic)\b/,
};
