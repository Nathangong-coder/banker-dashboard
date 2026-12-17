/**
 * Finding emails (lib/emailFind.ts): what an Apollo / Hunter answer means (mocked answers, no real calls), the words
 * shown, what each outcome lets you do, the "Find emails" box's lines, and the patches a save writes.
 *   npm run check:emailfind
 */
import {
  anywayPatch,
  creditNote,
  enrichPatch,
  keysLine,
  lineFor,
  lookupPerson,
  nameFromSlug,
  noteOf,
  outcomeOf,
  parseLookup,
  readApollo,
  readHunter,
  rowActions,
  stepText,
  trackedMatch,
  verifiedPatch,
  verifyOutcome,
  type ApolloMatch,
  type EnrichResult,
  type LookupPerson,
} from "../src/lib/emailFind";
import { emailAcceptedOnly, emailUsable, emailVerified, emailWarning } from "../src/lib/outreach";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok ? `\n       got: ${JSON.stringify(detail)}` : ""}`);
};

const jane: LookupPerson = { id: "c1", firstName: "Jane", lastName: "Doe", name: "Jane Doe", bank: "Goldman Sachs", linkedin: "https://www.linkedin.com/in/jane-doe-1a2b/", region: "SF", location: "SF" };
const apollo = (p: Partial<ApolloMatch>): ApolloMatch => ({ first_name: "Jane", last_name: "Doe", linkedin_url: "http://www.linkedin.com/in/jane-doe-1a2b", title: "Investment Banking Analyst", city: "San Francisco", state: "California", country: "United States", organization: { name: "Goldman Sachs", primary_domain: "gs.com" }, ...p });

// ---- Apollo answers -------------------------------------------------------------------------------------------------
let a = readApollo(jane, apollo({ email: "jane.doe@gs.com", email_status: "verified" }), false);
check("verified Apollo match → the address, kept", a.email === "jane.doe@gs.com" && a.step.kind === "verified" && a.info?.domain === "gs.com" && a.info?.name === "Jane Doe", a);
a = readApollo(jane, apollo({ email: "jane.doe@gs.com", email_status: "extrapolated" }), false);
check("extrapolated → not used, offered as a candidate", !a.email && a.candidate?.email === "jane.doe@gs.com" && a.candidate.status === "extrapolated", a);
check("…in words", stepText(a.step) === 'Apollo has jane.doe@gs.com but marks it "extrapolated (a guess from the firm\'s pattern)", not verified', stepText(a.step));
a = readApollo(jane, apollo({ email: "email_not_unlocked@domain.com", email_status: "verified" }), false);
check("Apollo's locked placeholder = no email", !a.email && !a.candidate && a.step.kind === "no_email" && stepText(a.step) === "Apollo found them but has no email for them", a);
a = readApollo(jane, apollo({ email: null, personal_emails: ["jane@gmail.com"] }), true);
check("personal email only when you allow it (still unverified)", a.candidate?.email === "jane@gmail.com", a);
a = readApollo(jane, null, false);
check("no match", a.step.kind === "no_match" && stepText(a.step) === "Apollo has no match for them", a);
a = readApollo(jane, apollo({ email: "jdoe@gs.com", email_status: "verified", title: "Managing Director", city: "London", state: null, country: "United Kingdom", linkedin_url: null }), false);
check("London MD for an SF analyst → discarded, no address offered", !a.email && !a.candidate && a.step.kind === "mismatch" && a.step.who === "MD, London", a);
check("…in words", /^Apollo matched a different person \(MD, London\): they're in London, United Kingdom, not SF\. Discarded$/.test(stepText(a.step)), stepText(a.step));
a = readApollo(jane, apollo({ linkedin_url: "https://linkedin.com/in/someone-else", email: "x@gs.com", email_status: "verified" }), false);
check("different LinkedIn profile → discarded", a.step.kind === "mismatch" && /someone-else/.test(a.step.why ?? ""), a);
a = readApollo(jane, apollo({ organization: { name: "Morgan Stanley" }, email: "jane.doe@ms.com", email_status: "verified" }), false);
check("works at another firm → discarded", a.step.kind === "mismatch" && /Morgan Stanley/.test(a.step.why ?? ""), a);
a = readApollo({ ...jane, bank: "", lastName: "", firstName: "", name: "", region: undefined }, apollo({ email: "jane.doe@gs.com", email_status: "verified" }), false);
check("LinkedIn-only lookup (no bank) → match kept, firm comes back", a.email === "jane.doe@gs.com" && a.info?.firm === "Goldman Sachs", a);

// ---- Hunter answers -------------------------------------------------------------------------------------------------
let h = readHunter(jane, { email: "jane.doe@gs.com", score: 96, company: "Goldman Sachs", last_name: "Doe", verification: { status: "valid" } });
check("Hunter valid → used", h.email === "jane.doe@gs.com" && h.status === "valid (hunter score 96)", h);
h = readHunter(jane, { email: "jane.doe@gs.com", score: 74, company: "Goldman Sachs", last_name: "Doe", verification: { status: "accept_all" } });
check("Hunter accept_all → candidate with its score", !h.email && h.candidate?.score === 74 && h.candidate.status === "accept_all", h);
h = readHunter(jane, null);
check("Hunter nothing", h.step.kind === "nothing" && stepText(h.step) === "Hunter: nothing", h);
h = readHunter(jane, { email: "j.smith@gs.com", last_name: "Smith", verification: { status: "valid" } });
check("Hunter's other person → discarded", h.step.kind === "mismatch" && !h.email && !h.candidate, h);

// ---- Outcomes + actions ---------------------------------------------------------------------------------------------
const res = (p: Partial<EnrichResult>): EnrichResult => ({ id: "c1", email: null, source: null, ...p });
let o = outcomeOf(res({ email: "jane.doe@gs.com", source: "apollo", emailStatus: "verified", steps: [{ source: "apollo", kind: "verified", email: "jane.doe@gs.com" }] }));
check("found", o.state === "found" && o.text === "Found jane.doe@gs.com (Apollo, verified)", o);
check("found + tracked = already saved, nothing to click", rowActions(o, { tracked: true, hunter: true }).length === 0);
check("found + new person = Add", rowActions(o, { tracked: false, hunter: true }).join() === "add");
o = outcomeOf(
  res({
    steps: [
      { source: "apollo", kind: "unverified", email: "jane.doe@gs.com", status: "extrapolated" },
      { source: "hunter", kind: "unverified", email: "jdoe@gs.com", status: "accept_all", score: 70 },
    ],
    candidates: [
      { email: "jane.doe@gs.com", source: "apollo", status: "extrapolated" },
      { email: "jdoe@gs.com", source: "hunter", status: "accept_all", score: 70 },
    ],
  }),
);
check("two candidates → Apollo's (Hunter accept-all at 70 is weaker)", o.state === "unverified" && o.email === "jane.doe@gs.com" && o.steps.length === 2, o);
check("unverified → Use anyway + Check with Hunter", rowActions(o, { tracked: true, hunter: true }).join() === "anyway,verify");
check("…no Hunter key → no check", rowActions(o, { tracked: true, hunter: false }).join() === "anyway");
o = outcomeOf(res({ candidates: [{ email: "jane.doe@gs.com", source: "apollo", status: "extrapolated" }, { email: "jdoe@gs.com", source: "hunter", status: "webmail", score: 95 }] }));
check("a confident Hunter guess (95) beats Apollo's pattern guess", o.email === "jdoe@gs.com", o);
o = outcomeOf(res({ candidates: [{ email: "x@gs.com", source: "hunter", status: "invalid" }], steps: [{ source: "hunter", kind: "unverified", email: "x@gs.com", status: "invalid" }] }));
check("an invalid address is never offered", o.state === "none", o);
o = outcomeOf(res({ steps: [{ source: "apollo", kind: "mismatch", who: "MD, London", why: "they're in London" }, { source: "hunter", kind: "nothing" }] }));
check("only a different person → discarded, no Use anyway", o.state === "discarded" && !rowActions(o, { tracked: true, hunter: true }).includes("anyway") && rowActions(o, { tracked: true, hunter: true }).includes("retry"), o);
o = outcomeOf(res({ steps: [{ source: "apollo", kind: "no_match" }, { source: "hunter", kind: "nothing" }] }));
check("nothing anywhere", o.state === "none" && o.text === "Apollo has no match for them. Hunter: nothing", o);
check("route note = the steps", noteOf([{ source: "apollo", kind: "no_email" }]) === "Apollo found them but has no email for them" && noteOf([]) === "No match found");

// ---- Hunter's verifier ----------------------------------------------------------------------------------------------
let v = verifyOutcome({ email: "jane.doe@gs.com", status: "valid", score: 97 });
check("verifier valid → verified Hunter status", v.ok && v.emailStatus === "valid (hunter verifier, score 97)", v);
v = verifyOutcome({ email: "jane.doe@gs.com", status: "accept_all", score: 80 });
check("verifier accept_all → not verified, says why", !v.ok && /accept-all/.test(v.text), v);
v = verifyOutcome({ email: "jane.doe@gs.com", status: "pending" });
check("verifier still checking", !v.ok && /still checking/.test(v.text), v);

// ---- Saving + the drafting gate -------------------------------------------------------------------------------------
const base = { email: "", emailSource: undefined, emailStatus: undefined, emailAccepted: undefined } as Pick<Contact, "email" | "emailSource" | "emailStatus" | "emailAccepted">;
const anyway = { ...base, ...anywayPatch({ email: "jane.doe@gs.com", source: "apollo", status: "extrapolated" }) };
check("Use anyway: Apollo source, its status, your call", anyway.emailSource === "apollo" && anyway.emailStatus === "extrapolated" && anyway.emailAccepted === "jane.doe@gs.com");
check("…still not verified, but usable (drafts warn)", !emailVerified(anyway) && emailUsable(anyway) && emailAcceptedOnly(anyway));
// Owner, 2026-12-16: "if you can't get Apollo to get an email… you can guess. Just warn the user." A guess drafts,
// always with the same warning line; an address known to be bad never does.
check("a guess you didn't accept is usable, warned as a guess", emailUsable({ ...anyway, emailAccepted: undefined }) && /Guessed address/.test(emailWarning({ ...anyway, emailAccepted: undefined }) ?? ""));
check("accepting another address doesn't carry over (a guess again)", !emailAcceptedOnly({ ...anyway, email: "other@gs.com" }) && /Guessed address/.test(emailWarning({ ...anyway, email: "other@gs.com" }) ?? ""));
check("an address marked invalid isn't usable", !emailUsable({ ...anyway, emailAccepted: undefined, emailStatus: "invalid" }));
check("a Hunter guess saved into the sheet is a guess, not verified", !emailVerified({ email: "ryan.weir@citi.com", emailSource: "sheet", emailStatus: "hunter score 85" }) && emailUsable({ email: "ryan.weir@citi.com", emailSource: "sheet", emailStatus: "hunter score 85" }));
check("…until an email to it went out", emailVerified({ email: "ryan.weir@citi.com", emailSource: "sheet", emailStatus: "hunter score 85", sentAt: "2026-10-01T00:00:00Z" }));
check("a sheet address with no lookup status stays verified", emailVerified({ email: "a.b@citi.com", emailSource: "sheet", emailStatus: undefined }) && !emailWarning({ email: "a.b@citi.com", emailSource: "sheet", emailStatus: undefined, emailAccepted: undefined }));
const ver = { ...anyway, ...verifiedPatch("jane.doe@gs.com", "valid (hunter verifier, score 97)") };
check("Hunter-checked = verified, no longer 'your call'", emailVerified(ver) && !emailAcceptedOnly(ver) && ver.emailAccepted === undefined);
const ep = enrichPatch({ linkedin: "", position: "Analyst", headline: undefined }, res({ email: "jane.doe@gs.com", source: "apollo", emailStatus: "verified", linkedin: "https://linkedin.com/in/jane", title: "VP" }));
check("enrich patch: address + gaps only (your title stays)", ep.email === "jane.doe@gs.com" && ep.linkedin === "https://linkedin.com/in/jane" && ep.position === "Analyst", ep);

// ---- The "Find emails" box ------------------------------------------------------------------------------------------
check("name from a slug", nameFromSlug("https://www.linkedin.com/in/jane-doe-1a2b3c4/") === "Jane Doe" && nameFromSlug("linkedin.com/in/jdoe") === "" && nameFromSlug("https://www.linkedin.com/in/john-roe-cfa") === "John Roe");
let e = parseLookup("https://www.linkedin.com/in/jane-doe-1a2b3c4/")[0];
check("a LinkedIn link alone → link + name read from it", e?.linkedin === "https://www.linkedin.com/in/jane-doe-1a2b3c4/" && e.name === "Jane Doe" && e.nameFrom === "linkedin" && e.bank === "", e);
e = parseLookup("Jane Doe, Goldman Sachs")[0];
check("Name, Bank", e?.name === "Jane Doe" && e.bank === "Goldman Sachs" && e.nameFrom === "typed", e);
e = parseLookup("Jane Doe\tGoldman Sachs\tlinkedin.com/in/jdoe\t@gs.com")[0];
check("tabs from Excel + a domain", e?.name === "Jane Doe" && e.bank === "Goldman Sachs" && e.linkedin === "https://www.linkedin.com/in/jdoe/" && e.domain === "gs.com", e);
e = parseLookup("@gs.com Mary Lin, Goldman Sachs")[0];
check("a domain in the same piece as the name isn't part of the name", e?.name === "Mary Lin" && e.domain === "gs.com" && e.bank === "Goldman Sachs", e);
e = parseLookup("Jane Doe, Analyst, J.P. Morgan")[0];
check("a title isn't the bank; dotted bank names aren't domains", e?.bank === "J.P. Morgan" && e.domain === "", e);
e = parseLookup("Jane Doe - Moelis - moelis.com")[0];
check("dashes + a bare domain", e?.bank === "Moelis" && e.domain === "moelis.com", e);
check("header row, blanks, list markers skipped", parseLookup("Name, Bank\n\n- Jane Doe, Evercore\n2) John Roe, PJT").map((x) => x.name).join("|") === "Jane Doe|John Roe");
e = parseLookup("Jane Doe, Evercore, jane.doe@evercore.com")[0];
check("a line with an address already", e?.email === "jane.doe@evercore.com");

const contact = (id: string, name: string, bank: string, linkedin = ""): Contact =>
  ({ id, name, firstName: name.split(" ")[0], lastName: name.split(" ").slice(1).join(" "), bank, email: "", linkedin, status: "new", followUps: 0, region: "SF", location: "SF", position: "", comment: "", source: "sheet", history: [] }) as unknown as Contact;
const tracked = [contact("s:GS:19", "Jane Doe", "Goldman Sachs", "https://www.linkedin.com/in/jane-doe-1a2b3c4/"), contact("s:MS:20", "John Roe", "Morgan Stanley"), contact("s:EVR:5", "Ann Lee", "Evercore"), contact("s:PJT:6", "Ann Lee", "PJT Partners")];
check("tracked by LinkedIn slug", trackedMatch(parseLookup("linkedin.com/in/jane-doe-1a2b3c4")[0], tracked)?.id === "s:GS:19");
check("tracked by name + bank", trackedMatch(parseLookup("Johnny Roe, Morgan Stanley")[0], tracked)?.id === "s:MS:20");
check("name alone: only when one person fits", trackedMatch(parseLookup("John Roe")[0], tracked)?.id === "s:MS:20" && !trackedMatch(parseLookup("Ann Lee")[0], tracked));
check("a lookalike at another bank isn't them", !trackedMatch(parseLookup("Jane Doe, Lazard")[0], tracked));
check("pre-filled line round-trips", trackedMatch(parseLookup(lineFor(tracked[0]))[0], tracked)?.id === "s:GS:19" && lineFor(tracked[1]) === "John Roe, Morgan Stanley");

let lp = lookupPerson(parseLookup("Jane Dough, Goldman Sachs, @gs.com")[0], tracked[0]);
check("a refined spelling + domain win; their office stays", lp.person?.lastName === "Dough" && lp.person.domain === "gs.com" && lp.person.region === "SF" && lp.person.linkedin === tracked[0].linkedin, lp);
lp = lookupPerson(parseLookup("Priya Shah")[0], undefined);
check("no bank, no link → says what to add", !lp.person && /bank/.test(lp.why ?? ""), lp);
lp = lookupPerson(parseLookup("Priya Shah")[0], undefined, { bank: "Evercore", domain: (b) => (b === "Evercore" ? "evercore.com" : undefined) });
check("the box's bank fills it (+ its known domain)", lp.person?.bank === "Evercore" && lp.person.domain === "evercore.com", lp);
lp = lookupPerson(parseLookup("https://www.linkedin.com/in/x1y2z3")[0], undefined);
check("a link alone is enough (Apollo matches on it)", !!lp.person?.linkedin && lp.person.bank === "", lp);
lp = lookupPerson(parseLookup("Jane Doe, Evercore, jane.doe@evercore.com")[0], undefined);
check("an address already → nothing to look up", !lp.person && /address already/.test(lp.why ?? ""), lp);

// ---- Credits + keys -------------------------------------------------------------------------------------------------
check("credits before a run", creditNote(16, { apollo: 4, hunter: 1 }).startsWith("Uses about 16 Apollo credits (one per person)") && creditNote(1, { apollo: 1, hunter: 0 }) === "Uses about 1 Apollo credit (one per person)" && creditNote(0, { apollo: 1, hunter: 1 }) === "");
check("keys line", keysLine({ apollo: 4, hunter: 1 }) === "4 Apollo keys · 1 Hunter key" && keysLine({ apollo: 0, hunter: 0 }) === "No Apollo or Hunter key yet");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nemail finding OK");
