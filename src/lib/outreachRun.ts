"use client";

import { blobs, useStore } from "./store";
import { aiFill, tailorPickOf } from "./draftFill";
import { putQuestion } from "./draftSlots";
import type { TailorPick } from "./tailorFacts";
import { connectGmail, upsertDraft } from "./gmail";
import { notePixelDraft, pixelFor, trackedKindOf } from "./trackingActions";
import { fillPlaceholders, hasAiSlots, missingFacts, missingPlaceholders, ruleAssign, AI_SLOT } from "./template";
import { EMAIL_FONTS, type Contact, type RequiredFact, type Settings, type Template } from "./types";
import { pool } from "./util";
import { pendingFollowUpDraft, pendingSend } from "./followups";
import { assignTrial, pickBase, pickVariant, trialTally, usageTally } from "./experiments";
import { assignOutreachArms, composeOutreach, emailUsable, OUTREACH_EXPERIMENT_IDS, PATH, rulesOf, settleOutreachArms } from "./outreach";
import { vpPlusWarning } from "./seniority";
import { hookFor } from "./hooks";
import { normalizeBody, normalizeSubject, withSignature } from "./emailFormat";
import { ORIGINAL_BASE } from "./defaults";
import { aiReady, googleClientId } from "./keys";
import { addSmartMention } from "./mentionDrafts";
import { applySchedule, gmailScheduledOverlap, queueSends, sendableDraft, syncServer } from "./serverSync";
import { addToHandoff, listDraftsAt } from "./handoffActions";
import { useExtension } from "./applyBridge";
import { warmGmail } from "./gmailScheduleRun";
import { BATCH_SIZE, shortBatch, shortBatchText } from "./outreachBatches";

/**
 * First cold emails, start to finish, shared by Drafts and the Outreach home (owner, 2026-11-27: "within the
 * click of 3–4 buttons… draft & schedule send"): write the drafts (template + Email lab arms + AI slots), put them in
 * Gmail, then schedule them at each person's next slot in your send window. Each step only takes people the step
 * before got ready, and says who it left out and why. Your rules hold everywhere: verified emails only, no VP+
 * without a tie unless you say so, templates that need a fact you haven't given stop and ask.
 */
export type Needs = { c: Contact; t: Template; missing: RequiredFact[] };

export function factsOf(c: Contact) {
  return {
    id: c.id,
    name: c.name,
    bank: c.bank,
    position: c.position,
    location: [c.location, c.team].filter(Boolean).join(" · "),
    region: c.region,
    school: c.school,
    headline: c.headline,
    comment: c.comment,
    // The captured LinkedIn profile: the only source for "your path from X to Y" (never web snippets).
    profile: c.profile?.text.slice(0, 6000),
  };
}

/** The facts for writing one email: their whole profile (the server trims what the model reads, and checks quotes against all of it). */
export const draftFacts = (c: Contact) => ({ ...factsOf(c), profile: c.profile?.text.slice(0, 12000) });

/** Your own tailored emails as style examples, only when we have their LinkedIn profile to tailor from. */
export const examplesFor = (c: Contact, s: Settings) => {
  const list = (rulesOf(s).tailoredExamples ?? []).filter((x) => x.trim()).slice(0, 4);
  return c.profile?.text && list.length ? list : undefined;
};

/** Profiles read on the way to a draft: a batch. More than that go through "Read N LinkedIn first". */
const READ_FIRST_MAX = BATCH_SIZE;

export function senderFacts(s: Settings) {
  const p = s.profile;
  return { name: p.name, school: p.school, year: p.year, major: p.major, hometown: p.hometown, linkedin: p.linkedin, phone: p.phone };
}

export const seniorBlocked = (c: Contact, s: Settings, allowSenior = false) => {
  const w = vpPlusWarning(c, rulesOf(s));
  return !!w && !w.tie && !allowSenior;
};

export interface DraftResult {
  drafted: Contact[];
  failed: string[];
  unverified: Contact[];
  senior: Contact[];
  /** Templates that need a fact first (their school…): nothing was drafted while any are open. */
  needs: Needs[];
  /** Drafts where the AI wrote a name that isn't in that person's facts: "Jane Doe (Goldman)". Worth a look. */
  checks: string[];
  /** The AI's question about their profile said something that isn't on it, so the plain one went in: "Jane Doe (why)". */
  refused: string[];
  /** Written without their LinkedIn although the extension could read it (too many at once, or it couldn't). */
  unread: Contact[];
}

/**
 * `readProfiles: false` = never stop to read LinkedIn (one-click Draft & schedule and redrafts, where every second counts).
 * `onReading` = N profiles are being read first (20 to 50 seconds each).
 */
export async function draftFirstEmails(
  ids: string[],
  opts: { allowSenior?: boolean; skip?: Set<string>; readProfiles?: boolean; onReading?: (n: number) => void; onProgress?: (done: number, total: number) => void } = {},
): Promise<DraftResult> {
  const s = useStore.getState();
  const { settings, templates } = s;
  const initial = templates.filter((t) => t.kind === "initial");
  const chosen = s.contacts.filter((c) => ids.includes(c.id) && !opts.skip?.has(c.id) && (c.templateId || initial[0]));
  const out: DraftResult = { drafted: [], failed: [], unverified: [], senior: [], needs: [], checks: [], refused: [], unread: [] };
  out.unverified = chosen.filter((c) => !emailUsable(c));
  const verified = chosen.filter((c) => emailUsable(c));
  out.senior = verified.filter((c) => seniorBlocked(c, settings, opts.allowSenior));
  let list = verified.filter((c) => !seniorBlocked(c, settings, opts.allowSenior));
  out.needs = list
    .map((c) => {
      const t = templates.find((x) => x.id === c.templateId) ?? ruleAssign(c, templates)!;
      return { c, t, missing: t ? missingFacts(t, c) : [] };
    })
    .filter((x) => x.missing.length);
  if (out.needs.length || !list.length) return out;
  // No LinkedIn text yet: the extension reads it first, for a batch at most. Without it, the template wording is used.
  const canRead = useExtension.getState().features.linkedinPeople;
  const missing = (c: Contact) => !c.profile?.text && /linkedin\.com\/in\//i.test(c.linkedin) && c.trial?.arms?.[OUTREACH_EXPERIMENT_IDS.tailored] !== "template";
  if (canRead && opts.readProfiles !== false) {
    const unread = list.filter(missing);
    if (unread.length && unread.length <= READ_FIRST_MAX) {
      opts.onReading?.(unread.length);
      const { readProfilesNow } = await import("./peopleRun");
      await readProfilesNow(unread.map((c) => c.id)).catch(() => undefined);
      const now = new Map(useStore.getState().contacts.map((c) => [c.id, c]));
      list = list.flatMap((c) => now.get(c.id) ?? []);
    }
    out.unread = list.filter(missing);
  }
  const tally = usageTally(useStore.getState().contacts);
  const outreachTally = trialTally(useStore.getState().contacts);
  await pool(
    list,
    4,
    async (c) => {
      const assigned = templates.find((x) => x.id === c.templateId) ?? ruleAssign(c, templates)!;
      const t = pickVariant(assigned, templates, tally.template);
      // Word-for-word templates keep the Original wording and stay out of base tests.
      const base = t.lockBase ? (settings.emailBases?.find((b) => b.id === ORIGINAL_BASE.id) ?? ORIGINAL_BASE) : pickBase(settings, tally.base);
      let cc = c;
      let about: ReturnType<typeof composeOutreach>["tailor"];
      let tailor: TailorPick | undefined;
      if (/\{\{\s*outreach_/.test(t.subject + t.body + base.ask + base.close)) {
        const arms = assignOutreachArms(c, settings, outreachTally);
        cc = { ...c, trial: { ...(c.trial ?? { at: new Date().toISOString() }), arms } };
        let plan = composeOutreach(cc, settings);
        // "Your path from X to Y" needs the AI: without it the sentence would have a hole, so it's the template wording.
        if (!aiReady(settings) && plan.hook.includes(PATH)) {
          arms[OUTREACH_EXPERIMENT_IDS.tailored] = "template";
          plan = composeOutreach(cc, settings);
        }
        about = plan.tailor;
        cc = { ...cc, trial: { ...cc.trial!, arms: settleOutreachArms(arms, plan.arms, outreachTally) } };
      }
      let subject = fillPlaceholders(t.subject, cc, settings, {}, base);
      let body = fillPlaceholders(t.body, cc, settings, {}, base);
      const smart = await addSmartMention(cc, body, t.kind === "follow_up" ? "follow_up" : "initial", aiReady(settings));
      body = withSignature(smart.body, settings.profile);
      const needsAi = hasAiSlots(subject + body) || missingPlaceholders(subject + body).length > 0;
      if (needsAi && aiReady(settings)) {
        try {
          const r = await aiFill({ contact: draftFacts(c), sender: senderFacts(settings), subject, body, examples: examplesFor(c, settings), about }, settings, { task: "draft.first" });
          subject = r.subject;
          body = r.body;
          tailor = r.tailor;
          if (tailor?.refused) out.refused.push(`${c.name}: ${tailor.refused}`);
          const names = r.issues.filter((i) => i.kind === "unknown_name").map((i) => i.text.replace(/ isn't.*/, ""));
          if (names.length) out.checks.push(`${c.name} (${[...new Set(names)].join(", ")})`);
        } catch (e) {
          out.failed.push(`${c.name}: ${(e as Error).message}`);
          return;
        }
      } else if (needsAi) {
        // No AI: the question written by code, then the other blanks are dropped.
        if (about) {
          const plain = tailorPickOf(about);
          body = putQuestion(body, plain.text);
          if (body.includes(plain.text)) tailor = plain;
        }
        body = body.replace(new RegExp(AI_SLOT.source, "g"), "").replace(/\n{3,}/g, "\n\n");
      }
      body = withSignature(body, settings.profile);
      const createdAt = new Date().toISOString();
      useStore.getState().updateContact(c.id, {
        templateId: t.id,
        draft: { subject: normalizeSubject(subject), body: normalizeBody(body), createdAt, gmailDraftId: c.draft?.gmailDraftId },
        draftMeta: { templateId: t.id, baseId: base.id, hookId: hookFor(c, settings).id, createdAt, ...(smart.mention ? { mention: smart.mention.name } : {}), ...(tailor ? { tailor: { ...tailor, ...(c.draftMeta?.tailor?.picked && c.draftMeta.tailor.id === tailor.id ? { picked: true } : {}) } } : {}) },
        draftReview: undefined,
        ...(cc.trial !== c.trial ? { trial: cc.trial } : {}),
      });
      out.drafted.push(c);
    },
    (done) => opts.onProgress?.(done, list.length),
  );
  return out;
}

export interface GmailResult {
  ok: Contact[];
  held: Contact[];
  skipped: number;
  failed: string[];
}

/** Put these people's drafts in Gmail (updating ones already there; resume on first emails). */
export async function gmailDrafts(ids: string[], opts: { allowSenior?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<GmailResult> {
  const s = useStore.getState();
  const { settings, templates } = s;
  const chosen = s.contacts.filter((c) => ids.includes(c.id));
  const held = chosen.filter((c) => c.draft && c.email && emailUsable(c) && seniorBlocked(c, settings, opts.allowSenior));
  const list = chosen.filter((c) => c.draft && c.email && emailUsable(c) && !seniorBlocked(c, settings, opts.allowSenior));
  const out: GmailResult = { ok: [], held, skipped: chosen.length - list.length - held.length, failed: [] };
  if (!list.length) return out;
  await connectGmail(googleClientId(settings));
  const resume = await blobs.resume();
  const trials = trialTally(useStore.getState().contacts);
  await pool(
    list,
    5,
    async (c) => {
      const t = templates.find((x) => x.id === c.templateId);
      const trial = assignTrial(c, settings, trials);
      try {
        const body = normalizeBody(withSignature(c.draft!.body, settings.profile));
        const pixel = await pixelFor({ to: c.email, subject: c.draft!.subject, ...trackedKindOf(t, c), contactId: c.id, gmailDraftId: c.draft!.gmailDraftId });
        const r = await upsertDraft(googleClientId(settings), c.draft!.gmailDraftId, {
          to: c.email,
          subject: c.draft!.subject,
          body,
          attachment: t?.kind === "initial" && t.attachResume && resume ? resume : undefined,
          font: EMAIL_FONTS[trial.font]?.css,
          pixel,
        });
        notePixelDraft(pixel, r);
        const st = useStore.getState();
        st.updateContact(c.id, { draft: { ...c.draft!, body, gmailDraftId: r.id }, trial });
        if (c.status === "new") st.setStatus([c.id], "drafted", "Gmail draft created");
        out.ok.push(c);
      } catch (e) {
        out.failed.push(`${c.name}: ${(e as Error).message}`);
      }
    },
    (done) => opts.onProgress?.(done, list.length),
  );
  return out;
}

const few = (list: Contact[], f: (c: Contact) => string = (c) => c.name) => `${list.slice(0, 3).map(f).join(", ")}${list.length > 3 ? "…" : ""}`;

/** What to tell you after drafting (the same lines on Drafts and the Outreach home). */
export function draftNotes(r: DraftResult): { ok?: string; info: string[]; err: string[] } {
  const info: string[] = [];
  const err: string[] = [];
  if (r.senior.length) err.push(`Skipped ${r.senior.length} VP or above (${few(r.senior, (c) => `${c.name}, ${c.position}`)}). To email them anyway: tick "Include VP+" on Drafts, press "Email them anyway" on their page, or turn the VP+ rule off in Settings → Outreach rules.`);
  if (r.checks?.length) info.push(`Check ${r.checks.length} draft${r.checks.length > 1 ? "s" : ""} before sending: the AI used a name that isn't in their facts (${r.checks.slice(0, 3).join("; ")}${r.checks.length > 3 ? "…" : ""}).`);
  if (r.refused.length) info.push(`${r.refused.length} question${r.refused.length > 1 ? "s" : ""} about their LinkedIn put in plain words: the AI said something their profile doesn't (${r.refused.slice(0, 2).join("; ")}${r.refused.length > 2 ? "…" : ""}).`);
  if (r.unread.length) info.push(`${r.unread.length} written without their LinkedIn (${few(r.unread)}): template wording, no question. To tailor them, press "Read N LinkedIn first" on Drafts before writing.`);
  if (r.unverified.length) info.push(`${r.unverified.length} skipped: no verified email (${few(r.unverified, (c) => c.firstName || c.name)}). Find their emails first.`);
  if (r.failed.length) err.push(`Not drafted: ${r.failed.slice(0, 3).join("; ")}${r.failed.length > 3 ? ` (+${r.failed.length - 3} more)` : ""}`);
  return { ok: r.drafted.length ? `Drafted ${r.drafted.length} email${r.drafted.length > 1 ? "s" : ""}.` : undefined, info, err };
}

export function gmailNotes(r: GmailResult): { ok?: string; info: string[]; err: string[] } {
  const err: string[] = [];
  if (r.held.length) err.push(`Not sent to Gmail: ${r.held.length} VP or above (${few(r.held)}). To email them anyway: tick "Include VP+" on Drafts, press "Email them anyway" on their page, or turn the VP+ rule off in Settings → Outreach rules.`);
  if (r.failed.length) err.push(r.failed.slice(0, 3).join("; "));
  return {
    ok: r.ok.length ? `${r.ok.length} draft${r.ok.length > 1 ? "s are" : " is"} waiting in Gmail (existing ones were updated, not duplicated).${r.skipped ? ` ${r.skipped} skipped (no draft, or no verified email).` : ""}` : undefined,
    info: [],
    err,
  };
}

/** Coverage sends them (automatic sending on, not Gmail mode), or they go on your "to schedule in Gmail" list. */
/** Gmail's own Schedule send unless you picked "Coverage sends them" (owner, 2026-11-29: "native in Gmail"). */
export const sendModeOf = (s: Settings): "coverage" | "gmail" => (s.server?.email && s.sendMode === "coverage" ? "coverage" : "gmail");

/**
 * Schedule Gmail drafts (first emails or follow-ups) at each person's next slot in your send window. Gmail mode
 * (owner, 2026-11-28: "they should live on Gmail's native schedule send"): each one gets its time on the "To
 * schedule in Gmail" list, and when the extension's "schedule my drafts in Gmail" is on it uses Gmail's own Schedule
 * send right away, so they sit in Gmail's Scheduled folder. `note` = what the extension reported.
 */
export async function scheduleDrafts(ids: string[]): Promise<{ n: number; mode: "coverage" | "gmail"; overlap: string[]; why: Map<string, string>; note?: string }> {
  const s = useStore.getState();
  const people = s.contacts.filter((c) => ids.includes(c.id));
  const mode = sendModeOf(s.settings);
  const why = new Map<string, string>();
  const overlap: string[] = [];
  const wasQueued = new Set(people.filter((c) => c.serverSend || c.gmailSchedule).map((c) => c.id));
  // Batch N (lib/batchRun.ts): the emails this click put on their way, labelled before Gmail schedules them.
  const batch = () => import("./batchRun").then((b) => b.batchAfterScheduling(useStore.getState().contacts.filter((c) => ids.includes(c.id) && !wasQueued.has(c.id) && (c.serverSend || c.gmailSchedule)).map((c) => c.id))).catch(() => null);
  if (mode === "coverage") {
    const n = await queueSends(people, why, overlap);
    await batch();
    return { n, mode, overlap, why };
  }
  // Gmail mode: anyone already in Gmail's Scheduled folder stays out (the hand-off list skips them too).
  if (people.length) warmGmail();
  const inGmail = await gmailScheduledOverlap(people).catch(() => new Map<string, string>());
  overlap.push(...people.filter((c) => inGmail.has(c.id)).map((c) => c.name));
  const n = await addToHandoff(people.filter((c) => !inGmail.has(c.id)));
  await batch();
  let note: string | undefined;
  if (n && useExtension.getState().features.gmailSchedule) {
    const { startGmailSchedule } = await import("./gmailScheduleRun");
    note = startGmailSchedule(n);
  } else warmGmail(true);
  return { n, mode, overlap, why, note };
}

/**
 * Schedule at times you picked (the Schedule dialog on Cold outreach; owner, 2026-12-03: "schedule on the same day,
 * more customization"). Anything Coverage already queued is re-timed in Coverage's queue; the rest follows your send
 * mode: Coverage's queue, or the "To schedule in Gmail" list (and Gmail itself right away when the extension's Gmail
 * scheduling is on). VP+ without a tie and anyone already in Gmail's Scheduled folder are left out, with why.
 */
export async function scheduleAtTimes(times: Map<string, Date>): Promise<{ n: number; skipped: string[]; note?: string }> {
  const s = useStore.getState();
  const people = s.contacts.filter((c) => times.has(c.id));
  const mode = sendModeOf(s.settings);
  const skipped: string[] = [];
  const allowed = people.filter((c) => {
    const blocked = seniorBlocked(c, s.settings) && !c.serverSend;
    if (blocked) skipped.push(`${c.name} (VP+ without a shared tie: "Email them anyway" on their page)`);
    return !blocked;
  });
  const viaCoverage = allowed.filter((c) => c.serverSend || mode === "coverage");
  const viaGmail = allowed.filter((c) => !c.serverSend && mode === "gmail");
  // Only emails this click newly scheduled make a batch (re-timing a queued one doesn't).
  const wasQueued = new Set(people.filter((c) => c.serverSend || c.gmailSchedule).map((c) => c.id));
  let batched = false;
  const batchNew = () =>
    import("./batchRun")
      .then((b) => b.batchAfterScheduling(useStore.getState().contacts.filter((c) => times.has(c.id) && !wasQueued.has(c.id) && (c.serverSend || c.gmailSchedule)).map((c) => c.id)))
      .catch(() => null);
  let n = 0;
  if (viaCoverage.length) {
    const r = await applySchedule(new Map(viaCoverage.map((c) => [c.id, times.get(c.id)!])));
    n += r.n;
    skipped.push(...r.skipped);
  }
  let note: string | undefined;
  if (viaGmail.length) {
    warmGmail();
    // Already sitting in Gmail's Scheduled folder (scheduled there by hand): never a second one.
    const inGmail = await gmailScheduledOverlap(viaGmail.filter((c) => c.gmailSchedule?.state !== "scheduled")).catch(() => new Map<string, string>());
    for (const c of viaGmail) if (inGmail.has(c.id)) skipped.push(`${c.name} (already in Gmail's Scheduled folder)`);
    const r = await listDraftsAt(
      viaGmail.filter((c) => !inGmail.has(c.id)),
      times,
    );
    n += r.n;
    skipped.push(...r.skipped);
    // Batch N, labelled before the extension moves the drafts to Gmail's Scheduled folder.
    await batchNew();
    batched = true;
    if (r.n && useExtension.getState().features.gmailSchedule) {
      const { startGmailSchedule } = await import("./gmailScheduleRun");
      note = startGmailSchedule(r.n);
    } else if (r.n) note = `${r.n} ready for Gmail at the times you picked, not scheduled there yet: press "Schedule ${r.n} in Gmail" under Scheduled (with the extension's Gmail scheduling on, it happens by itself).`;
  }
  if (!batched && n) await batchNew();
  return { n, skipped, note };
}

/**
 * Write the email again from your template (and AI blanks), in place (owner, 2026-12-03: "bulk draft / re-draft"):
 * a follow-up is rewritten into the same Gmail draft in their thread, a first email gets a fresh draft (Email lab arms
 * re-picked) and its Gmail draft is updated. A time already picked stays; the "To schedule in Gmail" entry points at the
 * new message. Emails already in Gmail's Scheduled folder can't be changed from here (Gmail has no API for it).
 */
export async function redraftEmails(ids: string[], opts: { allowSenior?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<{ ok: string[]; info: string[]; err: string[]; needs: Needs[] }> {
  const out = { ok: [] as string[], info: [] as string[], err: [] as string[], needs: [] as Needs[] };
  const st = useStore.getState();
  const now = Date.now();
  const people = st.contacts.filter((c) => ids.includes(c.id));
  const locked = people.filter((c) => c.gmailSchedule?.state === "scheduled" || (!c.serverSend && c.scheduledAt && Date.parse(c.scheduledAt) > now));
  if (locked.length) out.info.push(`Left alone (already in Gmail's Scheduled folder, edit them in Gmail): ${few(locked)}.`);
  const open = people.filter((c) => !locked.includes(c));
  const followUps = open.filter((c) => (c.status === "sent" || c.status === "followed_up") && c.email);
  const firsts = open.filter((c) => !c.sentAt && (c.status === "new" || c.status === "drafted"));
  const other = open.length - followUps.length - firsts.length;
  if (other) out.info.push(`${other} skipped: nothing to draft (replied, moved on, or no email address).`);
  const total = followUps.length + firsts.length;
  let done = 0;
  const tick = () => opts.onProgress?.(++done, total);
  let fuDone = 0;
  const { draftFollowUp } = await import("./followUpDraft");
  for (const c of followUps) {
    try {
      if (seniorBlocked(c, st.settings, opts.allowSenior)) throw new Error("VP or above without a shared tie");
      await draftFollowUp(useStore.getState().contacts.find((x) => x.id === c.id) ?? c, { mailtoFallback: false });
      fuDone++;
    } catch (e) {
      const msg = (e as Error).message;
      out.err.push(`${c.name}: ${msg}`);
      // No template / Gmail / expired session: the rest would fail the same way.
      if (/template|connect gmail|session expired/i.test(msg)) break;
    }
    tick();
  }
  if (fuDone) out.ok.push(`Redrafted ${fuDone} follow-up${fuDone > 1 ? "s" : ""} in their Gmail threads.`);
  if (firsts.length) {
    const d = await draftFirstEmails(
      firsts.map((c) => c.id),
      { allowSenior: opts.allowSenior, readProfiles: false, onProgress: (x) => opts.onProgress?.(done + x, total) },
    );
    if (d.needs.length) return { ...out, needs: d.needs };
    const notes = draftNotes(d);
    out.err.push(...notes.err);
    out.info.push(...notes.info);
    if (d.drafted.length) {
      const g = await gmailDrafts(d.drafted.map((c) => c.id), { allowSenior: opts.allowSenior });
      out.err.push(...gmailNotes(g).err);
      if (g.ok.length) out.ok.push(`Redrafted ${g.ok.length} first email${g.ok.length > 1 ? "s" : ""}; the Gmail draft${g.ok.length > 1 ? "s were" : " was"} updated.`);
    }
  }
  // Point waiting hand-offs and Coverage's queue at the rewritten draft (Gmail gives an updated draft a new message id).
  const after = useStore.getState().contacts.filter((c) => ids.includes(c.id) && !locked.includes(c));
  const patches: { id: string; patch: Partial<Contact> }[] = [];
  for (const c of after) {
    const d = sendableDraft(c);
    if (!d) continue;
    const fu = pendingFollowUpDraft(c);
    const patch: Partial<Contact> = {};
    if (c.gmailSchedule && (c.gmailSchedule.state === "waiting" || c.gmailSchedule.state === "failed"))
      patch.gmailSchedule = { ...c.gmailSchedule, draftId: d.draftId, messageId: fu?.messageId ?? c.gmailSchedule.messageId, threadId: undefined, state: "waiting", error: undefined, updatedAt: new Date().toISOString() };
    if (c.serverSend && c.serverSend.draftId !== d.draftId) patch.serverSend = { ...c.serverSend, draftId: d.draftId };
    if (Object.keys(patch).length) patches.push({ id: c.id, patch });
  }
  if (patches.length) {
    useStore.getState().updateContacts(patches);
    await syncServer().catch(() => undefined);
  }
  // A rewritten draft is a new Gmail message: put its batch label back on.
  await import("./batchRun").then((b) => b.relabelBatchesFor(after.map((c) => c.id))).catch(() => undefined);
  return out;
}

/**
 * One click for anyone (owner, 2026-11-28: "can't auto-draft & auto-email directly on a contact"): write the first
 * email if there's no draft, put it in Gmail, then schedule it at their next slot. Your rules still hold (verified
 * email, VP+ without a tie, required facts). Returns the lines to show; `needs` = a template wants a fact first.
 */
export async function draftAndSchedule(
  ids: string[],
  opts: { allowSenior?: boolean; allowSmall?: boolean } = {},
): Promise<{ ok: string[]; info: string[]; err: string[]; needs: Needs[]; small?: number }> {
  const out: { ok: string[]; info: string[]; err: string[]; needs: Needs[]; small?: number } = { ok: [], info: [], err: [], needs: [] };
  // Say who can't be scheduled and why, instead of skipping them silently.
  const st0 = useStore.getState();
  const blocked = st0.contacts.filter((c) => ids.includes(c.id)).map((c) => ({ c, why: whyNotSchedulable(c, st0.settings, opts.allowSenior) })).filter((x) => x.why);
  if (blocked.length) out.err.push(`Can't schedule ${blocked.map((x) => `${x.c.name} (${x.why})`).slice(0, 4).join("; ")}${blocked.length > 4 ? ` and ${blocked.length - 4} more` : ""}.`);
  ids = ids.filter((id) => !blocked.some((x) => x.c.id === id));
  if (!ids.length) return out;
  // Cold first emails go out 5 at a time (owner, 2026-12-04: one JPM email went out on its own): 1–4 asks first.
  const small = shortBatch(st0.contacts.filter((c) => ids.includes(c.id)).map((c) => (c.sentAt ? 1 : 0)));
  if (small && !opts.allowSmall) {
    out.small = small;
    out.err.push(`${shortBatchText(small)} Pick ${BATCH_SIZE - small} more on the bank's page or Outreach, or press Schedule anyway.`);
    return out;
  }
  const toDraft = useStore.getState().contacts.filter((c) => ids.includes(c.id) && !c.draft && !c.sentAt).map((c) => c.id);
  if (toDraft.length) {
    // One click straight to the schedule: no stop at LinkedIn here (20-50 s a person); profiles already read are used.
    const d = await draftFirstEmails(toDraft, { ...opts, readProfiles: false });
    if (d.needs.length) return { ...out, needs: d.needs };
    const n = draftNotes(d);
    out.err.push(...n.err);
    out.info.push(...n.info);
  }
  const st = useStore.getState();
  const toGmail = st.contacts.filter((c) => ids.includes(c.id) && c.draft && !c.draft.gmailDraftId).map((c) => c.id);
  if (toGmail.length) {
    const g = await gmailDrafts(toGmail, opts);
    out.err.push(...gmailNotes(g).err);
  }
  const ready = useStore.getState().contacts.filter((c) => ids.includes(c.id) && sendableDraft(c)).map((c) => c.id);
  if (!ready.length) {
    if (!out.err.length && !out.info.length) out.err.push("Nothing to schedule: they need a draft in Gmail and a verified email.");
    return out;
  }
  const s = await scheduleDrafts(ready);
  if (s.overlap.length) out.info.push(`Left out (already in Gmail's Scheduled folder): ${s.overlap.slice(0, 4).join(", ")}`);
  out.ok.push(
    s.mode === "coverage" ? `Scheduled ${s.n}: Coverage sends each at a random time in your send window.` : s.note ?? `${s.n} scheduling in Gmail… at their times. Turn on the extension's "schedule my drafts in Gmail" to have them scheduled in Gmail itself.`,
  );
  return out;
}

/**
 * Coverage's own queued sends → Gmail's Schedule send (owner, 2026-11-29: "scheduled send is still on Coverage vs
 * native in Gmail"). Each keeps its time when that's still ahead (else the next slot), goes on the "To schedule in
 * Gmail" list, and the extension schedules them in Gmail when its switch is on. Returns a line to show.
 */
export async function moveCoverageSendsToGmail(): Promise<string> {
  const st = useStore.getState();
  const queued = st.contacts.filter((c) => c.serverSend);
  if (!queued.length) return "Nothing is queued in Coverage.";
  const times = new Map(queued.map((c) => [c.id, c.serverSend!.sendAt]));
  st.updateContacts(queued.map((c) => ({ id: c.id, patch: { serverSend: undefined } })));
  await syncServer().catch(() => undefined);
  const n = await addToHandoff(useStore.getState().contacts.filter((c) => times.has(c.id)));
  const soon = Date.now() + 5 * 60_000;
  const s2 = useStore.getState();
  s2.updateContacts(
    s2.contacts
      .filter((c) => c.gmailSchedule?.state === "waiting" && times.has(c.id) && Date.parse(times.get(c.id)!) > soon)
      .map((c) => ({ id: c.id, patch: { gmailSchedule: { ...c.gmailSchedule!, at: times.get(c.id)! } } })),
  );
  if (n && useExtension.getState().features.gmailSchedule) {
    const { runGmailSchedule } = await import("./gmailScheduleRun");
    return runGmailSchedule().catch((e) => `${n} are scheduling in Gmail…, but the extension couldn't schedule them: ${(e as Error).message}`);
  }
  return `${n} of ${queued.length} are scheduling in Gmail… at their times. Turn on the extension's Gmail scheduling to put them in Gmail's Scheduled folder.`;
}

/**
 * Why this person can't get a first email scheduled, in words (owner, 2026-11-29: "can't schedule send some emails";
 * the steps used to skip people silently). Undefined = nothing stops it.
 */
export function whyNotSchedulable(c: Contact, s: Settings, allowSenior = false): string | undefined {
  if (c.status === "ignored") return "marked as moved on";
  // pendingSend: the same "on its way" test as every list (a hand-off for an email that already went out doesn't count).
  if (pendingSend(c)) return "already scheduled (see Outgoing)";
  if (c.sentAt && !pendingFollowUpDraft(c)) return `already emailed${c.sentAt ? ` on ${new Date(c.sentAt).toLocaleDateString("en-US", { month: "numeric", day: "numeric" })}` : ""}: their next email is a follow-up (Cold outreach)`;
  if (!c.email) return "no email address";
  if (!emailUsable(c)) return `email not verified (${c.emailSource ?? "unknown source"}): check it with Hunter or use it anyway on their page`;
  if (seniorBlocked(c, s, allowSenior)) return "VP or above without a shared tie (your rule; press Email them anyway on their page, or change it in Settings → Outreach rules)";
  return undefined;
}
