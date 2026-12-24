"use client";

import { useMemo } from "react";
import Link from "@/components/Link";
import { FOLLOW_UP_NEW } from "@/lib/defaults";
import { verdict, wilson, type Arm } from "@/lib/experiments";
import { wordingResults, type WordingArm } from "@/lib/reapproach";
import { useStore } from "@/lib/store";
import { followUpTemplate } from "@/lib/template";
import type { TouchIndex } from "@/lib/timingRun";
import type { Contact } from "@/lib/types";
import { Switch } from "./ui";

const armOf = (id: string, label: string, a: WordingArm): Arm => ({ id, label, drafted: a.sent, sent: a.sent, replied: a.replied, quiet: 0, rate: a.sent ? a.replied / a.sent : 0, ...wilson(a.replied, a.sent) });

/** Your follow-ups next to the ones that add something new, the switch that tests them, and what each got. */
export function ReapproachWording({ index }: { index: TouchIndex }) {
  const templates = useStore((s) => s.templates);
  const contacts = useStore((s) => s.contacts);
  const timing = useStore((s) => s.settings.timing);
  const steps = useStore((s) => s.settings.followUp.maxFollowUps);
  const setSettings = useStore((s) => s.setSettings);
  const upsert = useStore((s) => s.upsertTemplate);
  const on = !!timing?.wording;
  const res = useMemo(() => wordingResults(contacts, index.byContact), [contacts, index]);
  const turn = (v: boolean) => {
    // Added once, then yours to edit on Templates.
    if (v) for (const t of FOLLOW_UP_NEW) if (!templates.some((x) => x.id === t.id)) upsert(t);
    setSettings((x) => ({ ...x, timing: { ...x.timing, wording: v } }));
  };
  const total = res.current.sent + res.new.sent;
  const rows: [string, WordingArm][] = [
    ["Yours", res.current],
    ["New", res.new],
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <section className="rounded-lg border border-line bg-panel px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
        <Switch
          checked={on}
          onChange={turn}
          label="Test the new follow-ups against yours"
          hint="Half the people get each. Anyone who opened your email without answering always gets the new one. You still see every draft before it goes out."
        />
        {(on || total > 0) && (
          <div className="mt-2 border-t border-line pt-2">
            <table className="w-full max-w-md text-[13px]">
              <thead className="text-[12px] text-muted">
                <tr>
                  <th className="py-1 text-left font-semibold">Follow-up</th>
                  <th className="py-1 text-right font-semibold">Sent</th>
                  <th className="py-1 text-right font-semibold">Opened</th>
                  <th className="py-1 text-right font-semibold">Answered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(([label, a]) => (
                  <tr key={label} className="h-8">
                    <td>{label}</td>
                    <td className="num text-right">{a.sent}</td>
                    <td className="num text-right">{a.tracked ? `${a.opened} of ${a.tracked}` : "—"}</td>
                    <td className="num text-right">{a.replied}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-[12px] text-muted">{verdict(armOf("current", "Yours", res.current), armOf("new", "New", res.new))}</p>
          </div>
        )}
      </section>
      {FOLLOW_UP_NEW.filter((t) => (t.step ?? 1) <= steps).map((t) => {
        const step = t.step ?? 1;
        const mine = followUpTemplate({ followUps: step - 1 } as Contact, templates);
        const fresh = templates.find((x) => x.id === t.id) ?? t;
        return (
          <section key={t.id} className="rounded-lg border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
            <header className="flex flex-wrap items-baseline gap-x-3 border-b border-line px-4 py-2.5">
              <h2 className="text-[14px] font-semibold text-ink">{step === 1 ? "First follow-up" : "Second follow-up"}</h2>
              <Link href="/templates" className="ml-auto text-[12.5px] font-medium text-brass-ink hover:underline">
                Edit templates
              </Link>
            </header>
            <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-2 md:divide-x md:divide-line">
              <Email label="Yours" body={mine?.body ?? "No follow-up template yet."} />
              <Email label={step === 1 ? "New: one question they can answer by email" : "New: who else to ask"} body={fresh.body} />
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Email({ label, body }: { label: string; body: string }) {
  return (
    <div className="min-w-0 px-4 py-3 max-md:border-b max-md:border-line max-md:last:border-b-0">
      <h3 className="mb-1 text-[12px] font-semibold text-muted">{label}</h3>
      <p className="text-[13px] break-words whitespace-pre-line text-ink-2">{body}</p>
    </div>
  );
}
