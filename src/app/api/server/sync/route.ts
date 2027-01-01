import { SyncBody as Body } from "@/lib/serverSyncBody";
import { cleanLayout } from "@/lib/textLayout";
import { HttpError, errorResponse } from "@/lib/server/http";
import { DIGEST_DAY, DIGEST_ERR, DIGEST_NOTE, DIGEST_MAIL_NOTE, authAccount, db, dropSends, getSends, putSend, saveAccount, seal, type QueuedSend } from "@/lib/server/accounts";
import { ensureTick, queueSendJob } from "@/lib/server/jobs";
import { ntfyServer } from "@/lib/server/ntfy";
import { channelsOf } from "@/lib/nightChannels";
import { ackHits, readHits } from "@/lib/server/opens";
import { ackTexts, pruneTracked, trackAccount, trackStates } from "@/lib/server/gmailTrack";
import { appliedStatus } from "@/lib/server/applied";
import { alertNewMail } from "@/lib/server/replyAlert";
import { openingsFound } from "@/lib/server/openings";
import { ackSwept, sweepDrafts, sweptList } from "@/lib/server/draftSweep";

/**
 * The dashboard's state for automatic sending: the queue of Gmail drafts to send and when, and what each night's 9 PM
 * WhatsApp text says. Returns what the server has done since (sent / failed sends) for the dashboard to apply.
 */
export async function POST(req: Request) {
  try {
    const a = await authAccount(req, { create: true });
    const b = Body.parse(await req.json());
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: b.tz });
    } catch {
      throw new HttpError(400, `Unknown time zone ${b.tz}.`);
    }
    // A page of opens only (the dashboard draining hits): nothing else is read or written, the queue is left as is.
    if (b.opensOnly) {
      await ackHits(a.id, b.opensAck);
      const { hits: opens, more: moreOpens } = await readHits(a.id, 500);
      return Response.json({ email: a.google?.email ?? null, opens, moreOpens });
    }
    const sends = b.sends;
    if (!sends) throw new HttpError(400, "The send queue is missing.");
    const next = {
      ...a,
      tz: b.tz,
      ...(b.digests ? { digests: Object.fromEntries(Object.entries(b.digests).slice(0, 31)), planAt: new Date().toISOString() } : {}),
      ...(b.people ? { people: b.people } : {}),
      ...(b.meetings ? { meetings: b.meetings } : {}),
      ...(b.track ? { track: b.track } : {}),
      ...(b.handoff ? { handoff: b.handoff, handoffAt: new Date().toISOString() } : {}),
      ...(b.tracking ? { tracking: b.tracking } : {}),
    };
    if (b.textLayout !== undefined) {
      const layout = cleanLayout(b.textLayout);
      if (layout) next.textLayout = layout;
      else delete next.textLayout;
    }
    if (b.taste === null) delete next.taste;
    else if (b.taste) next.taste = b.taste;
    if (b.progress === null) delete next.progress;
    else if (b.progress) next.progress = b.progress;
    if (b.jobRun === null) delete next.jobRun;
    else if (b.jobRun) next.jobRun = b.jobRun;
    if (b.openings === null) delete next.openings;
    else if (b.openings) next.openings = b.openings;
    if (b.applied === null) delete next.applied;
    else if (b.applied) next.applied = b.applied;
    if (b.digestEmail === null) delete next.digestEmail;
    else if (b.digestEmail) next.digestEmail = b.digestEmail;
    if (b.whatsapp === null) delete next.whatsapp;
    else if (b.whatsapp) next.whatsapp = { phone: seal(b.whatsapp.phone), apiKey: seal(b.whatsapp.apiKey) };
    if (b.ntfy === null) delete next.ntfy;
    else if (b.ntfy) next.ntfy = { server: ntfyServer(b.ntfy.server), topic: seal(b.ntfy.topic) };
    if (b.telegram === null) delete next.telegram;
    else if (b.telegram) next.telegram = { token: seal(b.telegram.token), chat: seal(b.telegram.chat) };
    await saveAccount(next);

    await dropSends(a.id, b.ack);
    const have = await getSends(a.id);
    const want = new Map(sends.map((s) => [s.draftId, s]));
    if (want.size && !next.google) throw new HttpError(400, "Connect Gmail for automatic sending first.");
    // Cancel: queued here, no longer wanted (the job finds nothing and does nothing).
    await dropSends(a.id, Object.values(have).filter((s) => s.status === "queued" && !want.has(s.draftId)).map((s) => s.draftId));
    for (const s of want.values()) {
      const cur = have[s.draftId];
      if (cur && (cur.status !== "queued" || cur.sendAt === s.sendAt)) continue;
      const q: QueuedSend = { ...s, status: "queued" };
      await putSend(a.id, q);
      await queueSendJob(req, a.id, s.draftId, s.sendAt);
    }
    if (channelsOf(next).length || next.digestEmail || next.google?.read || next.tracking?.on) await ensureTick(req);

    // Reply tracking: drop texts already read, then check whoever is due (short budget; the hourly tick does the rest).
    let tracking: Awaited<ReturnType<typeof trackStates>> | undefined;
    if (next.google?.read) {
      await ackTexts(a.id, b.trackAck);
      if (b.track) await pruneTracked(a.id, new Set(b.track.map((p) => p.contactId)));
      await alertNewMail(next, req).catch((e: Error) => console.warn(`[reply-alert] ${a.id}: ${e.message.slice(0, 200)}`));
      await trackAccount(next, 20_000, { minGapMs: 5 * 60_000 }).catch(() => 0);
      tracking = await trackStates(a.id);
    }

    // Drafts written in Gmail: the tracking image (≥ 5 min apart; the hourly tick does the rest).
    await ackSwept(a.id, b.sweepAck);
    await sweepDrafts(next, req, { minGapMs: 5 * 60_000, budgetMs: 15_000 }).catch((e: Error) => console.warn(`[sweep] ${a.id}: ${e.message.slice(0, 200)}`));
    const swept = next.tracking?.on ? await sweptList(a.id) : [];

    await ackHits(a.id, b.opensAck);
    const { hits: opens, more: moreOpens } = b.opens ? await readHits(a.id, 500) : { hits: [], more: false };

    const after = await getSends(a.id);
    const [lastDigestEmail, lastDigestDay, lastDigestError, lastDigestNote] = await Promise.all([next.digestEmail ? db().get<string>(DIGEST_MAIL_NOTE(a.id)) : null, db().get<string>(DIGEST_DAY(a.id)), db().get<string>(DIGEST_ERR(a.id)), db().get<string>(DIGEST_NOTE(a.id))]);
    return Response.json({
      email: next.google?.email ?? null,
      whatsapp: !!next.whatsapp,
      ntfy: !!next.ntfy,
      telegram: !!next.telegram,
      calendar: !!next.google?.calendar,
      gmailRead: !!next.google?.read,
      docs: !!next.google?.docs,
      tracking,
      lastDigestDay,
      lastDigestError,
      lastDigestNote,
      lastDigestEmail,
      sends: Object.values(after),
      opens,
      moreOpens,
      swept,
      // Read only when the dashboard pushed its watch list (no extra store call for anyone else).
      openings: b.openings ? await openingsFound(next).catch(() => undefined) : undefined,
      applied: b.applied ? await appliedStatus(next).catch(() => undefined) : undefined,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
