/**
 * Schools the Comparison page can name (lib/compare.ts). "Fellow Bruin" and "fellow Wolverine" are the same move from two
 * schools, so an email is shared as (school, same uni) and never as its words. A school not listed here is "other": what
 * someone typed never leaves their account. Pure.
 */
export interface School {
  id: string;
  name: string;
  /** What "fellow …" says. */
  fellow: string;
  match: RegExp;
}
export const SCHOOLS: School[] = [
  { id: "ucla", name: "UCLA", fellow: "bruin", match: /\bucla\b|california,? (?:at )?los angeles/i },
  { id: "berkeley", name: "UC Berkeley", fellow: "golden bear", match: /\bberkeley\b/i },
  { id: "usc", name: "USC", fellow: "trojan", match: /\busc\b|university of southern california/i },
  { id: "michigan", name: "Michigan", fellow: "wolverine", match: /\bumich\b|\bmichigan\b(?!,? state)/i },
  { id: "nyu", name: "NYU", fellow: "violet", match: /\bnyu\b|new york university/i },
  { id: "texas", name: "UT Austin", fellow: "longhorn", match: /\but,? austin\b|university of texas(?: at|,)? austin/i },
  { id: "indiana", name: "Indiana", fellow: "hoosier", match: /\bindiana university\b|^indiana$/i },
  { id: "notre-dame", name: "Notre Dame", fellow: "domer", match: /\bnotre dame\b/i },
  { id: "penn", name: "Penn", fellow: "quaker", match: /\bupenn\b|\bwharton\b|^penn$|university of pennsylvania/i },
  { id: "cornell", name: "Cornell", fellow: "cornellian", match: /\bcornell\b/i },
  { id: "georgetown", name: "Georgetown", fellow: "hoya", match: /\bgeorgetown\b/i },
  { id: "virginia", name: "Virginia", fellow: "wahoo", match: /\buva\b|university of virginia/i },
  { id: "duke", name: "Duke", fellow: "blue devil", match: /\bduke\b/i },
  { id: "unc", name: "UNC", fellow: "tar heel", match: /\bunc\b(?!.*(?:charlotte|greensboro|wilmington))|north carolina at chapel hill/i },
  { id: "washington", name: "Washington", fellow: "husky", match: /^university of washington\b/i },
  { id: "ohio-state", name: "Ohio State", fellow: "buckeye", match: /\bohio state\b/i },
];
const BY_ID = new Map(SCHOOLS.map((s) => [s.id, s]));
export const schoolOf = (typed: string) => SCHOOLS.find((s) => s.match.test(typed.trim()))?.id ?? "other";
export const schoolName = (id: string) => BY_ID.get(id)?.name ?? "Other schools";
export const fellowOf = (id: string) => (BY_ID.has(id) ? `fellow ${BY_ID.get(id)!.fellow}` : "their own schools");
