import type { RubricArea } from "./gradeRubric";
export type { RubricArea };

/** Office regions. SF covers the Bay Area (Menlo Park, Palo Alto); LA and Chicago are their own markets. */
export type Region = "SF" | "LA" | "NY" | "CHI" | "Other";

export const REGIONS: { id: Region; short: string; label: string; city: string }[] = [
  { id: "SF", short: "SF", label: "San Francisco / Bay Area", city: "San Francisco" },
  { id: "LA", short: "LA", label: "Los Angeles", city: "Los Angeles" },
  { id: "NY", short: "NY", label: "New York", city: "New York" },
  { id: "CHI", short: "Chicago", label: "Chicago", city: "Chicago" },
  { id: "Other", short: "Other", label: "Other / unassigned", city: "" },
];
export const regionInfo = (r: Region) => REGIONS.find((x) => x.id === r) ?? REGIONS[REGIONS.length - 1];

export type Status =
  | "new"
  | "drafted"
  | "sent"
  | "followed_up"
  | "replied"
  | "call_scheduled"
  | "done"
  | "ignored";

export const STATUS_LABEL: Record<Status, string> = {
  new: "Not contacted",
  drafted: "Drafted",
  sent: "Sent",
  followed_up: "Followed up",
  replied: "Replied",
  call_scheduled: "Call scheduled",
  done: "Done",
  ignored: "Moved on",
};

/** Where a contact lives inside the uploaded workbook, so we can write back. */
export interface CellRef {
  sheet: string;
  row: number;
  cols: Partial<Record<ContactField, number>>;
}

export type ContactField =
  | "name"
  | "email"
  | "position"
  | "location"
  | "team"
  | "linkedin"
  | "status"
  | "comment"
  | "company"
  /** When they were first emailed (lib/contacted.ts). */
  | "contacted"
  /** The latest email or call with them ("Last emailed/contacted"). */
  | "lastContacted"
  /** The "Referral?" checkbox column (lib/checkboxes.ts). */
  | "referral";

export interface HistoryEvent {
  at: string;
  type: "sent" | "followed_up" | "replied" | "drafted" | "note" | "status" | "enriched";
  note?: string;
}

export interface Contact {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  bank: string;
  region: Region;
  /** Where the office came from (lib/officeEvidence.ts). "manual" = you picked it; it is never changed for you. */
  regionSource?: "manual" | "location" | "signature" | "phone" | "profile" | "default";
  /** Office, e.g. "SF", "NY", "Menlo Park" (see locationTeam.ts). */
  location: string;
  /** Coverage group, e.g. "Tech", "Healthcare", "RX", as on the sheet. Blank = not set (see locationTeam.ts#teamOf for inference). */
  team?: string;
  /** How `team` was set when not read from the sheet ("position" etc. = an accepted guess). */
  teamSource?: "sheet" | "position" | "comment" | "headline" | "office" | "manual";
  /** A guessed team the user rejected (✗), so it isn't suggested or counted again. */
  teamRejected?: string;
  position: string;
  email: string;
  emailSource?: "sheet" | "apollo" | "hunter" | "manual" | "gmail";
  emailStatus?: string;
  /**
   * An unverified address you chose to use anyway (lib/emailFind.ts, "Use it anyway"). Counts only while it is still
   * `email`: drafting goes ahead with a warning (outreach.ts#emailUsable); it never makes the address "verified".
   */
  emailAccepted?: string;
  linkedin: string;
  comment: string;
  school?: string;
  headline?: string;
  sheetStatus?: string;
  /** The "Referral?" checkbox as last read from the sheet (undefined = no such column, or free text in it). */
  sheetReferral?: boolean;
  status: Status;
  source: "sheet" | "prospect" | "manual";
  ref?: CellRef;
  templateId?: string;
  draft?: { subject: string; body: string; gmailDraftId?: string; createdAt: string };
  /**
   * A first-email draft you deleted in Gmail without sending (owner, 2026-12-03: "I didn't approve of them getting
   * drafts"): a deletion means no, so they leave your drafts; the text is kept here so the person page can bring it back.
   */
  deletedDraft?: { subject: string; body: string; createdAt: string; deletedAt: string };
  /**
   * Your check of the first-email draft (owner, 2026-12-22: "mark them as 'incorrect' or 'wrong hook' so the correct
   * template can be re-applied later on"): ok = looks good; wrong_hook / incorrect = rewrite it (with `hookId` set to
   * the right one for a wrong hook). Cleared when the draft is written again.
   */
  draftReview?: { verdict: "ok" | "wrong_hook" | "incorrect"; note?: string; at: string };
  /**
   * Why outreach to them ended without a call: their email bounced (wrong address), an auto-reply says they left, or they
   * said no. Bounced / left are set by Gmail sync; a "no" is only suggested until you confirm it (`confirmed`). The desk
   * then needs a new contact (Follow-ups → "Needs a new contact"); `replaced` hides it once handled.
   */
  outcome?: { kind: "bounced" | "left" | "declined" | "no_reply"; at: string; note?: string; confirmed: boolean; replaced?: boolean };
  /** Their phone (from their email signature, or typed), for the call invite. */
  phone?: string;
  /** The call on your calendar (Follow-ups → Schedule calls). */
  call?: { at: string; eventId: string; link: string; invited: boolean };
  /**
   * Chats that happened, found without you logging them (owner, 2026-11-21: two BofA chats counted as one):
   * "calendar" = a past event with them as a guest (`ref` = event id), "thanks" = a thank-you email you sent them
   * after they'd replied (`ref` = Gmail message id). lib/chatEvidence.ts counts them with logged chats by day.
   */
  chatEvidence?: {
    at: string;
    source: "calendar" | "thanks";
    ref: string;
    /** Calendar: Coverage isn't sure it was a chat (To verify asks); not counted until you answer. */
    ask?: true;
    /** Calendar: you said it was a coffee chat. */
    ok?: true;
    /** Thank-you: it thanks them for an interview, so it isn't a chat. */
    about?: "interview";
  }[];
  /** Interviews and HR screeners with them (lib/meetings.ts#interviewLinks): never counted as chats; thank-you within 2 hours. */
  interviews?: import("./meetings").InterviewLink[];
  /** The next follow-up, waiting as a Gmail draft (made from Follow-ups). Stale once `followUps` reaches `step`. */
  followUpDraft?: { gmailDraftId: string; messageId: string; step: number; createdAt: string; /** What went into Gmail (Outreach home check: word for word your template?). */ body?: string; subject?: string };
  /**
   * A Gmail draft the server will send at `sendAt` (api/server). step 0 = the first email, n = follow-up #n.
   * Cleared when the server reports it sent (then status / dates move on) or when it's cancelled.
   */
  serverSend?: { draftId: string; sendAt: string; step: number; queuedAt: string; /** Why it isn't on the first open day (window full, spacing). */ why?: string };
  /**
   * On the "to schedule in Gmail" list (owner, 2026-11-23): a Gmail draft the extension or Claude in Chrome opens and
   * puts in Gmail's own Schedule send at `at`. `scheduled` only once Gmail's Scheduled folder shows it (lib/handoff.ts).
   */
  gmailSchedule?: GmailSchedule;
  /**
   * Nudges you dismissed as wrong (owner, 2026-11-24): their keys (`fu:<step>:<last email day>` for a follow-up,
   * `todoFor`'s key for a reply / thank-you / check-in). A new email either way makes a new key, so it comes back then.
   */
  dismissed?: string[];
  sentAt?: string;
  lastTouchAt?: string;
  /** A send queued in Gmail ("Schedule send") that hasn't gone out yet. Follow-ups are timed from the real send. */
  scheduledAt?: string;
  followUps: number;
  /**
   * Follow-ups the dashboard sent, with the gap since your previous email (days) and when, for the Email lab's
   * "Follow-up gap" / "Follow-up day" results (the planner picks 6, 7 or 8 days and Tue / Wed / Thu at random).
   */
  followUpLog?: { step: number; at: string; gapDays: number }[];
  /** Which follow-up wording each step was drafted with while testing (lib/reapproach.ts); `test` = by the 50/50 split. */
  followUpWording?: { step: number; wording: "current" | "new"; test: boolean }[];
  repliedAt?: string;
  /** The latest email you sent them, replies included (Gmail sync). Check-ins and thank-yous are timed from it. */
  lastEmailedAt?: string;
  /** Their latest email to you (Gmail sync). Newer than `lastEmailedAt` = you owe them a reply. */
  lastHeardAt?: string;
  /**
   * You got back to them outside what the dashboard can see (a text, LinkedIn, an email it missed): "Done by hand" on
   * Bank coverage (owner, 2026-10-28). Settles a thank-you / reply owed up to then, and check-ins count from it.
   */
  handledAt?: string;
  /** Set by hand on Bank coverage: "live" (you're talking, e.g. by text) or "off" (not live whatever the dates say). */
  liveMark?: "live" | "off";
  /** Calendar events that aren't with them ("Not them" on Bank coverage / Calendar): never matched to them again. */
  notEvents?: string[];
  /** They referred you / did what they said they'd do (Follow-ups, /prep). Check-in reminders stop. */
  /** Your mark on the Rolodex (owner, 2026-12-16): "referred" = they referred you / passed your resume along,
   *  "hide" = not a real contact (left out), "show" = keep them even though the rules would leave them out. */
  rolodex?: "referred" | "hide" | "show";
  /** Where you filed them on the Rolodex; beats the automatic sorting (lib/rolodex.ts#circleOf). */
  rolodexAs?: "network" | "interviewer" | "hr";
  /** The address you confirmed the saved name is right for (lib/nameCheck.ts stays quiet until the address changes). */
  nameOk?: string;
  /** Warm follow-up reminders for this person: "on" / "off" beats `settings.warmAlerts` (lib/thinkAbout.ts). */
  warmAlert?: "on" | "off";
  referral?: {
    at: string;
    note?: string;
    /** Who they referred you to (filled when you confirm an intro / referral found in Gmail, or by hand). */
    to?: { name: string; email?: string; contactId?: string }[];
    /** Where it came from: "gmail" (found + confirmed), "sheet" (Referral? ticked; the date is a guess), "manual". */
    source?: "gmail" | "sheet" | "manual";
  };
  /** Someone you were referred to: who referred you and when (owner, 2026-10-22). */
  referredBy?: { contactId?: string; name: string; at: string };
  /** Other addresses they've written from (learned by the server's Gmail tracking: Isaiah iestrella@ → IDeLaCruz@). */
  aliases?: string[];
  /** Addresses you said aren't theirs (Corrections → Email addresses): never learned as an alias again. */
  notAliases?: string[];
  /** What their replies said, found in Gmail (lib/replyTracking.ts + api/replies/classify): suggestions to confirm. */
  signals?: ReplySignal[];
  /**
   * Their latest email's text (quoted history removed, ≤1,500 chars) for Things to think about (app/think): kept from
   * the server's Gmail tracking, or loaded from Gmail on click. `kind` / `needsReply` / `summary` / `later` are the
   * AI's read of it when a model is set up ("reach out in January" → `later`).
   */
  lastReply?: { at: string; messageId: string; threadId?: string; text: string; summary?: string; kind?: string; needsReply?: boolean; later?: string };
  /** The Smart reply you put in Gmail for their email `to` (Gmail message id): writing it again updates that draft. */
  replyDraft?: { gmailDraftId: string; to?: string; at: string };
  /** Their whole email conversation with you, both directions (lib/mailLedger.ts; api/server/conversation). */
  mail?: import("./mailLedger").MailLedger;
  /**
   * "Resolve" on Things to think about (owner, 2026-11-22: "already thanked", "only messaged him to farm contacts"):
   * nothing to do with them until they write again after `at`. Kept out of the page and the 9 PM text.
   */
  resolved?: { at: string; note: string };
  /**
   * Your answer on a chat we weren't sure about (lib/chatEvidence.ts#chatRecords, owner 2026-11-22): day of the chat
   * (YYYY-MM-DD) → "yes" it happened / "no" it didn't. A "check" chat isn't counted until you say yes.
   */
  chatVerdicts?: Record<string, "yes" | "no">;
  /** The AI's read of whether they need anything from you (lib/thinkAbout.ts#hiddenBy; api/think/triage). */
  triage?: import("./thinkAbout").Triage;
  /** Conversations with them (coffee chats, calls, info sessions, emails, in person): notes / transcript and the AI's grade. */
  chats?: ChatLog[];
  /** Their row in the bank tab's Conversation table (lib/conversations.ts): one row per person, written by the app. */
  convRef?: { sheet: string; row: number };
  /** Info sessions where you met them (InfoSession.id + the session's start), newest last. */
  metAt?: { sessionId: string; at: string }[];
  threadId?: string;
  lastMessageId?: string;
  snoozeUntil?: string;
  /**
   * You chose to email this VP+ anyway (owner, 2026-12-01: "trying to email a VP and I can't override"): when you said so.
   * lib/seniority.ts#vpPlusWarning then treats it like an exception tie everywhere (drafts, Gmail, scheduling).
   */
  seniorOk?: string;
  /** Last time Gmail was searched for this person (throttles name lookups). */
  gmailCheckedAt?: string;
  /**
   * Their LinkedIn profile as the user saw it: captured by the bookmarklet from the page the user had open, or pasted.
   * Never fetched by the app itself.
   */
  profile?: { text: string; source: "linkedin" | "paste"; capturedAt: string };
  /** Coffee chat prep generated for this person (see app/prep). */
  prep?: CoffeePrep;
  /** What produced the current draft, for A/B results: the template, the base, the hook, and when. */
  draftMeta?: { templateId: string; baseId: string; hookId?: string; createdAt: string; /** Who a smart mention named. */ mention?: string; /** What on their LinkedIn the first email asks about, with the exact words (lib/tailorFacts.ts). */ tailor?: import("./tailorFacts").TailorPick };
  /** Tags of the emails you sent them, read from Gmail (lib/emailTags.ts); drafts are tagged live. */
  emailTags?: import("./emailTags").EmailTags;
  /** Hook chosen by hand for this person; otherwise it follows their team (lib/hooks.ts). */
  hookId?: string;
  /** Set when the Gmail draft is made: the font it went out in and the arm of each running experiment. Kept on updates. */
  trial?: { at: string; font?: EmailFont; fontSource?: "draft" | "gmail" | "manual"; arms: Record<string, string> };
  history: HistoryEvent[];
}

export interface CoffeePrep {
  generatedAt: string;
  /** 3–4 sentence who-they-are, from the facts given. */
  brief: string;
  /** Roles in order, most recent first (only from the profile text). */
  path: { role: string; org: string; when: string }[];
  commonGround: string[];
  /** The user's 30-second intro, angled at this person. */
  intro: string;
  tailored: { question: string; why: string }[];
  /** Public web results the AI saw (title + link), for checking its claims. */
  sources: { title: string; link: string }[];
  /** Indexes of questions ticked off during the call: "g0", "t2"… */
  asked?: string[];
  notes?: string;
}

/** A sector you're interested in and the sub-verticals inside it, e.g. Tech → Software, Internet. */
export interface PrepInterest {
  sector: string;
  subVerticals: string[];
}

/**
 * A firm info session (app/info-sessions), read from your Google Calendar (id = the event id) or added by hand
 * (id "man_…"). Calendar fields are refreshed on every read; everything below `source` is yours and kept.
 */
export interface InfoSession {
  id: string;
  title: string;
  /** Parsed from the title (lib/infoSessions.ts#parseSessionTitle). */
  firm: string;
  host?: string;
  group?: string;
  /** Your note in the title's parentheses ("must go"). */
  titleNote?: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  link?: string;
  source: "calendar" | "manual";
  /** Did you go? undefined = not marked yet. */
  attended?: boolean;
  /** Contact ids of the people you met there. */
  people: string[];
  /** Names read from your phone captures, waiting for you to confirm (then they become contacts in `people`). */
  pending?: SessionPerson[];
  /** Capture item ids already read into `pending` (so a re-pull doesn't add them twice). */
  captureIds?: string[];
  notes?: string;
  /** When the thank-yous go out: tonight, or next week (a Friday / weekend session's choice). */
  followUp?: { when: "tonight" | "next_week"; decidedAt: string };
  /** 1–5: how useful the session was. */
  rating?: number;
}

/** Someone read from a capture (photo / pasted names), before you confirm them. */
export interface SessionPerson {
  name: string;
  title?: string;
  /** Their firm if the capture said one (defaults to the session's firm). */
  firm?: string;
  email?: string;
  linkedin?: string;
  /** What you noted about them ("talked about TMT, went to UCLA"). */
  note?: string;
  /** From a pasted LinkedIn profile: their office city, school, and the pasted text itself (kept as `contact.profile`). */
  location?: string;
  school?: string;
  profile?: string;
  /** Where it came from: the capture item id, or "manual". */
  from: string;
}

/** Something a banker's reply said or did: an intro (they cc'd someone), a referral, a promise. */
export interface ReplySignal {
  /** "intro:<gmail message id>" or "ai:<gmail message id>". */
  id: string;
  messageId: string;
  threadId?: string;
  at: string;
  kind: "intro" | "referral" | "promise";
  people?: { name: string; email?: string; role?: string }[];
  /** One line: the AI's summary, or what Gmail showed. */
  text: string;
  /** Your first email to the person they introduced (after the intro). */
  youWroteAt?: string;
  status: "new" | "accepted" | "dismissed";
}

export type ConversationKind = "coffee_chat" | "call" | "info_session" | "email" | "in_person" | "other";

export interface ChatLog {
  id: string;
  /** When the call happened. */
  at: string;
  /** What kind of conversation (undefined = coffee chat, the original meaning). */
  kind?: ConversationKind;
  transcript?: string;
  /**
   * Where it came from: a transcript file name ("Zoom transcript.vtt"), "pasted", "log" (the activity log), "doc" (Google
   * Docs), or "spreadsheet" (typed into the Conversation table by hand; re-read on every import, never written back).
   */
  source?: string;
  notes?: string;
  /** Your notes / postmortem doc. */
  docUrl?: string;
  /** How the doc got linked: typed / pasted, a link in the sheet row, or found in your Drive (lib/docMatch.ts). */
  docSource?: "manual" | "sheet" | "drive";
  /** Last Drive search for this chat's doc (searched again after a day while nothing is linked). */
  docCheckedAt?: string;
  /** Several docs could be it: the log page asks which one. */
  docChoices?: { id: string; name: string; url: string }[];
  /** How it felt, in your words ("he was laughing the whole time", "ran 20 min over"): tone a transcript loses. */
  feel?: string;
  grade?: ChatGrade;
}

export interface ChatGrade {
  gradedAt: string;
  /** 0–100 overall. */
  score: number;
  /** "A-", "B+"… */
  letter: string;
  summary: string;
  /** Per-area scores, 1–5, with one line of evidence each. */
  rubric: { area: string; score: number; comment: string }[];
  strengths: string[];
  /** How the call felt (energy, laughter, did it run long) and what that's based on; says so when the text can't tell. */
  toneRead?: string;
  /** Advice the banker gave you directly (kept apart from the coach's own improvements). */
  theirAdvice?: string[];
  improvements: { issue: string; suggestion: string; quote?: string }[];
  /** Things they said they'd do (refer you, intro to someone, send a resume to HR), so you can check in on them. */
  commitments: string[];
  /** What to write in the thank-you note (specific things they said). */
  thankYouPoints: string[];
}

export type BankStatus = "active" | "paused" | "moved_on" | "applied" | "offer";

export interface BankMeta {
  key: string; // `${name}|${region}`
  name: string;
  region: Region;
  status: BankStatus;
  domain?: string;
  deadline?: string;
  notes?: string;
}

export interface Template {
  id: string;
  name: string;
  whenToUse: string;
  subject: string;
  body: string;
  attachResume: boolean;
  kind: "initial" | "follow_up";
  /** Follow-ups only: 1 = first follow-up, 2 = second, … */
  step?: number;
  /** Made in the Email lab (AI-generated or a test variant); shown with a badge until you're happy with it. */
  experimental?: boolean;
  /** Templates sharing a group are A/B variants: drafts alternate between them and replies are compared. */
  variantGroup?: string;
  /** Target share within its variant group (e.g. 80 vs 20). Without weights, variants split evenly. */
  weight?: number;
  /**
   * Facts the email can't be written without (e.g. "their_school" for the non-target template). Drafting stops and asks
   * for them instead of letting the AI paper over a blank.
   */
  requires?: RequiredFact[];
  /** Always use the Original base wording, even while a base A/B test runs (for templates that must read word for word). */
  lockBase?: boolean;
}

export type RequiredFact = "their_school" | "position";

/**
 * A self-run experiment. Font experiments set the Gmail draft's font; custom ones just tag each draft with the arm
 * (e.g. "sent before 9am" vs "after lunch") so replies can be compared.
 */
export interface Experiment {
  id: string;
  name: string;
  kind: "font" | "custom" | "time";
  /** Time arms are hour windows in the recipient's local time; emails are tagged from when they actually went out. */
  /** `weight` = target share (80/20, 70/30); arms without one split evenly. */
  arms: { id: string; label: string; font?: EmailFont; from?: number; to?: number; weight?: number }[];
  /** alternate: each new draft gets the least-used arm (fairest). wave: every draft uses `currentArm` until you switch. */
  mode: "alternate" | "wave";
  currentArm?: string;
  status: "running" | "ended";
  startedAt: string;
  endedAt?: string;
}

/** A {{my_pitch}} sentence for a kind of banker (see lib/hooks.ts). */
export interface EmailHook {
  id: string;
  name: string;
  /** Empty = no hook sentence at all. */
  text: string;
  /** Team words that pick this hook automatically ("tech", "tmt"…). */
  teams: string[];
  /** Used when no other hook matches the contact's team. */
  fallback?: boolean;
}

/**
 * The shared skeleton of every first email: pleasantry, who I am, the ask, and the sign-off. Templates use
 * {{base_opener}} {{base_intro}} {{base_ask}} {{base_close}}, so improving the base improves every template, and
 * several bases can be A/B tested against each other.
 */
export interface EmailBase {
  id: string;
  name: string;
  opener: string;
  intro: string;
  ask: string;
  close: string;
  /** Active bases are used for new drafts; with two or more active, drafts alternate between them (A/B test). */
  active: boolean;
  /** Why this base is written the way it is (shown in the Email lab). */
  notes?: string;
}

export interface Settings {
  profile: {
    name: string;
    school: string;
    year: string;
    major: string;
    email: string;
    phone: string;
    linkedin: string;
    hometown: string;
    signature: string;
    /** 1–2 sentences about your background, used by {{my_pitch}}. */
    pitch: string;
    club: string;
    /** e.g. "Bruin" → "Fellow Bruin". */
    schoolNickname: string;
    /** City your school is in, e.g. "LA". */
    schoolCity: string;
  };
  /** Single-value connections (not rotated). */
  keys: {
    googleClientId: string;
    ntfyTopic: string;
    ntfyServer: string;
    twilioSid: string;
    twilioToken: string;
    twilioFrom: string;
    twilioMessagingServiceSid: string;
    twilioTo: string;
    whatsappPhone: string;
    whatsappApiKey: string;
    /** Your own Telegram bot (lib/telegram.ts): its token, your chat with it, its @name. */
    telegramToken?: string;
    telegramChat?: string;
    telegramBot?: string;
  };
  /** Services that accept several keys. Order = priority; the next key is tried when one is invalid or out of credits. */
  vault: Record<VaultService, ApiKeyEntry[]>;
  /** Which AI provider/model to use for screening + drafting. */
  ai: {
    provider: AiProvider;
    model: string;
    /** Backup models tried in order when the primary hits a rate/quota limit. undefined = pick automatically. */
    fallbacks?: { provider: AiProvider; model: string }[];
    /**
     * The model that writes the blanks in emails (owner, 2026-12-02: cheap models are enough; Settings → Data →
     * "Test models on email drafting"). undefined = the main model. The main chain stays behind it as backup.
     */
    drafting?: { provider: AiProvider; model: string };
    /**
     * The strong model that suggests replies to bankers (lib/replySuggest.ts; owner, 2026-12-26: "calling a smart model").
     * undefined = the strongest one your keys unlock (lib/keys.ts#strongestModel).
     */
    reply?: { provider: AiProvider; model: string };
  };
  /** Warm follow-up reminders: for everyone (undefined) or only the people you turn on (lib/thinkAbout.ts). */
  warmAlerts?: "everyone" | "picked";
  followUp: {
    firstAfterDays: number;
    nextAfterDays: number;
    maxFollowUps: number;
    moveOnAfterDays: number;
    /** Max people "in flight" (drafted/sent/followed up, no reply yet) per bank at once. */
    livePerBank: number;
    /**
     * Follow-up timing (owner, 2026-12-15): days after your last email a follow-up shows as ready to draft (default 5)
     * and is warned about (6); it's due and you're notified on `firstAfterDays` (7). Later follow-ups keep the lead.
     */
    draftFromDays?: number;
    warnFromDays?: number;
    /** Where the "follow-ups due today" alert goes (lib/followUpAlerts.ts). undefined = on for the channels you set up. */
    alerts?: { browser?: boolean; ntfy?: boolean; whatsapp?: boolean; telegram?: boolean };
  };
  prospect: {
    criteria: string;
    queries: string[];
    resultsPerQuery: number;
  };
  enrich: {
    revealPersonalEmails: boolean;
  };
  /** How drafts look in Gmail. */
  emailStyle: {
    font: EmailFont;
    /** Logo under the signature (the image itself is in IndexedDB, blob:logo). Missing = no logo. */
    logo?: { name: string; width: number; link?: string; addedAt: string };
    /**
     * Smart mentions (lib/smartMention.ts): name a good chat at the same bank in first emails / follow-ups.
     * Undefined = on, with chats you rated 6/10 or better.
     */
    smartMentions?: { on: boolean; minRating: number };
  };
  /**
   * Coffee chat prep: the general questions that work for anyone, and the sectors / sub-verticals you're interested in
   * (steer the bank brief's deal search and your "why this bank" answer).
   */
  prep: {
    generalQuestions: string[];
    interests: PrepInterest[];
    /**
     * Your beliefs about what makes a good chat, sent with every AI grade and ranked above the grader's own rubric
     * (undefined = DEFAULT_GRADING_RULES). Grown by "Disagree" on a grade (components/GradingRules.tsx).
     */
    gradingRules?: string[];
    /** The grading rubric (admin setting, /log ⋯ → Grading rubric). Undefined = lib/gradeRubric.ts#DEFAULT_RUBRIC. */
    rubric?: RubricArea[];
  };
  /** Admin mode (Settings → Backup): shows admin-only settings like the grading rubric. A view switch, not a lock: there are no logins. */
  admin?: boolean;
  /** Shared email skeletons (see EmailBase). */
  emailBases: EmailBase[];
  /** Your own email tags (Analytics → Outreach → Your own tags). */
  emailTagRules?: import("./emailTags").TagRule[];
  /** {{my_pitch}} sentences by kind of banker (see lib/hooks.ts). */
  hooks: EmailHook[];
  /** Self-run experiments (Email lab), e.g. which font gets more replies. */
  experiments: Experiment[];
  /** Who you have in common with people (your school, city, hometown, heritage, volunteering) and the senior exceptions. */
  outreach: import("./outreach").OutreachRules;
  /** Your call availability and the reply / invite templates (lib/scheduling.ts). undefined = defaults. */
  scheduling?: import("./scheduling").SchedulingSettings;
  /** Automatic reminders. `whatsappDaily` / `ntfyNight` undefined = on once WhatsApp / an ntfy topic is set (the 9 PM text). */
  /** `openings` undefined = on: a text when a bank on your list opens and you haven't applied (lib/openings.ts). */
  /** `applied` undefined = on: a text when a firm confirms your application, with who to tell (lib/appliedWatch.ts). */
  alerts?: { whatsappDaily?: boolean; ntfyNight?: boolean; openings?: boolean; applied?: boolean; news?: boolean; telegramNight?: boolean };
  /** The daily digest email, from your own Gmail to you (lib/digestEmail.ts). Off until you turn it on. `at` = "21:30", your time. */
  digestEmail?: { on: boolean; at: string };
  /**
   * This browser's account on the dashboard's server (api/server): random id + secret token, made in the browser.
   * The server keeps Gmail access (to send queued drafts) and the 9am WhatsApp text for it. Never exported.
   */
  server?: { id: string; token: string; email?: string; connectedAt?: string };
  /**
   * How drafts made on Follow-ups go out: "coverage" = the server sends them at each person's slot (needs `server`);
   * "gmail" = you open each draft and use Gmail's Schedule send (the Gmail API can't schedule for you).
   * undefined = gmail (owner, 2026-11-29: scheduled emails live in Gmail's own Scheduled folder by default).
   */
  sendMode?: "coverage" | "gmail";
  /**
   * The browser agent (Agent page, extension test build; owner 2026-12-02: "an actual Claude in Chrome harness").
   * Providers are the extension's ids (agentRun.ts#extProviderOf). `gmail`: how Gmail's Schedule send is done:
   * "script" = the fixed steps only, "fallback" (default) = the script, and the agent when the script can't, "agent" = the agent reads the screen every time.
   */
  agent?: {
    model?: { provider: "anthropic" | "openai" | "google" | "deepseek" | "qwen" | "glm" | "compatible"; model: string };
    vision?: { provider: "anthropic" | "openai" | "google" | "deepseek" | "qwen" | "glm" | "compatible"; model: string };
    see?: "auto" | "always";
    gmail?: "script" | "fallback" | "agent";
  };
  /** Find people: your last setup (app/find, owner 2026-11-29: "the second time, ask \"use existing settings?\""). */
  findPeople?: { banks: Record<string, Record<string, number>>; levels: import("./peopleSearch").Seniority[]; verify: boolean; findEmails: boolean; watch?: boolean; at: string };
  /** When sends go out (lib/sendWindow.ts). undefined = 9–11 AM the recipient's time, weekdays. */
  sendWindow?: import("./sendWindow").SendWindow;
  /**
   * Suggested follow-up times (lib/sendTiming.ts). `off` = random times in the send window; `wide` = also test Mondays,
   * Fridays and 1–3 PM; `wording` = test the "something new" follow-ups against yours (lib/reapproach.ts).
   */
  timing?: { off?: boolean; wide?: boolean; wording?: boolean };
  /** Open tracking: `on` adds an invisible image to emails Coverage makes (lib/trackingActions.ts). undefined = off. */
  tracking?: {
    on?: boolean;
    /** When it was last turned on: only emails Coverage puts in Gmail after this carry the image (owner, 2026-12-03). */
    since?: string;
    /** "Send yourself a test": the test email's tracked id and when it was made. */
    test?: { id: string; at: string };
    /** Also add the image to drafts you write in Gmail (the server's draft sweep). undefined = on (owner, 2026-12-13). */
    sweep?: boolean;
  };
  /**
   * How often Coverage checks Gmail, your calendar and the server in the background (owner, 2026-11-23: "run on a
   * schedule (or manual if they press it)"). undefined = every 6 hours. lib/backgroundJobs.ts.
   */
  syncEvery?: "manual" | "2h" | "6h" | "24h";
  /** You share your numbers on Comparison (lib/compareRun.ts). The server's own record decides; this says whether to ask it. */
  shareCompare?: boolean;
  /** Your own 9 PM text (lib/textLayout.ts). Undefined = the Standard text. */
  textLayout?: import("./textLayout").TextLayout;
  /** Your checklists on Reminders (components/Checklists.tsx). undefined = never opened (the firm list is started then). */
  checklists?: Checklist[];
  /** Guided setup's answers (app/start, lib/onboarding.ts): your year, each recruiting cycle, work authorization. */
  recruiting?: import("./onboarding").RecruitingProfile;
  /** Setup / tour progress. undefined on a new, empty account = Coverage opens the setup. */
  onboarding?: {
    doneAt?: string;
    skippedAt?: string;
    /** Finished the tour. */
    tourAt?: string;
    /** Closed the tour before the end (the reminder stays until it's finished or hidden). */
    tourClosedAt?: string;
    /** Hid the "take the tour" / "finish setting up" reminder. */
    nudgeHidden?: boolean;
    checklistHidden?: boolean;
    /** Section tours finished (components/Tour.tsx TOURS id → when). */
    tours?: Record<string, string>;
    /** Where you left each tour (index of the stop), so "Continue" picks up there. */
    tourStep?: Record<string, number>;
    /** The real tests the tours ask for: a draft in your own Gmail, a WhatsApp text to your phone. */
    tests?: { draft?: string; draftId?: string; text?: string };
    /** Setup in progress, saved on every step (owner, 2026-11-30: leave and come back where you were). */
    draft?: { answers: import("./onboarding").SetupAnswers; step: number; at: string };
  };
  /** Gmail labels Coverage keeps in step with your tracker (lib/gmailLabels.ts; /labels). undefined = off. */
  labels?: GmailLabelSettings;
}

/** A list of things to tick off (owner, 2026-11-30: each firm's applications). `on` = show what's left on To-do. */
export interface Checklist {
  id: string;
  title: string;
  on: boolean;
  /** `done` = when it was ticked. */
  items: { id: string; label: string; done?: string }[];
}

export interface GmailLabelSettings {
  /** Outreach/Sent - waiting · Replied · Moved on · Bounced on each person's threads. */
  state: boolean;
  /** IB/<office>, IB/<office>/Bank/<bank>, IB/<office>/Group/<team>. */
  office: boolean;
  /** IB/Bank/<bank> on every email with that bank: bankers' threads and drafts, and application emails. undefined = on. */
  bank?: boolean;
  /** Bank label names seen in your Gmail (IB/Bank/…, IB/SF/Bank/…), so links from Coverage open the label you have. */
  known?: string[];
  /** Outreach batches (lib/outreachBatches.ts), newest first (≤ 40): each bulk schedule gets "Outreach/Batch N". */
  batches?: OutreachBatch[];
  /** The last batch number used (numbers never repeat, even after a batch is dropped from the list). */
  batchSeq?: number;
  /** SEND NOW / HOLD - desk full / CHECK - email or role on each unsent Gmail draft (lib/gmailLabels.ts#ACTION). undefined = on. */
  action?: boolean;
  /** The action label Coverage itself put on each person's email (contact id → label). Only these are ever taken off:
   *  an action label you put on by hand (you already use HOLD - desk full) stays. */
  applied?: Record<string, string>;
  /** Apply on every Sync, when Gmail's label permission was granted in this tab. */
  auto: boolean;
  /** Recent runs, newest first (≤ 5), so one can be undone. */
  log?: { at: string; changes: { threadId: string; draftId?: string; messageId?: string; contactId: string; name: string; add: string[]; remove: string[]; why?: string; undone?: boolean }[] }[];
}

/** One email in an outreach batch: the Gmail draft it was scheduled from (and its message / thread once read). */
export interface BatchItem {
  contactId: string;
  name: string;
  bank: string;
  draftId: string;
  /** 0 = first email, n = follow-up #n. */
  step: number;
  messageId?: string;
  threadId?: string;
}

/**
 * The emails one bulk schedule put out (owner, 2026-12-04: "for every bulk select & email batch that I send, tag them with
 * a batch number" so a batch can be audited on its own). Labelled "Outreach/Batch <n>" in Gmail; the label is
 * temporary: "Remove label" deletes it once you've reviewed the batch.
 */
export interface OutreachBatch {
  n: number;
  at: string;
  kind: "first" | "follow_up" | "mixed";
  items: BatchItem[];
  /** When the label went on in Gmail (unset = not yet: needs Gmail's label permission in a tab). */
  labeledAt?: string;
  /** Emails the label couldn't be put on (sent or deleted before it could be found). */
  unlabeled?: number;
  reviewedAt?: string;
  /** You removed the label from Gmail. */
  removedAt?: string;
}

/**
 * Open tracking data (store `tracking`): the account's pixel key + the site that serves pixels (cached from
 * api/server/pixel), every tracked email (synced one doc each, `tm:<id>`), and which recipient domains are on Google
 * mail (`mx`, for reading Gmail image-proxy opens).
 */
export interface TrackingState {
  key?: string;
  base?: string;
  /** The server account (`settings.server.id`) the key belongs to: a new account needs a new key. */
  account?: string;
  messages: import("./opens").TrackedMessage[];
  mx: Record<string, "google" | "other">;
}

export interface Prospect {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  bank: string;
  title: string;
  snippet: string;
  linkedin: string;
  source: "google" | "apollo" | "linkedin";
  verdict?: "match" | "maybe" | "no";
  score?: number;
  position?: string;
  team?: string;
  school?: string;
  location?: string;
  region?: Region;
  reasons?: string;
}

export interface WorkbookMeta {
  fileName: string;
  loadedAt: string;
  sheetNames: string[];
  hasHandle: boolean;
  /** File.lastModified when we last read or wrote it; used to detect edits made outside the app. */
  lastModified?: number;
}

/** Snapshot of workbook cells for display (values as strings). */
export interface SheetSnapshot {
  name: string;
  rows: number;
  cols: number;
  cells: Record<string, { v: string; link?: string }>; // key "r:c" (1-based)
  /** How the tab looks in Excel, so the grid can match it. Missing on snapshots from before formatting was read. */
  format?: SheetFormat;
}

/** Cell look, CSS-ready. Colors are "#rrggbb". */
export interface CellStyle {
  bg?: string;
  fg?: string;
  b?: 1;
  i?: 1;
  u?: 1;
  /** Font size in points. */
  sz?: number;
  al?: "left" | "center" | "right";
  va?: "top" | "middle" | "bottom";
  wrap?: 1;
  /** Borders present: any of "t", "r", "b", "l", with a color. */
  bd?: { sides: string; color: string };
}

export interface SheetFormat {
  /** Bump when the reader changes, so older snapshots get re-read. */
  version: number;
  /** Distinct styles; `cellStyle` points into this list. */
  styles: CellStyle[];
  cellStyle: Record<string, number>;
  /** Column widths and row heights in CSS px (only where set). */
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
  /** Merged ranges as [top, left, bottom, right] (1-based, inclusive). */
  merges: [number, number, number, number][];
  hiddenCols: number[];
  hiddenRows: number[];
}

/** "jev" = TypeSafe's Jev judgment model (picks from options; job review + dropdowns, 2026-10-26). */
export type VaultService = "apollo" | "hunter" | "serper" | "brave" | "jev" | "ai";

export type AiProvider = "anthropic" | "openai" | "google" | "deepseek" | "glm" | "gateway" | "custom";

export const AI_PROVIDERS: Record<AiProvider, { label: string; keyHint: string; defaultBaseURL?: string; suggested: string[]; docs: string }> = {
  anthropic: { label: "Anthropic (Claude)", keyHint: "sk-ant-…", suggested: ["claude-sonnet-5", "claude-haiku-4-5", "claude-opus-5-5"], docs: "https://console.anthropic.com/settings/keys" },
  openai: { label: "OpenAI (GPT)", keyHint: "sk-…", suggested: [], docs: "https://platform.openai.com/api-keys" },
  google: { label: "Google (Gemini)", keyHint: "AIza…", suggested: [], docs: "https://aistudio.google.com/apikey" },
  deepseek: { label: "DeepSeek", keyHint: "sk-…", suggested: ["deepseek-chat"], docs: "https://platform.deepseek.com/api_keys" },
  glm: { label: "GLM (Z.ai / Zhipu)", keyHint: "Z.ai API key", defaultBaseURL: "https://api.z.ai/api/paas/v4", suggested: ["glm-5.3", "glm-5.3-flash"], docs: "https://z.ai/manage-apikey/apikey-list" },
  gateway: { label: "Vercel AI Gateway (any model)", keyHint: "AI Gateway key", suggested: ["anthropic/claude-sonnet-5"], docs: "https://vercel.com/docs/ai-gateway" },
  custom: { label: "Other OpenAI-compatible", keyHint: "API key", suggested: [], docs: "" },
};

export interface ApiKeyEntry {
  id: string;
  value: string;
  label?: string;
  addedAt: string;
  checkedAt?: string;
  ok?: boolean;
  note?: string;
  /** AI entries only. */
  provider?: AiProvider;
  baseURL?: string;
  models?: string[];
}

/** Font choices matching Gmail's own font menu (same CSS stacks Gmail writes). */
export const EMAIL_FONTS = {
  garamond: { label: "Garamond", css: "garamond,\"times new roman\",serif" },
  sans: { label: "Sans Serif (Gmail default)", css: "arial,sans-serif" },
  serif: { label: "Serif (Times)", css: "\"times new roman\",serif" },
  georgia: { label: "Georgia", css: "georgia,serif" },
  verdana: { label: "Verdana", css: "verdana,sans-serif" },
  trebuchet: { label: "Trebuchet", css: "\"trebuchet ms\",sans-serif" },
  tahoma: { label: "Tahoma", css: "tahoma,sans-serif" },
} as const;
export type EmailFont = keyof typeof EMAIL_FONTS;

export interface GmailSchedule {
  /** Gmail draft id and its message id. */
  draftId: string;
  messageId: string;
  /** The draft's thread (the extension opens #drafts/<threadId>); filled in when the extension is asked to schedule it. */
  threadId?: string;
  subject: string;
  /** 0 = first email, n = follow-up #n, -1 = a check-in. */
  step: number;
  /** When it should go out (the send slot). */
  at: string;
  state: "waiting" | "scheduled" | "failed";
  error?: string;
  updatedAt: string;
}
