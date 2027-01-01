import type { Contact, InfoSession, Status, Template } from "./types";
import type { JobApplication } from "./apply";
import { EMPTY_APPLY } from "./apply";
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATES, OUTREACH_TEMPLATE, THREE_PARAGRAPH_BASE } from "./defaults";
import { tagSent, taggerKey } from "./emailTags";
import { meetingsOf } from "./emailTimeline";
import { fillPlaceholders, followUpTemplate } from "./template";
import { cyclesFor, gradYearFor, newCycle } from "./onboarding";
import type { AiUsageLog } from "./aiUsage";
import { zonedDate } from "./sendWindow";
import { meetingPatches, type MeetingRec, type Meetings } from "./meetings";

/**
 * Signed out = the demo (owner, 2026-10-25): a made-up recruiting season so a visitor can click around before signing
 * in. Every name is invented (like the landing page mocks). Nothing here is saved; real actions ask you to sign in.
 * Dates are relative to today so the follow-ups, calendar and stats look alive.
 */

const day = 86_400_000;
const ago = (d: number, h = 10) => new Date(Date.now() - d * day + (h - 12) * 3_600_000).toISOString();
const ahead = (d: number, h = 18) => new Date(Date.now() + d * day + (h - 12) * 3_600_000).toISOString();

/** About `d` days ago, on a Tuesday to Thursday, at `h` o'clock where they are. */
const workday = (d: number, h: number, tz: string) => {
  const t = new Date(Date.now() - d * day);
  while (t.getDay() < 2 || t.getDay() > 4) t.setDate(t.getDate() - 1);
  return zonedDate(t.getFullYear(), t.getMonth() + 1, t.getDate(), h, 12 + (d % 7) * 6 + 1, tz).toISOString();
};
/** A made-up Gmail conversation with no answer: what Re-approach reads (days ago, their local hour). */
const silent = (id: string, tz: string, ...sent: [days: number, hour: number][]): Partial<Contact> => {
  const at = sent.map(([d, h]) => workday(d, h, tz));
  return {
    followUps: at.length - 1,
    sentAt: at[0],
    lastTouchAt: at[at.length - 1],
    lastEmailedAt: at[at.length - 1],
    mail: { checkedAt: ago(0, 8), messages: at.map((x, i) => ({ id: `${id}-${i}`, threadId: id, at: x, dir: "out" as const, subject: "UCLA Student Seeking to Connect", snippet: "" })) },
  };
};
const ET = "America/New_York";
const PT = "America/Los_Angeles";
/** The weekday a few days out ("Thursday"), for an email that suggests a time. */
const soonDay = () => {
  const t = new Date(Date.now() + 3 * day);
  while (t.getDay() === 0 || t.getDay() === 6) t.setDate(t.getDate() + 1);
  return t.toLocaleDateString("en-US", { weekday: "long" });
};
/** Someone who wrote back and is waiting on an answer (Smart reply), with the thread it's in. */
const wroteBack = (id: string, sent: number, heard: [days: number, hour: number], text: string): Partial<Contact> => ({
  repliedAt: ago(...heard),
  lastHeardAt: ago(...heard),
  lastReply: { at: ago(...heard), messageId: `${id}-in`, threadId: id, text },
  mail: {
    checkedAt: ago(0, 8),
    messages: [
      { id: `${id}-out`, threadId: id, at: ago(sent), dir: "out" as const, subject: "UCLA Student Seeking to Connect", snippet: "" },
      { id: `${id}-in`, threadId: id, at: ago(...heard), dir: "in" as const, subject: "Re: UCLA Student Seeking to Connect", snippet: text.slice(0, 80) },
    ],
  },
});

type P = [name: string, bank: string, region: Contact["region"], team: string, position: string, status: Status, sentDaysAgo?: number, extra?: Partial<Contact>];
const OMAR = `Omar Haddad
Analyst at Qatalyst Partners
Experience
Investment Banking Analyst
Qatalyst Partners · Full-time
Jul 2025 - Present
San Francisco, California
Investment Banking Summer Analyst
Harbor Lane Partners · Internship
Jun 2024 - Aug 2024
Advised Larkspur Software on its sale to Tidewater Holdings
Co-Founder
Loopwell · Self-employed
Jan 2023 - May 2024
Meal planning app for college students
Software Engineer Intern
Riverton Robotics · Internship
Jun 2022 - Aug 2022
Education
San Jose State University
BS Computer Science
2021 - 2025
Activities and societies: Spartan Investment Fund (Vice President), Club Rowing
Volunteering
Weekend Driver
Harborview Food Bank
Sep 2021 - May 2023`;
const PEOPLE: P[] = [
  ["Maya Okafor", "Goldman Sachs", "SF", "Tech", "Analyst", "replied", 12, { repliedAt: ago(9), lastHeardAt: ago(1, 9), lastReply: { at: ago(1, 9), messageId: "demo-m1", text: "Hi Alex,\n\nThanks for reaching out, and great to hear from a fellow Bruin. Our team is heads-down on a deal through December, so feel free to reach out in January and we can find 20 minutes.\n\nBest,\nMaya" } }],
  ["Daniel Brooks", "Goldman Sachs", "NY", "Generalist", "Associate", "sent", 8],
  ["Priya Raman", "Morgan Stanley", "SF", "Tech", "Analyst", "call_scheduled", 15, { repliedAt: ago(11), call: { at: ahead(2, 16), eventId: "demo-ev-1", link: "", invited: true } }],
  ["Ethan Park", "Morgan Stanley", "NY", "Generalist", "Analyst", "followed_up", 16, { followUps: 1, lastTouchAt: ago(8) }],
  ["Sofia Alvarez", "J.P. Morgan", "SF", "Tech", "Associate", "sent", 7],
  ["Marcus Chen", "Evercore", "SF", "Tech", "Analyst", "replied", 20, { repliedAt: ago(17), referral: { at: ago(5), source: "manual" } }],
  ["Hannah Lee", "Evercore", "NY", "Generalist", "Associate", "drafted", undefined, { draft: { subject: "UCLA Student Seeking to Connect", body: "Hi Hannah,\n\nI hope this email finds you well!…", createdAt: ago(1) } }],
  // With a made-up LinkedIn profile: Drafts shows what the email asks about, and "Use another" (2026-12-26).
  ["Omar Haddad", "Qatalyst Partners", "SF", "Tech", "Analyst", "new", undefined, { profile: { text: OMAR, source: "paste", capturedAt: ago(1) } }],
  ["Grace Kim", "Centerview Partners", "NY", "Generalist", "Analyst", "new"],
  ["Lucas Moreau", "Moelis & Company", "LA", "Generalist", "Associate", "sent", 3],
  ["Aisha Patel", "Jefferies", "SF", "Tech", "Analyst", "replied", 25, { repliedAt: ago(22), lastHeardAt: ago(22), lastEmailedAt: ago(6), lastReply: { at: ago(22), messageId: "demo-m2", text: "Happy to chat! Send over a few times that work for you next week." }, mail: { checkedAt: ago(0, 8), messages: [{ id: "demo-o1", threadId: "dt1", at: ago(25), dir: "out", subject: "UCLA Student Seeking to Connect", snippet: "Hi Aisha, I hope this email finds you well! My name is…" }, { id: "demo-m2", threadId: "dt1", at: ago(22), dir: "in", subject: "Re: UCLA Student Seeking to Connect", snippet: "Happy to chat! Send over a few times that work for you next week." }, { id: "demo-o2", threadId: "dt1", at: ago(6), dir: "out", subject: "Re: UCLA Student Seeking to Connect", snippet: "Hi Aisha, following up with a few times that work for me…" }], lastIn: { id: "demo-m2", at: ago(22), text: "Happy to chat! Send over a few times that work for you next week." }, lastOut: { id: "demo-o2", at: ago(6), text: "Hi Aisha,\n\nFollowing up with a few times that work for me next week: Tue 10-11 AM, Wed after 2 PM, or Thu morning PT.\n\nSincerely,\nNathan" } } }],
  ["Ryan Torres", "Lazard", "NY", "Generalist", "Vice President", "new"],
  // Day 5 / day 6 since the first email: "ready to draft" and "due tomorrow" (follow-up timing, 2026-12-15).
  ["Noah Bennett", "Lazard", "NY", "Generalist", "Analyst", "sent", 5],
  ["Chloe Nguyen", "Jefferies", "SF", "Tech", "Associate", "sent", 6],
  // Follow-ups already drafted in their Gmail threads, ready to schedule (Cold outreach → Drafted; the Schedule dialog).
  ...([
    ["Jordan Ellis", "Barclays", "NY", "Generalist", "Analyst", 9],
    ["Sam Whitaker", "Citi", "NY", "Tech", "Analyst", 10],
    ["Leah Morgan", "UBS", "SF", "Tech", "Associate", 8],
    ["Victor Osei", "Houlihan Lokey", "LA", "Tech", "Analyst", 11],
    ["Nina Kowalski", "Wells Fargo", "SF", "Tech", "Analyst", 9],
    ["Ben Adler", "RBC Capital Markets", "NY", "Generalist", "Associate", 12],
    ["Tessa Ruiz", "Deutsche Bank", "NY", "Generalist", "Analyst", 8],
    ["Kai Nakamura", "Piper Sandler", "SF", "Tech", "Analyst", 10],
    ["Ella Fischer", "Mizuho", "SF", "Tech", "Analyst", 9],
    ["Owen Price", "BMO Capital Markets", "LA", "Generalist", "Analyst", 13],
    ["Zoe Carter", "Guggenheim", "NY", "Generalist", "Analyst", 8],
    ["Liam Brennan", "KeyBanc", "SF", "Tech", "Associate", 11],
  ] as const).map(([name, bank, region, team, position, d], i): P => [
    name,
    bank,
    region,
    team,
    position,
    "sent",
    d,
    { threadId: `demo-th-${i}`, followUpDraft: { gmailDraftId: `demo-draft-${i}`, messageId: `demo-msg-${i}`, step: 1, createdAt: ago(0, 9) } },
  ]),
  // Banks that never answered (Re-approach): one that had every follow-up, with someone new on another team, and one
  // that reads the emails.
  ["Harper Quinn", "William Blair", "NY", "Tech", "Analyst", "ignored", 45, silent("wb1", ET, [45, 9], [38, 10], [31, 9])],
  ["Miles Romero", "William Blair", "NY", "Tech", "Associate", "ignored", 44, silent("wb2", ET, [44, 9], [37, 9], [30, 10])],
  ["Ivy Tran", "William Blair", "NY", "Healthcare", "Analyst", "new"],
  ["Caleb Stone", "Stifel", "SF", "Tech", "Analyst", "followed_up", 23, silent("st1", PT, [23, 17], [15, 9])],
  ["Nora Blake", "Stifel", "SF", "Tech", "Associate", "sent", 9, silent("st2", PT, [9, 10])],
  ["Simon Achebe", "Robert W. Baird", "NY", "Generalist", "Analyst", "followed_up", 17, silent("bd1", ET, [17, 9], [9, 9])],
  ["Lila Moreno", "Robert W. Baird", "NY", "Generalist", "Analyst", "sent", 8, silent("bd2", ET, [8, 11])],
  // Waiting on an answer (Smart reply): a time to confirm, times to send, a resume and a question.
  ["Rosa Delgado", "PJT Partners", "NY", "Generalist", "Associate", "replied", 9, wroteBack("sr1", 9, [0, 7], `Hi Alex,\n\nHappy to chat. Does ${soonDay()} at 2pm ET work for a quick call? My cell is 212-555-0148.\n\nBest,\nRosa`)],
  ["Julian Hart", "Rothschild & Co", "NY", "Generalist", "Analyst", "replied", 10, wroteBack("sr2", 10, [0, 8], "Hi Alex,\n\nThanks for the note. I'd be glad to talk, can you send over a few times that work for you in the afternoon?\n\nJulian")],
  ["Theo Lindgren", "Perella Weinberg Partners", "SF", "Tech", "Associate", "replied", 11, wroteBack("sr3", 11, [0, 6], "Hi Alex,\n\nGood to hear from a Bruin. Could you send me your resume? I'll pass it along to our recruiting team.\n\nWhat got you interested in banking?\n\nTheo")],
  // Met through an application (Rolodex): a campus recruiter, and a banker who interviewed you.
  ["Hannah Voss", "Wells Fargo", "SF", "Tech", "Campus Recruiter", "replied", undefined, { repliedAt: ago(12), lastHeardAt: ago(12), lastEmailedAt: ago(11) }],
  ["Victor Amari", "Wells Fargo", "SF", "Tech", "Vice President", "replied", undefined, { repliedAt: ago(5), lastHeardAt: ago(5), lastEmailedAt: ago(4) }],
];

function contact([name, bank, region, team, position, status, sent, extra]: P, i: number): Contact {
  const [firstName, ...rest] = name.split(" ");
  const sentAt = sent !== undefined ? ago(sent) : undefined;
  return {
    id: `demo_${i}`,
    name,
    firstName,
    lastName: rest.join(" "),
    bank,
    region,
    location: region,
    team,
    position,
    email: `${firstName.toLowerCase()}.${rest.join("").toLowerCase()}@example.com`,
    emailSource: "manual",
    linkedin: "",
    comment: "",
    status,
    source: "manual",
    followUps: 0,
    history: sentAt ? [{ at: sentAt, type: "sent" }] : [],
    ...(sentAt ? { sentAt, lastTouchAt: sentAt, lastEmailedAt: sentAt } : {}),
    ...extra,
  } as Contact;
}

/** `junior` = the summer analyst summer (the Process board); the one before it is the Sophomore summer page. */
const jobsFor = (junior: number): Partial<JobApplication>[] => [
  { company: "Goldman Sachs", role: `${junior} Summer Analyst, Investment Banking`, status: "submitted", submittedAt: ago(6), location: "San Francisco, CA" },
  // Confirmed today by their email: "Applied today" on the Process tracker, and an application email to send.
  { company: "Jefferies", role: `${junior} Investment Banking Summer Analyst`, status: "confirmed", submittedAt: ago(0, 12), location: "San Francisco, CA", emails: [{ id: "demo-app-1", kind: "confirmation", at: ago(0, 12), subject: "Thank you for applying to Jefferies" }] },
  { company: "Morgan Stanley", role: `${junior - 1} Sophomore Analyst Program`, status: "applying", location: "New York, NY" },
  { company: "Evercore", role: "Summer Analyst, Advisory", status: "saved", location: "San Francisco, CA", deadline: ahead(9).slice(0, 10) },
  { company: "J.P. Morgan", role: `${junior} Investment Banking Summer Analyst Program`, status: "interview", location: "San Francisco, CA" },
];

/** Made-up AI usage (Analytics → AI usage): the last 30 days by day, the last 2 by hour, a few tasks and models. */
function demoAiUsage(now = new Date()): AiUsageLog {
  const log: AiUsageLog = {};
  const mix: [string, string, number][] = [
    ["draft.first", "deepseek/deepseek-v4.1-flash", 6],
    ["draft.followup", "deepseek/deepseek-v4.1-flash", 4],
    ["read.triage", "google/gemini-3-flash", 5],
    ["read.replies", "google/gemini-3-flash", 2],
    ["prep.chat", "anthropic/claude-sonnet-5-5", 1],
    ["people.screen", "glm/glm-5.3-flash", 3],
    ["jobs.review", "glm/glm-5.3-flash", 2],
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let d = 0; d < 30; d++) {
    const at = new Date(now.getTime() - d * 86_400_000);
    for (const [task, model, base] of mix) {
      const n = Math.round(base * (0.3 + rnd() * 1.4));
      if (!n) continue;
      if (d < 2)
        for (let k = 0; k < n; k++) {
          const h = new Date(at.getTime() - Math.floor(rnd() * 14) * 3_600_000);
          if (h > now) continue;
          const key = `${h.toISOString().slice(0, 13)}|${task}|${model}`;
          const c = log[key] ?? { calls: 0, in: 0, out: 0, cached: 0 };
          log[key] = { calls: c.calls + 1, in: c.in + 1400, out: c.out + 220, cached: c.cached + 300 };
        }
      else log[`${at.toISOString().slice(0, 10)}|${task}|${model}`] = { calls: n, in: n * 1400, out: n * 220, cached: n * 300 };
    }
  }
  return log;
}

export function demoState() {
  const contacts = PEOPLE.map(contact);
  const gradYear = gradYearFor("sophomore");
  const jobs = jobsFor(gradYear - 1).map((j, i) => ({ id: `demo_job_${i}`, url: "https://example.com/careers", createdAt: ago(20 - i * 3), ...j }) as JobApplication);
  const infoSessions: InfoSession[] = [
    { id: "demo_is_1", title: "Barclays Investment Banking Info Session", firm: "Barclays", start: ahead(3, 17), end: ahead(3, 18), allDay: false, source: "manual", people: [] },
    // A calendar title the way firms write them: the email still says "Houlihan Lokey Investment Banking Info Session".
    { id: "demo_is_2", title: "Houlihan Lokey 2028 SA Diversity Info Session (must go)", firm: "Houlihan Lokey", start: ago(1, 17), end: ago(1, 18), allDay: false, source: "manual", people: [], attended: true, pending: [{ name: "Jamie Rivera", firm: "Houlihan Lokey", note: "Talked about the TMT group", from: "manual" }] },
  ];
  // Someone met there, saved with what they talked about (the info session email's note).
  const isDay = new Date(infoSessions[1].start);
  const priya = contact(["Priya Shah", "Houlihan Lokey", "LA", "Tech", "Associate", "new"], contacts.length);
  priya.metAt = [{ sessionId: "demo_is_2", at: infoSessions[1].start }];
  priya.comment = `Met at Houlihan Lokey 2028 SA Diversity Info Session ${isDay.getMonth() + 1}/${isDay.getDate()} — how the TMT group staffs analysts on deals across both coasts`;
  contacts.push(priya);
  // A sophomore's two cycles (sophomore internship now, junior summer analyst next), as the guided setup makes them.
  const cycles = cyclesFor("sophomore", gradYear).map((c) => ({ ...newCycle(c.summer, c.kind), offices: ["NY", "SF"], teams: ["Generalist", "Tech"] }));
  const settings = {
    ...DEFAULT_SETTINGS,
    // The class year says which summer the Process board is for (without it: next summer, an empty board).
    // A made-up student, so the demo's emails and invites read like real ones (no empty {{my_first_name}}).
    profile: { ...DEFAULT_SETTINGS.profile, name: "Alex Kim", school: "UCLA", schoolNickname: "Bruin", major: "Economics", phone: "555-010-0199", email: "alex.kim@example.com", year: `Class of ${gradYear}` },
    recruiting: { year: "sophomore" as const, gradYear, cycles, focus: cycles[0]?.summer ?? gradYear - 2, workAuth: "citizen" as const, alsoWork: [] },
    onboarding: { doneAt: ago(1) },
  };
  // My info, so Autofill has something to type (the stores' reviewers try it on /agent-practice). Identity questions stay blank.
  const applyProfile = { ...EMPTY_APPLY.profile, firstName: "Alex", lastName: "Kim", email: "alex.kim@example.com", phone: "555-010-0199", city: "Los Angeles", state: "California", country: "United States", linkedin: "https://www.linkedin.com/in/alex-kim-sample/", school: "University of California, Los Angeles", degree: "Bachelor of Arts", major: "Economics", gpa: "3.8", gradDate: `${gradYear}-06-15`, authorized: "yes" as const, sponsorNow: "no" as const, sponsorFuture: "no" as const, over18: "yes" as const };
  // Reminders for To-do (2026-12-16): one you added, one Coverage read in an email.
  const today = new Date().toISOString().slice(0, 10);
  const maya = contacts.find((c) => c.name === "Maya Okafor");
  const reminders = {
    demo_r1: { id: "demo_r1", due: today, note: "Send Aisha my updated resume", contactId: contacts.find((c) => c.name === "Aisha Patel")?.id, bank: "Jefferies", createdAt: ago(2), source: "manual" as const },
  };
  if (maya) maya.signals = [{ id: "ai:demo-sig", kind: "promise", at: ago(2), text: "Happy to connect again, reach out next week once our deal closes.", threadId: "dt-maya" } as never];
  // Meetings (2026-12-24): one Coverage isn't sure about, one HR call to check, and ones it sorted itself.
  const who = (name: string) => contacts.find((c) => c.name === name)!;
  const meet = (id: string, name: string, d: number, r: Partial<MeetingRec>): [string, MeetingRec] => {
    const c = who(name);
    return [id, { id, at: ago(d, 14), end: ago(d, 14.5), title: `Nathan <> ${c.firstName} | ${c.bank}`, kind: "chat", sure: true, why: "It came from your own email to them", people: [c.id], firm: c.bank, ...r }];
  };
  const meetings: Meetings = Object.fromEntries([
    meet("demo-mt-1", "Sam Whitaker", 2, { kind: "interview", sure: false, why: "They wrote to you first about the Summer Analyst program, but the title reads like a chat" }),
    meet("demo-mt-2", "Ella Fischer", 5, { kind: "screen", sure: false, title: "Interview with Mizuho: Students & Graduates", why: "It's with recruiting / HR, but no round is named" }),
    meet("demo-mt-3", "Nina Kowalski", 6, { kind: "interview", round: "First round", title: "First Round Interview (Wells Fargo)", why: "The title says “first round”" }),
    meet("demo-mt-5", "Victor Amari", 6, { kind: "interview", round: "First round", title: "First Round Interview (Wells Fargo)", why: "The title says “first round”" }),
    ["demo-mt-6", { id: "demo-mt-6", at: ago(10, 14), end: ago(10, 14.5), title: "First Round Interview (J.P. Morgan)", kind: "interview", round: "First round", sure: true, why: "The title says “first round”", people: [], firm: "J.P. Morgan" }] as [string, MeetingRec],
    meet("demo-mt-4", "Marcus Chen", 9, { why: "You sent the invite" }),
  ]);
  for (const p of meetingPatches(meetings, contacts, { now: Date.now() })) Object.assign(contacts.find((c) => c.id === p.id)!, p.patch);
  // Email tracking (2026-12-16): a tracked first email to each emailed demo person; about 2 in 3 opened in Gmail.
  const UA = "Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)";
  const messages = contacts
    .filter((c) => c.sentAt && c.email)
    .flatMap((c) => [{ c, step: 0, at: c.sentAt! }, ...(c.mail?.messages.filter((m) => m.dir === "out").map((m) => m.at) ?? [c.sentAt!, ...(c.followUps && c.lastTouchAt ? [c.lastTouchAt] : [])]).slice(1).map((at, n) => ({ c, step: n + 1, at }))])
    .map(({ c, step, at }, i) => {
      const sent = Date.parse(at);
      const opens = i % 3 === 2 ? 0 : 1 + (i % 4);
      return {
        id: `demo_tm_${i}`,
        to: [c.email.toLowerCase()],
        subject: c.mail?.messages?.[0]?.subject ?? "UCLA Student Seeking to Connect",
        kind: step ? ("follow-up" as const) : ("first" as const),
        step,
        contactId: c.id,
        createdAt: new Date(sent - 3_600_000).toISOString(),
        sentAt: at,
        source: "coverage" as const,
        hits: Array.from({ length: opens }, (_, k) => ({ id: `demo_h_${i}_${k}`, at: new Date(sent + (2 + k * 19 + (i % 5)) * 3_600_000).toISOString(), ua: UA, city: ["New York", "San Francisco", "Los Angeles"][i % 3], country: "US", ipHash: `demo${i}`, net: "google-proxy" as const })),
        seen: [],
      };
    });
  // Tagged like emails read from Gmail (Analytics, 2026-12-27): your template and the "your path" wording, with and without a tie.
  const key = taggerKey(settings);
  for (const [i, c] of contacts.entries()) {
    if (!c.sentAt) continue;
    // Schools for the "Fellow …" comparison; some alumni got the plain wording, so the same school has two hooks.
    c.school = ["UCLA", "UC Davis", "Boston College", "UCLA", "Stanford", "Michigan", "UCLA"][i % 7];
    const text = i % 3 ? `Experience\nInvestment Banking Analyst\n${c.bank}\nJul 2025 - Present\nPrivate Equity Summer Analyst\nCopper Hill Capital\nJun 2024 - Aug 2024` : "";
    const as: Contact = { ...c, school: i % 7 === 6 ? "" : c.school, profile: text ? { text, source: "paste", capturedAt: c.sentAt } : undefined };
    const sent = (id: string, at: string, t: Template) => tagSent({ id, at, subject: fillPlaceholders(t.subject, as, settings, {}, THREE_PARAGRAPH_BASE), text: fillPlaceholders(t.body, as, settings, {}, THREE_PARAGRAPH_BASE) }, settings);
    const times = c.mail?.messages.filter((m) => m.dir === "out").map((m) => m.at) ?? [c.sentAt, ...(c.followUps && c.lastTouchAt ? [c.lastTouchAt] : [])];
    const emails = times.map((at, n) => sent(`demo-e-${i}-${n}`, at, n ? followUpTemplate({ ...as, followUps: n - 1 }, DEFAULT_TEMPLATES)! : OUTREACH_TEMPLATE));
    const replies = (c.mail?.messages.filter((m) => m.dir === "in").map((m) => m.at) ?? (c.repliedAt ? [c.repliedAt] : [])).map((at) => ({ at, thread: "cold" }));
    for (const m of emails) m.thread = "cold";
    // Once in touch: a thank-you after each meeting, and a holiday note to some. Some answer those too, which isn't a reply to the cold email.
    const warm = (id: string, at: number, subject: string, text: string, answerH?: number) => {
      if (at > Date.now() || emails.some((m) => Math.abs(Date.parse(m.at) - at) < 3_600_000)) return;
      emails.push(tagSent({ id: `demo-${id}-${i}`, at: new Date(at).toISOString(), subject, text, thread: id }, settings));
      if (answerH && at + answerH * 3_600_000 < Date.now()) replies.push({ at: new Date(at + answerH * 3_600_000).toISOString(), thread: id });
    };
    for (const [n, x] of meetingsOf(c, Date.now()).entries()) {
      const what = x.kind === "interview" ? "interview me" : "speak with me";
      warm(`ty${n}`, x.at + (3 + ((i * 7) % 26)) * 3_600_000, x.kind === "interview" ? "Thank you for the interview" : "Thank you!", `Hi ${c.firstName},\n\nThank you for taking the time to ${what}! ${i % 2 ? "It was great to hear how your team works on deals from the first pitch to signing, and what you look for in a summer analyst. Your advice about getting to know the associates early has stuck with me, and I have already started on the models you mentioned. " : ""}${i % 3 === 0 ? "Is there anyone else on the team you would suggest I talk to?" : "I really appreciate it."}\n\nBest,\nAlex`, i % 5 < 3 ? 2 + ((i * 5) % 30) : undefined);
    }
    if (replies.length && i % 2 === 0) warm("hol", Date.parse(ago(4)) + i * 60_000, "Happy holidays!", `Hi ${c.firstName},\n\nHappy holidays! Thank you again for all your help this fall.\n\nBest,\nAlex`, i % 4 ? undefined : 6);
    emails.sort((a, b) => a.at.localeCompare(b.at));
    c.emailTags = { key, at: new Date().toISOString(), emails, replies: replies.sort((a, b) => a.at.localeCompare(b.at)) };
  }
  settings.tracking = { ...(settings.tracking ?? {}), on: true, since: ago(40) } as typeof settings.tracking;
  return { contacts, infoSessions, settings, tracking: { messages, mx: { "example.com": "google" as const } }, apply: { ...EMPTY_APPLY, jobs, profile: applyProfile }, aiUsage: demoAiUsage(), coverage: { hidden: [], added: [], includeStarter: false, reminders, meetings } };
}
