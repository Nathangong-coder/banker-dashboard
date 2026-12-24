"use client";

import { useMemo, useState } from "react";
import { bankTypeOf, inProcess } from "@/lib/bankTypes";
import { liveKind, talkedTo } from "@/lib/bankWork";
import { teamOf } from "@/lib/locationTeam";
import { seniorBlocked } from "@/lib/outreachRun";
import { silentBanks, type SilentBank } from "@/lib/reapproach";
import { bankKey, useStore } from "@/lib/store";
import { latestOpens, touchIndex, type TouchIndex } from "@/lib/timingRun";
import type { Contact } from "@/lib/types";
import { useBankViews } from "./useBankViews";

/**
 * Banks you've emailed where nobody ever answered, with what to change at each (lib/reapproach.ts). Left out: banks in
 * a process or closed, ones you paused or moved on from, and firms that aren't banks you recruit for.
 */
export function useSilentBanks(): { silent: SilentBank[]; index: TouchIndex } {
  const { views } = useBankViews(false);
  const contacts = useStore((s) => s.contacts);
  const targets = useStore((s) => s.targets);
  const coverage = useStore((s) => s.coverage);
  const tracking = useStore((s) => s.tracking);
  const banks = useStore((s) => s.banks);
  const settings = useStore((s) => s.settings);
  const [now] = useState(() => Date.now());
  const index = useMemo(() => touchIndex({ contacts, targets, coverage, tracking }, now), [contacts, targets, coverage, tracking, now]);
  const silent = useMemo(() => {
    const max = settings.followUp.maxFollowUps;
    const stopped = (c: Contact) => ["paused", "moved_on"].includes(banks[bankKey(c.bank, c.region)]?.status ?? "");
    return silentBanks({
      banks: views
        .filter((v) => !v.other && !inProcess(v.column.id) && !v.r.allContacts.some(stopped))
        .map((v) => ({ key: v.r.key, bank: v.r.name, type: bankTypeOf(v.r, coverage), contacts: v.r.allContacts })),
      touches: index.byContact,
      engaged: (c) => {
        const k = liveKind(c, now);
        return talkedTo(c) || !!c.lastHeardAt || k === "live" || k === "referral";
      },
      finished: (c) => c.status === "ignored" || c.status === "done" || !!c.outcome || c.followUps >= max,
      opensOf: (c) => latestOpens(c, tracking),
      canEmail: (c) => c.status === "new" && !c.outcome && !seniorBlocked(c, settings),
      teamOf: (c) => teamOf(c) ?? "",
      now,
    });
  }, [views, coverage, banks, settings, tracking, index, now]);
  return { silent, index };
}
