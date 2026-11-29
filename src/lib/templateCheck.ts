import type { Contact, Settings } from "./types";
import { fillPlaceholders } from "./template";
import { normalizeBody, withSignature } from "./emailFormat";

/**
 * "Is this follow-up word for word my template?" (owner, 2026-11-27: "very easy to check the AI isn't tweaking").
 * The expected text is your template with only the placeholders filled in and your signature added, the same steps
 * drafting takes with no AI. `exact` = the draft is that text. `parts` mark what was filled in (their name, your
 * name…) so you can see at a glance that nothing else changed. Pure, covered by `check:outreachhome`.
 */
export interface CheckPart {
  text: string;
  /** Filled in by Coverage: the placeholder's name, or "signature". Undefined = your template's own words. */
  filled?: string;
}

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}|\[\[AI:[^\]]*\]\]/g;
const norm = (s: string) => normalizeBody(s).replace(/\s+$/g, "").trim();

export function templateCheck(templateBody: string, draftBody: string, c: Contact, s: Settings): { exact: boolean; expected: string; parts: CheckPart[] } {
  const expected = norm(withSignature(fillPlaceholders(templateBody, c, s), s.profile));
  const exact = norm(draftBody) === expected;
  return { exact, expected, parts: partsOf(templateBody, expected) };
}

/** The template's own words found in order in the filled text; what's between them was filled in. Best effort. */
function partsOf(templateBody: string, filled: string): CheckPart[] {
  const chunks: { text: string; next?: string }[] = [];
  let last = 0;
  for (const m of templateBody.matchAll(PLACEHOLDER)) {
    chunks.push({ text: templateBody.slice(last, m.index), next: m[1] ?? "ai" });
    last = (m.index ?? 0) + m[0].length;
  }
  chunks.push({ text: templateBody.slice(last) });
  const parts: CheckPart[] = [];
  let at = 0;
  let pending: string | undefined;
  for (const ch of chunks) {
    // Whitespace / a trailing "a" before a placeholder can change ("a {{x}}" → "an analyst"): match the core.
    const core = ch.text.trim().replace(/\s+an?$/i, "").trim();
    if (!core) {
      pending = ch.next ?? pending;
      continue;
    }
    const i = filled.indexOf(core, at);
    if (i < 0) return [{ text: filled }];
    if (i > at) parts.push({ text: filled.slice(at, i), filled: pending ?? "text" });
    parts.push({ text: core });
    at = i + core.length;
    pending = ch.next;
  }
  if (at < filled.length) parts.push({ text: filled.slice(at), filled: pending ?? "signature" });
  return parts;
}
