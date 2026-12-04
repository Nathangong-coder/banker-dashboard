"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { agentModelOf, agentModelOptions, type AgentModelRef } from "@/lib/agentRun";
import { useExtension } from "@/lib/applyBridge";
import { aiReady } from "@/lib/keys";
import { Card, CardHeader, Select } from "./ui";

const refKey = (m?: AgentModelRef) => (m ? `${m.provider}/${m.model}` : "");

/**
 * The browser agent as a backup, everywhere (owner, 2026-12-03: "don't make an agent tab, make things use agents as a
 * default, at least as a backup"). There's no Agent page any more: the agent steps in on its own where the fixed steps
 * fail (scheduling a Gmail draft), and your AI model rewords LinkedIn searches that find nobody. This card only picks
 * the model and how far the agent goes.
 */
export function AgentSettings() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const ext = useExtension((s) => s.version);
  const options = useMemo(() => agentModelOptions(settings), [settings]);
  const saved = settings.agent ?? {};
  const auto = agentModelOf({ ...settings, agent: { ...saved, model: undefined } });
  const set = (patch: Partial<NonNullable<typeof settings.agent>>) => setSettings((s) => ({ ...s, agent: { ...(s.agent ?? {}), ...patch } }));

  return (
    <Card id="agent">
      <CardHeader
        title="AI backup (browser agent)"
        sub="On by default. When Coverage's fixed steps can't finish something, an AI reads the screen and finishes it, and it never presses Send, Submit, Buy or Delete. It also rewrites LinkedIn searches that find nobody at a bank."
      />
      <div className="grid gap-3 px-4 pb-4 text-[12.5px] sm:grid-cols-2">
        <label className="block text-muted">
          Model
          <Select className="mt-0.5 w-full" value={refKey(saved.model)} onChange={(e) => set({ model: options.find((o) => refKey(o) === e.target.value) })} disabled={!options.length}>
            <option value="">{auto ? `Same as your main AI model (${auto.model})` : "Add an AI key above first"}</option>
            {options.map((o) => (
              <option key={refKey(o)} value={refKey(o)}>
                {o.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="block text-muted">
          Scheduling drafts in Gmail
          <Select className="mt-0.5 w-full" value={saved.gmail ?? "fallback"} onChange={(e) => set({ gmail: e.target.value as "script" | "fallback" | "agent" })}>
            <option value="fallback">Fixed steps, then the AI when they fail (recommended)</option>
            <option value="agent">The AI every time (slower, costs tokens)</option>
            <option value="script">Fixed steps only</option>
          </Select>
        </label>
        <label className="block text-muted">
          Screenshots
          <Select className="mt-0.5 w-full" value={saved.see ?? "auto"} onChange={(e) => set({ see: e.target.value as "auto" | "always" })}>
            <option value="auto">Only when it&apos;s stuck (cheaper)</option>
            <option value="always">Every step (models that can see only)</option>
          </Select>
        </label>
        <p className="self-end text-muted">
          {!aiReady(settings)
            ? "No AI key yet: the fixed steps still run, there's just no backup."
            : !ext
              ? "Needs the Coverage extension (test build) for anything in your browser. LinkedIn rewording works without it."
              : `Ready: extension ${ext}.`}
        </p>
      </div>
    </Card>
  );
}
