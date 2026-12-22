import "server-only";
import { db, loadAccount, localNow, OPENINGS, type Account } from "./accounts";
import { listBoard } from "./boards";
import { accessToken, gmail } from "./google";
import { plainText, type RawMsg } from "./gmailTrack";
import { bookKey } from "../banks";
import { boardDay, openingFor, openingsText, parseDigest, postingFromBoard, quietHour, record, wanted, type AlertRow, type OpeningBook } from "../openings";
import { appliedKeys, type SeenApplication } from "../appliedWatch";
import type { FoundOpening } from "../openingsWatch";
import { jobTermsFor } from "../sectors";
import type { Board, FoundJob } from "../jobFinder";
import { boardId } from "../jobFinder";

/**
 * Opening alerts, run by the hourly tick while Coverage is closed (rules in lib/openings.ts): reads new Adventis
 * recruiting updates (with Gmail read access) and, every few hours, the banks' public career boards, then texts you
 * the banks on your list that opened and you haven't applied to. Each bank once per summer.
 *
 * Kept under `openings:<id>`: bank names, posting titles, dates and links (nothing from an email but those), the ids of
 * the emails already read, and which banks you were texted about.
 */
interface OpeningState {
  /** Your summer + sectors: a change reads the emails again. */
  sig: string;
  book: OpeningBook;
  /** Gmail ids already read. */
  seen: string[];
  /** "<summer>|<bank key>" → when you were texted. */
  texted: Record<string, string>;
  mailAt?: string;
  boardsAt?: string;
  error?: string;
}

const VERSION = 1;
const BOARDS_EVERY_MS = 3 * 3_600_000;
/** The first read goes back this far (Summer 2028 postings started in October 2026). */
const FIRST_DAYS = 90;
const SENDER = "adventiscg.com";
const MAX_MAIL = 60;

const sigOf = (w: NonNullable<Account["openings"]>) => `${VERSION}|${w.summer}|${[...w.sectors].sort().join(",")}`;

async function load(id: string): Promise<OpeningState | null> {
  return await db().get<OpeningState>(OPENINGS(id));
}

/** New Adventis emails → the book. Returns whether the state changed. */
async function readMail(a: Account, st: OpeningState): Promise<boolean> {
  const w = a.openings!;
  const access = await accessToken(a);
  const days = st.mailAt ? Math.min(FIRST_DAYS, Math.ceil((Date.now() - Date.parse(st.mailAt)) / 86_400_000) + 2) : FIRST_DAYS;
  const list = await gmail<{ messages?: { id: string }[] }>(access, `/messages?q=${encodeURIComponent(`from:${SENDER} newer_than:${days}d`)}&maxResults=${MAX_MAIL}`);
  const fresh = (list.messages ?? []).map((m) => m.id).filter((id) => !st.seen.includes(id));
  for (let i = 0; i < fresh.length; i += 8) {
    const msgs = await Promise.all(fresh.slice(i, i + 8).map((id) => gmail<RawMsg>(access, `/messages/${id}?format=full`)));
    for (const m of msgs) {
      const from = m.payload?.headers?.find((h) => h.name.toLowerCase() === "from")?.value ?? "";
      if (new RegExp(`@${SENDER.replace(".", "\\.")}>?\\s*$`, "i").test(from)) {
        const at = localNow(a.tz, new Date(Number(m.internalDate))).day;
        for (const p of parseDigest(plainText(m.payload))) if (wanted(p, w.summer, w.sectors)) record(st.book, p, { at, source: "adventis" });
      }
      st.seen.push(m.id);
    }
  }
  st.seen = st.seen.slice(-200);
  return fresh.length > 0;
}

/** Boards listed in this server instance lately, so accounts watching the same bank share one read. */
const boardCache = new Map<string, { at: number; jobs: Omit<FoundJob, "foundAt">[] }>();
async function boardJobs(b: Board, terms: string[]) {
  const id = `${boardId(b)}|${terms.join("|")}`;
  const hit = boardCache.get(id);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.jobs;
  const jobs = await listBoard(b, terms);
  boardCache.set(id, { at: Date.now(), jobs });
  return jobs;
}

/** The banks' career boards → the book. One that doesn't answer is skipped until next time. */
async function readBoards(a: Account, st: OpeningState, deadline: number) {
  const w = a.openings!;
  const today = localNow(a.tz).day;
  const name = new Map(w.banks.map((b) => [b.key, b.name]));
  const terms = [`${w.summer} summer analyst`, ...(w.sectors.includes("ib") ? [`${w.summer} investment banking`] : jobTermsFor(w.sectors).slice(0, 1))];
  for (let i = 0; i < w.boards.length && Date.now() < deadline; i += 6) {
    const batch = w.boards.slice(i, i + 6);
    const lists = await Promise.allSettled(batch.map((b) => boardJobs(b.board, terms)));
    lists.forEach((r, k) => {
      if (r.status !== "fulfilled") return;
      const key = batch[k].key;
      for (const j of r.value) {
        const p = postingFromBoard(key, name.get(key) ?? key, j);
        if (p && wanted(p, w.summer, w.sectors)) record(st.book, p, { ...boardDay(j.posted, today), source: "board", url: j.url });
      }
    });
  }
}

/**
 * One hourly run. `send` = your ntfy / WhatsApp (resolves false when neither took it: the next hour tries again).
 * Nothing happens at night (openings.ts#quietHour): a bank that opens at 11 PM is in the 8 AM text.
 */
export async function runOpenings(a: Account, app: string, send: ((title: string, text: string) => Promise<boolean>) | null, applied: SeenApplication[] = [], budgetMs = 45_000): Promise<number> {
  const w = a.openings;
  if (!w?.banks.length) return 0;
  const { day, hour } = localNow(a.tz);
  if (quietHour(hour)) return 0;
  const deadline = Date.now() + budgetMs;
  const had = await load(a.id);
  const sig = sigOf(w);
  const st: OpeningState = had?.sig === sig ? had : { sig, book: {}, seen: [], texted: had?.texted ?? {} };
  let changed = st !== had;
  const errors: string[] = [];

  if (a.google?.read) {
    try {
      const read = await readMail(a, st);
      // The last-read time only needs a write now and then (the search looks back two days more anyway).
      if (read || !st.mailAt || Date.now() - Date.parse(st.mailAt) > 6 * 3_600_000) {
        st.mailAt = new Date().toISOString();
        changed = true;
      }
    } catch (e) {
      errors.push(`Gmail: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  if (w.boards.length && (!st.boardsAt || Date.now() - Date.parse(st.boardsAt) >= BOARDS_EVERY_MS - 5 * 60_000)) {
    await readBoards(a, st, deadline);
    st.boardsAt = new Date().toISOString();
    changed = true;
  }

  // Confirmed by email while Coverage was closed (lib/server/applied.ts): the watch list can't know yet.
  const confirmed = appliedKeys(applied, w.summer);
  const due = (list: typeof w): AlertRow[] =>
    list.banks.flatMap((bank) => {
      if (bank.applied || confirmed.has(bookKey(bank.key)) || st.texted[`${w.summer}|${bank.key}`]) return [];
      const o = openingFor(st.book, w.summer, bank, list.offices);
      return o ? [{ bank, o }] : [];
    });
  let rows = send ? due(w) : [];
  // About to text: an application sent (or alerts turned off) while this ran may have reached the server.
  if (rows.length) {
    const latest = (await loadAccount(a.id))?.openings;
    rows = latest?.summer === w.summer ? due(latest) : [];
  }
  let sent = 0;
  if (rows.length && send) {
    const now = new Date().toISOString();
    for (const r of rows) st.texted[`${w.summer}|${r.bank.key}`] = now;
    // Marked before sending, so a run cut short never texts the same bank again.
    await db().set(OPENINGS(a.id), st);
    const { title, text } = openingsText(rows, { summer: w.summer, today: day, app });
    if (await send(title, text)) sent = rows.length;
    else {
      for (const r of rows) delete st.texted[`${w.summer}|${r.bank.key}`];
      errors.push("no channel took the text");
    }
    changed = true;
  }
  const error = errors.join(" · ") || undefined;
  if (error !== st.error) {
    st.error = error;
    changed = true;
  }
  if (changed) await db().set(OPENINGS(a.id), st);
  return sent;
}

/** What a sync answers with: the opened date per bank on your list, and how the watch is doing. */
export async function openingsFound(a: Account): Promise<{ found: FoundOpening[]; mailAt?: string; boardsAt?: string; error?: string } | undefined> {
  const w = a.openings;
  if (!w) return undefined;
  const st = await load(a.id);
  if (!st || st.sig !== sigOf(w)) return { found: [] };
  const found = w.banks.flatMap((b) => {
    const o = openingFor(st.book, w.summer, b, w.offices);
    return o ? [{ key: b.key, at: o.at, by: o.by, title: o.title, source: o.source }] : [];
  });
  return { found, mailAt: st.mailAt, boardsAt: st.boardsAt, error: st.error };
}
