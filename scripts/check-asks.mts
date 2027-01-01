/**
 * Application emails (src/lib/applyAsks.ts): you applied, you know people there, nobody's heard. Plus "where did I
 * apply": a firm's confirmation → the Process tracker's Applied column. Made-up people and emails; no browser, no network.
 *   npm run check:asks
 */
import { banksToAdd, lateApplied, newlyApplied } from "../src/lib/applied";
import { applicationQuery, matchJob, ruleRead, UNNAMED_ROLE, unnamedProgram, type AppEmail } from "../src/lib/appEmails";
import { buildRecords, hasApplied, howKnown } from "../src/lib/appRecords";
import type { JobApplication } from "../src/lib/apply";
import { applyAsks, askHref, asksDue, othersNote, type AskInput } from "../src/lib/applyAsks";
import { composeApplied } from "../src/lib/applyEmail";
import { canonBank } from "../src/lib/banks";
import { APPLIED_TEMPLATE, DEFAULT_SETTINGS, DEFAULT_TEMPLATES } from "../src/lib/defaults";
import { LABELS } from "../src/lib/digestFormat";
import { guessColumn } from "../src/lib/processTracker";
import { programKind } from "../src/lib/programs";
import { nightPlan } from "../src/lib/reminders";
import { firstEmailTemplates } from "../src/lib/replyTemplate";
import { referralEvidence } from "../src/lib/rolodex";
import { todoItems } from "../src/lib/todoList";
import type { Contact, Settings } from "../src/lib/types";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

const person = (id: string, name: string, bank: string, more: Partial<Contact> = {}) =>
  ({ id, name, firstName: name.split(" ")[0], lastName: name.split(" ")[1], bank, email: `${id}@example.com`, position: "Analyst", location: "NY", region: "NY", team: "Tech", linkedin: "", comment: "", status: "replied", source: "manual", followUps: 0, history: [], sentAt: ago(40), repliedAt: ago(38), lastHeardAt: ago(38), lastEmailedAt: ago(20), ...more }) as unknown as Contact;
const job = (company: string, more: Partial<JobApplication> = {}) => ({ id: `j-${company}-${more.role ?? ""}`, url: "", company, role: "2028 Investment Banking Summer Analyst", status: "confirmed", summer: 2028, createdAt: ago(1), submittedAt: ago(1), ...more }) as JobApplication;
const chat = (d: number) => [{ id: `chat${d}`, at: ago(d), kind: "coffee_chat", notes: "" } as never];
const wrote = (at: string, text: string, heardAfter?: string): Partial<Contact> => ({
  lastEmailedAt: at,
  mail: {
    checkedAt: ago(0),
    messages: [{ id: "o1", threadId: "t1", at, dir: "out", subject: "Re: Hello", snippet: text }, ...(heardAfter ? [{ id: "i1", threadId: "t1", at: heardAfter, dir: "in", subject: "Re: Hello", snippet: "Great news!" }] : [])],
  } as never,
});
const input = (contacts: Contact[], jobs: JobApplication[], more: Partial<AskInput> = {}): AskInput => ({ contacts, jobs, targets: [], targetSummer: 2028, ...more });
const rows = (c: Contact[], j: JobApplication[], more: Partial<AskInput> = {}) => applyAsks(input(c, j, more), NOW);

// One person at one bank; five at another.
const ubs = [person("joe", "Joe Made", "UBS", { chats: chat(10) })];
const bofa = ["Ann Ray", "Bo Lin", "Cy Fox", "Di Moss", "Ed Park"].map((n, i) => person(`b${i}`, n, "Bank of America", i === 2 ? { chats: chat(15) } : {}));
const two = rows([...ubs, ...bofa, person("cold", "Fay Cole", "Lazard", { status: "sent", repliedAt: undefined, lastHeardAt: undefined })], [job("UBS"), job("Bank of America"), job("Lazard")]);
eq("one row per firm; someone you only cold emailed isn't asked", two.map((r) => [r.firm, r.state, r.pick?.c.id ?? null, r.people.length]), [["Bank of America", "ask", "b2", 5], ["UBS", "ask", "joe", 1], ["Lazard", "nobody", null, 0]]);
eq("one of the five: the others are mentioned", [othersNote(two[0]), othersNote(two[1])], [", or one of 4 others", ""]);
eq("someone who introduced you comes before someone you only talked to", rows([...bofa, person("ref", "Gus Hale", "Bank of America", { referral: { at: ago(12), source: "manual" } as never })], [job("Bank of America")])[0].pick?.c.id, "ref");
eq("left / declined / recruiter / shared inbox aren't asked", rows([person("l", "Hal Ito", "UBS", { outcome: { kind: "left", at: ago(1), confirmed: true } as never }), person("r", "Ida Jones", "UBS", { position: "Campus Recruiter" })], [job("UBS")])[0].state, "nobody");
eq("your own filing on the Rolodex beats the title: HR isn't asked, a banker with an HR-sounding title is", [rows([person("joe", "Joe Made", "UBS", { chats: chat(10), rolodexAs: "hr" })], [job("UBS")])[0].state, rows([person("r", "Ida Jones", "UBS", { position: "Campus Recruiter", chats: chat(10), rolodexAs: "network" })], [job("UBS")])[0].pick?.c.id], ["nobody", "r"]);

// It goes quiet by itself.
const told = (d: number, text: string, heard?: number) => rows([person("joe", "Joe Made", "UBS", wrote(ago(d), text, heard === undefined ? undefined : ago(heard))), person("kim", "Kim Lowe", "UBS")], [job("UBS", { submittedAt: ago(12) })])[0];
eq("an email saying you applied = waiting", [told(2, "I've just applied to the summer analyst program").state, told(2, "I submitted my application last night").state], ["waiting", "waiting"]);
eq("an email about something else doesn't count, and says so", [told(2, "Happy new year, hope you're well").state, !!told(2, "Happy new year").people.find((p) => p.c.id === "joe")?.emailedSince], ["ask", true]);
eq("no answer for a week: the next person", [told(8, "I have applied to UBS").state, told(8, "I have applied to UBS").pick?.c.id], ["next", "kim"]);
eq("they wrote back = done", told(8, "I have applied to UBS", 7).state, "done");
eq("an email from before you applied never counts", rows([person("joe", "Joe Made", "UBS", wrote(ago(20), "I applied to your insight day"))], [job("UBS", { submittedAt: ago(3) })])[0].state, "ask");

// Your decisions.
eq("not needed / said you asked", [rows(ubs, [job("UBS")], { asks: { ubs: { skip: ago(0) } } })[0].state, rows(ubs, [job("UBS")], { asks: { ubs: { asked: [{ contactId: "joe", at: ago(0) }] } } })[0].state], ["done", "waiting"]);

// Which applications.
eq("only this summer's SA, still waiting: not an insight day, another summer, an interview, a no, or 4 months ago", rows(ubs, [job("UBS", { role: "Women's Insight Program" })]).length + rows(ubs, [job("UBS", { summer: 2027, role: "2027 Summer Analyst" })]).length + rows(ubs, [job("UBS", { status: "interview" })]).length + rows(ubs, [job("UBS", { status: "rejected" })]).length + rows(ubs, [job("UBS", { submittedAt: ago(120) })]).length, 0);

// The lists and tonight's plan.
const fu = DEFAULT_SETTINGS.followUp;
const late = person("joe", "Joe Made", "UBS", { chats: chat(20), lastEmailedAt: ago(15) });
const todo = todoItems([late], {}, fu, undefined, NOW, null, undefined, rows([late], [job("UBS")]));
eq("To-do: the application email, and no second check-in for the same person", todo.map((t) => t.kind), ["ask"]);
const tonight = Object.values(nightPlan([late], {}, fu, 1, [], (at) => applyAsks(input([late], [job("UBS")]), at)))[0];
eq("tonight's list has it, once", tonight.items.map((i) => [i.label, i.name]), [[LABELS.askReferral, "Joe Made (UBS)"]]);
eq("the link", askHref("bank of america", "s:BofA:20"), "/application-emails?firm=bank%20of%20america&id=s%3ABofA%3A20");
eq("nothing applied = nothing owed", asksDue(rows(ubs, [])), []);

// The words.
const settings = { ...DEFAULT_SETTINGS, profile: { ...DEFAULT_SETTINGS.profile, name: "Alex Kim", email: "alex.kim@example.edu" } } as Settings;
const mail = composeApplied({ c: ubs[0], firm: "UBS", summer: 2028, referral: true, settings, templates: [] });
eq("says what you applied to, asks, nothing left blank", [mail.body.includes("have applied to the 2028 Summer Analyst Program"), mail.body.includes("putting in a word for me"), /\{\{|\[\[/.test(mail.subject + mail.body)], [true, true, false]);
const plain = composeApplied({ c: person("x", "Xi Wu", "UBS", wrote(ago(20), "hi")), firm: "UBS", summer: 2028, referral: false, settings, templates: [] });
eq("without the ask; in their thread", [plain.body.includes("putting in a word"), plain.subject, plain.threadId], [false, "Re: Hello", "t1"]);
eq("their reply quoting it isn't read as them referring you", !!referralEvidence(person("q", "Quin Ash", "UBS", { lastReply: { at: ago(0), messageId: "m", text: mail.body } as never })), false);
eq("never used as a first email", firstEmailTemplates([...DEFAULT_TEMPLATES, APPLIED_TEMPLATE]).some((t) => t.id === APPLIED_TEMPLATE.id), false);

// A firm's "application update" email that names no role → found in Gmail → the Process tracker's Applied column.
const email: AppEmail = { id: "1", threadId: "1", date: ago(0), from: "Bank of America Campus Careers <noreply@campuscareers.example.com>", subject: "Bank of America Application Update", text: "Dear Alex, We're pleased to confirm that we've successfully received your application. Our team will review it." };
const read = ruleRead(email);
eq("the Gmail search finds it", [applicationQuery().includes('subject:"application update"'), applicationQuery().includes('"received your application"')], [true, true]);
eq("read as a confirmation", [read.kind, canonBank(read.company)], ["confirmation", "bank of america"]);
const made = job("Bank of America", { role: UNNAMED_ROLE, summer: undefined, program: unnamedProgram(email) });
const cyc = { cycle: 2028, target: 2028 };
const row = { key: canonBank("Bank of America"), applied: [], allContacts: [] };
eq("→ Applied on the Process tracker", guessColumn(row, [made], cyc), "applied");
eq("→ on Application status, with how it's known", buildRecords({ jobs: [{ ...made, emails: [{ id: "1", kind: "confirmation", at: ago(0), subject: email.subject } as never] }], sheetApps: [], board: {}, bankNames: {}, targetSummer: 2028 }).filter(hasApplied).map((r) => [r.firm, /email/i.test(howKnown(r))]), [["Bank of America", true]]);
const insight = { ...email, text: "Thank you for applying to our Sophomore Insight Program. We've received your application." };
const ins = job("Bank of America", { role: UNNAMED_ROLE, summer: undefined, program: unnamedProgram(insight) });
eq("an insight program's doesn't", [programKind(ins), guessColumn(row, [ins], cyc)], ["insight", "watching"]);
eq("a new confirmation isn't filed under an insight program already confirmed", matchJob(read, [ins])?.id, undefined);
eq("applied with Coverage closed for a week: still moves, without a late text", [newlyApplied([job("UBS", { submittedAt: ago(7) })], NOW).length, lateApplied([job("UBS", { submittedAt: ago(7) })], NOW).length, lateApplied([job("UBS", { submittedAt: ago(1) })], NOW).length], [0, 1, 0]);
eq("a bank you applied to that isn't on your list gets added; a name that isn't a known firm doesn't", banksToAdd([job("UBS"), job("Evercore"), job("Evercore"), job("Jo's Diner")], ["ubs"]).map((t) => t.name), ["Evercore"]);

console.log(failed ? `\n${failed} failed` : "\nAll good.");
process.exit(failed ? 1 : 0);
