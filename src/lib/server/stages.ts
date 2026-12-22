import "server-only";
import { APPLIED, db, loadAccount, type Account } from "./accounts";
import type { AppliedState } from "./applied";
import { STAGE_NEWS_DAYS, dueSoon, isNews, stageTexts, type SeenStage, type StageItem } from "../stageWatch";

/**
 * Application-news texts (rules in lib/stageWatch.ts), part of the hourly run in lib/server/applied.ts: an interview, a
 * test to do (and again the day before it's due), an offer, a no. Only the server sends these, open tab or not, so
 * nothing is texted twice. A text nobody took is tried again the next hour, for STAGE_NEWS_DAYS.
 */
export async function sendStages(a: Account, st: AppliedState, app: string, send: ((title: string, text: string) => Promise<boolean>) | null): Promise<{ sent: number; changed: boolean; error?: string }> {
  const all = st.stages ?? [];
  let changed = false;
  const fresh: SeenStage[] = [];
  for (const x of all) {
    if (x.told) continue;
    if (Date.now() - Date.parse(x.at) > STAGE_NEWS_DAYS * 86_400_000 || !isNews(x, all)) {
      x.told = true;
      changed = true;
    } else fresh.push(x);
  }
  const due = dueSoon(all).filter((x) => x.told && !fresh.includes(x));
  if (!send || (!fresh.length && !due.length)) return { sent: 0, changed };
  // The latest settings: texts may have been turned off since this run loaded the account.
  const watch = (await loadAccount(a.id))?.applied;
  if (!watch?.news) {
    // Off: read and kept for your dashboard, never texted later.
    for (const x of fresh) x.told = true;
    for (const x of due) x.nudged = true;
    return { sent: 0, changed: true };
  }
  const bankOf = (key: string) => watch.banks.find((b) => b.key === key) ?? { name: key };
  const items: StageItem[] = [...fresh.map((x) => ({ x, bank: bankOf(x.key) })), ...due.map((x) => ({ x, bank: bankOf(x.key), again: true }))];
  let sent = 0;
  for (const [i, t] of stageTexts(items, app, a.tz).entries()) {
    if (i) await new Promise((r) => setTimeout(r, 4000));
    if (!(await send(t.title, t.text))) return { sent, changed: true, error: "no channel took the text" };
    for (const it of t.items) {
      it.x.told = true;
      if (it.again) it.x.nudged = true;
      sent++;
    }
    // Saved after each, so a run cut short keeps what went out.
    await db().set(APPLIED(a.id), st);
  }
  return { sent, changed: true };
}
