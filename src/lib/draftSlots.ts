/**
 * Fill only the blanks (owner, 2026-12-02: "optimize for cheaper / dumber models like DeepSeek flash or GLM flash").
 *
 * The old fill step sent the whole email and asked the model to send the whole email back with the [[AI: …]] slots
 * rewritten and "all other wording exactly as written". That costs a full email of output tokens per person, and a
 * weak model could reword the template, merge the sign-off into the signature or drop a line. Here the model only
 * sees each blank with a little text around it and answers one short string per blank; the email is put back
 * together by code, so the template's own words can't change whatever model answers. Pure: used by the browser
 * (split + splice), the /api/draft "slots" route (prompt + checks) and scripts/bench-draft.mts (scores).
 */

const ANY = /\[\[\s*AI:\s*[\s\S]*?\]\]|\{\{\s*\w+\s*\}\}/g;

export interface Slot {
  /** s1, s2… in the order they appear (subject first). */
  id: string;
  /** [[AI: …]] = write text by the instruction; {{x}} = a fact the template couldn't fill. */
  kind: "ai" | "placeholder";
  /** The instruction, or "x" for a placeholder. */
  ask: string;
  /** Up to ~160 characters on each side (other blanks shown as ___), so the fill fits the sentence. */
  before: string;
  after: string;
  field: "subject" | "body";
}

const CONTEXT = 160;
const blankOthers = (s: string) => s.replace(ANY, "___");

/** Every blank in the subject and body, in order. */
export function extractSlots(subject: string, body: string): Slot[] {
  const out: Slot[] = [];
  for (const [field, text] of [["subject", subject], ["body", body]] as const) {
    for (const m of text.matchAll(ANY)) {
      const at = m.index ?? 0;
      const raw = m[0];
      const ai = /^\[\[/.test(raw);
      const ask = ai ? raw.replace(/^\[\[\s*AI:\s*/, "").replace(/\]\]$/, "").trim() : raw.replace(/[{}\s]/g, "");
      // Context = this paragraph only (never the greeting or the signature), up to ~160 characters each side.
      const pre = text.slice(0, at);
      const post = text.slice(at + raw.length);
      const before = blankOthers(pre.slice(pre.lastIndexOf("\n\n") + 1)).trimStart().slice(-CONTEXT);
      const end = post.indexOf("\n\n");
      const after = blankOthers(end >= 0 ? post.slice(0, end) : post).slice(0, CONTEXT);
      out.push({ id: `s${out.length + 1}`, kind: ai ? "ai" : "placeholder", ask, before, after, field });
    }
  }
  return out;
}

/**
 * What a model answered, made safe to paste: one line, no blanks or markup left, no quotes around it, no em dashes
 * (the owner's style rule), and no "Hi Jane," / sign-off a weak model sometimes adds.
 */
export function cleanFill(text: unknown): string {
  let s = typeof text === "string" ? text : "";
  s = s.replace(ANY, "").replace(/\r?\n+/g, " ").replace(/\s{2,}/g, " ").trim();
  s = s.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "").trim();
  s = s.replace(/\s*[—–]\s*/g, ", ");
  if (/^(n\/a|none|null|undefined|unknown|leave (it )?(empty|blank)|\(empty\)|-)\.?$/i.test(s)) s = "";
  return s;
}

/** Put the answers back in. A blank with no answer is removed and the spacing around it tidied. */
export function spliceSlots(subject: string, body: string, fills: Record<string, string>): { subject: string; body: string } {
  let n = 0;
  const put = (text: string) =>
    text
      .replace(ANY, (_m, offset: number, whole: string) => {
        const fill = cleanFill(fills[`s${++n}`]);
        if (!fill) return "";
        // "this fall.[[AI: one sentence…]]": the template has no space before the blank; a sentence needs one.
        const prev = whole[offset - 1] ?? "";
        return /[.!?]/.test(prev) && /^[A-Za-z0-9"“(]/.test(fill) ? ` ${fill}` : fill;
      })
      .split("\n")
      .map((l) =>
        l
          .replace(/ {2,}/g, " ")
          .replace(/ +([,.;:!?])/g, "$1")
          .replace(/,([.!?])/g, "$1")
          .replace(/\( *\)/g, "")
          .trimEnd(),
      )
      .join("\n");
  const s = put(subject).trim();
  const b = put(body).replace(/\n{3,}/g, "\n\n");
  return { subject: s, body: b };
}

/** The contact's LinkedIn text, cut to what the slots need (Experience + Education first), so a cheap model reads less. */
export function trimProfile(text: string | undefined, max = 2500): string | undefined {
  if (!text) return undefined;
  const t = text.replace(/\n{2,}/g, "\n").trim();
  if (t.length <= max) return t;
  const at = t.search(/\n\s*Experience\s*\n/i);
  const edu = t.search(/\n\s*Education\s*\n/i);
  const parts: string[] = [];
  if (at >= 0) parts.push(t.slice(at, at + Math.round(max * 0.7)));
  if (edu >= 0) parts.push(t.slice(edu, edu + Math.round(max * 0.3)));
  return (parts.length ? parts.join("\n…\n") : t).slice(0, max);
}

// ---------------------------------------------------------------- the prompt (shared by the route and the benchmark)

export const SLOT_SYSTEM =
  "You fill blanks in a cold networking email a college student is writing to an investment banker. " +
  "For each blank you get its id, what to write, and the text right before and after it (other blanks show as ___). " +
  "Answer with text that fits exactly between the before and after text: a phrase or ONE sentence, no line breaks, no greeting, no sign-off, no quotes. " +
  'Use ONLY the facts given. Never invent schools, firms, groups, deals, people or experience. If the facts don\'t have what a blank asks for, answer "" (empty). ' +
  "A career path comes ONLY from the Experience section of the contact's profile; with no profile, use just their current firm and group from the facts. " +
  "Notes inside a blank's instruction are facts for that blank only. Never claim experience for the sender beyond the SENDER facts. " +
  'Write job titles in lowercase mid-sentence ("an associate"); keep acronyms like MD or VP. No em dashes. Concise, warm, professional, no flattery.';

export function slotPrompt(input: { contact: Record<string, unknown>; sender: Record<string, unknown>; slots: Pick<Slot, "id" | "ask" | "before" | "after" | "kind">[]; examples?: string[] }) {
  const facts = Object.fromEntries(Object.entries(input.contact).filter(([k, v]) => k !== "id" && v !== undefined && v !== ""));
  const blanks = input.slots
    .map((s) => `${s.id}: ${s.kind === "placeholder" ? `the contact's or sender's "${s.ask.replace(/_/g, " ")}"` : s.ask}\n   before: …${s.before.replace(/\n+/g, " ").slice(-120)}\n   after: ${s.after.replace(/\n+/g, " ").slice(0, 80)}…`)
    .join("\n");
  return (
    `CONTACT FACTS\n${JSON.stringify(facts)}\n\nSENDER\n${JSON.stringify(input.sender)}\n\nBLANKS\n${blanks}` +
    (input.examples?.length
      ? `\n\nHOW THE SENDER PERSONALIZES (their emails to OTHER people: copy the style only, never a name, firm, school or fact)\n${input.examples.map((x, i) => `--- ${i + 1} ---\n${x.slice(0, 1200)}`).join("\n")}`
      : "") +
    `\n\nAnswer with a JSON object with exactly these keys: ${input.slots.map((s) => `"${s.id}"`).join(", ")}; each value is the text for that blank (or "").`
  );
}

// ---------------------------------------------------------------- checks (the route warns; the benchmark scores)

/** Words that start sentences or are fine anywhere; anything else capitalized must come from the facts. */
const COMMON = new Set(
  "i i'm i've i'd my me we our you your they their he she his her it its the a an and but or so as at in on of for to from with by since while being seeing during after before this that these those hi hello thank thanks also just really especially as well investment banking banker analyst associate vice president director managing md vp ib m&a tmt fig rx dcm ecm levfin ma tech technology healthcare consumer industrials energy power real estate sponsors generalist group team lbo lbos dcf ipo ipos pe vc spac ebitda mba cfa coo summer fall spring winter january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday linkedin ceo cfo".split(
    " ",
  ),
);

/** Capitalized words in a fill that appear nowhere in the facts: possible inventions (a different firm, a school). */
export function unknownNames(fill: string, factsText: string): string[] {
  const facts = factsText.toLowerCase();
  // The first word of each sentence is capitalized anyway ("Learning…"), so it's skipped.
  const words = [...fill.matchAll(/\b[A-Z][A-Za-z&'.-]{1,}\b/g)].filter((m) => !/(^|[.!?]\s+)$/.test(fill.slice(0, m.index))).map((m) => m[0]);
  return [...new Set(words)].filter((w) => {
    const lw = w.toLowerCase().replace(/['.]s?$/, "");
    return !COMMON.has(lw) && !facts.includes(lw);
  });
}

export interface FillIssue {
  id: string;
  kind: "too_long" | "unknown_name" | "markup";
  text: string;
}

/** Problems with an answer: too long for a blank, markup left in, or names that aren't in the facts. */
export function checkFills(slots: Slot[] | Pick<Slot, "id" | "ask" | "kind">[], fills: Record<string, string>, factsText: string): FillIssue[] {
  const out: FillIssue[] = [];
  for (const s of slots) {
    const raw = typeof fills[s.id] === "string" ? fills[s.id] : "";
    if (/\[\[|\]\]|\{\{|\}\}/.test(raw)) out.push({ id: s.id, kind: "markup", text: "left template markup in the answer" });
    const f = cleanFill(raw);
    const limit = s.kind === "placeholder" ? 80 : 400;
    if (f.length > limit) out.push({ id: s.id, kind: "too_long", text: `${f.length} characters (limit ${limit})` });
    for (const w of unknownNames(f, `${factsText} ${s.ask}`)) out.push({ id: s.id, kind: "unknown_name", text: `"${w}" isn't in their facts` });
  }
  return out;
}

/** Everything a fill may draw names from, as one string for `unknownNames`. */
export function factsTextOf(contact: Record<string, unknown>, sender: Record<string, unknown>) {
  return Object.values({ ...contact, ...sender })
    .filter((v) => typeof v === "string")
    .join(" \n ");
}
