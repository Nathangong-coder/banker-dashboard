/**
 * Where to check an application (owner, 2026-12-01: "a way to check your job processes… goes directly to their Workday
 * … find me the url so I can auto-login and check whether I submitted the application and on which date"). Each
 * firm's candidate portal: Workday's Candidate Home (`/<site>/userHome` → sign in → your applications with status and
 * date), Oleeo's Application Center (*.tal.net), iCIMS, Yello, MyGreenhouse. Pure; `npm run check:jobs` covers it.
 */
import type { JobApplication } from "./apply";
import { boardOf, type Board } from "./jobFinder";
import { canonBank } from "./banks";

export type PortalKind = "workday" | "oleeo" | "icims" | "yello" | "greenhouse" | "oracle" | "link" | "careers" | "search";

export interface Portal {
  url: string;
  kind: PortalKind;
  /** Where the address came from, in words. */
  from: string;
  /** What you'll see there. */
  hint: string;
}

/**
 * Workday career sites, each checked 2026-12-01: `POST https://<host>/wday/cxs/<tenant>/<site>/jobs` answered 200.
 * The firms the owner applied to (from their confirmation emails) plus banks they track. `names` are matched with
 * canonBank; `tenant` also matches a confirmation's sender (pnc@myworkday.com).
 */
export const WORKDAY_SITES: { names: string[]; tenant: string; host: string; site: string }[] = [
  { names: ["Citi", "Citigroup", "Citibank"], tenant: "citi", host: "citi.wd5.myworkdayjobs.com", site: "2" },
  { names: ["Wells Fargo"], tenant: "wf", host: "wf.wd1.myworkdayjobs.com", site: "WellsFargoJobs" },
  { names: ["PNC", "PNC Capital Markets"], tenant: "pnc", host: "pnc.wd5.myworkdayjobs.com", site: "External" },
  { names: ["Ares Management", "Ares"], tenant: "aresmgmt", host: "aresmgmt.wd1.myworkdayjobs.com", site: "External" },
  { names: ["Blackstone"], tenant: "blackstone", host: "blackstone.wd1.myworkdayjobs.com", site: "Blackstone_Campus_Careers" },
  { names: ["U.S. Bank", "US Bank", "U.S. Bancorp"], tenant: "usbank", host: "usbank.wd1.myworkdayjobs.com", site: "US_Bank_Careers" },
  { names: ["Mizuho", "Mizuho Americas", "Greenhill"], tenant: "mizuho", host: "mizuho.wd1.myworkdayjobs.com", site: "mizuhoamericas" },
  { names: ["Barings"], tenant: "barings", host: "barings.wd1.myworkdayjobs.com", site: "Barings" },
  { names: ["BMO Capital Markets", "BMO"], tenant: "bmo", host: "bmo.wd3.myworkdayjobs.com", site: "External" },
  { names: ["Guggenheim Securities", "Guggenheim", "Guggenheim Partners"], tenant: "guggenheim", host: "guggenheim.wd1.myworkdayjobs.com", site: "Guggenheim_Careers_Campus" },
  { names: ["Houlihan Lokey"], tenant: "hl", host: "hl.wd1.myworkdayjobs.com", site: "Campus" },
  { names: ["MUFG", "MUFG Securities"], tenant: "mufgub", host: "mufgub.wd3.myworkdayjobs.com", site: "MUFG-Careers" },
  { names: ["RBC Capital Markets", "RBC"], tenant: "rbc", host: "rbc.wd3.myworkdayjobs.com", site: "RBCGLOBAL1" },
  { names: ["Santander"], tenant: "santander", host: "santander.wd3.myworkdayjobs.com", site: "SantanderCareers" },
  { names: ["TD Securities", "TD Cowen", "TD"], tenant: "td", host: "td.wd3.myworkdayjobs.com", site: "TD_Bank_Careers" },
  { names: ["Truist Securities", "Truist"], tenant: "truist", host: "truist.wd1.myworkdayjobs.com", site: "Careers" },
];

/**
 * Other systems' candidate portals, checked 2026-12-01 (a made-up firm's tal.net / icims / recsolu address doesn't
 * answer), except J.P. Morgan's: Oracle answers for any site number, so CX_1001 is the one its job links use.
 */
export const OTHER_PORTALS: { names: string[]; kind: PortalKind; url: string; hint?: string; unconfirmed?: boolean }[] = [
  { names: ["Bank of America", "BofA Securities", "BofA"], kind: "oleeo", url: "https://bankcampuscareers.tal.net/candidate" },
  { names: ["Nomura"], kind: "oleeo", url: "https://nomura.tal.net/candidate" },
  { names: ["Goldman Sachs", "Goldman"], kind: "link", url: "https://higher.gs.com/", hint: "Goldman's Higher site: sign in, then your profile lists your applications" },
  { names: ["J.P. Morgan", "JPMorgan", "JPMorgan Chase", "JP Morgan"], kind: "oracle", url: "https://jpmc.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1001/my-profile", unconfirmed: true },
  { names: ["Evercore"], kind: "oleeo", url: "https://evercore.tal.net/candidate" },
  { names: ["Jefferies"], kind: "oleeo", url: "https://jefferies.tal.net/candidate" },
  { names: ["Moelis & Company", "Moelis"], kind: "oleeo", url: "https://moelis-careers.tal.net/candidate" },
  { names: ["Morgan Stanley"], kind: "oleeo", url: "https://morganstanley.tal.net/candidate" },
  { names: ["Stifel"], kind: "icims", url: "https://careers-stifel.icims.com/jobs/login" },
  { names: ["Deutsche Bank"], kind: "yello", url: "https://db.recsolu.com/" },
  { names: ["SMBC", "SMBC Nikko"], kind: "yello", url: "https://smbc.recsolu.com/" },
];

const HINT: Record<PortalKind, string> = {
  workday: "Candidate Home: sign in, then My Applications shows each one's status and the date you submitted",
  oleeo: "Application Center: sign in to see each application and its status",
  icims: "Sign in, then your profile lists the jobs you applied to",
  yello: "Sign in to see your applications",
  greenhouse: "MyGreenhouse: lists your Greenhouse applications (needs a MyGreenhouse account with this email)",
  oracle: "Sign in to see your applications",
  link: "The link from their email",
  careers: "Their careers site: sign in from there",
  search: "No portal known: search for their careers site, then save it on the bank's page (Edit)",
};

export const workdayHome = (host: string, site: string) => `https://${host}/${site}/userHome`;

const keyOf = (names: string[]) => names.map(canonBank);

/**
 * A link to your application in an email (Evercore: "Check your Application Center (https://evercore.tal.net/…/
 * candidate/application/814621)"): only on an application system's own host, only a candidate / application path.
 */
export function portalLinkIn(text: string): string | undefined {
  for (const m of text.matchAll(/https:\/\/[^\s)<>"']+/g)) {
    let u: URL;
    try {
      u = new URL(m[0].replace(/[.,;]+$/, ""));
    } catch {
      continue;
    }
    const host = u.hostname.toLowerCase();
    if (!/(\.tal\.net|\.myworkdayjobs\.com|\.myworkdaysite\.com|\.icims\.com|\.recsolu\.com|\.oraclecloud\.com|(^|\.)greenhouse\.io|\.avature\.net|\.taleo\.net|\.successfactors\.(com|eu))$/.test(host)) continue;
    if (/tracking\.icims|unsubscribe|optout|opt-out/i.test(u.href)) continue;
    if (/candidate|userhome|appcentre|application|my-profile|dashboard|mysubmissions|login/i.test(u.pathname)) return u.href;
  }
  return undefined;
}

/** The portal a confirmation's sender points to (pnc@myworkday.com → PNC's Workday; noreply@evercore.tal.net → Evercore's Application Center). */
export function portalFromSender(from: string): Portal | undefined {
  const m = from.toLowerCase().match(/([a-z0-9._+-]+)@([a-z0-9.-]+)/);
  if (!m) return undefined;
  const [, local, host] = m;
  if (/(^|\.)myworkday(jobs)?\.com$/.test(host)) {
    const w = WORKDAY_SITES.find((s) => s.tenant === local.replace(/\+.*$/, ""));
    if (w) return { url: workdayHome(w.host, w.site), kind: "workday", from: "their confirmation email's sender", hint: HINT.workday };
  }
  const tal = host.match(/^([a-z0-9-]+)\.tal\.net$/);
  if (tal) return { url: `https://${tal[1]}.tal.net/candidate`, kind: "oleeo", from: "their confirmation email's sender", hint: HINT.oleeo };
  if (/greenhouse(-mail)?\.io$/.test(host)) return { url: "https://my.greenhouse.io/", kind: "greenhouse", from: "their confirmation email's sender", hint: HINT.greenhouse };
  return undefined;
}

/**
 * Where to check your applications at a firm, best first: the link in their email → the Workday site of a job you
 * track there or a board Find jobs learned → the checked lists above → the confirmation's sender → their careers site
 * you saved → a search.
 */
export function portalFor(firm: string, jobs: Pick<JobApplication, "company" | "url" | "applyUrl" | "portalUrl" | "atsSender">[], boards: Board[], careersUrl?: string): Portal {
  const key = canonBank(firm);
  const mine = jobs.filter((j) => canonBank(j.company) === key);
  const linked = mine.find((j) => j.portalUrl)?.portalUrl;
  if (linked) return { url: linked, kind: "link", from: "the link in their email", hint: HINT.link };
  for (const j of mine)
    for (const link of [j.applyUrl, j.url]) {
      const b = link ? boardOf(link) : null;
      if (b?.kind === "workday") return { url: workdayHome(b.host, b.site), kind: "workday", from: "the job you track", hint: HINT.workday };
    }
  const board = boards.find((b) => b.kind === "workday" && b.company && canonBank(b.company) === key);
  if (board?.kind === "workday") return { url: workdayHome(board.host, board.site), kind: "workday", from: "their careers site (Find jobs)", hint: HINT.workday };
  const w = WORKDAY_SITES.find((s) => keyOf(s.names).includes(key));
  if (w) return { url: workdayHome(w.host, w.site), kind: "workday", from: "Coverage's list (checked)", hint: HINT.workday };
  const o = OTHER_PORTALS.find((s) => keyOf(s.names).includes(key));
  if (o) return { url: o.url, kind: o.kind, from: o.unconfirmed ? "Coverage's list (not confirmed)" : "Coverage's list (checked)", hint: o.hint ?? HINT[o.kind] };
  for (const j of mine) {
    const p = j.atsSender ? portalFromSender(j.atsSender) : undefined;
    if (p) return p;
  }
  if (careersUrl) return { url: careersUrl, kind: "careers", from: "the careers site you saved", hint: HINT.careers };
  return { url: `https://www.google.com/search?q=${encodeURIComponent(`${firm} careers candidate login`)}`, kind: "search", from: "a search", hint: HINT.search };
}
