/**
 * The bank page's "Add people" box (lib/bulkContacts.ts): pasted lines → people to add, names from addresses,
 * duplicates, addresses that aren't the bank's, desks from the line.
 *   npm run check:bulkcontacts
 */
import { blocker, deskPlace, domainWarning, existingMatch, includeByDefault, nameFromEmail, parseBulk, pickDesk, reviewRows } from "../src/lib/bulkContacts";
import type { Contact } from "../src/lib/types";

let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${!ok ? `\n       got: ${JSON.stringify(detail)}` : ""}`);
};

const contact = (id: string, name: string, bank: string, email = "", aliases: string[] = []): Contact =>
  ({ id, name, firstName: name.split(" ")[0], lastName: name.split(" ").slice(1).join(" "), bank, email, aliases, status: "sent", followUps: 0, region: "SF", location: "SF", position: "", linkedin: "", comment: "", source: "sheet", history: [] }) as unknown as Contact;

// ---- Formats --------------------------------------------------------------------------------------------------------
const one = (s: string) => parseBulk(s)[0];
let e = one("jane.doe@jpmorgan.com");
check("bare address → email + name from it (marked as a guess)", e?.email === "jane.doe@jpmorgan.com" && e.name === "Jane Doe" && e.nameFrom === "email", e);
e = one("Jane Doe <jane.doe@jpmorgan.com>");
check("Name <address>", e?.name === "Jane Doe" && e.email === "jane.doe@jpmorgan.com" && e.nameFrom === "typed", e);
e = one('"Doe, Jane" <jdoe@jpmorgan.com>');
check('Gmail\'s "Last, First" <address>', e?.name === "Jane Doe" && e.email === "jdoe@jpmorgan.com", e);
e = one("Jane Doe, jane.doe@jpmorgan.com");
check("Name, address", e?.name === "Jane Doe" && e.email === "jane.doe@jpmorgan.com", e);
e = one("Jane Doe");
check("a name alone (email found later)", e?.name === "Jane Doe" && e.email === "" && e.nameFrom === "typed", e);
e = one("Jane Doe, jane.doe@jpmorgan.com, Analyst, SF Tech");
check("title and desk on the line", e?.title === "Analyst" && e.office === "SF" && e.team === "Tech" && e.name === "Jane Doe", e);
e = one("Jane Doe\tjane.doe@jpmorgan.com\tAssociate\tNY\tGeneralist");
check("tab-separated cells pasted from Excel", e?.name === "Jane Doe" && e.title === "Associate" && e.office === "NY" && e.team === "Generalist", e);
e = one("mailto:Jane.Doe@JPMorgan.com");
check("mailto: dropped", e?.email === "Jane.Doe@JPMorgan.com" && e.name === "Jane Doe", e);
e = one("Sean O'Brien - VP - sean.o'brien@jpmorgan.com");
check("an apostrophe in name and mailbox; spaced dashes split the title", e?.name === "Sean O'Brien" && e.email === "sean.o'brien@jpmorgan.com" && e.title === "VP", e);
e = one("'pat.lee@jpmorgan.com'");
check("quotes around an address are trimmed", e?.email === "pat.lee@jpmorgan.com" && e.name === "Pat Lee", e);
e = one("Austin Lee, austin.lee@jpmorgan.com");
check("a first name that is a city stays a name", e?.name === "Austin Lee" && !e.office, e);
e = one("jane.doe@jpmorgan.com, Houston, Energy");
check("address first, then office / team → Texas Energy", e?.office === "Texas" && e.team === "Energy" && e.name === "Jane Doe", e);

const many = parseBulk("Jane Doe <jane.doe@jpmorgan.com>, John Roe <john.roe@jpmorgan.com>; Doe, Ann <ann.doe@jpmorgan.com>");
check("a To: line with three people → three entries", many.length === 3 && many[1].name === "John Roe" && many[2].name === "Ann Doe", many);
const list = parseBulk("Name, Email\n1. Jane Doe <jane.doe@jpmorgan.com>\n\n- jsmith@jpmorgan.com\n# a note\n• Pat Lee");
check("header row, numbering, bullets, blank lines and # notes skipped", list.length === 3 && list[0].name === "Jane Doe" && list[1].email === "jsmith@jpmorgan.com" && list[2].name === "Pat Lee", list);
check("each entry knows its line", list.map((x) => x.line).join() === "2,4,6", list.map((x) => x.line));
check("keys differ for the same line pasted twice", new Set(parseBulk("Jane Doe\nJane Doe").map((x) => x.key)).size === 2);

// ---- Names from addresses -------------------------------------------------------------------------------------------
check("first.last → First Last", nameFromEmail("jane.doe@x.com") === "Jane Doe");
check("first_last and first-last", nameFromEmail("jane_doe@x.com") === "Jane Doe" && nameFromEmail("jane-doe@x.com") === "Jane Doe");
check("a middle initial is dropped", nameFromEmail("jane.m.doe@x.com") === "Jane Doe");
check("digits are dropped", nameFromEmail("jane.doe2@x.com") === "Jane Doe");
check("jdoe / janedoe / j.doe can't be split → left for you", nameFromEmail("jdoe@x.com") === "" && nameFromEmail("janedoe@x.com") === "" && nameFromEmail("j.doe@x.com") === "");
check("role mailboxes give no name", nameFromEmail("recruiting@x.com") === "" && nameFromEmail("no-reply@x.com") === "");
e = one("jdoe@jpmorgan.com");
check("…and the row asks you to type it", e?.name === "" && e.nameFrom === "" && blocker({ name: e.name, error: undefined }) === "Type their name.", e);

// ---- Domains --------------------------------------------------------------------------------------------------------
const contacts = [
  contact("s:JPM:19", "Kevin Park", "J.P. Morgan", "kevin.park@jpmorgan.com"),
  contact("s:JPM:20", "Maggie Han", "J.P. Morgan", "maggie.han@jpmchase.com"),
  contact("s:JPM:21", "Jonathan Smith", "J.P. Morgan"),
  contact("s:EVR:5", "Lisa Wong", "Evercore", "lisa.wong@evercore.com", ["lwong@evercore.com"]),
  contact("s:BAC:7", "Chris Lane", "Bank of America", "chris.lane@bofa.com"),
];
check("a domain your contacts there use is fine", domainWarning("new.person@jpmchase.com", "J.P. Morgan", contacts) === undefined);
check("a built-in bank domain is fine", domainWarning("a.b@jpmorgan.com", "J.P. Morgan", contacts) === undefined);
check("another bank's domain → warning naming it", /Evercore/.test(domainWarning("a.b@evercore.com", "J.P. Morgan", contacts) ?? ""), domainWarning("a.b@evercore.com", "J.P. Morgan", contacts));
check("a personal address → warning", /personal/.test(domainWarning("jane@gmail.com", "J.P. Morgan", contacts) ?? ""));
check("an unknown domain → warning with the bank's known domains", /jpmorgan\.com|jpmchase\.com/.test(domainWarning("jane@jpm-x.com", "J.P. Morgan", contacts) ?? ""), domainWarning("jane@jpm-x.com", "J.P. Morgan", contacts));
check("a domain that reads as the bank's name is fine", domainWarning("a.b@moelis.com", "Moelis & Company", []) === undefined, domainWarning("a.b@moelis.com", "Moelis & Company", []));

// ---- Duplicates -----------------------------------------------------------------------------------------------------
check("same address → duplicate", existingMatch({ name: "", email: "Kevin.Park@jpmorgan.com" }, "J.P. Morgan", contacts)?.id === "s:JPM:19");
check("an alias counts, even at another bank", /Evercore/.test(existingMatch({ name: "", email: "lwong@evercore.com" }, "J.P. Morgan", contacts)?.reason ?? ""));
check("a name that fits at the same bank (no email on file) → duplicate", existingMatch({ name: "Jon Smith", email: "jon.smith@jpmorgan.com" }, "J.P. Morgan", contacts)?.id === "s:JPM:21");
check("same name, other address → 'maybe'", /Maybe/.test(existingMatch({ name: "Kevin Park", email: "kpark@jpmorgan.com" }, "J.P. Morgan", contacts)?.reason ?? ""));
check("same name at another bank isn't a duplicate", !existingMatch({ name: "Chris Lane", email: "" }, "J.P. Morgan", contacts));
check("a new person isn't", !existingMatch({ name: "Priya Shah", email: "priya.shah@jpmorgan.com" }, "J.P. Morgan", contacts));

const rows = reviewRows(
  parseBulk(["kevin.park@jpmorgan.com", "Priya Shah <priya.shah@jpmorgan.com>", "priya.shah@jpmorgan.com", "Sam Ito <sam.ito@evercore.com>", "Bad One <bad@nowhere>", "jdoe@jpmorgan.com"].join("\n")),
  "J.P. Morgan",
  contacts,
);
check("review: existing person unticked with the reason", !includeByDefault(rows[0]) && /Already/.test(rows[0].dup?.reason ?? ""), rows[0]);
check("review: a new person ticked", includeByDefault(rows[1]) && !rows[1].warning, rows[1]);
check("review: listed twice → the second unticked", /Listed twice \(line 2\)/.test(rows[2].dup?.reason ?? ""), rows[2]);
check("review: other bank's address → warning but still ticked", !!rows[3].warning && includeByDefault(rows[3]), rows[3]);
check("review: a bad address → error, unticked", !!rows[4].error && !includeByDefault(rows[4]), rows[4]);
check("review: no name → ticked but blocked until typed", includeByDefault(rows[5]) && blocker(rows[5]) === "Type their name.", rows[5]);

// ---- Desks ----------------------------------------------------------------------------------------------------------
const desks = [{ office: "SF", team: "Tech" }, { office: "NY", team: "Generalist" }, { office: "NY", team: "Tech" }];
check("no desk words → the box's desk for all", pickDesk({}, desks, desks[1])?.team === "Generalist");
check("office + team on the line → that desk", JSON.stringify(pickDesk({ office: "NY", team: "Tech" }, desks, desks[0])) === JSON.stringify(desks[2]));
check("office only → that office's first desk", JSON.stringify(pickDesk({ office: "NY" }, desks, desks[0])) === JSON.stringify(desks[1]));
check("an office you don't target yet → its own desk", JSON.stringify(pickDesk({ office: "LA", team: "Tech" }, desks, desks[0])) === JSON.stringify({ office: "LA", team: "Tech" }));
check("team only → a desk with that team", pickDesk({ team: "Tech" }, desks, desks[1])?.office === "SF");
check("TMT counts as Tech", pickDesk({ office: "SF", team: "TMT" }, desks, null)?.team === "Tech" || pickDesk({ office: "SF", team: "TMT" }, desks, null)?.team === "TMT");
check("SF / NY / LA → that region", deskPlace("SF").region === "SF" && deskPlace("NY").location === "NY" && deskPlace("LA").region === "LA");
check("CHI → Chicago", deskPlace("CHI").location === "Chicago" && deskPlace("CHI").region === "CHI");
check("Texas → location Texas, region Other", deskPlace("Texas").location === "Texas" && deskPlace("Texas").region === "Other");
check("no desk → no office", deskPlace("").location === "" && deskPlace("").region === "Other");

console.log(failed ? `\n${failed} check(s) failed` : "\nall bulk-add checks passed");
process.exit(failed ? 1 : 0);
