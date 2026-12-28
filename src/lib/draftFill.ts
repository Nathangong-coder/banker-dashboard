"use client";

import { callApi } from "./api";
import { aiKeysFor } from "./keys";
import { asSpliced, extractSlots, refusalOf, spliceSlots, type FillIssue } from "./draftSlots";
import { plainQuestion, tailorOf, type TailorFact, type TailorPick } from "./tailorFacts";
import type { Settings } from "./types";

export type FillContact = { id: string; name: string; bank: string; position: string; location: string; region: string; school?: string; headline?: string; comment: string; profile?: string };
export type FillUsage = { provider: string; model: string; in: number; out: number; cached?: number }[];

/**
 * Settings whose AI chain starts with your drafting model (Settings → Data), the main model and its backups behind it.
 * Without a drafting model, or without a key for its provider, the settings are unchanged.
 */
export function draftingSettings(s: Settings): Settings {
  const d = s.ai.drafting;
  if (!d?.model || !aiKeysFor(s, d.provider).length) return s;
  if (d.provider === s.ai.provider && d.model === s.ai.model) return s;
  const rest = [{ provider: s.ai.provider, model: s.ai.model }, ...(s.ai.fallbacks ?? [])];
  return { ...s, ai: { ...s.ai, provider: d.provider, model: d.model, fallbacks: rest.filter((m) => !(m.provider === d.provider && m.model === d.model)) } };
}

/**
 * Write the [[AI: …]] blanks (and any {{placeholder}} still empty) of one email. Only the blanks go to the model;
 * the email is put back together here, so your template's wording, line breaks and signature never pass through
 * the model (lib/draftSlots.ts). `issues` = answers worth a look (a name that isn't in their facts). `about` = the
 * thing on their profile the email asks about: when the AI's question is refused (it said something that isn't on the
 * profile) or left empty, the plain one written by code goes in; `tailor` = what to keep on the draft.
 */
export async function aiFill(
  input: { contact: FillContact; sender: Record<string, string | undefined>; subject: string; body: string; examples?: string[]; about?: TailorFact },
  s: Settings,
  opts: { exact?: boolean; task?: string } = {},
): Promise<{ subject: string; body: string; issues: FillIssue[]; usage: FillUsage; fills: Record<string, string>; tailor?: TailorPick }> {
  const slots = extractSlots(input.subject, input.body);
  if (!slots.length) return { subject: input.subject, body: input.body, issues: [], usage: [], fills: {} };
  const sender = Object.fromEntries(Object.entries(input.sender).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1]));
  const r = await callApi<{ fills: Record<string, string>; issues: FillIssue[]; usage?: FillUsage }>(
    "/api/draft",
    { mode: "slots", contact: input.contact, sender, slots: slots.map(({ id, kind, ask, before, after }) => ({ id, kind, ask, before, after })), ...(input.examples?.length ? { examples: input.examples } : {}) },
    // `exact`: the benchmark asks one model only, so a failure isn't hidden by a backup answering.
    opts.exact ? s : draftingSettings(s),
    { task: opts.task ?? "draft.first" },
  );
  const issues = r.issues ?? [];
  const q = input.about && slots.find((x) => tailorOf(x.ask));
  const said = q && asSpliced(r.fills[q.id] ?? "");
  const tailor = q && tailorPickOf(input.about!, said || undefined, said ? undefined : (refusalOf(issues, q.id) ?? "the AI left it empty"));
  const fills = tailor ? { ...r.fills, [q.id]: tailor.text } : r.fills;
  return { ...spliceSlots(input.subject, input.body, fills), issues, usage: r.usage ?? [], fills, tailor };
}

/** What a draft keeps about the path or question it's built on; with no `question` from the AI, the plain one (`refused` = why). */
export function tailorPickOf(f: TailorFact, question?: string, refused?: string): TailorPick {
  if (f.kind === "path") return { id: f.id, kind: f.kind, fact: f.fact, quote: f.quote, source: f.source, text: `path from ${f.name}` };
  return { id: f.id, kind: f.kind, fact: f.fact, quote: f.quote, source: f.source, text: question ?? asSpliced(plainQuestion(f)), ...(question ? {} : { plain: true }), ...(refused ? { refused } : {}) };
}
