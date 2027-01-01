import { z } from "zod";
import { BoardZ } from "./boardSchema";
import { BOT_TOKEN, CHAT_ID } from "./telegram";

/** Body of POST /api/server/sync (its own module so checks can parse it without the server). */
const Item = z.object({ contactId: z.string().max(200), name: z.string().max(200), email: z.string().max(320).optional(), label: z.string().max(60) });
export const SyncBody = z.object({
  tz: z.string().max(64),
  /** null = turn the 9 PM text off; undefined = leave as is. */
  whatsapp: z.object({ phone: z.string().min(8).max(32), apiKey: z.string().min(3).max(64) }).nullable().optional(),
  /** ntfy push for the 9 PM text (https server; the topic is sealed on the server). null = off; undefined = leave as is. */
  ntfy: z.object({ server: z.string().url().max(200), topic: z.string().min(3).max(64).regex(/^[\w-]+$/) }).nullable().optional(),
  /** Your Telegram bot for the same texts (sealed on the server). null = off; undefined = leave as is. */
  telegram: z.object({ token: z.string().regex(BOT_TOKEN).max(120), chat: z.string().regex(CHAT_ID) }).nullable().optional(),
  /** The daily digest email: minutes after midnight in `tz`. null = off; undefined = leave as is. */
  digestEmail: z.object({ at: z.number().int().min(0).max(1439) }).nullable().optional(),
  digests: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.object({ items: z.array(Item).max(400), queued: z.number().int().min(0) })).optional(),
  /** People today's calendar events are matched against (thank-you reminders). */
  people: z
    .array(
      z.object({
        contactId: z.string().max(200),
        name: z.string().max(200),
        email: z.string().max(320).optional(),
        thankedAt: z.string().max(40).optional(),
        bank: z.string().max(200).optional(),
        linkedin: z.string().max(300).optional(),
        loggedAt: z.string().max(40).optional(),
        /** Replied / met / has a call: a first name alone may match them (calendarMatch.ts). */
        engaged: z.boolean().optional(),
      }),
    )
    .max(600)
    .optional(),
  /** The 9 PM text's "Big banks" message (lib/nightProgress.ts). null = none. */
  progress: z
    .object({
      at: z.string().max(40),
      banks: z
        .array(
          z.object({
            bank: z.string().max(200),
            score: z.number().min(0).max(100).nullable(),
            column: z.string().max(60).optional(),
            chats: z.number().int().min(0).max(9999),
            emailed: z.number().int().min(0).max(9999),
            live: z.number().int().min(0).max(9999),
            app: z.enum(["applied", "open", "closed"]).optional(),
            next: z.string().max(200).optional(),
          }),
        )
        .max(15),
      /** Every bank, for your own text's Banks blocks (lib/textLayout.ts). */
      all: z
        .array(
          z.object({
            bank: z.string().max(200),
            score: z.number().min(0).max(100).nullable(),
            column: z.string().max(60).optional(),
            chats: z.number().int().min(0).max(9999),
            emailed: z.number().int().min(0).max(9999),
            live: z.number().int().min(0).max(9999),
            app: z.enum(["applied", "open", "closed"]).optional(),
            next: z.string().max(200).optional(),
            tier: z.number().int().min(0).max(99).optional(),
            urgency: z.number().min(0).max(200).optional(),
            starred: z.boolean().optional(),
            lastAt: z.string().max(40).optional(),
          }),
        )
        .max(150)
        .optional(),
      /** Everyone you're in touch with, for your own text's Warm block. */
      warm: z
        .array(z.object({ name: z.string().max(200), bank: z.string().max(200), lastAt: z.string().max(40).optional(), owed: z.string().max(20).optional() }))
        .max(300)
        .optional(),
      tips: z.array(z.string().max(300)).max(5),
      week: z.object({ emails: z.number().int().min(0), replies: z.number().int().min(0), chats: z.number().int().min(0) }),
    })
    .nullable()
    .optional(),
  /** Your top 10 banks + teams (lib/taste.ts), kept as `account.taste` for notifications; null = none. */
  taste: z
    .object({
      firms: z
        .array(z.object({ key: z.string().max(200), name: z.string().max(200), teams: z.array(z.string().max(60)).max(20), offices: z.array(z.string().max(40)).max(12).optional() }))
        .max(10),
      offices: z.array(z.string().max(40)).max(12),
    })
    .nullable()
    .optional(),
  /** Your own 9 PM text (lib/textLayout.ts); null = Standard. Checked with cleanLayout on the server. */
  textLayout: z.unknown().optional(),
  /** People whose replies / thank-yous / intros the server watches in Gmail (needs read access). */
  track: z
    .array(
      z.object({
        contactId: z.string().max(200),
        name: z.string().max(200),
        emails: z.array(z.string().email().max(320)).min(1).max(4),
        since: z.string().max(40).optional(),
        hot: z.boolean().optional(),
        knownLast: z.string().max(40).optional(),
      }),
    )
    .max(400)
    .optional(),
  /** The "press Search" reminder: null = off. */
  jobRun: z.object({ lastAt: z.string().max(40).optional(), everyDays: z.number().int().min(1).max(14) }).nullable().optional(),
  /** Opening alerts: what to watch (lib/openingsWatch.ts). null = off; undefined = leave as is. */
  openings: z
    .object({
      summer: z.number().int().min(2024).max(2040),
      sectors: z.array(z.enum(["ib", "pe", "vc", "hf", "am", "quant"])).min(1).max(6),
      offices: z.array(z.string().max(60)).max(40),
      banks: z
        .array(
          z.object({
            key: z.string().min(1).max(200),
            name: z.string().max(200),
            applied: z.boolean().optional(),
            offices: z.array(z.string().max(60)).max(20).optional(),
            people: z.array(z.string().max(80)).max(4).optional(),
          }),
        )
        .max(200),
      boards: z.array(z.object({ key: z.string().min(1).max(200), board: BoardZ })).max(40),
    })
    .nullable()
    .optional(),
  /** "You applied" texts (lib/appliedWatch.ts): your firms and who to tell at each. null = off; undefined = leave as is. */
  applied: z
    .object({
      text: z.boolean(),
      news: z.boolean().optional(),
      banks: z
        .array(
          z.object({
            key: z.string().min(1).max(200),
            name: z.string().max(200),
            applied: z.boolean().optional(),
            people: z.array(z.object({ id: z.string().max(200), name: z.string().max(200), why: z.string().max(40) })).max(8).optional(),
          }),
        )
        .max(300),
    })
    .nullable()
    .optional(),
  /** What each meeting around now was (lib/meetings.ts: read from the emails too, or your answer), so the texts agree. */
  meetings: z.array(z.object({ id: z.string().min(1).max(300), kind: z.enum(["chat", "interview", "screen", "no"]) })).max(200).optional(),
  /** Reply texts the dashboard has read (dropped from the server). */
  trackAck: z.array(z.object({ contactId: z.string().max(200), ids: z.array(z.string().max(100)).max(50) })).max(400).default([]),
  /** Every send the dashboard wants queued. Queued sends missing from this list are cancelled. */
  sends: z
    .array(z.object({ draftId: z.string().min(5).max(200), contactId: z.string().max(200), name: z.string().max(200), step: z.number().int().min(0).max(10), sendAt: z.string().datetime() }))
    .max(400)
    .optional(),
  /**
   * The "to schedule in Gmail" list (lib/handoff.ts): Gmail drafts the extension or Claude in Chrome puts in Gmail's
   * Schedule send. Served to Claude by the connector's emails_to_schedule. undefined = leave as is.
   */
  handoff: z
    .array(
      z.object({
        id: z.string().max(200),
        name: z.string().max(200),
        to: z.string().max(320),
        subject: z.string().max(400),
        draftId: z.string().max(200),
        messageId: z.string().max(200),
        step: z.number().int().min(-1).max(10),
        at: z.string().datetime(),
      }),
    )
    .max(200)
    .optional(),
  /** Read pixel hits only when tracking is on (saves a Redis call per sync). */
  opens: z.boolean().optional(),
  /**
   * Only ack / read pixel hits: no account save, no send queue, no digests, no Gmail tracking. `sends` is ignored (and
   * may be left out), so a page of opens can never cancel queued sends. Without it, `sends` is required.
   */
  opensOnly: z.boolean().optional(),
  /** Pixel hits (`id|at`) the dashboard has stored; dropped from the server. An id can be ~90 chars + "|" + time. */
  opensAck: z.array(z.string().max(200)).max(2000).default([]),
  /** Open tracking on, and whether the server may add the image to drafts you write in Gmail (lib/server/draftSweep.ts). */
  tracking: z.object({ on: z.boolean(), sweep: z.boolean(), skip: z.array(z.string().max(320)).max(500).optional() }).optional(),
  /** Draft-sweep images the dashboard has registered (removed from the server). */
  sweepAck: z.array(z.string().max(200)).max(200).default([]),
  /** Finished sends the dashboard has applied (removed from the server). */
  ack: z.array(z.string().max(200)).max(400).default([]),
}).refine((b) => b.opensOnly === true || b.sends !== undefined, { message: "sends is required unless opensOnly." });
export type SyncBodyIn = z.input<typeof SyncBody>;
