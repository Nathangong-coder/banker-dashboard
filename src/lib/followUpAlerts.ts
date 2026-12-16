import type { BankMeta, Contact, Settings } from "./types";
import { followUpKey, followUpStage } from "./followups";

/**
 * "Follow-ups due" alerts (owner, 2026-12-15: day 7 "starts fully sending notifications reminding you to follow-up"):
 * each person's follow-up alerts once, the day it's due (or the first time Coverage sees it due), through the browser,
 * ntfy and WhatsApp (Shell#useFollowUpAlerts). The 9 PM text keeps listing them every night until done. Pure.
 */
export interface DueAlert {
  c: Contact;
  /** `fualert:<contact>:<follow-up key>`: a new email either way makes a new alert. */
  key: string;
  label: string;
  due: Date;
}

export function newlyDue(contacts: Contact[], banks: Record<string, BankMeta | undefined>, fu: Settings["followUp"], sent: Record<string, string | undefined>, now = new Date()): DueAlert[] {
  const out: DueAlert[] = [];
  for (const c of contacts) {
    const st = followUpStage(c, fu, now, banks[`${c.bank}|${c.region}`]);
    if (st?.stage !== "due") continue;
    const fk = followUpKey(c, now);
    if (!fk) continue;
    const key = `fualert:${c.id}:${fk}`;
    if (sent[key]) continue;
    out.push({ c, key, label: st.action.label, due: st.due });
  }
  return out.sort((a, b) => a.due.getTime() - b.due.getTime());
}

const SHOWN = 8;

export function alertText(items: DueAlert[]): { title: string; message: string } {
  const n = items.length;
  const lines = items.slice(0, SHOWN).map((x) => `• ${x.c.name}${x.c.bank ? ` (${x.c.bank})` : ""}: ${x.label}`);
  if (n > SHOWN) lines.push(`+${n - SHOWN} more on To-do`);
  return { title: `${n} follow-up${n === 1 ? "" : "s"} due`, message: lines.join("\n") };
}
