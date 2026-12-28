import { seniorException, type OutreachRules } from "./outreach";
import { isVpPlus } from "./titles";
import type { Contact } from "./types";

export { isVpPlus };

export interface SeniorWarning {
  /** The title that triggered it. */
  title: string;
  /** One of your senior-exception ties applies (still warned, but softer). */
  tie?: string;
  text: string;
}

export function vpPlusWarning(c: Pick<Contact, "position" | "headline" | "school" | "comment" | "profile" | "location"> & { seniorOk?: string }, rules?: OutreachRules): SeniorWarning | undefined {
  const title = c.position || c.headline;
  if (!isVpPlus(title)) return undefined;
  // Your "email them anyway" on this person, or the rule turned off, counts like a tie: warned, never blocked.
  const tie = c.seniorOk ? "you chose to email them" : rules?.allowSenior ? "VP+ rule off" : seniorException(c, rules);
  return {
    title: title!,
    tie,
    text: tie ? `VP or above (${title}); allowed by your ${tie} exception, but double-check` : `VP or above (${title}). Your rule: don't email VP+`,
  };
}
