/**
 * What the dashboard tells the server to watch for opening alerts (lib/openings.ts): your banks (the Process tracker's
 * list, nothing hidden), which ones you've applied to, who you've talked to at each, your offices, and the career
 * boards it can list for them. Also turns what the server found into `coverage.opened` dates. Pure; `npm run check:openings`.
 */
import type { JobApplication } from "./apply";
import { nextOpened, peopleToTell, type OpenedAt } from "./applied";
import { isPrivateEquity } from "./bankTabs";
import { officesFor } from "./bankWork";
import { canonBank } from "./banks";
import type { CoverageRow, CoverageSettings } from "./coverage";
import { DESK_PRESETS } from "./desks";
import { boardId, boardOf, type Board } from "./jobFinder";
import { officeCode, type Opening, type WatchedBank } from "./openings";
import { WORKDAY_SITES } from "./portals";
import { columnFor, columnsOf, isBankFirm } from "./processTracker";
import { sectorOfFirm, type SectorId } from "./sectors";
import { inTaste, tasteRank, type Taste } from "./taste";
import type { Contact } from "./types";

export interface OpeningsWatch {
  summer: number;
  sectors: SectorId[];
  /** Your usual offices, as codes (openings.ts#officeCode). */
  offices: string[];
  banks: WatchedBank[];
  boards: { key: string; board: Board }[];
}

export const MAX_BANKS = 200;
export const MAX_BOARDS = 40;

export function openingsWatch(a: {
  rows: CoverageRow[];
  coverage: CoverageSettings;
  contacts: Contact[];
  jobs: JobApplication[];
  /** Boards Find jobs has learned (apply.finder.boards). */
  boards: Board[];
  taste: Taste | null;
  sectors: SectorId[];
  summer: number;
}): OpeningsWatch {
  const cols = columnsOf(a.coverage).map((c) => c.id);
  const appliedAt = cols.indexOf("applied");
  const offices = new Set((a.taste?.offices ?? []).map(officeCode));
  const banks: WatchedBank[] = [];
  const rows = a.rows
    .filter((r) => {
      if (r.bucket === "hidden" || !isBankFirm(r, a.coverage)) return false;
      // A fund only when you recruit for its kind (funds sit on the owner's target list too). Your top 10 always.
      if (inTaste(a.taste, r.key)) return true;
      const sector = isPrivateEquity(r.tier) ? "pe" : sectorOfFirm(r.name, r.tier);
      return !sector || a.sectors.includes(sector);
    })
    .sort((x, y) => tasteRank(a.taste, x.key) - tasteRank(a.taste, y.key));
  for (const r of rows.slice(0, MAX_BANKS)) {
    for (const d of officesFor(r.name, r.desks, DESK_PRESETS, r.specialty?.teams)) offices.add(officeCode(d.office));
    const col = cols.indexOf(columnFor(r, a.coverage, a.jobs, { cycle: a.summer, target: a.summer }).id);
    // The offices you picked for this bank (most banks take one office's application) beat your usual ones.
    const picked = a.coverage.deskPick?.[r.key]?.map((id) => id.split("|")[0]).filter(Boolean) ?? [];
    const own = picked.length ? picked : (a.taste?.firms.find((f) => f.key === r.key)?.offices ?? []);
    const people = peopleToTell(r.key, a.contacts)
      .slice(0, 4)
      .map((c) => `${c.name.split(" ")[0]}${c.referral ? " (referred you)" : ""}`.slice(0, 60));
    banks.push({
      key: r.key,
      name: r.name,
      ...(appliedAt >= 0 && col >= appliedAt ? { applied: true } : {}),
      ...(own.length ? { offices: [...new Set(own.map(officeCode))] } : {}),
      ...(people.length ? { people } : {}),
    });
  }

  // Boards: the checked Workday sites, a bank's own careers link, tracked jobs' links, then what Find jobs learned.
  const keys = new Set(banks.map((b) => b.key));
  const boards = new Map<string, { key: string; board: Board }>();
  const add = (key: string, b: Board | null) => {
    if (b && keys.has(key) && !boards.has(boardId(b))) boards.set(boardId(b), { key, board: b });
  };
  for (const b of banks) {
    const site = WORKDAY_SITES.find((w) => w.names.some((n) => canonBank(n) === b.key));
    if (site) add(b.key, { kind: "workday", host: site.host, tenant: site.tenant, site: site.site });
    add(b.key, boardOf(a.coverage.firms?.[b.key]?.careersUrl ?? ""));
  }
  for (const j of a.jobs) for (const url of [j.applyUrl, j.url]) if (url) add(canonBank(j.company), boardOf(url));
  for (const b of a.boards) if (b.company) add(canonBank(b.company), b);
  return { summer: a.summer, sectors: a.sectors, offices: [...offices], banks, boards: [...boards.values()].slice(0, MAX_BOARDS) };
}

/** An opening as the server answers a sync with it. */
export interface FoundOpening extends Pick<Opening, "at" | "by" | "title" | "source"> {
  key: string;
}

/** The `coverage.opened` changes these make (earlier dates win; a date you set is never replaced). */
export function openedPatch(cur: Record<string, OpenedAt> | undefined, found: FoundOpening[]): Record<string, OpenedAt> {
  const out: Record<string, OpenedAt> = {};
  for (const f of found) {
    const note = `${f.source === "adventis" ? "Adventis email" : "their career site"}: ${f.title}`.slice(0, 200);
    const n = nextOpened(cur?.[f.key], { at: f.at, ...(f.by ? { by: true } : {}), source: "posting", note });
    if (n) out[f.key] = n;
  }
  return out;
}
