import { buildRecords, isEnding } from "./appRecords";
import type { OpenedAt } from "./applied";
import type { JobApplication } from "./apply";
import { canonBank } from "./banks";
import { targetSummer } from "./programs";

/**
 * "Have you applied yet?" (owner, 2026-12-27: "i guess it depends"): the answer for that bank from your Applications
 * list, the Process board and when the application opened. Nothing on file = you answer it yourself. Pure.
 */
export interface AppFact {
  /** For the model. */
  line: string;
  /** The sentence without a model. */
  answer?: string;
  /** Worth checking when the reply uses it. */
  note?: string;
}

export function applicationFact(o: { bank: string; jobs: JobApplication[]; board?: Record<string, string>; opened?: Record<string, OpenedAt>; year?: string; tz?: string; now?: Date }): AppFact | undefined {
  const key = canonBank(o.bank);
  if (!key) return undefined;
  const now = o.now ?? new Date();
  const summer = targetSummer(o.year, now);
  const r = buildRecords({ jobs: o.jobs, sheetApps: [], board: o.board ?? {}, targetSummer: summer }).find((x) => x.bankKey === key && x.kind === "sa" && x.summer === summer);
  const program = `${summer} Summer Analyst`;
  if (r && isEnding(r.stage)) return { line: `their ${program} application there is over. Don't mention it: leave [Your answer: where your application stands]` };
  if (r && r.stage !== "to_apply" && r.stage !== "in_progress") {
    const on = r.submittedAt ? ` on ${new Date(r.submittedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: o.tz })}` : "";
    return { line: `already applied to the ${program} program${on}`, answer: `Yes, I submitted my application for the ${program} program${on}.` };
  }
  const open = o.opened?.[key];
  if (r || (open && Date.parse(open.at) <= now.getTime()))
    return {
      line: `has not applied to the ${program} program yet${open ? ", which is open" : ""}, and plans to`,
      answer: "I haven't applied yet, but I'm planning to.",
      note: `Your Applications list has no submitted application at ${o.bank}. Check that before you send.`,
    };
  return undefined;
}
