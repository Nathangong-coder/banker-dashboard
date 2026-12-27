/**
 * Reply alerts, the rules (lib/replyAlert.ts, replySuggest.ts, replyExamples.ts): who decides what an email is about,
 * what may be sent in one press, which emails ring you, what the call says, and what happens to a suggested reply.
 * Made-up people only. The whole path with stand-ins for Gmail, Twilio, Jev and the AI: npm run check:replyalert:live.
 */
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { replySettings, strongestModel } from "../src/lib/keys";
import { alertText, callScript, canOneTap, decideAbout, inQuiet, middleOf, needsTieBreak, rulesAbout, skipReason, spoken, stepTimes, testNonce, testSubject, TEST_EMAILS, type About, type ReplyItem } from "../src/lib/replyAlert";
import { INTRO_EXAMPLES, REPLY_EXAMPLES, REPLY_RULES, REPLY_VOICE } from "../src/lib/replyExamples";
import { INTRO_SYSTEM, SUGGEST_SYSTEM, finishSuggestion, suggestPrompt, talkedAbout, unsupported, type SuggestInput } from "../src/lib/replySuggest";
import { buildMime } from "../src/lib/gmail";
import { applicationFact } from "../src/lib/replyFacts";
import { callable, codeScript, phoneLabel } from "../src/lib/phoneNumber";
import { introDraft, introducedIn, othersOn, recipientsOf, thanksForIntro } from "../src/lib/replyIntro";
import { composeReply, readReply, replyProblems } from "../src/lib/smartReply";
import type { JobApplication } from "../src/lib/apply";
import type { Contact, Settings } from "../src/lib/types";

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (!ok) failed++;
  if (!ok || process.argv.includes("-v")) console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${typeof got === "string" ? got : JSON.stringify(got)}`}`);
};

/* who decides */
const J = (about: About, confidence = 0.95) => ({ about, confidence });
check("rules + Jev agree: sure", decideAbout("availability", J("availability")).sure);
check("rules alone: never sure", !decideAbout("availability").sure);
check("Jev under 70%: never sure on its own", !decideAbout("availability", J("availability", 0.6)).sure);
check("one against one: not sure, Jev's reading", (({ about, sure }) => about === "other" && !sure)(decideAbout("availability", J("other"))));
check("two of three win", (({ about, sure }) => about === "other" && sure)(decideAbout("availability", J("other"), { about: "other" })));
check("the AI is only asked when needed", !needsTieBreak("other", J("other")) && needsTieBreak("other", J("availability")) && needsTieBreak("other", J("other", 0.5)) && needsTieBreak("other"));

/* one press */
const tap = { about: "availability" as const, sure: true, busyRead: true, draft: { kind: "offer", writtenBy: "template" }, problems: [] as string[] };
check("one press: sure, calendar read, your own template", canOneTap(tap));
for (const [n, o] of Object.entries({ "not sure": { sure: false }, "not about availability": { about: "other" as const }, "calendar not read": { busyRead: false }, "AI-written": { draft: { kind: "offer", writtenBy: "ai" } }, "something to fill in": { problems: ["x"] }, "another kind": { draft: { kind: "answer", writtenBy: "template" } } })) check(`no one press: ${n}`, !canOneTap({ ...tap, ...o }));

/* which emails ring */
const head = (o: { subject?: string; labels?: string[]; headers?: Record<string, string>; from?: string }) => ({ subject: o.subject ?? "Re: Hello", labels: o.labels ?? ["INBOX"], headers: o.headers ?? {}, from: { name: "", email: o.from ?? "rosa@example.com" } });
check("a person's reply rings", skipReason(head({})) === null, skipReason(head({})));
for (const [n, h] of Object.entries({
  "a newsletter": head({ headers: { "list-unsubscribe": "<x>" } }),
  "an automatic reply": head({ headers: { "auto-submitted": "auto-replied" } }),
  "out of office": head({ subject: "Automatic reply: Hello" }),
  "a no-reply address": head({ from: "no-reply@example.com" }),
  "your own email": head({ labels: ["SENT"] }),
  "they accepted your invite": head({ subject: "Accepted: Coffee chat @ Tue" }),
}))
  check(`doesn't ring: ${n}`, !!skipReason(h));
check("quiet hours past midnight", inQuiet({ from: 23, to: 7 }, 2) && inQuiet({ from: 23, to: 7 }, 23) && !inQuiet({ from: 23, to: 7 }, 7) && !inQuiet(null, 3));

/* what you're told */
const item = (o: Partial<ReplyItem> = {}): ReplyItem => ({ id: "x", msgId: "m", threadId: "t", subject: "Re: Hi", from: { name: "Rosa Delgado", email: "rosa@example.com" }, cc: [], bank: "PJT Partners", text: "Could you send a few times? See https://example.com or rosa@example.com", receivedAt: "2027-01-04T17:00:00Z", seenAt: "", about: "availability", sure: true, why: "", by: ["rules", "jev"], draft: { subject: "Re: Hi", body: "Hi Rosa,\n\nHere's when I'm free (ET):\n\n- Tuesday, Jan 5: 12 PM – 3 PM ET\n\nSincerely,\nAlex\n\nAlex Kim\n555-010-0199", kind: "offer", resume: false, tz: "America/New_York", notes: [], writtenBy: "template" }, oneTap: true, state: "waiting", alerts: [], steps: [], via: "instant", ...o });
const push = alertText(item(), "https://x/reply?i=x");
check("the push names them, never quotes them", /Rosa Delgado at PJT Partners emailed you/.test(push.title) && !/few times/.test(push.body), push);
check("the call's first line gives nothing away", !/few times|free/i.test(callScript("answer", item()).say.join(" ")), callScript("answer", item()));
const hear = callScript("hear", item());
check("links and addresses aren't read out", /a link/.test(hear.say[0]) && !/https|@/.test(hear.say[0]), hear.say[0]);
check("times are read in full, greeting and signature aren't", /12 PM to 3 PM Eastern/.test(hear.say[1]) && !/Hi Rosa|555/.test(hear.say[1]), hear.say[1]);
check("press 2 is offered only for one-press replies", hear.keys && /Press 2/.test(hear.say[2]) && !callScript("hear", item({ oneTap: false })).keys && !/Press 2/.test(callScript("hear", item({ oneTap: false, about: "other" })).say.join(" ")));
check("a long email is cut", spoken("word ".repeat(400)).endsWith("The rest is in Coverage."));
check("body without greeting / signature", middleOf("Hi Rosa,\n\nOne.\n\nTwo.\n\nBest,\nAlex") === "One.\nTwo.", middleOf("Hi Rosa,\n\nOne.\n\nTwo.\n\nBest,\nAlex"));

/* your test */
check("the test's subject, and not a reply to it", testNonce(testSubject("ab12cd34")) === "ab12cd34" && !testNonce(`Re: ${testSubject("ab12cd34")}`));
const c = { id: "c", name: "Jordan Ellis", firstName: "Jordan", bank: "Example Partners", region: "NY", location: "New York", status: "replied" } as unknown as Contact;
const about = (text: string) => rulesAbout(readReply({ text, said: new Date("2027-01-04T17:00:00Z"), c, myTz: "America/Los_Angeles" }));
check("the test emails read as what they say", about(TEST_EMAILS.availability) === "availability" && about(TEST_EMAILS.other) === "other");
check("step times", stepTimes([{ step: "sent", at: "2027-01-04T17:00:00Z" }, { step: "alerted", at: "2027-01-04T17:00:04.2Z" }])[1].after === 4.2);

/* the examples you vet */
for (const e of [...REPLY_EXAMPLES, ...INTRO_EXAMPLES]) {
  check(`example reads as "not about availability": ${e.id}`, about(e.theirs) === "other", e.theirs);
  check(`example keeps the rules: ${e.id}`, !/[—–]|\d\s?(?:AM|PM)\b|insights|finds you well|valuable/i.test(e.reply) && (e.reply.match(/!/g) ?? []).length <= 2 && !/^(?:Hi|Best)/m.test(e.reply), e.reply);
  const facts = [e.theirs, e.you ?? "", "Theo", INTRO_EXAMPLES.includes(e) ? "this week, next week" : "", "Hope Thank Haha Completely Congratulations Of"].join("\n");
  check(`example invents nothing: ${e.id}`, !unsupported(e.reply, facts).length, unsupported(e.reply, facts));
}
/* what the owner marked "not me" on 2026-12-27 */
for (const e of REPLY_EXAMPLES) {
  check(`short: ${e.id}`, e.reply.split(/\s+/).length <= 80 && (e.id === "A fair challenge" || e.reply.split(/[.!?]\s/).length <= 5), e.reply.split(/\s+/).length);
  check(`no extra ask: ${e.id}`, !/second thought|(?:still|curious) (?:love )?to (?:hear|stay)|let me know if anything|I'd (?:still )?love to/i.test(e.reply), e.reply);
  check(`forgives only an apology: ${e.id}`, !/^(?:no worries|completely understand)/i.test(e.reply) || /\b(?:sorry|apolog)/i.test(e.theirs), e.reply);
}
check("rules, voice and examples exist", REPLY_RULES.length > 5 && REPLY_VOICE.length > 5 && REPLY_EXAMPLES.length > 10);
check("the model gets the thinking, not a list of cases", REPLY_EXAMPLES.every((e) => SUGGEST_SYSTEM.includes(e.thinking) && !SUGGEST_SYSTEM.includes(`\n${e.id}\n`)) && INTRO_EXAMPLES.every((e) => INTRO_SYSTEM.includes(e.thinking)));

/* the shared number: which phones it may ring */
for (const [typed, want] of [
  ["(425) 555-0123", "+14255550123"],
  ["1 425 555 0123", "+14255550123"],
  ["+1 604-555-0199", "+16045550199"],
  ["555-0123", ""],
  ["+44 20 7946 0958", ""],
  ["876 555 0123", ""],
  ["+1 (809) 555-0123", ""],
  ["900-555-0123", ""],
  ["800 555 0123", ""],
  ["125-555-0123", ""],
  ["911 555 0123", ""],
])
  check(`may Coverage call ${typed}? ${want ? "yes" : "no"}`, ("phone" in callable(typed) ? (callable(typed) as { phone: string }).phone : "") === want, callable(typed));
check("a code is read digit by digit, twice", codeScript("042917").filter((l) => l === "0, 4, 2, 9, 1, 7.").length === 2);
check("a phone as people write it", phoneLabel("+14255550123") === "(425) 555-0123" && phoneLabel("+442079460958") === "+442079460958");

/* what the model writes */
const profile = { ...DEFAULT_SETTINGS.profile, name: "Alex Kim", school: "State University", major: "Economics" } as Settings["profile"];
const o: SuggestInput = { c: { name: "Rosa Delgado", firstName: "Rosa", bank: "PJT Partners" }, text: "Why are you interested in tech banking?", profile, resume: false };
const f = finishSuggestion("Hi Rosa,\n\nGood question — I like software.\n\nBest regards,\nAlex", o);
check("its greeting, sign-off and dashes are replaced by yours", f.body === "Hi Rosa,\n\nGood question, I like software.\n\nBest,\nAlex", f);
check("a made-up firm is named once", unsupported("I like software. I also interned at Goldman Sachs.", "I like software").join() === "Goldman Sachs", unsupported("I like software. I also interned at Goldman Sachs.", "I like software"));
check("a made-up number is named", finishSuggestion("I have a 3.9 GPA.", o).notes.some((n) => /3\.9/.test(n)), finishSuggestion("I have a 3.9 GPA.", o));
check("a promised attachment that isn't there", finishSuggestion("I've attached my resume.", o).notes.some((n) => /attachment/.test(n)));
check("your phone number and email never go to the model", !suggestPrompt({ ...o, profile: { ...profile, phone: "555-010-0199", email: "alex@example.com" } }).match(/555-010|alex@example/));

/* an introduction: To the colleague, whoever introduced you in Bcc */
const theo = "theo.lindgren@lazard.com";
const jordan = { name: "Jordan Lee", email: "jordan.lee@lazard.com" };
const casey = { name: "Moore, Casey", email: "casey.moore@lazard.com" };
const on = othersOn([{ name: "ALEX KIM", email: "akim@g.example.edu" }, { name: "Theo", email: theo }, jordan, { name: "", email: "Casey.Moore@lazard.com" }, { name: "x", email: "bad@lazard.com\nBcc: z@z.com" }], theo, { name: "Alex Kim", emails: ["akim@example.edu"] });
check("you, they and broken addresses aren't on the list", on.map((x) => x.name).join() === "Jordan Lee,Casey Moore", on);
const who = (text: string, people = [jordan]) => introducedIn(text, people).map((x) => x.email.split(".")[0]).join();
for (const [t, want, people] of [
  ["Sure thing! Jordan is copied here and would be a great next conversation!", "jordan"],
  ["Adding Jordan from our team, who covers tech.", "jordan"],
  ["+Jordan, who just went through this.", "jordan"],
  ["Jordan, meet Alex. Alex is a sophomore at State.", "jordan"],
  ["Copying my colleague here, who knows the group better.", "jordan"],
  ["Looping in Jordan and Casey, both happy to chat.", "jordan,casey", [jordan, { name: "Casey Moore", email: casey.email }]],
  ["Copying my assistant Jordan to find a time for us.", ""],
  ["Jordan and I would love to speak with you next week.", ""],
  ["Thanks for the note, good luck with recruiting!", ""],
  ["Copying our recruiting inbox, they can help.", "", [{ name: "Recruiting", email: "campusrecruiting@lazard.com" }]],
] as [string, string, (typeof jordan)[]?][])
  check(`introduced: ${t}`, who(t, people) === want, who(t, people));
const T = { id: "t", name: "Theo Lindgren", firstName: "Theo", bank: "Lazard", region: "NY", location: "New York", email: theo } as unknown as Contact;
const now = new Date("2027-01-04T17:00:00Z");
const intro = (text: string, written?: string) => introDraft({ c: T, people: [jordan], fromEmail: theo, read: readReply({ text, said: now, c: T, myTz: "America/Los_Angeles" }), settings: { ...DEFAULT_SETTINGS, profile }, busy: [], now, written });
const plainIntro = intro("Jordan is copied here and is the right person to ask about our group.");
check("thanks Theo and says bcc, then speaks to Jordan", plainIntro.body.startsWith("Thank you, Theo, for connecting me with Jordan; I truly appreciate all your help! I'm moving you to bcc to spare your inbox.\n\nHi Jordan,\n\nHope your week is going well! My name is Alex Kim, and I'm an Economics student at State University") && plainIntro.body.endsWith("Best,\nAlex") && plainIntro.resume && !replyProblems(plainIntro.body, true).length, plainIntro.body);
check("no times unless they asked for some", !/\d\s?(?:AM|PM)/.test(plainIntro.body));
const timedIntro = intro("Copying Jordan. Send Jordan a few times that work next week!", "I made this up.");
check("asked for times: real ones, never the model's text", / ET\b/.test(timedIntro.body) && !/made this up/.test(timedIntro.body) && timedIntro.notes.some((n) => /Check that Jordan is there/.test(n)), timedIntro);
check("the model's paragraphs go under the same opening", /Hi Jordan,\n\nI like tech\.\n\nBest,/.test(intro("Jordan is copied here, happy to help.", "I like tech.").body));
const mimeOf = buildMime({ ...recipientsOf(theo, [jordan]), subject: "Re: Hi", body: "Hi" });
check("the email's headers", /^To: jordan\.lee@lazard\.com\r\nBcc: theo\.lindgren@lazard\.com\r\n/.test(mimeOf) && !/Bcc/.test(buildMime({ ...recipientsOf(theo), subject: "Re: Hi", body: "Hi" })), mimeOf.slice(0, 200));
check("or only a thank-you to Theo", thanksForIntro("Theo", [jordan], profile).startsWith("Hi Theo,\n\nThank you so much for connecting me with Jordan"));
check("never one press", !canOneTap({ ...tap, draft: { kind: "intro", writtenBy: "template" } }));
check("the call says who", /introduced you to Jordan/.test(callScript("hear", item({ oneTap: false, draft: { ...item().draft!, kind: "intro", intro: [jordan] } })).say.join(" ")));

const chats = [{ id: "a", at: "2026-11-02T18:00:00Z", notes: "old" }, { id: "b", at: "2026-12-10T18:00:00Z", notes: "Your rating: 8/10\nHow the software team staffs analysts\n8/10" }];
check("the note knows what you and Theo talked about, not how you rated it", talkedAbout({ chats }) === "How the software team staffs analysts" && talkedAbout({ chats: [] }) === undefined, talkedAbout({ chats }));
check("only a note to their colleague gets your chat notes", /TALKED ABOUT WITH Rosa \(.*\): How the software/.test(suggestPrompt({ ...o, intro: [jordan], talked: talkedAbout({ chats }) })) && /TALKED ABOUT WITH Rosa \(.*\): nothing on file/.test(suggestPrompt({ ...o, intro: [jordan] })) && !/TALKED/.test(suggestPrompt({ ...o, talked: "x" })));

/* have you applied? */
const job = (o: Partial<JobApplication>) => ({ id: "j", company: "Lazard", role: "2028 Summer Analyst", url: "", status: "saved", createdAt: "", ...o }) as JobApplication;
const fact = (jobs: JobApplication[], more = {}) => applicationFact({ bank: "Lazard", jobs, year: "Class of 2029", tz: "America/Los_Angeles", now, ...more });
check("applied: with the date", fact([job({ status: "submitted", submittedAt: "2026-12-04T02:00:00Z" })])?.answer === "Yes, I submitted my application for the 2028 Summer Analyst program on December 3.", fact([job({ status: "submitted", submittedAt: "2026-12-04T02:00:00Z" })]));
check("on your list but not sent: not yet, and check it", /haven't applied yet/.test(fact([job({})])?.answer ?? "") && !!fact([job({})])?.note);
check("open, and nothing on your list: not yet, and check it", /which is open/.test(fact([], { opened: { lazard: { at: "2026-12-01", source: "manual" } } })?.line ?? ""), fact([], { opened: { lazard: { at: "2026-12-01", source: "manual" } } }));
check("nothing on file, another summer, another bank: you answer", !fact([]) && !fact([job({ role: "2027 Summer Analyst", status: "submitted" })]) && !fact([job({ company: "Evercore", status: "submitted" })]));
check("a rejection is never volunteered", !fact([job({ status: "rejected" })])?.answer);
const applied = (application?: ReturnType<typeof fact>) => composeReply({ c: T, text: "", read: readReply({ text: "Send me your resume and I'll forward it. Have you applied yet?", said: now, c: T, myTz: "America/Los_Angeles" }), settings: { ...DEFAULT_SETTINGS, profile }, templates: [], now, application });
check("without a model: the fact, or a blank for you", /Yes, I submitted/.test(applied(fact([job({ status: "confirmed" })])).body) && replyProblems(applied().body, true).length > 0 && /my resume/.test(applied().body), applied().body);
check("the model is told, and told when nothing is on file", /APPLICATION: already applied/.test(suggestPrompt({ ...o, application: fact([job({ status: "submitted" })]) })) && /APPLICATION: nothing on file/.test(suggestPrompt(o)));

/* which model */
const s = (ai: Partial<Settings["ai"]>, keys: [string, string[]][]) => ({ ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, ...ai }, vault: { ...DEFAULT_SETTINGS.vault, ai: keys.map(([provider, models], n) => ({ id: `${n}`, value: "k", ok: true, provider, models })) } }) as unknown as Settings;
const two = s({ provider: "deepseek", model: "deepseek-chat" }, [["deepseek", ["deepseek-chat"]], ["anthropic", ["claude-haiku-5-5", "claude-opus-5-5"]]]);
check("the strongest model you have writes it", /opus/.test(strongestModel(two)?.model ?? "") && /opus/.test(replySettings(two).ai.model), strongestModel(two));
check("your own pick wins", replySettings({ ...two, ai: { ...two.ai, reply: { provider: "deepseek", model: "deepseek-chat" } } }).ai.model === "deepseek-chat");

console.log(failed ? `${failed} failed` : "All good.");
process.exit(failed ? 1 : 0);
