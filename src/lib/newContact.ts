import { canonBank } from "./banks";
import { locationForRegion, normLocation, normTeam } from "./locationTeam";
import { detectRegion } from "./region";
import type { CellRef, Contact, Region } from "./types";
import { linkedinSlug, personName, splitName, uid } from "./util";

/**
 * Adding one person by hand: the checks and the record. Pure, so the dashboard (actions.ts#addManualContact) and the
 * ChatGPT / Claude connector (lib/connector.ts) follow the same rules.
 */
export interface NewContact {
  name: string;
  bank: string;
  linkedin: string;
  email: string;
  position: string;
  location: string;
  team: string;
  region: Region;
  comment: string;
}

/** Throws with what's wrong: missing name / bank, a bad link or address, or someone you already have. */
export function buildContact(input: NewContact, contacts: Contact[], opts: { ref?: CellRef; note?: string; now?: string } = {}): Contact {
  const name = personName(input.name);
  const bank = input.bank.trim();
  const linkedin = input.linkedin.trim();
  const email = input.email.trim();
  if (!name || !bank) throw new Error("Name and bank are required.");
  if (linkedin && !/linkedin\.com\/in\//i.test(linkedin)) throw new Error("That LinkedIn link should look like linkedin.com/in/…");
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Error("That email address doesn't look right.");
  // Never re-contact anyone: duplicates by email, LinkedIn slug, or name + bank.
  const slug = linkedin ? linkedinSlug(linkedin) : "";
  const dup = contacts.find(
    (c) =>
      (email && c.email.toLowerCase() === email.toLowerCase()) ||
      (slug && linkedinSlug(c.linkedin) === slug) ||
      (c.name.toLowerCase() === name.toLowerCase() && canonBank(c.bank) === canonBank(bank)),
  );
  if (dup) throw new Error(`${dup.name} (${dup.bank}) is already in your contacts${dup.sentAt || dup.status !== "new" ? `, status ${dup.status.replace("_", " ")}` : ""}.`);

  const { first, last } = splitName(name);
  return {
    id: uid("c"),
    name,
    firstName: first,
    lastName: last,
    bank,
    region: input.region,
    location: locationForRegion(normLocation(input.location), input.region, detectRegion),
    team: input.team.trim() ? normTeam(input.team) : undefined,
    position: input.position.trim(),
    email,
    emailSource: email ? "manual" : undefined,
    linkedin,
    comment: input.comment.trim(),
    status: "new",
    source: "manual",
    ref: opts.ref,
    followUps: 0,
    history: [{ at: opts.now ?? new Date().toISOString(), type: "note", note: opts.note ?? "Added by hand" }],
  };
}
