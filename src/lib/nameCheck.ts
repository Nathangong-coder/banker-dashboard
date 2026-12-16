import type { Contact } from "./types";
import { normName, sameFirst } from "./nameMatch";

/**
 * Does the saved name agree with the email address? (owner, 2026-12-16: "you keep mixing Seamus McMorrow with Sean":
 * the JPM row said "Sean" with seamus.mcmorrow@jpmorgan.com, so the drafts said "Hi Sean".) Only first.last-style
 * mailboxes are read (first.last, first_last, last.first, first.m.last); jdoe@ / swells1@ / ftpcareers@ say nothing.
 * Pure; `npm run check:names`.
 */

export interface NameIssue {
  /** "first": the first name disagrees with the address; "last": the last name is missing or different. */
  kind: "first" | "last";
  text: string;
  /** The name the address gives, to offer as a one-click fix. */
  suggest: { first: string; last: string };
}

const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);

/** The first and last name a first.last mailbox spells, or null when it doesn't spell two names. */
function namesIn(email: string, savedLast: string): { first: string; last: string } | null {
  const local = (email.split("@")[0] ?? "").toLowerCase();
  if (/\d/.test(local)) return null;
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return null;
  const words = parts.filter((w) => w.length > 1);
  if (words.length !== 2) return null;
  // last.first when the saved last name is the first piece
  const sl = normName(savedLast).replace(/ /g, "");
  if (sl && words[0] === sl) return { first: words[1], last: words[0] };
  return { first: words[0], last: words[words.length - 1] };
}

export function nameCheck(c: Pick<Contact, "name" | "firstName" | "lastName" | "email"> & { nameOk?: string }): NameIssue | undefined {
  const email = (c.email ?? "").trim().toLowerCase();
  if (!email || c.nameOk?.toLowerCase() === email) return undefined;
  const words = normName(c.name).split(" ").filter(Boolean);
  const first = normName(c.firstName || words[0] || "").split(" ")[0] ?? "";
  const last = normName(c.lastName || (words.length > 1 ? words[words.length - 1] : "")).replace(/ /g, "");
  const got = namesIn(email, last);
  if (!got || !first) return undefined;
  const suggest = { first: cap(got.first), last: cap(got.last) };
  const at = `${email.split("@")[0]}@`;
  if (!sameFirst(first, got.first)) {
    return {
      kind: "first",
      text: `Saved as "${c.name}", but the address is ${at}… Is it ${suggest.first}${last ? "" : ` ${suggest.last}`}? Emails will say "Hi ${cap(first)}".`,
      suggest,
    };
  }
  if (!last) return { kind: "last", text: `No last name saved; the address says ${suggest.last}.`, suggest };
  if (last !== got.last) return { kind: "last", text: `Last name saved as "${cap(last)}", the address says ${suggest.last}.`, suggest };
  return undefined;
}

/** The name a draft greets ("Hi Sean," → "Sean") when it isn't the person's first name; undefined when it fits. */
export function greetingCheck(body: string, c: Pick<Contact, "name" | "firstName">): string | undefined {
  const m = /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\s+([A-Za-z][A-Za-z'-]*)\s*[,!]/i.exec(body);
  if (!m) return undefined;
  const first = c.firstName || c.name.split(" ")[0] || "";
  return sameFirst(m[1], first) ? undefined : m[1];
}
