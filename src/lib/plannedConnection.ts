/**
 * The connection a first email will lean on (owner, 2026-12-04): which tie, why (the field and the words that matched),
 * the subject line, tailored or template hook, the tech hook, a smart mention, and how strong it is, so you can send
 * the strongest emails first. Pure: everything comes from affinityOf / composeOutreach / hookFor / mentionFor, the
 * same calls the drafting code makes, so the chip always says what the drafted email will say.
 * `npm run check:outreach` compares it with rendered emails.
 */
import type { Contact, Settings, Status } from "./types";
import { affinityEvidence, composeOutreach, EVIDENCE_LABEL, PATH, rulesOf, seniorSkipReason, type Affinity, type EvidenceField } from "./outreach";
import { hookFor } from "./hooks";
import { mentionFor, MIN_RATING } from "./smartMention";

export type Strength = "strong" | "medium" | "weak";
export const STRENGTH_RANK: Record<Strength, number> = { strong: 3, medium: 2, weak: 1 };

/** The order affinityOf tries them in (the first that applies wins). */
export const AFFINITY_ORDER: Affinity[] = ["volunteer", "sports", "hometown", "heritage", "grad", "school", "city", "system", "state", "standard"];

/** Strong = a personal tie (volunteering, a sport, your hometown, heritage, your own school); medium = a wider school group. */
export const AFFINITY_STRENGTH: Record<Affinity, Strength> = {
  volunteer: "strong",
  sports: "strong",
  hometown: "strong",
  heritage: "strong",
  grad: "strong",
  school: "strong",
  city: "medium",
  system: "medium",
  state: "medium",
  standard: "weak",
};

export interface ConnectionEvidence {
  field: EvidenceField;
  /** "Comment column (your notes)", "LinkedIn headline"… */
  source: string;
  /** The words that matched, as written there. */
  text: string;
}

export interface PlannedConnection {
  kind: Affinity;
  /** "Fellow Bruin", "Fellow UC student (UC Berkeley)", "Fellow Washingtonian (Seattle)", "Volunteer: tutoring", "Standard". */
  label: string;
  strength: Strength;
  /** Higher = send first: strength, then the rules' priority, then a chat mention, then a tailored hook. */
  score: number;
  evidence: ConnectionEvidence[];
  /** The subject the first email gets. */
  subject: string;
  /** The subject of the draft that already exists, when it differs (written earlier, or edited by you). */
  draftSubject?: string;
  /** A question about their profile or a "your path from X to Y" hook (both need a captured profile) vs the template wording. */
  tailored: boolean;
  /** What on their LinkedIn the email asks about, with the words it's from: the draft's own once it's written. */
  tailor?: { fact: string; quote: string; source: string };
  /** A LinkedIn profile is captured (without one the hook is always the template wording). */
  hasProfile: boolean;
  /** Paragraph 1's team hook ("Tech"), when it goes in. */
  techHook?: string;
  /** A good chat with someone else at the bank that the email will name. */
  mention?: { contactId: string; name: string; rating: number };
  /** Why an MD+ is held back (no tie), from seniorSkipReason. */
  held?: string;
  /** VP / Director wording: the seniority line folds into the hook. */
  seniorWording: boolean;
  /** Things composeOutreach flags for a look before sending. */
  flags: string[];
}

const EMAILED: Status[] = ["sent", "followed_up", "replied", "call_scheduled", "done"];
/** Already had a first email (the chip is about the next first email). */
export const wasEmailed = (c: Pick<Contact, "sentAt" | "status">) => !!c.sentAt || EMAILED.includes(c.status);

/** The plan for this contact's first email, or undefined once they've been emailed. */
export function plannedConnection(c: Contact, s: Settings, contacts: Contact[] = []): PlannedConnection | undefined {
  if (wasEmailed(c)) return undefined;
  const rules = rulesOf(s);
  const plan = composeOutreach(c, s);
  const a = plan.affinity;
  const p = s.profile;
  const nick = p.schoolNickname || `${p.school || "school"} student`;

  const evidence: ConnectionEvidence[] = [];
  const add = (e?: { field: EvidenceField; text: string }) => {
    if (e && !evidence.some((x) => x.field === e.field && x.text === e.text)) evidence.push({ ...e, source: EVIDENCE_LABEL[e.field] });
  };
  add(affinityEvidence(c, a, rules));
  // Heritage / volunteer / sports emails also use the school tie (subject line, "journey at UCLA").
  if (a.school && a.kind !== a.school) add(affinityEvidence(c, { ...a, kind: a.school }, rules));

  const named = (t?: string) => (t && t.trim() ? ` (${t.trim()})` : "");
  const label = (() => {
    switch (a.kind) {
      case "volunteer":
        return `Volunteer: ${(evidence[0]?.text ?? "volunteering").toLowerCase()}`;
      case "sports":
        return a.sport?.label.trim() ? `Fellow ${a.sport.label.trim()}` : `Sport: ${a.sport?.word.toLowerCase() ?? "shared"}`;
      case "hometown":
        return `${rules.hometown.demonym.trim() ? `Fellow ${rules.hometown.demonym.trim()}` : `From ${(p.hometown || "your hometown").split(",")[0]}`}${named(a.schoolName || a.place)}`;
      case "heritage":
        return `${rules.heritage.word.trim()} (your notes)`;
      case "school":
        return `Fellow ${nick}`;
      case "grad":
        return `Fellow ${nick}${named(rules.grad.name)}`;
      case "city":
      case "system":
      case "state":
        return `Fellow ${rules[a.kind].label} student${named(a.schoolName)}`;
      default:
        return "Standard";
    }
  })();

  const mentionCfg = s.emailStyle.smartMentions;
  const m = mentionCfg && !mentionCfg.on ? undefined : mentionFor(c, contacts, mentionCfg?.minRating ?? MIN_RATING);
  const tailored = plan.hook.includes(PATH) || !!plan.tailor;
  // A written draft says what it really asked; one written without a question doesn't promise one.
  const t = c.draft && c.draftMeta ? c.draftMeta.tailor : plan.tailor;
  let strength = AFFINITY_STRENGTH[a.kind];
  // A good chat at the bank is a real tie too: a standard email that names one ranks with the school groups.
  if (strength === "weak" && m) strength = "medium";
  const score = STRENGTH_RANK[strength] * 100 + (AFFINITY_ORDER.length - AFFINITY_ORDER.indexOf(a.kind)) * 5 + (m ? 3 : 0) + (tailored ? 1 : 0);
  const hook = hookFor(c, s);
  const draftSubject = c.draft?.subject && c.draft.subject !== plan.subject ? c.draft.subject : undefined;

  return {
    kind: a.kind,
    label,
    strength,
    score,
    evidence,
    subject: plan.subject,
    draftSubject,
    tailored,
    tailor: t && { fact: t.fact, quote: t.quote, source: t.source },
    hasProfile: !!c.profile?.text?.trim(),
    techHook: plan.techHook ? hook.name : undefined,
    mention: m ? { contactId: m.contactId, name: m.name, rating: m.rating } : undefined,
    held: seniorSkipReason(c, rules),
    seniorWording: /^I know you are extremely busy/.test(plan.hook),
    flags: plan.flags,
  };
}

/** Strongest first (for "Ready to email" lists); people with no plan go last. */
export function byConnection<T>(items: T[], planOf: (x: T) => PlannedConnection | undefined): T[] {
  const score = new Map(items.map((x) => [x, planOf(x)?.score ?? -1]));
  return [...items].sort((x, y) => score.get(y)! - score.get(x)!);
}
