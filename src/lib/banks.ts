/**
 * Bank-name normalization + target lists. Sheets spell the same firm many ways
 * ("Morgan Stanley (MS) & MS NY)", "JPMorgan", "Jeffries", "FinTech Partners" vs "FT Partners"),
 * so every bank is matched by `canonBank()`.
 */

const ALIASES: Record<string, string> = {
  jpmorgan: "jp morgan",
  "j p morgan": "jp morgan",
  "jpmorgan chase": "jp morgan",
  jpm: "jp morgan",
  jpmorganchase: "jp morgan",
  citigroup: "citi",
  "citi global markets": "citi",
  bofa: "bank of america",
  boa: "bank of america",
  "bofa securities": "bank of america",
  "bank of america merrill lynch": "bank of america",
  baml: "bank of america",
  gs: "goldman sachs",
  ms: "morgan stanley",
  jeffries: "jefferies",
  fintech: "ft",
  "ft partners": "ft",
  pwp: "perella weinberg",
  cvp: "centerview",
  "perella weinberg": "perella weinberg",
  "raine": "raine",
  "mizuho financial": "mizuho",
  // Merged firms and short names from the owner's COVERAGE / target tabs.
  "credit suisse": "ubs",
  bnp: "bnp paribas",
  kbcm: "keybanc",
  "keybanc capital markets": "keybanc",
  "td cowen": "cowen",
  "stifel kbw": "stifel",
  // The merged M&A business; the owner's tab is "Greenhill & Co.", the COVERAGE tab says "Mizuho Greenhill".
  "mizuho greenhill": "greenhill",
  "greenhill mizuho": "greenhill",
  "mitsubishi ufj financial": "mufg",
  "rbc": "rbc",
  "royal bank of canada": "rbc",
  hl: "houlihan lokey",
  "evercore isi": "evercore",
  "wells fargo securities": "wells fargo",
  "deutsche": "deutsche bank",
  // "Securities" is a stop word, and Citadel (the hedge fund) is another employer than the market maker.
  "citadel securities": "citadel securities",
  "db": "deutsche bank",
};

const STOP = /\b(the|and|co|company|companies|partners|group|advisors|advisory|capital markets|financial group|financial|inc|llc|lp|securities|holdings|international|plc|ag|sa)\b/g;

/** Canonical comparison key for a bank/firm name (kept per name: every list compares the same few hundred firms). */
const canonKeys = new Map<string, string>();
export function canonBank(name: string): string {
  const known = canonKeys.get(name);
  if (known !== undefined) return known;
  const key = makeCanonKey(name);
  if (canonKeys.size > 20_000) canonKeys.clear();
  canonKeys.set(name, key);
  return key;
}
function makeCanonKey(name: string): string {
  let s = name
    .toLowerCase()
    // "Société Générale" → "societe generale" (accents would otherwise turn into spaces below).
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/‍/g, "")
    .replace(/\([^)]*\)?/g, " ")
    .replace(/&/g, " and ")
    .replace(/[.,'’]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (ALIASES[s]) return ALIASES[s];
  s = s.replace(STOP, " ").replace(/\s+/g, " ").trim();
  return ALIASES[s] ?? (s || name.toLowerCase().trim());
}

/** Firm names Adventis, boards and application emails write that canonBank keeps apart from the bank on your list. */
const SAME_FIRM: Record<string, string> = {
  citibank: "citi",
  // canonBank drops "Financial" and "Partners": Financial Technology Partners = FT Partners.
  technology: "ft",
  "financial technology": "ft",
  "sumitomo mitsui banking corporation": "smbc",
  "sumitomo mitsui": "smbc",
};
/** A bank's key wherever outside names are matched to your list (your list's key or a name's canonBank). */
export const bookKey = (key: string) => SAME_FIRM[key] ?? key;

/** Common misspellings of firm names, fixed wherever a name is shown (owner, 2026-12-16: "Jeffries"). */
const SPELLING: [RegExp, string][] = [
  [/\bjeffries\b/gi, "Jefferies"],
  [/\bhoulihan lokie\b/gi, "Houlihan Lokey"],
  [/\bperella weinburg\b/gi, "Perella Weinberg"],
  [/\bguggenhiem\b/gi, "Guggenheim"],
];
export function properBankName(name: string): string {
  let out = name;
  for (const [re, fix] of SPELLING) out = out.replace(re, fix);
  return out;
}

/** "Morgan Stanley (MS) & MS NY)" → "Morgan Stanley"; "Moelis & Company (MC) & Moelis NY (MCNY)" → "Moelis & Company". */
export function cleanBankName(raw: string): string {
  return properBankName(raw)
    .replace(/‍/g, "")
    .replace(/\([^)]*\)?/g, " ")
    .replace(/\s*&\s*[^&]*\bNY\b.*$/i, "")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface TargetBank {
  name: string;
  tier?: string;
  source: string;
  /** Submitted summer analyst applications to this firm, from the applications tab(s). */
  applied?: Application[];
}

export interface Application {
  program: string;
  submitted: string;
  status: string;
  /** "Target Location" as written ("SF/NY"). */
  location: string;
  sheet: string;
  row: number;
}

export function normalizeTier(raw?: string): string | undefined {
  if (!raw) return undefined;
  const t = raw.toLowerCase();
  // The COVERAGE tab abbreviates tiers.
  if (/^bb$/.test(t.trim())) return "Bulge Bracket";
  if (/^eb$/.test(t.trim())) return "Elite Boutique";
  if (/^mm$/.test(t.trim())) return "Middle Market";
  if (/bulge/.test(t)) return "Bulge Bracket";
  if (/elite|boutique/.test(t)) return "Elite Boutique";
  if (/middle|mid.?market/.test(t)) return "Middle Market";
  if (/private equity|\bpe\b|private credit|buyout|growth equity/.test(t)) return "Private Equity";
  if (/investment bank/.test(t)) return "Investment Bank";
  if (/venture|\bvc\b/.test(t)) return "Venture Capital";
  if (/hedge/.test(t)) return "Hedge Fund";
  if (/asset/.test(t)) return "Asset Management";
  if (/quant|prop(rietary)? trading|market mak/.test(t)) return "Quant Trading";
  if (/trading/.test(t)) return "Trading";
  return raw.replace(/\s+/g, " ").trim();
}

/** Tiers that count as IB/buy-side recruiting targets when importing column-style lists. */
export const DEFAULT_TIERS = ["Bulge Bracket", "Elite Boutique", "Middle Market", "Private Equity"];

/** A standard IB target list for people whose sheet doesn't have one. */
export const STARTER_TARGETS: TargetBank[] = [
  ...["Goldman Sachs", "Morgan Stanley", "JP Morgan", "Bank of America", "Citi", "Barclays", "UBS", "Deutsche Bank", "Wells Fargo"].map((name) => ({
    name,
    tier: "Bulge Bracket",
    source: "starter",
  })),
  ...[
    "Evercore",
    "Centerview Partners",
    "Lazard",
    "Moelis & Company",
    "PJT Partners",
    "Perella Weinberg Partners",
    "Qatalyst Partners",
    "Guggenheim Partners",
    "LionTree",
    "Allen & Company",
    "Rothschild & Co.",
    "FT Partners",
    "Solomon Partners",
    "Greenhill & Co.",
  ].map((name) => ({ name, tier: "Elite Boutique", source: "starter" })),
  ...[
    "Jefferies",
    "Houlihan Lokey",
    "RBC Capital Markets",
    "William Blair",
    "Harris Williams",
    "Piper Sandler",
    "Baird",
    "Lincoln International",
    "Raymond James",
    "Stifel",
    "BMO Capital Markets",
    "Mizuho",
    "Nomura",
    "Cantor Fitzgerald",
    "Oppenheimer & Co.",
    "KeyBanc Capital Markets",
  ].map((name) => ({ name, tier: "Middle Market", source: "starter" })),
];

