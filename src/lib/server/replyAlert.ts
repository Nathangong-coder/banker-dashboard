import "server-only";
import { randomBytes } from "node:crypto";
import { HttpError } from "./http";
import { REPLY_KEYS, appUrl, db, loadAccount, localNow, seal, unseal, type Account } from "./accounts";
import { accessToken, gmail } from "./google";
import { ensureWatch, pushOn, watchedUntil } from "./gmailPush";
import { changesSince, plainText, toMsg, type RawMsg } from "./gmailTrack";
import { queueReplyJob } from "./jobs";
import { mime, rawEmail } from "./mobile";
import { trackRaw } from "./draftSweep";
import { PUSHOVER_KEY, cancelPushover, sendPushover, type PushoverKeys } from "./pushover";
import { brainsFrom, decideReply, settingsFrom, writeReply } from "./replyDecide";
import { applicationFrom, busyFor, isAppDoc } from "./smartReply";
import { sendOn, textSecrets } from "./texts";
import { lineOf, ring, sharedNumber, sharedTexts, textPhone } from "./twilio";
import { readDocs } from "./userData";
import { channelsOf, redact } from "../nightChannels";
import { bankDomains, bankForDomain, domainOf, nameFromAddress, personalDomain } from "../offSheet";
import { detectRegion } from "../region";
import {
  DEFAULT_ALERTS,
  TEST_BANKER,
  TEST_EMAILS,
  TEST_INTRO,
  alertText,
  canOneTap,
  inQuiet,
  isCalendarMail,
  skipReason,
  testSubject,
  type AlertChannel,
  type AlertConfig,
  type MailHead,
  type ReplyItem,
  type StepName,
  type TestKind,
} from "../replyAlert";
import { introducedIn, othersOn, recipientsOf, type Person } from "../replyIntro";
import { stripQuotedText } from "../replyTracking";
import { freeAt, reSubject, replyProblems } from "../smartReply";
import type { Contact, Settings, Template } from "../types";
import { BANK_DOMAINS, personName, splitName } from "../util";

/**
 * Reply alerts, the server half (rules and wording: lib/replyAlert.ts). Gmail says the mailbox changed (gmailPush.ts) →
 * what's new since our own history cursor → is it from a banker → read it, decide, write the answer → ring / push / text
 * you → it waits on /reply?i=<id> until you send it, put it in Gmail or dismiss it.
 *
 * Storage: `ra:<acct>` your settings (Pushover keys sealed), `rq:<acct>` a hash of the waiting emails, each sealed and
 * gone after 14 days, `rah:<acct>` the Gmail history cursor, `rat:<acct>` the running test. Nothing about an email is
 * ever logged.
 */
const [CONF, ITEMS, CURSOR, TEST] = [0, 1, 2, 3].map((n) => (id: string) => REPLY_KEYS(id)[n]);
const CLAIM = (id: string, msg: string) => `rqc:${id}:${msg}`;
const SENDING = (id: string, item: string) => `rqs:${id}:${item}`;
const KEEP = 14 * 86_400;
/** An email this old when we first see it doesn't ring you. */
const FRESH_MS = 3 * 3_600_000;

interface Conf {
  uid: string;
  cfg: AlertConfig;
  /** {user, token}, sealed. */
  pushover?: string;
}
interface Test {
  nonce: string;
  kind: TestKind;
  startedAt: string;
  msgId?: string;
}

/* ---------------- settings ---------------- */

export async function loadConf(id: string): Promise<Conf | null> {
  const c = await db().get<Conf>(CONF(id));
  return c ? { ...c, cfg: { ...DEFAULT_ALERTS, ...c.cfg } } : null;
}
const pushoverOf = (c: Conf | null): PushoverKeys | null => (c?.pushover ? (JSON.parse(unseal(c.pushover)) as PushoverKeys) : null);

export async function saveConf(a: Account, uid: string, cfg: AlertConfig, pushover?: PushoverKeys | null) {
  const old = await loadConf(a.id);
  if (pushover && !(PUSHOVER_KEY.test(pushover.user) && PUSHOVER_KEY.test(pushover.token))) throw new HttpError(400, "A Pushover user key and an app token are each 30 letters and digits.");
  if (cfg.on && !a.google?.read) throw new HttpError(409, "Coverage can't read your Gmail yet. Connect Google in Settings → Account and allow reading email.");
  const next: Conf = { uid, cfg, pushover: pushover ? seal(JSON.stringify(pushover)) : pushover === null ? undefined : old?.pushover };
  // Turned on now: only emails from here on ring you.
  if (cfg.on && !old?.cfg.on) await startCursor(a, await accessToken(a));
  await db().set(CONF(a.id), next);
  if (cfg.on) await ensureWatch(a).catch((e: Error) => console.warn(`[reply-alert] watch: ${e.message.slice(0, 160)}`));
  return next;
}

async function startCursor(a: Account, access: string) {
  const { historyId } = await gmail<{ historyId: string }>(access, "/profile");
  await db().set(CURSOR(a.id), { h: historyId, email: a.google!.email });
}

/** What the page shows about your setup. */
export async function alertStatus(a: Account | null, uid: string) {
  const conf = a ? await loadConf(a.id) : null;
  const settings = settingsFrom((await readDocs(uid, (k) => k === "s:settings"))["s:settings"], a?.tz ?? "America/Los_Angeles");
  const brains = brainsFrom(settings);
  const until = a && pushOn() ? await watchedUntil(a.id) : null;
  const line = lineOf(a);
  return {
    config: conf?.cfg ?? DEFAULT_ALERTS,
    google: a?.google ? { email: a.google.email, read: !!a.google.read, calendar: !!(a.google.calendar || a.google.scopes?.some((s) => /calendar/.test(s))) } : null,
    instant: { ready: pushOn(), watching: !!until && until > Date.now() },
    phone: line ? { number: line.number, myPhone: line.myPhone, shared: line.shared, texts: !line.shared || sharedTexts() } : null,
    shared: !!sharedNumber(),
    pushover: !!conf?.pushover,
    texts: a ? channelsOf(a) : [],
    jev: brains.jev.length > 0,
    ai: brains.ai ? ((JSON.parse(brains.ai.headers.get("x-ai")!) as { chain: { model: string }[] }).chain[0]?.model ?? null) : null,
  };
}

/* ---------------- the emails waiting on you ---------------- */

const newId = () => randomBytes(9).toString("base64url");
const open = (s: string) => JSON.parse(unseal(s)) as ReplyItem;

export async function putItem(id: string, i: ReplyItem) {
  await db().hset(ITEMS(id), { [i.id]: seal(JSON.stringify(i)) });
  await db().expire(ITEMS(id), KEEP);
}
export async function getItem(id: string, item: string): Promise<ReplyItem | null> {
  const s = /^[A-Za-z0-9_-]{6,40}$/.test(item) ? await db().hget<string>(ITEMS(id), item) : null;
  return s ? open(s) : null;
}
/** Newest first; anything older than two weeks is deleted. */
export async function listItems(id: string): Promise<ReplyItem[]> {
  const all = Object.values((await db().hgetall<Record<string, string>>(ITEMS(id))) ?? {}).map(open);
  const old = all.filter((i) => Date.now() - Date.parse(i.seenAt) > KEEP * 1000);
  if (old.length) await db().hdel(ITEMS(id), ...old.map((i) => i.id));
  return all.filter((i) => !old.includes(i)).sort((x, y) => y.seenAt.localeCompare(x.seenAt));
}
const step = (i: ReplyItem, s: StepName) => void i.steps.push({ step: s, at: new Date().toISOString() });

/** No longer waiting: stop the repeating push and the automatic send. */
async function settle(a: Account, i: ReplyItem, state: ReplyItem["state"], by?: ReplyItem["doneBy"]) {
  const receipt = i.pushReceipt;
  Object.assign(i, { state, doneAt: new Date().toISOString(), doneBy: by, autoAt: undefined, pushReceipt: undefined, error: undefined });
  await putItem(a.id, i);
  const keys = receipt ? pushoverOf(await loadConf(a.id)) : null;
  if (receipt && keys) await cancelPushover(keys, receipt);
}
export const dismissItem = (a: Account, i: ReplyItem) => settle(a, i, "dismissed");
/** The call answered (any key), or the page opened it: the emergency push has done its job. */
export async function hushPush(a: Account, i: ReplyItem) {
  if (!i.pushReceipt) return;
  const keys = pushoverOf(await loadConf(a.id));
  if (keys) await cancelPushover(keys, i.pushReceipt);
  i.pushReceipt = undefined;
  await putItem(a.id, i);
}

/* ---------------- new mail → an alert ---------------- */

const HEAD = ["From", "To", "Cc", "Subject", "List-Unsubscribe", "List-Id", "Precedence", "Auto-Submitted", "X-Autoreply", "X-Autorespond"].map((h) => `metadataHeaders=${h}`).join("&");
const headOf = (raw: RawMsg): MailHead => ({
  subject: toMsg(raw).subject,
  labels: raw.labelIds ?? [],
  headers: Object.fromEntries((raw.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value])),
  from: toMsg(raw).from,
});

/** Someone you track, or anyone at a bank. */
async function whoIs(a: Account, uid: string, from: { name: string; email: string }): Promise<{ contactId?: string; c?: Contact; name: string; bank: string } | null> {
  const email = from.email.toLowerCase();
  const p = a.track?.find((t) => t.emails.some((e) => e.toLowerCase() === email));
  if (p) {
    const doc = (await readDocs(uid, (k) => k === `c:${p.contactId}`))[`c:${p.contactId}`];
    const c = doc ? (JSON.parse(doc) as Contact) : undefined;
    return { contactId: p.contactId, c, name: c?.name ?? p.name, bank: c?.bank ?? a.people?.find((x) => x.contactId === p.contactId)?.bank ?? "" };
  }
  const domain = domainOf(email);
  if (!a.google || personalDomain(domain, [a.google.email])) return null;
  const known = new Set([...Object.values(BANK_DOMAINS), ...(a.track ?? []).flatMap((t) => t.emails.map(domainOf)).filter((d) => !personalDomain(d))]);
  if (![...known].some((d) => domain === d || domain.endsWith(`.${d}`))) return null;
  // A banker who isn't in your tracker by this address (a new alias, an introduction). Rare, so the whole list is read only here.
  const contacts = Object.values(await readDocs(uid, (k) => k.startsWith("c:"))).map((s) => JSON.parse(s) as Contact);
  const mine = contacts.find((c) => [c.email, ...(c.aliases ?? [])].some((e) => e?.toLowerCase() === email));
  if (mine) return { contactId: mine.id, c: mine, name: mine.name, bank: mine.bank };
  return { name: personName(from.name) || nameFromAddress(email) || email, bank: bankForDomain(domain, bankDomains(contacts), []) ?? "" };
}

const stranger = (name: string, bank: string, email: string, hint: string): Contact => {
  const { first, last } = splitName(name);
  return { id: "", name, firstName: first, lastName: last, bank, email, region: detectRegion(hint), location: "", position: "", linkedin: "", comment: "", status: "replied", source: "manual", followUps: 0, history: [] } as unknown as Contact;
};

/** What's new in this mailbox since last time. Returns how many emails alerted you. */
export async function alertNewMail(a: Account, req: Request, via: ReplyItem["via"] = "check"): Promise<number> {
  const conf = await loadConf(a.id);
  if (!conf?.cfg.on || !a.google?.read) return 0;
  const access = await accessToken(a);
  const cur = await db().get<{ h: string; email: string }>(CURSOR(a.id));
  const changes = cur?.email === a.google.email ? await changesSince(access, cur.h) : null;
  if (!changes) {
    await startCursor(a, access);
    return 0;
  }
  let n = 0;
  if (changes.msgs.length) {
    const test = await db().get<Test>(TEST(a.id));
    const sentIn = new Set(changes.msgs.filter((m) => m.labelIds?.includes("SENT") && !m.labelIds.includes("DRAFT")).map((m) => m.threadId));
    if (sentIn.size)
      for (const i of await listItems(a.id))
        // You answered in Gmail yourself.
        if (i.state === "waiting" && !i.test && sentIn.has(i.threadId)) await settle(a, i, "answered");
    const inbox = changes.msgs.filter((m) => !m.labelIds?.includes("SENT") || test).slice(-25);
    for (const m of inbox) {
      const raw = await gmail<RawMsg>(access, `/messages/${m.id}?format=metadata&${HEAD}`).catch((e: unknown) => {
        if (e instanceof HttpError && e.status === 404) return null;
        throw e;
      });
      if (!raw) continue;
      const head = headOf(raw);
      const isTest = !!test && isTestMail(a, test, head);
      if (!isTest && (skipReason(head) || Date.now() - Number(raw.internalDate) > FRESH_MS)) continue;
      const who = isTest ? { name: TEST_BANKER.name, bank: TEST_BANKER.bank, c: undefined, contactId: undefined } : await whoIs(a, conf.uid, head.from);
      if (who && (await handle(a, conf, access, raw, head, who, req, via, isTest ? test! : undefined))) n++;
    }
  }
  await db().set(CURSOR(a.id), { h: changes.historyId, email: a.google.email });
  return n;
}

const isTestMail = (a: Account, t: Test, h: MailHead) => h.subject.trim() === testSubject(t.nonce) && h.from.email.toLowerCase() === a.google!.email.toLowerCase();

type Who = { contactId?: string; c?: Contact; name: string; bank: string };

/** One email from a banker, once: read, decide, write, store, alert. Whatever fails on the way, you're still told. */
async function handle(a: Account, conf: Conf, access: string, raw: RawMsg, head: MailHead, who: Who, req: Request, via: ReplyItem["via"], test?: Test): Promise<boolean> {
  if ((await db().set(CLAIM(a.id, raw.id), 1, { nx: true, ex: 3 * 86_400 })) !== "OK") return false;
  const now = new Date();
  const item: ReplyItem = {
    id: newId(),
    msgId: raw.id,
    threadId: raw.threadId,
    subject: head.subject,
    from: { name: who.name, email: head.from.email },
    cc: [],
    contactId: who.contactId,
    bank: who.bank,
    text: "",
    receivedAt: new Date(Number(raw.internalDate)).toISOString(),
    seenAt: now.toISOString(),
    about: "other",
    sure: false,
    why: "Coverage couldn't read this one. Open it in Gmail",
    by: [],
    oneTap: false,
    state: "waiting",
    alerts: [],
    via,
    ...(test ? { test: { nonce: test.nonce, kind: test.kind } } : {}),
    steps: test ? [{ step: "sent", at: test.startedAt }] : [],
  };
  step(item, "noticed");
  try {
    await readAndWrite(a, conf, access, item, who, now);
  } catch (e) {
    console.warn(`[reply-alert] ${a.id}: ${e instanceof Error ? e.message.slice(0, 160) : "failed"}`);
  }
  // Only the newest email of a thread waits on you.
  for (const old of await listItems(a.id)) if (old.state === "waiting" && old.threadId === item.threadId && old.id !== item.id) await settle(a, old, "dismissed");
  if (conf.cfg.autoAfter > 0 && item.oneTap) {
    const at = new Date(Date.now() + conf.cfg.autoAfter * 60_000).toISOString();
    await queueReplyJob(req, a.id, item.id, at)
      .then(() => void (item.autoAt = at))
      .catch((e: Error) => console.warn(`[reply-alert] job: ${e.message.slice(0, 160)}`));
  }
  await putItem(a.id, item);
  await alertYou(a, conf, item, appUrl(req));
  // Nobody was reached: it must not go out by itself.
  if (!item.alerts.some((x) => x.ok)) item.autoAt = undefined;
  step(item, "alerted");
  const saved = await merge(a.id, item, ["alerts", "autoAt", "pushReceipt", "callTries", "steps"]);
  // Handled while the alerts were still going out (you pressed 2 on the call): stop the repeating push.
  if (saved.state !== "waiting") await hushPush(a, saved);
  return true;
}

/** Save only these fields: you may already have answered (the call rings while the other channels are still sending). */
async function merge(id: string, item: ReplyItem, fields: (keyof ReplyItem)[]) {
  const cur = (await getItem(id, item.id)) ?? item;
  const steps = [...item.steps, ...cur.steps.filter((s) => !item.steps.some((x) => x.step === s.step))].sort((x, y) => x.at.localeCompare(y.at));
  const next = { ...cur, ...Object.fromEntries(fields.map((f) => [f, item[f]])), steps } as ReplyItem;
  if (cur.state !== "waiting") Object.assign(next, { autoAt: undefined });
  await putItem(id, next);
  return next;
}

async function readAndWrite(a: Account, conf: Conf, access: string, item: ReplyItem, who: Who, now: Date) {
  const thread = await gmail<{ messages?: RawMsg[] }>(access, `/threads/${item.threadId}?format=full`);
  const msgs = (thread.messages ?? []).filter((m) => !m.labelIds?.includes("DRAFT"));
  const at = msgs.findIndex((m) => m.id === item.msgId);
  const raw = msgs[at];
  if (!raw) throw new Error("the email is gone from its thread");
  const full = plainText(raw.payload).trim();
  const text = stripQuotedText(full).slice(0, 6000) || full.slice(0, 3000);
  const signature = full.slice(text.length, text.length + 3000);
  item.text = text.slice(0, 4000);
  item.inReplyTo = raw.payload?.headers?.find((h) => h.name.toLowerCase() === "message-id")?.value;
  const me = a.google!.email.toLowerCase();
  step(item, "read");
  if (isCalendarMail(item.subject)) {
    Object.assign(item, { noReply: "calendar", sure: true, why: "A calendar message: an invite, a new time, or a no" });
    return;
  }
  const mine = item.test ? undefined : msgs.slice(0, at).findLast((m) => m.labelIds?.includes("SENT"));
  const docs = await readDocs(conf.uid, (k) => k === "s:settings" || k === "s:templates" || isAppDoc(k));
  const settings: Settings = settingsFrom(docs["s:settings"], a.tz);
  item.copied = item.test ? (item.test.kind === "intro" ? [{ name: TEST_INTRO, email: me }] : []) : othersOn([...toMsg(raw).to, ...toMsg(raw).cc], item.from.email, { name: settings.profile.name, emails: [me, settings.profile.email] });
  item.cc = item.copied.map((x) => x.name).slice(0, 5);
  const to = [...toMsg(raw).to, ...toMsg(raw).cc].map((x) => x.email.toLowerCase());
  if (!item.test && !mine && (to.length > 8 || ![me, settings.profile.email.toLowerCase()].some((x) => x && to.includes(x)))) {
    Object.assign(item, { noReply: "group", sure: true, why: "Sent to a group, not to you alone" });
    return;
  }
  const templates = JSON.parse(docs["s:templates"] ?? "[]") as Template[];
  const brains = brainsFrom(settings);
  const c = item.test ? ({ ...stranger(TEST_BANKER.name, TEST_BANKER.bank, item.from.email, "New York"), region: TEST_BANKER.region, location: TEST_BANKER.location } as Contact) : (who.c ?? stranger(who.name, who.bank, item.from.email, `${text}\n${signature}`));
  const email = { text, signature, at: new Date(item.receivedAt), prior: mine ? { text: stripQuotedText(plainText(mine.payload)).slice(0, 3000), at: new Date(Number(mine.internalDate)) } : undefined, cc: item.cc };
  // The calendar is read while the email is being judged.
  const [{ read, decision }, busy] = await Promise.all([decideReply({ c, email, settings, brains }), busyFor(a, access, now)]);
  Object.assign(item, { about: decision.about, sure: decision.sure, why: decision.why, by: decision.by, quote: read.quote });
  step(item, "decided");
  const intro = introducedIn(text, item.copied);
  if (decision.about === "other" && read.ackOnly && !intro.length) {
    item.noReply = "thanks";
    item.why = "They only said thanks, so there's nothing to answer";
    return;
  }
  const w = await writeReply({ c, email, read, about: decision.about, settings, templates, busy, now, brains, intro, application: applicationFrom(docs, c.bank, settings, a.tz) });
  const subject = reSubject(item.subject);
  const notes = [...w.notes, ...(!who.contactId && !item.test ? [`${who.name} isn't in your tracker${w.kind === "offer" || w.kind === "confirm" ? ", so check the time zone" : ""}.`] : [])];
  item.draft = { subject, body: w.body, kind: w.kind, intro: w.intro, resume: w.resume, at: w.at, tz: w.tz, notes, writtenBy: w.writtenBy, model: w.model };
  item.oneTap = canOneTap({ about: decision.about, sure: decision.sure, busyRead: !!busy, draft: item.draft, problems: replyProblems(w.body, w.resume) }) && (!!who.contactId || !!item.test);
  step(item, "drafted");
}

/* ---------------- ringing you ---------------- */

export const itemUrl = (app: string, i: Pick<ReplyItem, "id">) => `${app}/reply?i=${i.id}`;
const voiceUrl = (a: Account, i: ReplyItem, app: string, more = "") => `${app}/api/server/twilio/voice?a=${a.id}&i=${i.id}${more}`;

export async function ringYou(a: Account, i: ReplyItem, app: string) {
  await ring(a, voiceUrl(a, i, app), voiceUrl(a, i, app, "&s=1"));
}

/** Every channel you turned on, at once. In your quiet hours: no call, no text message, and a push that doesn't repeat. */
async function alertYou(a: Account, conf: Conf, item: ReplyItem, app: string) {
  const { cfg } = conf;
  const quiet = inQuiet(cfg.quiet, localNow(a.tz).hour);
  const url = itemUrl(app, item);
  const { title, body } = alertText(item, url);
  const secrets = textSecrets(a);
  const push = cfg.pushover ? pushoverOf(conf) : null;
  const jobs: [AlertChannel, () => Promise<unknown>][] = [];
  // "Thanks!" or a note to 40 students is worth a push, not a phone call.
  const loud = !quiet && item.noReply !== "thanks" && item.noReply !== "group";
  const line = lineOf(a);
  if (cfg.call && line && loud) jobs.push(["call", () => ringYou(a, item, app).then(() => void (item.callTries = 1))]);
  if (cfg.sms && line && (!line.shared || sharedTexts()) && loud) jobs.push(["sms", () => textPhone(a, `${title}. ${body}`)]);
  if (push) jobs.push(["pushover", () => sendPushover(push, { title, body, url, emergency: loud }).then((r) => void (item.pushReceipt = r))]);
  if (cfg.texts) for (const ch of channelsOf(a)) jobs.push([ch, () => sendOn(a, ch, title, ch === "ntfy" ? body : `*${title}*\n${body}`, { urgent: loud, click: url })]);
  item.alerts = await Promise.all(
    jobs.map(async ([channel, run]) => {
      try {
        await run();
        return { channel, ok: true };
      } catch (e) {
        return { channel, ok: false, note: redact((e as Error).message || "failed", secrets) };
      }
    }),
  );
}

/* ---------------- answering ---------------- */

/** Is theirs still the newest email in the thread? Nothing goes out twice, or past something newer. */
async function stillNewest(a: Account, access: string, i: ReplyItem) {
  const t = await gmail<{ messages?: RawMsg[] }>(access, `/threads/${i.threadId}?format=minimal`);
  const last = (t.messages ?? []).filter((m) => !m.labelIds?.includes("DRAFT")).sort((x, y) => Number(x.internalDate) - Number(y.internalDate)).at(-1);
  if (!last || last.id === i.msgId) return;
  if (last.labelIds?.includes("SENT")) {
    await settle(a, i, "answered");
    throw new HttpError(409, "You already answered this in Gmail, so nothing was sent.");
  }
  throw new HttpError(409, `${i.from.name} has written again since. Read the newer email first; nothing was sent.`);
}

/** Send the reply in their thread, once. `edited` = what the page has in its boxes; a keypress or the timer sends only the stored one. */
export async function sendItem(a: Account, uid: string, i: ReplyItem, by: NonNullable<ReplyItem["doneBy"]>, edited?: { subject: string; body: string; resume: boolean; intro?: Person[] }) {
  const d = edited ?? i.draft;
  if (i.state !== "waiting" && i.state !== "drafted") throw new HttpError(409, i.state === "sent" ? "This reply was already sent." : "This one is already taken care of.");
  if (!d) throw new HttpError(409, "There's no reply to send yet.");
  if (by !== "page" && !i.oneTap) throw new HttpError(409, "This reply needs a look before it goes out.");
  const problems = replyProblems(d.body, d.resume);
  if (problems.length) throw new HttpError(400, problems[0]);
  if ((await db().set(SENDING(a.id, i.id), 1, { nx: true, ex: 120 })) !== "OK") throw new HttpError(409, "It's already being sent.");
  try {
    const access = await accessToken(a);
    await stillNewest(a, access, i);
    if (by !== "page" && i.draft?.at) {
      const settings = settingsFrom((await readDocs(uid, (k) => k === "s:settings"))["s:settings"], a.tz);
      const busy = await busyFor(a, access, new Date());
      if (!busy || !freeAt(new Date(i.draft.at), settings, busy, new Date())) throw new HttpError(409, "Your calendar has changed since this was written. Check the time first.");
    }
    const people = recipientsOf(i.from.email, d.intro);
    const { raw: untracked, attached } = await rawEmail(uid, { ...people, subject: d.subject, body: d.body, resume: d.resume, inReplyTo: i.inReplyTo });
    if (d.resume && !attached) throw new HttpError(409, "There's no resume in your account. Add it in Settings → Profile, or untick it.");
    const { raw, made } = await trackRaw(a, untracked, { to: people.to, subject: d.subject });
    step(i, "approved");
    await gmail(access, "/messages/send", { method: "POST", body: JSON.stringify({ raw, threadId: i.threadId }) });
    step(i, "delivered");
    await made({ threadId: i.threadId });
    if (i.draft) i.draft = { ...i.draft, subject: d.subject, body: d.body, resume: d.resume, intro: d.intro };
    await settle(a, i, "sent", by);
  } catch (e) {
    await db().del(SENDING(a.id, i.id));
    throw e;
  }
}

/** The timer went off (api/server/run-reply). Quietly does nothing when it was stopped or handled in the meantime. */
export async function autoSend(acct: string, itemId: string, at: string) {
  const [a, conf, i] = await Promise.all([loadAccount(acct), loadConf(acct), getItem(acct, itemId)]);
  if (!a || !conf?.cfg.on || !conf.cfg.autoAfter || i?.state !== "waiting" || i.autoAt !== at) return false;
  try {
    await sendItem(a, conf.uid, i, "auto");
    return true;
  } catch (e) {
    const cur = await getItem(acct, itemId);
    if (cur?.state === "waiting") await putItem(acct, { ...cur, autoAt: undefined, error: `It didn't go out by itself: ${(e as Error).message.slice(0, 200)}` });
    return false;
  }
}

/* ---------------- the test you run ---------------- */

/** Sends a made-up banker's email from your Gmail to yourself; the real path picks it up. */
export async function startTest(a: Account, kind: TestKind, custom: string | undefined, req: Request) {
  const conf = await loadConf(a.id);
  if (!conf?.cfg.on) throw new HttpError(409, "Turn reply alerts on first.");
  const nonce = randomBytes(5).toString("hex").slice(0, 8);
  const text = kind === "custom" ? (custom ?? "").trim() : TEST_EMAILS[kind];
  if (!text) throw new HttpError(400, "Type the email you want to test with.");
  const access = await accessToken(a);
  const t: Test = { nonce, kind, startedAt: new Date().toISOString() };
  await db().set(TEST(a.id), t, { ex: 1800 });
  const raw = Buffer.from(mime({ to: a.google!.email, subject: testSubject(nonce), body: text })).toString("base64url");
  const m = await gmail<{ id: string }>(access, "/messages/send", { method: "POST", body: JSON.stringify({ raw }) });
  await db().set(TEST(a.id), { ...t, msgId: m.id }, { ex: 1800 });
  // Without the instant path (or while it isn't watching yet) there's no knock from Gmail to wait for.
  const until = pushOn() ? await watchedUntil(a.id) : null;
  if (!until || until < Date.now()) await checkTest(a, req);
  return { nonce, instant: !!until };
}

/** Look at the test email directly: the instant path isn't set up, or didn't knock in time. */
export async function checkTest(a: Account, req: Request) {
  const [conf, t] = await Promise.all([loadConf(a.id), db().get<Test>(TEST(a.id))]);
  if (!conf || !t?.msgId) return false;
  const access = await accessToken(a);
  const raw = await gmail<RawMsg>(access, `/messages/${t.msgId}?format=metadata&${HEAD}`);
  const head = headOf(raw);
  if (!isTestMail(a, t, head)) return false;
  return handle(a, conf, access, raw, head, { name: TEST_BANKER.name, bank: TEST_BANKER.bank }, req, "check", t);
}
