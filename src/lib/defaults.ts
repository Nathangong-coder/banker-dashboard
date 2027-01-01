import type { EmailBase, PrepInterest, Settings, Template } from "./types";
import { DEFAULT_HOOKS } from "./hooks";
import { DEFAULT_OUTREACH_RULES, OUTREACH_EXPERIMENTS, TRACKING_EXPERIMENT } from "./outreach";

const CRITERIA_GROUPS = `1) ROLE: Works in investment banking at the target bank, in a Technology coverage group (Tech / TMT / Technology, Media & Telecom) anywhere, OR is a Generalist banker based in New York. EXCLUDE anyone in a Healthcare group.

2) BACKGROUND: Graduated from a University of California campus (UCLA, UC Berkeley, UC San Diego, UC Irvine, UC Davis, UC Santa Barbara, UC Santa Cruz, UC Riverside, UC Merced), OR is originally from Washington State (e.g. high school in WA, University of Washington, grew up in Seattle/Bellevue/etc.).

3) LOCATION: Currently lives/works in California or New York.`;

export const DEFAULT_CRITERIA = `Include a person ONLY if ALL FOUR groups are satisfied:

${CRITERIA_GROUPS}

4) SENIORITY (current role): Analyst, Associate, Senior Associate or Vice President. Director / Executive Director / Principal are OK but score lower. EXCLUDE Managing Directors, Heads, Group Heads, Global Heads and Partners, unless they went to UCLA / UCLA Anderson or are from Seattle / Washington.

If the profile snippet is missing information needed to confirm a group, answer "maybe" rather than "no" unless another group clearly fails.`;

/** The criteria before the seniority rule; replaced by the store migration if never edited. */
export const LEGACY_CRITERIA_V1 = `Include a person ONLY if ALL THREE groups are satisfied:

${CRITERIA_GROUPS}

If the profile snippet is missing information needed to confirm a group, answer "maybe" rather than "no" unless another group clearly fails.`;

/** Kept well under Google's 32-word query limit (longer queries get silently truncated). */
export const DEFAULT_QUERIES = [
  `site:linkedin.com/in "{bank}" "investment banking" (technology OR TMT) (UCLA OR Berkeley OR UCSD OR UCI OR "UC Davis" OR UCSB)`,
  `site:linkedin.com/in "{bank}" "investment banking" generalist "New York" (UCLA OR Berkeley OR UCSD OR "University of California")`,
  `site:linkedin.com/in "{bank}" "investment banking" ("University of Washington" OR Seattle OR Bellevue)`,
];

/** v1 defaults, replaced automatically by the store migration if the user never edited them. */
export const LEGACY_QUERIES_V1 = [
  `site:linkedin.com/in "{bank}" "investment banking" ("technology" OR "TMT" OR "tech") ("UCLA" OR "Berkeley" OR "UC San Diego" OR "UC Irvine" OR "UC Davis" OR "UC Santa Barbara" OR "University of California")`,
  `site:linkedin.com/in "{bank}" "investment banking" "generalist" "New York" ("UCLA" OR "Berkeley" OR "UC San Diego" OR "UC Irvine" OR "UC Davis" OR "University of California")`,
  `site:linkedin.com/in "{bank}" "investment banking" ("University of Washington" OR "Seattle" OR "Bellevue" OR "Washington State")`,
];

/** Rough Google word count ("site:x", quoted phrases' words, and OR all count). */
export function queryWordCount(q: string, bank = "Perella Weinberg Partners") {
  return q.replaceAll("{bank}", bank).split(/[\s()"]+/).filter(Boolean).length;
}

/** Sectors and sub-verticals for the bank brief (Settings → Profile, /prep). The owner's: Tech software and internet. */
export const DEFAULT_INTERESTS: PrepInterest[] = [{ sector: "Tech", subVerticals: ["Software", "Internet", "Vertical software"] }];

/** Coffee chat questions that work with any banker (edited on the prep page). */
/**
 * The owner's view of a good coffee chat (2026-10-20), sent with every AI grade above the built-in rubric. Settings keep
 * their own copy once edited (`settings.prep.gradingRules`); "Disagree" on a grade adds to it.
 */
export const DEFAULT_GRADING_RULES = [
  "The best chats run long and get personal. When the banker engages in personal conversation (life, school, hobbies, stories), that is a strength: never suggest capping, shortening or steering away from it.",
  "Judge the chat by how the banker reacted (laughing, telling stories, going over time, offering help unprompted) more than by whether a checklist of questions got asked.",
];

export const DEFAULT_GENERAL_QUESTIONS = [
  "How did you end up in banking, and what made you pick this firm?",
  "What does a typical week look like for you right now?",
  "What's been the most interesting deal or project you've worked on?",
  "What do you think makes an analyst stand out in their first year?",
  "Looking back, what do you wish you'd known when you were recruiting?",
];

const INTRO = `My name is {{my_name}}, I'm a {{my_major}} student at {{my_school}}, and I am very interested in pursuing investment banking. {{my_pitch}}`;
const ASK = `I know that as a {{position}}, you must place a lot of value on your time, but if you are available, would you be open to having a call sometime this week or next week to talk about your career? If so, I can send my availability, and I've attached my resume for your reference.`;
const CLOSE = `Thank you so much for your time, and I hope we get a chance to connect!

Sincerely,
{{my_first_name}}`;

/** The owner's original wording, unchanged: the control in any A/B test. */
export const ORIGINAL_BASE: EmailBase = {
  id: "base_original",
  name: "Original",
  opener: "I hope this email finds you well!",
  intro: INTRO,
  ask: ASK,
  close: CLOSE,
  active: true,
  notes: "Your wording from the template doc. Keep it as the control while you test alternatives.",
};

/**
 * A tighter challenger, built on what tends to get busy people to reply: short enough to read on a phone (about 90
 * words with a hook), one specific low-cost ask with a time box and a window, an easy "yes" (you adapt to them), and
 * no hedging about their time, which reads as filler. Reference to them comes from the template's hook, not the base.
 */
export const CONCISE_BASE: EmailBase = {
  id: "base_concise",
  name: "Concise (15-min ask)",
  opener: "",
  intro: "I'm {{my_name}}, a {{my_major}} student at {{my_school}} recruiting for {{field}}. {{my_pitch}}",
  ask: "Would you have 15 minutes for a quick call in the next week or two? I'd love to hear how you got to {{bank}} and what your work looks like day to day. I'm happy to work around your schedule, and I've attached my resume for context.",
  close: `Thank you for your time!

Sincerely,
{{my_first_name}}`,
  active: false,
  notes: "Shorter, one concrete 15-minute ask with a time window, no apology for their time. Test it against Original.",
};

/**
 * The 3-paragraph email (consolidated 10/1/2026; the Original had 5): intro + tech hook, then one hook + the ask, then
 * the close. The ask and close are the E1 / E2 experiment arms (lib/outreach.ts), so they live in placeholders.
 */
export const THREE_PARAGRAPH_BASE: EmailBase = {
  id: "base_3p",
  name: "3 paragraphs (10/1)",
  opener: "I hope your week is going well!",
  intro: "My name is {{my_name}}, I'm a {{my_major}} student at {{my_school}} interested in {{field}}. {{my_pitch}}",
  ask: "{{outreach_ask}}",
  close: `{{outreach_close}}

Sincerely,
{{my_first_name}}`,
  active: true,
  notes: "The current wording (docs/outreach-rules.md). The ask and close rotate through experiments E1 and E2.",
};

export const DEFAULT_BASES: EmailBase[] = [THREE_PARAGRAPH_BASE, { ...ORIGINAL_BASE, active: false }, CONCISE_BASE];

/** The base's literal texts, for converting templates that still spell the base out word for word. */
export const BASE_PLACEHOLDERS = { opener: "{{base_opener}}", intro: "{{base_intro}}", ask: "{{base_ask}}", close: "{{base_close}}" } as const;

export const DEFAULT_SETTINGS: Settings = {
  profile: {
    name: "",
    school: "",
    year: "",
    major: "",
    email: "",
    phone: "",
    linkedin: "",
    hometown: "",
    signature: "",
    pitch: "",
    club: "",
    schoolNickname: "",
    schoolCity: "",
  },
  keys: {
    googleClientId: "",
    ntfyTopic: "",
    ntfyServer: "https://ntfy.sh",
    twilioSid: "",
    twilioToken: "",
    twilioFrom: "",
    twilioMessagingServiceSid: "",
    twilioTo: "",
    whatsappPhone: "",
    whatsappApiKey: "",
  },
  vault: { apollo: [], hunter: [], serper: [], brave: [], jev: [], ai: [] },
  ai: { provider: "anthropic", model: "claude-sonnet-5" },
  followUp: {
    firstAfterDays: 7,
    nextAfterDays: 7,
    maxFollowUps: 2,
    moveOnAfterDays: 7,
    livePerBank: 2,
  },
  prospect: {
    criteria: DEFAULT_CRITERIA,
    queries: DEFAULT_QUERIES,
    resultsPerQuery: 20,
  },
  enrich: {
    revealPersonalEmails: false,
  },
  emailStyle: { font: "sans" },
  prep: { generalQuestions: DEFAULT_GENERAL_QUESTIONS, interests: DEFAULT_INTERESTS, gradingRules: undefined },
  emailBases: DEFAULT_BASES,
  hooks: DEFAULT_HOOKS,
  experiments: [...OUTREACH_EXPERIMENTS, TRACKING_EXPERIMENT],
  outreach: DEFAULT_OUTREACH_RULES,
};

/*
 * Starter templates, adapted from a real IB networking playbook ("Follow up Templates.docx").
 * Wording is kept verbatim; only the blanks became placeholders:
 *   NAME (greeting) → {{first_name}}, NAME (sender / sign-off) → {{my_name}}, FIRM → {{bank}},
 *   POSITION → {{position}}, SCHOOL → {{their_school}}, CLUB → {{my_club}}, HOMETOWN → {{my_hometown}},
 *   CITY → {{their_city}}, the sender's school/major/background → {{my_school}} / {{my_major}} / {{my_pitch}}.
 * Things only the recipient's profile can tell us (their high school, shared major) are [[AI: …]] slots.
 */
const OPEN = "{{base_opener}}";
const personal = (hook: string) => `Hi {{first_name}},

${OPEN} {{base_intro}}

${hook}

{{base_ask}}

{{base_close}}`;

/** Every first email under the outreach rules: subject and hook picked per person (lib/outreach.ts#composeOutreach). */
export const OUTREACH_TEMPLATE: Template = {
  id: "tpl_outreach",
  name: "Outreach rules (3 paragraphs)",
  whenToUse:
    "Every first email. Picks the subject and the one hook from their school / background / seniority (Fellow Bruin, UC, LA, California, Chinese, Washingtonian, volunteer, standard) and runs experiments E1–E4.",
  kind: "initial",
  attachResume: true,
  subject: "{{outreach_subject}}",
  body: `Hi {{first_name}},

{{base_opener}} {{base_intro}}

{{outreach_hook}} {{base_ask}}

{{base_close}}`,
};

export const DEFAULT_TEMPLATES: Template[] = [
  OUTREACH_TEMPLATE,
  {
    id: "tpl_standard",
    name: "Standard",
    whenToUse: "Default for analysts and associates when there's no specific shared connection.",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student Seeking to Connect",
    body: `Hi {{first_name}},

{{base_opener}} My name is {{my_name}}, I'm a student at {{my_school}} majoring in {{my_major}}, and I wanted to reach out to you because I'm interested in learning more about {{field}} at {{bank}}.

{{base_ask}}

{{base_close}}`,
  },
  {
    id: "tpl_senior",
    name: "VP / MD and above",
    whenToUse: "Senior bankers (Vice President, Director, Managing Director, Partner, Head, Chairman) with no specific shared connection.",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student Seeking to Connect",
    body: `Hi {{first_name}},

{{base_opener}} My name is {{my_name}}, I'm a student at {{my_school}} majoring in {{my_major}}, and I wanted to reach out to you because I'm interested in learning more about {{field}} at {{bank}}.

So far, I've spoken to a number of analysts and associates, but I wanted to reach out to you specifically, because given your position as a {{position}}, I felt that you would have a longer term view on the industry and differentiated insights into the merits of a long term career in {{field}}.

{{base_ask}}

{{base_close}}`,
  },
  {
    id: "tpl_same_school",
    name: "Same-school alum (e.g. UCLA)",
    whenToUse: "Contact went to the same university as me for undergrad.",
    kind: "initial",
    attachResume: true,
    subject: "Fellow {{my_school_nickname}} Seeking to Connect",
    body: personal(
      "Seeing as how you also went to {{my_school}}, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at {{bank}} after graduation.",
    ),
  },
  {
    id: "tpl_bschool",
    name: "Business-school alum (e.g. Anderson)",
    whenToUse: "Contact went to my university's business/grad school (e.g. UCLA Anderson MBA).",
    kind: "initial",
    attachResume: true,
    subject: "Fellow {{my_school_nickname}} Seeking to Connect",
    body: personal(
      "Seeing as how you also went to {{my_school}}, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at {{bank}} after graduating from {{their_school}}.",
    ),
  },
  {
    id: "tpl_club",
    name: "Club alum",
    whenToUse: "Contact was a member of the same student club/organization as me.",
    kind: "initial",
    attachResume: true,
    subject: "{{my_club}} Student Seeking to Connect",
    body: `Hi {{first_name}},

{{base_opener}} My name is {{my_name}}, I'm a {{my_school}} student and {{my_club}} member majoring in {{my_major}}, and I wanted to reach out to you because I'm interested in learning more about {{field}} at {{bank}}.

Seeing as how you were a member of {{my_club}} when you were an undergrad, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at {{bank}} after graduating from {{my_school}}.

{{base_ask}}

{{base_close}}`,
  },
  {
    id: "tpl_uc",
    name: "UC alum",
    whenToUse: "Contact went to a different University of California campus (Berkeley, UCSD, UCI, UC Davis, UCSB, etc.).",
    kind: "initial",
    attachResume: true,
    subject: "Fellow UC Student Seeking to Connect",
    body: personal(
      "Seeing as how you also went to a UC, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at {{bank}} after graduating from {{their_school}}.",
    ),
  },
  {
    id: "tpl_local_uni",
    name: "Same-city university alum (e.g. LA schools)",
    whenToUse: "Contact went to another college in my school's city (e.g. LMU, Pepperdine, Occidental for LA). USC has its own template.",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student Seeking to Connect",
    body: personal(
      "Seeing as how you also went to college in {{my_school_city}}, I wanted to reach out to you specifically to hear more about your journey and how you found yourself at {{bank}} after graduating from {{their_school}}.",
    ),
  },
  {
    id: "tpl_usc",
    name: "USC alum",
    whenToUse: "Contact went to USC (our crosstown school).",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student Seeking to Connect",
    body: personal(
      "Seeing as how you attended USC, I was hoping to learn more about what it was like coming from {{my_school_city}} to {{their_city}} to pursue a career in {{field}}, and I wanted to reach out to you specifically to learn more about your experience given the close relationship between our schools.",
    ),
  },
  {
    id: "tpl_hometown",
    name: "Hometown",
    whenToUse: "Contact is from my hometown / home state (e.g. Washington).",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student from {{my_hometown}} Seeking to Connect",
    body: personal(
      "While looking through your profile, I noticed that you were from {{my_hometown}}, and being from {{my_hometown}} myself, I thought it would be great to speak with someone else from my hometown.",
    ),
  },
  {
    id: "tpl_high_school",
    name: "Hometown (same high school area)",
    whenToUse: "Contact went to a high school in my hometown area (their high school is visible on their profile).",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student from {{my_hometown}} Seeking to Connect",
    body: personal(
      "While looking through your profile, I noticed that you went to [[AI: the contact's high school, from their profile or my notes]], and being from {{my_hometown}} myself, I thought it would be great to speak with someone else from my hometown.",
    ),
  },
  {
    id: "tpl_non_target",
    name: "Non-target school",
    whenToUse: "Contact went to a non-target school (not traditionally recruited by investment banks), especially NY bankers.",
    kind: "initial",
    attachResume: true,
    subject: "{{my_school}} Student Seeking to Connect",
    // The owner's template, word for word: it only works with the recipient's actual university, so that's required.
    requires: ["their_school", "position"],
    lockBase: true,
    body: personal(
      "Seeing as how you studied at {{their_school}} and I'm currently at {{my_school}}, I wanted to reach out to you specifically to hear about your experiences coming from a school that isn't traditionally targeted by investment banks. Given that I also attend a non-target, I was hoping to gain some insight into how you overcame that hurdle and got to where you are today.",
    ),
  },
  {
    id: "tpl_major",
    name: "Same major",
    whenToUse: "Contact studied the same major as me (e.g. applied math) and nothing more specific applies.",
    kind: "initial",
    attachResume: true,
    subject: "Fellow [[AI: the major we share, short form, e.g. Applied Math]] Major Seeking to Connect",
    body: personal(
      "Seeing as how you also majored in [[AI: the major we share; if we share anything else (school, club, hometown), add it here as another 'also']], I wanted to reach out to you specifically to hear more about your journey and how you found yourself at {{bank}} after graduation.",
    ),
  },
  {
    id: "tpl_followup_1",
    name: "First follow-up",
    whenToUse: "First follow-up when there's no reply to the first email.",
    kind: "follow_up",
    step: 1,
    attachResume: false,
    subject: "Re: {{original_subject}}",
    body: `Hi {{first_name}},

I hope you're having a pleasant day! I just wanted to follow up on my last email and check in again on your availability.

Would you be willing to have a quick chat sometime this week or next week to talk about your career and background? Thanks again, and I hope to hear from you!

Regards,
{{my_first_name}}`,
  },
  {
    id: "tpl_followup_2",
    name: "Second follow-up",
    whenToUse: "Second (final) follow-up.",
    kind: "follow_up",
    step: 2,
    attachResume: false,
    subject: "Re: {{original_subject}}",
    body: `Hi {{first_name}},

I hope that things have been going well since I last reached out! I just wanted to send one more follow up on my last email and check in again on your schedule.

How does your availability look, and would you be open to the idea of speaking with me about your career and experiences? If things are too busy at the moment, that is completely understandable. Thank you for your time!

Kind regards,
{{my_first_name}}`,
  },
];

/**
 * Follow-ups that add something (owner, 2026-12-24: "see if the content itself needs tweaking"): the usual two only say
 * "following up on my last email". #1 asks one question they can answer by email, #2 asks who else to talk to. No claims
 * about you or them. Not starter templates: Re-approach → Wording adds them to your templates when you turn the test on.
 */
export const FOLLOW_UP_NEW: Template[] = [
  {
    id: "tpl_followup_new_1",
    name: "First follow-up: one question",
    whenToUse: "Tested against your first follow-up (Re-approach → Wording).",
    kind: "follow_up",
    step: 1,
    attachResume: false,
    subject: "Re: {{original_subject}}",
    body: `Hi {{first_name}},

I know your weeks fill up quickly, so I'll keep this short. If a call is hard to fit in, would you be open to answering one question by email instead: what would you tell a student to focus on before applying to {{bank}}?

If a quick call is easier, I'm happy to work around your schedule. Thank you!

Regards,
{{my_first_name}}`,
  },
  {
    id: "tpl_followup_new_2",
    name: "Second follow-up: who else to ask",
    whenToUse: "Tested against your second follow-up (Re-approach → Wording).",
    kind: "follow_up",
    step: 2,
    attachResume: false,
    subject: "Re: {{original_subject}}",
    body: `Hi {{first_name}},

I don't want to crowd your inbox, so just one small ask. If now isn't a good time to talk, is there someone else on your team you'd suggest I reach out to? Even a name would help me a lot.

If a short call suits you better later on, I'd be glad to follow your schedule. Thank you for your time!

Kind regards,
{{my_first_name}}`,
  },
];

/**
 * Thank-you after a firm info session (app/info-sessions). Not a starter template: the info-sessions page adds it the
 * first time it drafts thank-yous. The [[AI: …]] slot is written from your note about the person (in their Comment after
 * "Met at …") and removed before drafting when there's no note.
 */
/**
 * Holiday check-in (owner, 2026-11-23: "so I know who to email over Thanksgiving"): Warm follow-ups → Overview →
 * Draft check-ins. Not a starter template: added to your templates the first time it's used, then yours to edit.
 * In their thread when there is one; no resume.
 */
export const HOLIDAY_TEMPLATE: Template = {
  id: "tpl_holiday",
  name: "Holiday check-in",
  whenToUse: "A short check-in with bankers you've already talked to, around a holiday (Warm follow-ups → Overview).",
  kind: "initial",
  attachResume: false,
  subject: "Checking in",
  body: `Hi {{first_name}},

I hope you're doing well and enjoying the {{holiday}} break! I wanted to reach out and say thank you again for your time and advice this fall.[[AI: Add ONE short sentence that mentions something specific from your last conversation with them, taken ONLY from the chat notes or their last email (e.g. " Your advice about getting to know the team before applying has really stuck with me."). Start with a space. If there are no notes, write nothing. Never invent details.]]

Wishing you and your family a happy {{holiday}}!

Best,
{{my_first_name}}`,
};

/**
 * After you apply: the email to someone you already know there (owner, 2027-01-01; the wording is the one they send
 * themselves). `{{thanks}}`, `{{program}}` and `{{referral_ask}}` are filled by lib/applyEmail.ts.
 */
export const APPLIED_TEMPLATE: Template = {
  id: "tpl_applied",
  name: "I applied (referral)",
  whenToUse: "After you apply: tell someone you know at the firm, and ask them to put in a word (Application emails).",
  kind: "initial",
  attachResume: false,
  subject: "My application to {{bank}}",
  body: `Hi {{first_name}},

{{thanks}}

I am excited about the opportunity to work at {{bank}} and have applied to the {{program}}.{{referral_ask}} I'll keep you posted on my recruitment progress. Thanks again for your support!

Best,
{{my_first_name}}`,
};

/**
 * The holiday a check-in is for, from the date. Each value reads right in "enjoying the {{holiday}} break" and "a
 * happy {{holiday}}": Thanksgiving (November), holiday (December), New Year (early January).
 */
export function holidayFor(d = new Date()): string {
  const m = d.getMonth();
  if (m === 10) return "Thanksgiving";
  if (m === 0 && d.getDate() <= 15) return "New Year";
  return "holiday";
}

/** The first subject; a saved copy still on it gets the owner's (InfoSessionActions.ts#ensureTemplate, lib/thankYou.ts). */
export const INFO_SESSION_SUBJECT_V1 = "Thank you – {{bank}} info session";

export const INFO_SESSION_TEMPLATE: Template = {
  id: "tpl_infosession",
  name: "Info session thank-you",
  whenToUse: "The same night as a firm info session, to the people you spoke with there (Info sessions page).",
  kind: "initial",
  attachResume: true,
  // The owner's subject (2026-12-24, "GREAT MEETING YOU AT [X] INFO SESSION!"); was INFO_SESSION_SUBJECT_V1.
  subject: "Great Meeting You at {{bank}} Info Session!",
  body: `Hi {{first_name}},

It was great meeting you at the {{session}} {{session_when}}. Thank you for sharing your experiences at {{bank}}[[AI: Write ", I especially liked your perspective on " followed by the topic they talked about, taken ONLY from the note after "Met at" in the comment and rephrased as a short noun phrase (e.g. ", I especially liked your perspective on how small deal teams give analysts more responsibility"). Start with the comma, no ending punctuation. Never invent details.]]! All of you had such thoughtful things to say about the firm and the culture, which made me even more excited about {{bank}}. My name is {{my_name}}, and I'm an {{my_major}} student at {{my_school}}.

I'd love to chat briefly and learn more about your experiences at {{bank}}. If you happen to be available, I would greatly appreciate the opportunity for a call! I can send over my availability, and I've also attached my resume for information on my background.

Sincerely,
{{my_first_name}}`,
};

/** The first version's body: a saved copy that still matches it was never edited, so it gets the new wording. */
export const INFO_SESSION_BODY_V1 = `Hi {{first_name}},

Thank you so much for taking the time to speak with me at the {{bank}} info session! [[AI: One short sentence on a specific thing from our conversation, using ONLY the note after "Met at" in the comment (e.g. "I really enjoyed hearing about …"). Never invent details.]]

As a quick reminder, I'm {{my_name}}, a {{my_major}} student at {{my_school}}. If you happen to be available, I would greatly appreciate the chance to continue our conversation over a quick call sometime. I have attached my resume for reference and can send my availability if needed.

Thank you again for your time, and I look forward to hearing from you!

Sincerely,
{{my_first_name}}`;
