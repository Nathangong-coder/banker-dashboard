/**
 * Reply alerts, the rules (lib/replyAlert.ts, replySuggest.ts, replyExamples.ts): who decides what an email is about,
 * what may be sent in one press, which emails ring you, what the call says, and what happens to a suggested reply.
 * Made-up people only. The whole path with stand-ins for Gmail, Twilio, Jev and the AI: npm run check:replyalert:live.
 */
import { DEFAULT_SETTINGS } from "../src/lib/defaults";
import { replySettings, strongestModel } from "../src/lib/keys";
import { alertText, callScript, canOneTap, decideAbout, inQuiet, middleOf, needsTieBreak, rulesAbout, skipReason, spoken, stepTimes, testNonce, testSubject, TEST_EMAILS, type About, type ReplyItem } from "../src/lib/replyAlert";
import { REPLY_EXAMPLES, REPLY_RULES } from "../src/lib/replyExamples";
import { finishSuggestion, suggestPrompt, unsupported, type SuggestInput } from "../src/lib/replySuggest";
import { readReply } from "../src/lib/smartReply";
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
for (const e of REPLY_EXAMPLES) {
  check(`example reads as "not about availability": ${e.situation}`, about(e.theirs) === "other", e.theirs);
  check(`example keeps the rules: ${e.situation}`, !/—|\d\s?(?:AM|PM)\b|insights|finds you well/i.test(e.reply) && (e.reply.match(/!/g) ?? []).length <= 3 && !/^(?:Hi|Best)/m.test(e.reply), e.reply);
}
check("rules and examples exist", REPLY_RULES.length > 5 && REPLY_EXAMPLES.length > 4);

/* what the model writes */
const profile = { ...DEFAULT_SETTINGS.profile, name: "Alex Kim", school: "State University", major: "Economics" } as Settings["profile"];
const o: SuggestInput = { c: { name: "Rosa Delgado", firstName: "Rosa", bank: "PJT Partners" }, text: "Why are you interested in tech banking?", profile, resume: false };
const f = finishSuggestion("Hi Rosa,\n\nGood question — I like software.\n\nBest regards,\nAlex", o);
check("its greeting, sign-off and dashes are replaced by yours", f.body === "Hi Rosa,\n\nGood question, I like software.\n\nSincerely,\nAlex", f);
check("a made-up firm is named once", unsupported("I like software. I also interned at Goldman Sachs.", "I like software").join() === "Goldman Sachs", unsupported("I like software. I also interned at Goldman Sachs.", "I like software"));
check("a made-up number is named", finishSuggestion("I have a 3.9 GPA.", o).notes.some((n) => /3\.9/.test(n)), finishSuggestion("I have a 3.9 GPA.", o));
check("a promised attachment that isn't there", finishSuggestion("I've attached my resume.", o).notes.some((n) => /attachment/.test(n)));
check("your phone number and email never go to the model", !suggestPrompt({ ...o, profile: { ...profile, phone: "555-010-0199", email: "alex@example.com" } }).match(/555-010|alex@example/));

/* which model */
const s = (ai: Partial<Settings["ai"]>, keys: [string, string[]][]) => ({ ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, ...ai }, vault: { ...DEFAULT_SETTINGS.vault, ai: keys.map(([provider, models], n) => ({ id: `${n}`, value: "k", ok: true, provider, models })) } }) as unknown as Settings;
const two = s({ provider: "deepseek", model: "deepseek-chat" }, [["deepseek", ["deepseek-chat"]], ["anthropic", ["claude-haiku-5-5", "claude-opus-5-5"]]]);
check("the strongest model you have writes it", /opus/.test(strongestModel(two)?.model ?? "") && /opus/.test(replySettings(two).ai.model), strongestModel(two));
check("your own pick wins", replySettings({ ...two, ai: { ...two.ai, reply: { provider: "deepseek", model: "deepseek-chat" } } }).ai.model === "deepseek-chat");

console.log(failed ? `${failed} failed` : "All good.");
process.exit(failed ? 1 : 0);
