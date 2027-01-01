/**
 * npm run check:tags — tags on sent and upcoming emails (lib/emailTags.ts), on made-up people: every email the app can
 * write gets the right tags from its own text, a tailored email always has a version, emails sent before with older wording
 * are recognized, your own tags win, follow-ups and answers are counted on the right email, and the numbers add up.
 */
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATES, FOLLOW_UP_NEW, ORIGINAL_BASE, OUTREACH_TEMPLATE, THREE_PARAGRAPH_BASE } from "../src/lib/defaults";
import { TAILORED, everyEmail, emailRows, readInTurns, tagDue, tagFirst, tagFollowUp, tagList, tagHelp, tagSent, taggerKey, validRule, withTag, type SentEmail } from "../src/lib/emailTags";
import { OUTREACH_EXPERIMENT_IDS as X, composeOutreach, tailorCandidates } from "../src/lib/outreach";
import { putQuestion } from "../src/lib/draftSlots";
import { plainQuestion } from "../src/lib/tailorFacts";
import { withSignature } from "../src/lib/emailFormat";
import { fillPlaceholders } from "../src/lib/template";
import { HELP, MIN_EMAILS, answerTime, coldPath, howLong, inScope, starts, emailOpens, groupsOf, numbersOf, outcomes, sections, takeaway, weeklyGroups, weeksOf } from "../src/lib/emailInsights";
import { learnPlain, tieNote, waitingByTie, withExpected } from "../src/lib/tieCompare";
import { realReplies, type MailMsg } from "../src/lib/replyTracking";
import type { TrackedMessage } from "../src/lib/opens";
import type { Contact, Settings } from "../src/lib/types";

let failed = 0;
const ok = (cond: unknown, msg: string, got?: unknown) => {
  if (!cond) failed++;
  console.log(`${cond ? "✓" : "✗"} ${msg}${!cond && got !== undefined ? `\n    got ${JSON.stringify(got)}` : ""}`);
};
const S: Settings = { ...DEFAULT_SETTINGS, profile: { ...DEFAULT_SETTINGS.profile, name: "Alex Rivera", school: "UCLA", year: "2029", major: "Economics", schoolNickname: "Bruin", hometown: "Seattle, WA", email: "alex@example.edu" } };
let n = 0;
const person = (over: Partial<Contact> = {}): Contact => ({
  id: `c${n++}`, name: "Jordan Pike", firstName: "Jordan", lastName: "Pike", bank: "Northgate Capital", region: "SF", location: "SF", team: "", position: "Analyst",
  email: "jordan@example.com", linkedin: "", comment: "", status: "new", source: "sheet", followUps: 0, history: [], ...over,
});
const LI = (edu = "Boston College") => ({ source: "linkedin" as const, capturedAt: "", text: `Experience\nInvestment Banking Analyst\nNorthgate Capital · Full-time\nJul 2025 - Present\nReal Estate Private Equity Analyst\nAlder Row Investments · Full-time\nJul 2023 - Jun 2025\nCo-Founder\nLoopwell\nJan 2022 - May 2023\nEducation\n${edu}\nBA Economics` });
const write = (c: Contact, t = OUTREACH_TEMPLATE, base = THREE_PARAGRAPH_BASE) => ({ subject: fillPlaceholders(t.subject, c, S, {}, base), body: withSignature(fillPlaceholders(t.body, c, S, {}, base), S.profile) });
const tags = (c: Contact, t = OUTREACH_TEMPLATE, base = THREE_PARAGRAPH_BASE) => {
  const e = write(c, t, base);
  return tagFirst(e.subject, e.body, S);
};
const arms = (a: Record<string, string>) => ({ at: "", arms: a });
const hasAll = (got: string[], want: string[]) => want.every((w) => got.includes(w));

console.log("— What the app writes now");
const UCLA = "University of California, Los Angeles";
const owner = person({ profile: LI(UCLA), trial: arms({ [X.journey]: "B" }) });
ok(tags(owner).join() === "tailored-v1,tie-school,ask-busy,opener-week", "the owner's example: tailored - v1 + fellow bruin", tags(owner));
const label = (id: string) => tagList(S).find((t) => t.id === id);
ok(label("tailored-v1")?.label === "tailored - v1" && label("tie-school")?.label === "fellow bruin" && label("tie-school")?.group === "Same uni", "…with the owner's names, fellow bruin under Same uni", [label("tailored-v1"), label("tie-school")]);
const cases: [string, Contact, string[], string[]][] = [
  ["E4-A wording, tech team", person({ profile: LI(UCLA), team: "Tech" }), ["tailored-v1", "tie-school", "journey", "tech-hook", "ask-short"], ["ask-busy"]],
  ["no tie, tailored", person({ profile: LI() }), ["tailored-v1", "tie-none"], ["tie-school"]],
  ["no tie, template", person(), ["template", "tie-none"], ["tailored-v1"]],
  ["UCLA, template arm", person({ profile: LI(UCLA), trial: arms({ [X.tailored]: "template" }) }), ["template", "tie-school"], ["tailored-v1"]],
  ["Anderson", person({ comment: "Anderson grad" }), ["tie-grad"], ["tie-school", "tie-none"]],
  ["a UC", person({ school: "UC Davis", profile: LI("UC Davis") }), ["tailored-v1", "tie-system"], ["tie-school"]],
  ["USC", person({ school: "USC" }), ["template", "tie-city"], ["tie-school"]],
  ["Stanford", person({ school: "Stanford University" }), ["tie-state"], ["tie-school"]],
  ["Washington", person({ school: "University of Washington" }), ["template", "tie-hometown"], ["tie-school"]],
  ["heritage + same uni: both tags", person({ comment: "Chinese, UCLA", profile: LI(UCLA) }), ["tailored-v1", "tie-heritage", "tie-school"], []],
  ["volunteer, UCLA", person({ profile: { ...LI(UCLA), text: `${LI(UCLA).text}\nVolunteer tutoring` } }), ["template", "tie-volunteer", "tie-school"], []],
  ["VP with their path", person({ position: "Vice President", profile: LI(UCLA) }), ["tailored-v1", "tie-school"], ["ask-busy"]],
];
for (const [what, c, want, not] of cases) {
  const got = tags(c);
  ok(hasAll(got, want) && !not.some((x) => got.includes(x)), `${what}: ${want.join(", ")}`, got);
}
// A wording change without a new version would make Analytics mix two wordings, or lose the emails.
const wordings = ["", "UCLA", "Chinese", "USC", "UC Davis", "Stanford"].flatMap((comment) => ["A", "B"].flatMap((j) => ["Analyst", "Director"].map((position) => person({ comment, position, profile: LI(), trial: arms({ [X.journey]: j, [X.ask]: j }) }))));
const lost = wordings.filter((c) => composeOutreach(c, S).tailor?.kind === "path" && !TAILORED.some((v) => tags(c)[0] === v.id));
ok(wordings.length === 24 && !lost.length, "every tailored email the app writes has a version (new wording = add one to TAILORED)", lost.map((c) => write(c).body));
{
  const c0 = person({ profile: LI(UCLA) });
  const f = tailorCandidates(c0, S)[0];
  const c1 = { ...c0, draftMeta: { templateId: "", baseId: "", createdAt: "", tailor: { ...f, text: "", picked: true } } } as Contact;
  const e = write(c1);
  ok(tagFirst(e.subject, putQuestion(e.body, plainQuestion(f)), S)[0] === "tailored-question", "a question you turned on is its own approach");
}

console.log("\n— Emails already sent, with older wording");
const old = DEFAULT_TEMPLATES.filter((t) => t.kind === "initial").map((t) => [t.name, tags(person({ school: "Boston College" }), t, ORIGINAL_BASE)] as const);
ok(old.every(([, t]) => t[0] === "template" && t.includes("opener-well")), `all ${old.length} starter templates with the original wording read as template`, old.filter(([, t]) => t[0] !== "template" || !t.includes("opener-well")));
const v0 = "Hi Ana,\n\nI hope this email finds you well! My name is Alex Rivera.\n\nYour path from LionTree’s software team to PJT’s\nSoftware / AI group stood out to me, and seeing how you also went to a UC, I wanted to reach out to learn more. If you happen to be available, I would greatly appreciate the chance to connect over a quick call sometime.";
ok(tagFirst("Fellow UC Student Seeking to Connect", v0, S).join() === "tailored-v1,tie-system,ask-short,opener-well", "a path sentence from October, curly quotes and a line break in it", tagFirst("Fellow UC Student Seeking to Connect", v0, S));
ok(tagFirst("Quick question", "Hi Ana, are you free on Friday? Best, Alex\n\nAlex Rivera\nUCLA Class of 2029", S).join() === "other-wording,tie-none", "an email of your own wording, and a signature isn't a tie", tagFirst("Quick question", "Hi Ana, are you free on Friday? Best, Alex\n\nAlex Rivera\nUCLA Class of 2029", S));

// Wordings the owner sent by hand (found in their sent mail, 2026-12-27); names and firms made up.
const hand = (subject: string, line: string) => tagFirst(subject, `Hi Ana,\n\nI hope your week is going well! ${line}`, S);
const byHand: [string, string, string, string][] = [
  ["Fellow UC Student Seeking to Connect", "As a fellow UC student, I'd love to hear how your time at UC Davis shaped your path to Northgate.", "tailored-other", "tie-system"],
  ["UCLA Student Seeking to Connect", "I'm really interested in your journey from consulting to investment banking at Northgate.", "tailored-other", "tie-none"],
  ["UCLA Student Seeking to Connect", "Your path through Alder Row's generalist program stood out to me.", "tailored-v1", "tie-none"],
  ["UCLA Student Seeking to Connect", "I would love to learn more about your work in the healthcare group at Northgate.", "tailored-other", "tie-none"],
  ["UCLA Student Seeking to Connect", "Seeing as how you attended USC, I know there is a close relationship between our schools. I am interested in learning more about investment banking at Northgate.", "template", "tie-city"],
  ["Fellow CFA Member Seeking to Connect", "I noticed you were a CFA charterholder; I recently joined the program.", "tailored-other", "tie-other"],
];
for (const [subject, line, approach, tie] of byHand) ok(hand(subject, line).includes(approach) && hand(subject, line).includes(tie), `"${line.slice(0, 52)}…" is ${approach}, ${tie}`, hand(subject, line));
ok(hand("x", "I recently had a great conversation with Maya about Northgate.").includes("chat-mention") && !hand("x", "I had a great conversation with a few people.").includes("chat-mention"), "naming someone you talked to there; not \"a few people\"");
const kindOf = (text: string) => tagSent({ id: "k", at: "2026-10-01T00:00:00Z", subject: "Fellow Bruin Seeking to Connect", text }, S).kind;
ok(kindOf("Hi Ana, I don't know if you remember, but I chatted with you in October.") === "known" && kindOf("Thank you Maya for connecting me with Ana!") === "known" && kindOf(v0) === "cold", "someone you already know isn't a cold email");
const fuTags = tagFollowUp("Re: x", "Hi Ana, I just wanted to follow up on my last email. Since then I talked to Maya at Northgate and I've applied for the summer program.", S);
ok(fuTags.includes("chat-mention") && fuTags.includes("applied-line"), "a follow-up's extra lines", fuTags);

console.log("\n— Your own tags");
const own: Settings = { ...S, emailTagRules: [{ id: "own-2", label: "tailored - v2", phrase: "Your move from … to … caught my eye", category: "approach" }, { id: "own-x", label: "mentions golf", phrase: "you golf", category: "yours" }] };
const v2 = "Hi Ana, Your move from Alder Row to  Northgate caught my eye, and I saw you golf.";
ok(tagFirst("Hi", v2, own)[0] === "own-2" && tagFirst("Hi", v2, own).includes("own-x"), "a wording you name replaces the approach; an extra tag is added", tagFirst("Hi", v2, own));
ok(tagFirst("Hi", "I am on the move from home, and it caught my eye.", own)[0] === "other-wording", "…only when all its words are there");
ok(taggerKey(own) !== taggerKey(S) && !validRule({ label: "x", phrase: "… a …" }), "adding one re-reads sent emails; a phrase that would match everything is refused");

console.log("\n— One person's emails");
const NOW = Date.parse("2026-12-20T12:00:00Z");
const day = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const sent = (d: number, body: string, subject = "Fellow Bruin Seeking to Connect"): SentEmail => ({ id: `m${d}`, at: day(d), subject, text: body });
const fu = (i: number, set = DEFAULT_TEMPLATES) => fillPlaceholders(set.find((t) => t.kind === "follow_up" && t.step === i)!.body, person(), S);
const first = write(owner);
const read = (list: SentEmail[], over: Partial<Contact>) => person({ status: "sent", sentAt: list[0]?.at, lastEmailedAt: list[list.length - 1]?.at, emailTags: { key: taggerKey(S), at: day(0), emails: list.map((m) => tagSent(m, S)) }, ...over });
const rows = (c: Contact) => emailRows([c], S, NOW);
const silent = rows(read([sent(20, first.body), sent(13, fu(1)), sent(5, fu(2))], {}));
ok(silent.map((r) => `${r.kind}${r.step}:${r.outcome}`).join() === "first0:none,followup1:none,followup2:none" && silent[1].tags.join() === "followup-usual" && silent[2].tags.join() === "followup-usual", "no answer: a first email and two usual follow-ups", silent.map((r) => [r.step, r.outcome, r.tags]));
const answered = rows(read([sent(20, first.body), sent(13, fu(1)), sent(9, "Hi Jordan, Thursday at 3 works for me!"), sent(4, "Thank you for taking the time to speak with me today!")], { status: "replied", repliedAt: day(11), lastHeardAt: day(1) }));
ok(answered.map((r) => `${r.kind}${r.step}:${r.outcome}`).join() === "first0:none,followup1:engaged" && answered[0].later, "an answer after a follow-up is the follow-up's; the first email knows one came later; later emails aren't cold ones", answered.map((r) => [r.step, r.outcome]));
ok(FOLLOW_UP_NEW.every((t) => tagFollowUp("Re: x", fillPlaceholders(t.body, person(), S), S).join() === "followup-new"), "the new follow-up wording is told apart from the usual one");
ok(!rows(read([sent(9, "It was great meeting you at the Northgate Info Session yesterday.")], {})).length, "someone met at an info session first isn't a cold email");
ok(rows(read([sent(1, first.body)], {}))[0].outcome === "waiting", "sent yesterday: not counted yet");
const draft = rows(person({ status: "drafted", draft: { subject: first.subject, body: first.body, createdAt: "" } }))[0];
ok(draft.outcome === "upcoming" && draft.tags.includes("tailored-v1") && draft.tags.includes("tie-school"), "an email about to be sent is tagged from its draft");
ok(rows(person({ status: "sent", sentAt: day(9), draft: { subject: first.subject, body: first.body, createdAt: "" } }))[0].tags.includes("tailored-v1"), "sent but not read from Gmail yet: the draft's tags");
ok(!rows(read([sent(20, first.body)], { outcome: { kind: "bounced" } as never })).length, "a bounced email isn't counted");

console.log("\n— Only cold emails count, and a reply counts once (owner, 2027-01-01)");
{
  // Made-up people with the same shape as real threads. `re` = replies to a thread, on that day.
  type M = [day: number, subject: string, text: string, thread?: string];
  const talk = (mine: M[], theirs: [day: number, thread?: string][], over: Partial<Contact> = {}) =>
    person({ status: "replied", sentAt: day(mine[0][0]), ...over, emailTags: { key: taggerKey(S), at: day(0), emails: mine.map(([d, subject, text, thread]) => tagSent({ id: `m${d}`, at: day(d), subject, text, thread: thread ?? "a" }, S)), replies: theirs.map(([d, thread]) => ({ at: day(d), thread: thread ?? "a" })) } });
  const see = (c: Contact) => everyEmail([c], S, NOW).map((r) => `${r.kind}${r.outcome === "engaged" || r.outcome === "quiet" ? "+" : ""}`).join();
  const cold: M = [40, first.subject, first.body];
  const is = (c: Contact, want: string, msg: string) => ok(see(c) === want, msg, see(c));
  const HOL: M = [6, "Happy Thanksgiving!", "Hi Jordan,\n\nWith Thanksgiving being today, I just wanted to let you know that I am really grateful for your support. Just from speaking to you, I got to learn so much.\n\nBest,\nAlex", "h"];
  is(talk([cold, HOL], [[5, "h"]]), "first,holiday+", "only answered the Thanksgiving note: the cold email got nothing");
  is(talk([HOL], [[5, "h"]]), "holiday+", "met in person, first email is a holiday note: not a cold email");
  is(talk([cold, [30, "Re: x", "Hi Jordan, Thursday at 3 works!"], [10, "Re: x", fu(1)]], [[35], [8]]), "first+,answer,checkin+", "they answered, then you followed up: the cold email counts once, the rest isn't cold");
  is(talk([cold], [[35], [34], [20]]), "first+", "three replies to one email are one answer");
  is(talk([cold, [33, "Re: x", fu(1)], [26, "Re: x", fu(2)]], [[24]]), "first,followup,followup+", "the second follow-up got the answer, and only that one");
  const INT: M = [3, "Thanks for the Interview + a list for your trip", "Hi Jordan,\n\nThanks again for speaking with me today! It was great to hear about your time at Northgate.\n\nBest,\nAlex", "t"];
  is(talk([[12, "Re: First Round Interview with Northgate", "Hi Jordan, It's nice to meet you, thanks for reaching out! Here is my availability for the week.", "i"], INT], [[13, "i"], [2.8, "t"]]), "answer,interview+", "they wrote first to set up an interview, then answered your thank-you: nothing cold");
  is(talk([cold, INT], [[2.8, "t"]], { interviews: [{ at: day(3.2), ref: "e", kind: "interview" }] }), "first,interview+", "a cold email they ignored, an interview, a thank-you they answered: the cold email still got nothing");
  is(talk([cold, [5, "Thank you!", "Hi Jordan, Thank you for taking the time to speak with me today!", "t"]], [[30], [4, "t"]], { interviews: [{ at: day(5.1), ref: "e", kind: "interview" }] }), "first+,interview+", "“thank you for your time” on the day of an interview is an interview thank-you");
  is(talk([cold, [33, "Re: x", "Hi Jordan, I hope you had a great Thanksgiving weekend! I just wanted to follow up on my last email. Wishing you a happy holiday season!"]], []), "first,followup", "a cold follow-up that mentions the holidays is still a cold follow-up");
  is(talk([[20, "Referred by Maya Lin - Fellow Washingtonian", "Hi Jordan, My name is Alex. I was chatting with Maya."]], []), "intro", "“Referred by” isn't cold");
  is(talk([cold], [], { metAt: [{ sessionId: "s", at: day(41) }] as never }), "session", "met at an info session: never cold");
  is(talk([cold, [30, "Happy New Year", "Hi Jordan, Happy New Year!", "h"]], [[20, "a"]]), "first+,holiday", "a reply in the cold thread goes to the cold email, whatever you sent elsewhere since");
  is({ ...talk([cold], []), status: "call_scheduled", call: { at: day(30), eventId: "x", link: "", invited: true }, chats: [{ id: "c", at: day(30), kind: "call" }] as never }, "first+", "no email back, but you had the call: that's an answer to the email before it");
  const old = person({ status: "replied", sentAt: day(40), followUps: 1, lastTouchAt: day(33), repliedAt: day(30) });
  ok(rows(old)[0].outcome === "none" && rows(old)[0].later && rows({ ...old, repliedAt: day(36) })[0].outcome === "quiet" && !rows({ ...old, repliedAt: day(36) })[0].later, "not read from Gmail yet: the tracker's dates give the answer to the right email");
  const mail = (from: string, subject: string, to = "me@x.edu", threadId = "t"): MailMsg => ({ id: subject, threadId, at: NOW, labels: [], from: { name: "", email: from }, to: [{ name: "", email: to }], cc: [], bcc: [], subject, snippet: "" });
  ok(realReplies([mail("j@b.com", "Re: hi"), mail("j@b.com", "Automatic reply: hi"), mail("j@b.com", "Accepted: Coffee"), mail("j@b.com", "News", "list@b.com", "n"), mail("z@b.com", "Re: hi")], ["J@b.com"], ["Me@x.edu"], new Set(["t"])).length === 1, "an out-of-office, a calendar answer, a list email and someone else's email aren't replies");

  const everyone = [talk([cold, HOL], [[5, "h"]]), talk([cold], [[35]]), talk([cold, [33, "Re: x", fu(1)]], [[31]]), talk([INT], [[2.8, "t"]]), talk([cold], [])];
  const e = everyEmail(everyone, S, NOW);
  const p = coldPath(e, NOW);
  ok(p.emailed === 4 && p.atOnce === 1 && p.later === 1 && p.replied === 2, "4 cold: one answered the first email, one a follow-up, the holiday reply doesn't count", p);
  const ty = e.filter((r) => inScope(r, "thanks"));
  ok(ty.length === 1 && numbersOf(ty, new Map()).replied.n === 1 && howLong(answerTime(ty)!) === "5 h", "thank-yous have their own numbers and how long the answer took", [ty.length, answerTime(ty)]);
  ok(starts(e, NOW).map((x) => `${x.id}:${x.people}:${x.replied}`).join() === "cold:4:3,known:1:1" && e.filter((r) => inScope(r, "all")).length === e.length, "each person once by how you got in touch", starts(e, NOW));
  ok(new Set(e.map((r) => r.key)).size === e.length, "every email has its own key");
  const op = emailOpens([{ id: "t", to: [], subject: "", kind: "thank-you", contactId: ty[0].contact.id, createdAt: day(3), sentAt: day(3.01), source: "coverage", seen: [], hits: [] }], { "example.com": "google" }, e);
  ok(op.size === 1 && op.has(ty[0].key), "a tracked thank-you is found by who and when", [...op]);
  ok(ty[0].gap === 0 && ty[0].sent!.words! > 10 && ty[0].sent!.words! < 30 && !ty[0].sent!.asks, "how soon it went out, its length without the sign-off, and whether it asks anything", ty[0].sent);
}

console.log("\n— Which sent mail to read");
const key = taggerKey(S);
const done = read([sent(20, first.body)], {});
ok(!tagDue(done, key) && tagDue({ ...done, emailTags: undefined }, key) && tagDue(done, "other") && tagDue({ ...done, lastEmailedAt: new Date(NOW + 86_400_000).toISOString() }, key) && !tagDue(person(), key), "once per person, again after a new email or new rules, never for someone not emailed");

console.log("\n— The numbers");
const engaged = (c: Contact) => ({ ...c, status: "replied" as const, repliedAt: day(12), lastHeardAt: day(12) });
const uc = write(person({ school: "UC Davis" }));
const list = [engaged(read([sent(20, first.body)], {})), read([sent(20, first.body)], {}), read([sent(1, first.body)], {}), read([sent(20, uc.body, uc.subject)], {}), engaged(read([sent(20, write(person({ comment: "Chinese, UCLA" })).body, "Fellow Chinese Bruin Seeking to Connect")], {})), person({ draft: { subject: first.subject, body: first.body, createdAt: "" } })];
const all = emailRows(list, S, NOW);
const T = tagList(S);
const track = (c: Contact, open: boolean, step = 0): TrackedMessage => ({ id: `${c.id}-${step}`, to: [c.email], subject: "", kind: step ? "follow-up" : "first", step, contactId: c.id, createdAt: day(20), sentAt: day(20), source: "coverage", seen: [], hits: open ? [{ id: "h", at: day(18), ua: "Mozilla/5.0 (via ggpht.com GoogleImageProxy)", ipHash: "x", net: "google-proxy" }] as never : [] });
const mx = { "example.com": "google" as const };
const opens = emailOpens([track(list[0], false), track(list[1], true), track(list[3], false), track(list[2], true), track(list[1], true, 1)], mx);
ok(opens.size === 5 && opens.get(`${list[1].id}:0`) === true && opens.get(`${list[1].id}:1`) === true && opens.get(`${list[3].id}:0`) === false, "opens are kept per email, not per person", [...opens]);
const ctx = { settings: S, templates: DEFAULT_TEMPLATES, tiers: new Map<string, string>() };
const lens = (id: string, kind: "first" | "followup" = "first") => sections(kind, ctx).flatMap((x) => x.lenses).find((l) => l.id === id)!;
const N = numbersOf(all, opens);
ok(N.sent === 5 && N.waiting === 1 && N.upcoming === 1 && N.replied.of === 4 && N.replied.n === 2, "5 sent: 1 too new, 4 count, 2 answered, 1 going out", N);
ok(N.opened.of === 3 && N.opened.n === 2, "opened: only tracked emails old enough to count; one they answered was opened", N.opened);
const v1 = groupsOf(lens("approach"), all, opens).groups.find((x) => x.key === "tailored-v1")!;
ok(v1.sent === 3 && v1.replied.of === 2 && v1.replied.rate === 0.5 && v1.replied.lo < 0.5 && v1.replied.hi > 0.5, "tailored - v1: 3 sent, 1 of 2 answered, with a likely range", { ...v1, rows: 0 });
const g = groupsOf(lens("connection"), all, opens).groups;
ok(g.map((x) => `${x.label}:${x.sent}`).join() === "Same uni:4,Other uni:1", "what you share: each email once, same uni before background", g.map((x) => [x.label, x.sent]));
let odd = 0;
for (const kind of ["first", "followup", "thanks", "all"] as const)
  for (const s of sections(kind, ctx))
    for (const l of s.lenses) {
      const list2 = all.concat(silent).filter((r) => inScope(r, kind));
      const { groups, left } = groupsOf(l, list2, opens);
      const sentN = list2.filter((r) => r.outcome !== "upcoming").length;
      if (groups.reduce((a, x) => a + x.sent, 0) + left !== sentN || !l.help || new Set(groups.map((x) => x.key)).size !== groups.length) odd++;
    }
ok(!odd, "every comparison puts each email in one group (so a stacked bar of them adds up) and explains itself", odd);
ok(groupsOf(lens("gap", "followup"), silent.filter((r) => r.kind === "followup"), opens).groups.map((x) => x.label).join() === "6 to 8 days", "days waited before a follow-up", silent.map((r) => r.gap));
const fake = (label: string, n: number, of: number) => ({ ...v1, key: label, label, sent: of, replied: { n, of, rate: n / of, lo: 0, hi: 1 } });
ok(/too few emails/.test(takeaway([fake("A", 1, 2), fake("B", 3, 20)], "replied")) && MIN_EMAILS === 8, "under 8 emails: no winner");
const sure = [fake("A", 40, 100), fake("B", 10, 100)];
ok(/could still be luck/.test(takeaway([fake("A", 4, 20), fake("B", 2, 20)], "replied")) && takeaway(sure, "replied") === "Most replies: A, 40% against 10% for B. That gap is unlikely to be luck.", "a lead is only called real when it is", takeaway(sure, "replied"));
ok(rows(read([sent(20, first.body), sent(13, fu(1))], {}))[1].first?.includes("tie-school"), "a follow-up keeps the tie its first email named");
const weeks = weeksOf(all, opens, 12, NOW);
ok(weeks.length === 8 && weeks.reduce((a, w) => a + w.replied + w.opened + w.silent, 0) === 5, "week by week adds up to the emails sent, and skips the empty weeks before you started", weeks);
{
  const g = groupsOf(lens("approach"), all, opens).groups;
  const [a, b, c] = (["sent", "opened", "replied"] as const).map((m) => weeklyGroups(g, opens, m, 12, NOW));
  const total = (w: typeof a) => [...w.values.values()].flat().reduce((x, y) => x + y, 0);
  ok(a.weeks.join() === weeks.map((w) => w.week).join() && total(a) === 5 && total(b) === weeks.reduce((x, w) => x + w.replied + w.opened, 0) && total(c) === weeks.reduce((x, w) => x + w.replied, 0), "per group, week by week: the same weeks and the same totals", [total(a), total(b), total(c)]);
}

console.log("\n— reading sent mail by itself");
{
  const all = Array.from({ length: 43 }, (_, i) => ({ contactId: `p${i}` }));
  const go = async (call: (some: typeof all, n: number) => string[] | null) => {
    const waits: number[] = [];
    const seen: string[] = [];
    let n = 0;
    const left = await readInTurns(all, async (some) => { const r = call(some, n++); seen.push(...(r ?? [])); return r; }, async (ms) => waits.push(ms));
    return { left, seen: new Set(seen).size, twice: seen.length - new Set(seen).size, waits, calls: n };
  };
  const fine = await go((s) => s.map((p) => p.contactId));
  ok(!fine.left && fine.seen === 43 && !fine.twice && !fine.waits.length && fine.calls === 5, "everyone is read in one go, once each", fine);
  const busy = await go((s, n) => (n === 1 || n === 2 ? [] : s.map((p) => p.contactId)));
  ok(!busy.left && busy.seen === 43 && !busy.twice && busy.waits.join() === "15000,30000", "Gmail asks to slow down: it waits, then finishes by itself", busy);
  const part = await go((s) => s.filter((p) => p.contactId !== "p7").map((p) => p.contactId));
  ok(part.left === 1 && part.seen === 42, "one person who keeps failing doesn't stop the others", part);
  const down = await go(() => []);
  ok(down.left === 43 && down.calls === 3, "Gmail stays down: it stops after 3 tries, the next sync goes on", down);
  const none = await go(() => null);
  ok(none.left === 43 && none.calls === 1, "no Gmail access: it stops right away", none);
}
const unexplained = T.filter((x) => x.category !== "opener" && !tagHelp(x.id, S));
ok(!unexplained.length && HELP.every((h) => h.a.length), "the help explains every tag", unexplained.map((x) => x.id));
ok(!rows(read([sent(20, first.body)], { email: "someone@gmail.com" })).length, "a test contact (personal address) isn't counted");
ok(withTag(all, "group:Same uni", T).length === 5 && withTag(all, "tie-system", T).length === 1 && withTag(all, "", T).length === 6, "the filter narrows to a tag or a group");

console.log("\n— Fellow …: a fair comparison");
{
  // Bulge brackets answer 40% of plain emails, middle market 10%. Alumni only work at bulge brackets and answer 40% too.
  const tier = (c: Contact) => c.bank;
  const mk = (bank: string, tag: string, n: number, yes: number) => Array.from({ length: n }, (_, i) => ({ contact: person({ bank }), at: day(20), kind: "first" as const, key: `${bank}:${tag}:${i}`, step: 0, tags: ["template", tag], from: "gmail" as const, outcome: i < yes ? ("engaged" as const) : ("none" as const) }));
  const data = [...mk("BB", "tie-none", 50, 20), ...mk("MM", "tie-none", 50, 5), ...mk("BB", "tie-school", 40, 16), ...mk("MM", "tie-system", 40, 16)];
  const y = outcomes(new Map());
  const g = withExpected(groupsOf(lens("tie"), data, new Map()).groups, data, y, tier);
  const of = (id: string) => g.find((x) => x.key === id)!;
  ok(Math.abs(of("tie-school").expected!.replied! - 0.4) < 0.05 && Math.abs(of("tie-system").expected!.replied! - 0.1) < 0.05, "the line is what THOSE people would have done: 40% at bulge brackets, 10% in the middle market", [of("tie-school").expected, of("tie-system").expected]);
  ok(of("tie-school").replied.rate === of("tie-system").replied.rate && /^Replies: fellow UC student helped most: 40%, against 1\d% for similar people with no tie named\. That is unlikely to be luck\.$/.test(tieNote(g, "replied")), "same 40% raw, but only the UC tie helped", tieNote(g, "replied"));
  ok(of("tie-school").expected!.opened === undefined && /nothing to compare with yet/.test(tieNote(g, "opened")) && of("tie-none").expected === undefined, "nothing tracked: no line for opens, and none on plain emails");
  ok(learnPlain(data.slice(0, 7), y.replied, tier) === undefined, "under 8 plain emails: no line");
  const none = learnPlain(mk("BB", "tie-none", 20, 0), y.replied, tier)!;
  const few = learnPlain([...mk("BB", "tie-none", 40, 8), ...mk("MM", "tie-none", 1, 1)], y.replied, tier)!;
  const at = few.chance(mk("MM", "tie-none", 1, 0)[0]);
  ok(none.chance(data[0]) > 0 && none.chance(data[0]) < 0.05 && at < 0.5, "nobody answered isn't an error, and one lucky email doesn't make a kind of bank 100%", [none.chance(data[0]), at]);
  ok(/hasn't helped so far/.test(tieNote(withExpected(groupsOf(lens("tie"), [...mk("BB", "tie-none", 40, 20), ...mk("BB", "tie-school", 20, 2)], new Map()).groups, [...mk("BB", "tie-none", 40, 20), ...mk("BB", "tie-school", 20, 2)], y, tier), "replied")), "it says so when a tie doesn't help");
  const alum = (tag: string, school: string) => ({ ...data[0], contact: person({ school }), tags: ["template", tag] });
  const a = groupsOf(lens("audience"), [alum("tie-school", "UCLA"), alum("tie-none", "UCLA"), alum("tie-system", "UC Davis"), alum("tie-school", ""), alum("tie-none", "Boston College")], new Map()).groups;
  ok(a.map((x) => `${x.under}|${x.label}|${x.sent}`).join() === "UCLA alumni|fellow bruin|2,UCLA alumni|no tie named|1,Other UC schools|fellow UC student|1,Other or unknown school|no tie named|1", "the same school, split by the hook they got", a.map((x) => [x.under, x.label, x.sent]));
  const w = waitingByTie([person({ school: "UCLA" }), person({ school: "UCLA", status: "sent", sentAt: day(3) }), person({ school: "UC Davis" }), person({ position: "Managing Director" })], S);
  ok(w.get("tie-school")?.length === 1 && w.get("tie-system")?.length === 1 && !w.get("tie-none"), "who has each tie and isn't emailed yet, without the ones held back for their title", [...w].map(([k, v]) => [k, v.length]));
}
{
  const field: Settings = { ...S, hooks: [{ id: "law", name: "Litigation", text: "Through my moot court team at {{my_school}} I argued two mock appeals before a panel of judges.", teams: [] }] };
  const t = tagFirst("Hi", "Hi Ana, Through my moot court team at UCLA I argued two mock appeals before a panel of judges.", field);
  ok(t.includes("about-law") && tagList(field).some((x) => x.id === "about-law" && x.label === "Litigation line") && !tagFirst("Hi", "Hi Ana, I argued.", field).includes("about-law"), "a line about yourself in any field is found by your own hook", t);
  ok(groupsOf(lens("about"), all, opens).groups.map((x) => x.label).join() === "their career and a tie,a tie only", "what a hook leans on: their career, a tie, both or neither", groupsOf(lens("about"), all, opens).groups.map((x) => x.label));
}

console.log(failed ? `\n${failed} failed` : "\nAll email-tag checks passed.");
process.exit(failed ? 1 : 0);
