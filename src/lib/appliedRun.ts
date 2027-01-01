"use client";

/**
 * After an application counts as applied, from any source (the firm's "thank you for applying" email read by
 * lib/appEmailsRun.ts, the extension's "I submitted it", a status you set), owner 2026-12-01:
 *   1. a text right away: what you applied to and who you've talked to there, so you tell them (with Coverage closed
 *      the server sends it within the hour, lib/server/applied.ts; a firm is only texted by one of the two);
 *   2. nothing to add to To-do: lib/applyAsks.ts keeps one application email per firm there until someone's been told;
 *   3. the bank moves to Applied on the Process tracker if you had it on an earlier step (up to 45 days later, when
 *      Coverage was closed since you applied);
 *   4. each bank's "SA opened" date from your applications and the postings Find jobs has seen.
 * Rules in lib/applied.ts. Shell runs it when your applications change; the Gmail scan runs it after reading.
 */
import { useStore } from "./store";
import { phonesOf, textMe } from "./phone";
import { toast } from "@/components/ui";
import { appliedGroups, appliedText, banksToAdd, lateApplied, newlyApplied, nextOpened, openedEvidence, type OpenedAt } from "./applied";
import { bookKey, canonBank } from "./banks";
import { columnsOf, placeKey } from "./processTracker";
import { targetSummer } from "./programs";

let running: Promise<void> | null = null;

const MAX_TRIES = 3;
const FAIL_KEY = "coverage:appliedTextFail";
function failState(): { n: number; at: number } {
  try {
    const v = JSON.parse(localStorage.getItem(FAIL_KEY) ?? "null") as { n: number; at: number } | null;
    return v && typeof v.n === "number" ? v : { n: 0, at: 0 };
  } catch {
    return { n: 0, at: 0 };
  }
}
const saveFail = (v: { n: number; at: number }) => {
  try {
    localStorage.setItem(FAIL_KEY, JSON.stringify(v));
  } catch {
    /* private mode: no backoff memory */
  }
};

export function noticeApplied(): Promise<void> {
  running ??= run().finally(() => (running = null));
  return running;
}

/** Takes these firms for this dashboard's text; returns the ones the server already texted. No server or no answer = none. */
async function toldByServer(keys: string[]): Promise<Set<string>> {
  if (!useStore.getState().settings.server?.email) return new Set();
  try {
    const { serverCall } = await import("./serverSync");
    return new Set((await serverCall<{ told: string[] }>("/api/server/applied", { keys: keys.slice(0, 50) })).told);
  } catch {
    return new Set();
  }
}

async function run() {
  const st = useStore.getState();

  // Opened dates (yours are never replaced).
  const ev = openedEvidence(st.apply.jobs, st.apply.finder?.found ?? []);
  const openedPatch: Record<string, OpenedAt> = {};
  for (const [key, o] of ev) {
    const n = nextOpened(st.coverage.opened?.[key], o);
    if (n && JSON.stringify(n) !== JSON.stringify(st.coverage.opened?.[key])) openedPatch[key] = n;
  }
  if (Object.keys(openedPatch).length) st.setCoverage((cov) => ({ ...cov, opened: { ...(cov.opened ?? {}), ...openedPatch } }));

  const fresh = newlyApplied(st.apply.jobs);
  const late = lateApplied(st.apply.jobs);
  if (!fresh.length && !late.length) return;
  const groups = appliedGroups(fresh, st.contacts);
  const now = new Date().toISOString();
  const target = targetSummer([st.apply.profile.gradDate, st.settings.profile.year]);

  // Process tracker: a bank you'd placed on an earlier step (Watching, Networking) moves to Applied.
  st.setCoverage((cov) => {
    const cols = columnsOf(cov).map((c) => c.id);
    const applied = cols.indexOf("applied");
    if (applied < 0) return cov;
    const at = { ...(cov.processAt ?? {}) };
    for (const j of [...fresh, ...late]) {
      const pk = placeKey(canonBank(j.company), { cycle: j.summer ?? target, target });
      const i = at[pk] ? cols.indexOf(at[pk]) : -1;
      if (i >= 0 && i < applied) at[pk] = "applied";
    }
    const have = [...st.contacts.map((c) => c.bank), ...st.targets.map((t) => t.name), ...cov.added.map((t) => t.name), ...Object.keys(st.banks).map((k) => k.split("|")[0])].map(canonBank);
    return { ...cov, processAt: at, added: [...cov.added, ...banksToAdd([...fresh, ...late], [...have, ...cov.hidden])] };
  });
  const noticed = (jobs: typeof fresh) => {
    const ids = new Set(jobs.map((j) => j.id));
    useStore.getState().setApply((a) => ({ ...a, jobs: a.jobs.map((j) => (ids.has(j.id) ? { ...j, appliedNoticeAt: now } : j)) }));
  };
  if (late.length) noticed(late);
  if (!fresh.length) return;

  // The text, right away. A failed text waits before trying again (15 min, doubling) and stops after 3 tries
  // (owner, 2026-12-18: every page load retried, so CallMeBot answered "too many requests" and the toast came back on
  // every page). The application email is on your To-do either way.
  const fail = failState();
  if (fail.n && Date.now() - fail.at < Math.min(15 * 60_000 * 2 ** (fail.n - 1), 6 * 3_600_000)) return;
  const title = `Applied: ${groups.map((g) => g.firm).join(", ")}`;
  const channel = phonesOf(st.settings.keys).length > 0;
  // Firms the server texted about while Coverage was closed (lib/server/applied.ts) aren't texted again.
  const told = channel && st.settings.alerts?.applied !== false ? await toldByServer(groups.map((g) => bookKey(g.key))) : null;
  const toText = told ? groups.filter((g) => !told.has(bookKey(g.key))) : [];
  const message = appliedText(toText, window.location.origin);
  const textTitle = `Applied: ${toText.map((g) => g.firm).join(", ")}`;
  let sent = true;
  try {
    if (!toText.length) {
      /* off, no channel, or the server already did */
    } else await textMe(textTitle, message);
  } catch (e) {
    sent = false;
    const n = fail.n + 1;
    const last = n >= MAX_TRIES;
    saveFail(last ? { n: 0, at: 0 } : { n, at: Date.now() });
    toast.err(`Couldn't text you about ${groups.map((g) => g.firm).join(", ")}: ${(e as Error).message}. ${last ? "Gave up on the text; it's on your To-do instead." : "Trying again later."}`, [
      { label: "Text settings", href: "/reminders" },
    ]);
    if (!last) return;
  }
  if (sent) saveFail({ n: 0, at: 0 });
  const people = groups.reduce((n, g) => n + g.people.length, 0);
  toast.ok(`${title}. ${people ? `You know ${people} ${people === 1 ? "person" : "people"} there: ask one for a referral.` : "Nobody you've talked to there yet."}`, people ? [{ label: "Application emails", href: "/application-emails" }] : undefined);
  noticed(fresh);
  // Tell the server now, so an opening alert doesn't say you haven't applied there (lib/openings.ts).
  void import("./serverSync").then((m) => m.syncServer()).catch(() => undefined);
}
