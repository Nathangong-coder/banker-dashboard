import "server-only";
import { APPLIED, appliedClaim, db, loadAccount, localNow, type Account } from "./accounts";
import { accessToken, gmail } from "./google";
import { plainText, type RawMsg } from "./gmailTrack";
import { HttpError } from "./http";
import { NOTICE_DAYS, appliedTexts } from "../applied";
import { applicationQuery } from "../appEmails";
import { readConfirmation, type AppliedBank, type SeenApplication } from "../appliedWatch";
import { readStage } from "../appStage";
import type { SeenStage } from "../stageWatch";
import { stripQuotedText } from "../replyTracking";
import { sendStages } from "./stages";
import { bookKey } from "../banks";
import { quietHour } from "../openings";

/**
 * "You applied" texts, run by the hourly tick while Coverage is closed (rules in lib/appliedWatch.ts): new application
 * confirmations in Gmail → one text per firm with who to tell there. An open dashboard sends the same text itself
 * (lib/appliedRun.ts), so whichever gets there first takes the firm's claim (`claimApplied`) and the other stays quiet.
 *
 * The same emails are read for application news (interview, test, offer, no): lib/server/stages.ts texts those.
 *
 * Kept under `applied:<id>`: the ids of the emails already read and, per confirmed application or piece of news, firm,
 * role, summer, date and the interview time / test deadline for 30 days. No email text.
 */
export interface AppliedState {
  /** Gmail ids already read. */
  seen: string[];
  apps: SeenApplication[];
  /** Application news (undefined = never read: the last few days are gone through once more for it). */
  stages?: SeenStage[];
  at?: string;
  error?: string;
}

/** One text per firm in this long, from either side (a second application there the same week adds nobody new to tell). */
const CLAIM_SECONDS = 7 * 86_400;
const KEEP_MS = 30 * 86_400_000;
const NOTICE_MS = NOTICE_DAYS * 86_400_000;
const MAX_MAIL = 60;

/** Take the firm for one side. Returns who has it ("server" / "app") when somebody already does, else null. */
export async function claimApplied(id: string, key: string, by: "server" | "app"): Promise<"server" | "app" | null> {
  if ((await db().set(appliedClaim(id, key), by, { nx: true, ex: CLAIM_SECONDS })) === "OK") return null;
  return (await db().get<"server" | "app">(appliedClaim(id, key))) ?? by;
}

/** New confirmations in the last few days → the state. Returns whether it changed. */
async function readMail(a: Account, st: AppliedState): Promise<boolean> {
  const access = await accessToken(a);
  const list = await gmail<{ messages?: { id: string }[] }>(access, `/messages?q=${encodeURIComponent(applicationQuery(NOTICE_DAYS, true))}&maxResults=${MAX_MAIL}`);
  // First run with news: emails already read for confirmations are read again, for news only.
  const first = !st.stages;
  const before = new Set(st.seen);
  const stages = st.stages ?? [];
  const fresh = (list.messages ?? []).map((m) => m.id).filter((id) => first || !before.has(id));
  for (let i = 0; i < fresh.length; i += 8) {
    const msgs = await Promise.all(
      fresh.slice(i, i + 8).map((id) =>
        gmail<RawMsg>(access, `/messages/${id}?format=full`).catch((e: Error) => {
          // Deleted since the search: nothing to read.
          if (e instanceof HttpError && e.status === 404) return null;
          throw e;
        }),
      ),
    );
    // Every one counts as read, a deleted one too, or it would be asked for again every hour.
    st.seen.push(...fresh.slice(i, i + 8));
    for (const m of msgs) {
      if (!m) continue;
      const head = (n: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
      const e = { from: head("from"), subject: head("subject"), text: plainText(m.payload) };
      const at = new Date(Number(m.internalDate)).toISOString();
      const c = before.has(m.id) ? null : readConfirmation(e, a.applied!.banks);
      if (c) st.apps.push({ ...c, at });
      const news = c ? null : readStage({ ...e, text: stripQuotedText(e.text), at }, a.applied!.banks);
      // The first run doesn't text what happened before today.
      if (news) stages.push({ ...news, id: m.id, at, ...(first && Date.now() - Date.parse(at) > 86_400_000 ? { told: true } : {}) });
    }
  }
  // Set only now: a first run cut short starts its news over.
  st.stages = stages;
  st.seen = [...new Set(st.seen)].slice(-300);
  return fresh.length > 0;
}

/**
 * One hourly run. `send` = your text channels (false when none took it: the next hour tries again, for up to
 * NOTICE_DAYS after you applied). Nothing at night: an 11 PM application is in the 8 AM text. Returns the applications
 * seen lately, so an opening alert in the same run doesn't call one of those firms "not applied".
 */
export async function runApplied(a: Account, app: string, send: ((title: string, text: string) => Promise<boolean>) | null): Promise<{ sent: number; apps: SeenApplication[] }> {
  if (!a.applied?.banks.length || !a.google?.read || quietHour(localNow(a.tz).hour)) return { sent: 0, apps: [] };
  const had = await db().get<AppliedState>(APPLIED(a.id));
  const st: AppliedState = had ?? { seen: [], apps: [] };
  const kept = st.apps.filter((x) => Date.now() - Date.parse(x.at) < KEEP_MS);
  const news = st.stages?.filter((x) => Date.now() - Date.parse(x.at) < KEEP_MS);
  let changed = kept.length !== st.apps.length || news?.length !== st.stages?.length;
  st.apps = kept;
  st.stages = news;
  const errors: string[] = [];
  try {
    const read = await readMail(a, st);
    // The last-read time only needs a write now and then.
    if (read || !st.at || Date.now() - Date.parse(st.at) > 6 * 3_600_000) {
      st.at = new Date().toISOString();
      changed = true;
    }
  } catch (e) {
    errors.push(`Gmail: ${(e as Error).message.slice(0, 120)}`);
  }

  let sent = 0;
  const waiting = () => st.apps.filter((x) => !x.told && Date.now() - Date.parse(x.at) < NOTICE_MS);
  if (send && waiting().length) {
    // About to text: the dashboard may have picked it up (or texts been turned off) while this ran.
    const latest = (await loadAccount(a.id))?.applied;
    const banks = new Map((latest?.banks ?? []).map((b): [string, AppliedBank] => [b.key, b]));
    const mine: { key: string; firm: string; roles: string[]; day: string; people: NonNullable<AppliedBank["people"]>; apps: SeenApplication[] }[] = [];
    if (latest?.text)
      for (const x of waiting()) {
        const same = mine.find((g) => g.key === x.key);
        if (same) {
          same.apps.push(x);
          if (x.role) same.roles.push(x.role);
          continue;
        }
        const b = banks.get(x.key);
        if (!b || b.applied || (await claimApplied(a.id, bookKey(x.key), "server"))) {
          for (const y of st.apps) if (y.key === x.key) y.told = true;
          changed = true;
          continue;
        }
        mine.push({ key: x.key, firm: b.name, roles: x.role ? [x.role] : [], day: localNow(a.tz, new Date(x.at)).day, people: b.people ?? [], apps: [x] });
      }
    const texts = appliedTexts(mine, app);
    for (const [i, t] of texts.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 4000));
      if (await send(t.title, t.text)) {
        for (const g of t.blocks) for (const x of g.apps) x.told = true;
        sent += t.blocks.length;
        // Saved after each, so a run cut short keeps what went out.
        await db().set(APPLIED(a.id), st);
        continue;
      }
      // Nobody took it: free the firms so the next hour (or your open dashboard) can.
      await db().del(...texts.slice(i).flatMap((x) => x.blocks.map((g) => appliedClaim(a.id, bookKey(g.key)))));
      errors.push("no channel took the text");
      break;
    }
  }
  const told = await sendStages(a, st, app, send).catch((e: Error) => ({ sent: 0, changed: false, error: e.message.slice(0, 120) }));
  sent += told.sent;
  if (told.changed) changed = true;
  if (told.error) errors.push(told.error);
  const error = [...new Set(errors)].join(" · ") || undefined;
  if (error !== st.error) {
    st.error = error;
    changed = true;
  }
  if (changed) await db().set(APPLIED(a.id), st);
  return { sent, apps: st.apps };
}

/** How the watch is doing, for the Reminders page, and the application news for your tracked jobs. */
export async function appliedStatus(a: Account): Promise<{ at?: string; error?: string; last?: { firm: string; at: string }; stages?: (SeenStage & { firm: string })[] } | undefined> {
  if (!a.applied) return undefined;
  const st = await db().get<AppliedState>(APPLIED(a.id));
  if (!st) return {};
  const last = [...st.apps].sort((x, y) => y.at.localeCompare(x.at))[0];
  const nameOf = (key: string) => a.applied!.banks.find((b) => b.key === key)?.name ?? key;
  return { at: st.at, error: st.error, ...(last ? { last: { firm: nameOf(last.key), at: last.at } } : {}), stages: (st.stages ?? []).map((x) => ({ ...x, firm: nameOf(x.key) })) };
}
