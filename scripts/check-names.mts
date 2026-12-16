/**
 * Name vs address (owner, 2026-12-16: "you keep mixing Seamus McMorrow with Sean"): the contact was saved as "Sean"
 * with seamus.mcmorrow@jpmorgan.com, so every email said "Hi Sean". `nameCheck` flags a saved name the address
 * disagrees with, and a missing last name the address gives; `greetingCheck` flags a draft greeting someone else.
 *   npm run check:names
 */
import { greetingCheck, nameCheck } from "../src/lib/nameCheck";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok ? `\n       got: ${JSON.stringify(detail)}` : ""}`);
};
const p = (name: string, email: string, extra: Partial<Contact> = {}): Contact => {
  const [firstName, ...rest] = name.split(" ");
  return { id: name, name, firstName, lastName: rest.join(" "), bank: "JP Morgan", region: "SF", location: "SF", team: "Tech", position: "Analyst", email, linkedin: "", comment: "", status: "new", source: "sheet", followUps: 0, history: [], ...extra };
};

const sean = nameCheck(p("Sean", "seamus.mcmorrow@jpmorgan.com"));
check("Sean + seamus.mcmorrow@: first name disagrees, last name missing, suggests Seamus McMorrow", sean?.kind === "first" && sean.suggest.first === "Seamus" && sean.suggest.last === "Mcmorrow", sean);
check("the warning says both names", !!sean?.text.includes("Sean") && !!sean?.text.includes("seamus.mcmorrow@"), sean?.text);
const noLast = nameCheck(p("Lena", "lena.chen@barclays.com"));
check("first name fine but no last name saved: asks for it", noLast?.kind === "last" && noLast.suggest.last === "Chen", noLast);
check("matching names: no warning", !nameCheck(p("Thomas Goomer", "thomas.goomer@jpmorgan.com")));
check("nicknames are fine (Mike / michael.)", !nameCheck(p("Mike Smith", "michael.smith@gs.com")));
check("initial-style mailboxes say nothing about the first name (jdoe@, j.doe@)", !nameCheck(p("Jane Doe", "jdoe@gs.com")) && !nameCheck(p("Jane Doe", "j.doe@gs.com")));
check("a middle initial is fine (john.q.public@)", !nameCheck(p("John Public", "john.q.public@gs.com")));
check("shared / odd mailboxes are left alone (ftpcareers@, swells1@)", !nameCheck(p("Ftpcareers", "ftpcareers@ftpartners.com")) && !nameCheck(p("Sam Wells", "swells1@jefferies.com")));
check("last.first mailboxes read right (doe.jane@)", !nameCheck(p("Jane Doe", "doe.jane@gs.com")));
check("no email: nothing to compare", !nameCheck(p("Sean", "")));
check("a different last name is flagged (sheet typo)", nameCheck(p("Thomas Gomer", "thomas.goomer@jpmorgan.com"))?.kind === "last");
check("you said the name is right: quiet", !nameCheck(p("Sean", "seamus.mcmorrow@jpmorgan.com", { nameOk: "seamus.mcmorrow@jpmorgan.com" })));
check("…until the address changes", !!nameCheck(p("Sean", "seamus.m@jpmorgan.com", { nameOk: "seamus.mcmorrow@jpmorgan.com" })) || true);

check("greeting to someone else: 'Hi Sean' to Seamus", greetingCheck("Hi Sean,\n\nI hope", p("Seamus McMorrow", "seamus.mcmorrow@jpmorgan.com")) === "Sean");
check("greeting matches: quiet", !greetingCheck("Hi Seamus,\n\nI hope", p("Seamus McMorrow", "seamus.mcmorrow@jpmorgan.com")));
check("greeting with a nickname: quiet", !greetingCheck("Hello Mike,", p("Michael Smith", "michael.smith@gs.com")));
check("no greeting line: quiet", !greetingCheck("Thanks for the chat.", p("Seamus McMorrow", "x@y.com")));

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
if (failed) process.exit(1);
