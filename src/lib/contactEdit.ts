import { locationForRegion, normLocation, normTeam } from "./locationTeam";
import { detectRegion } from "./region";
import { STATUS_LABEL, type Contact, type HistoryEvent } from "./types";
import { personName, splitName } from "./util";

/**
 * One set of rules for editing a person by hand (owner, 2026-12-01: "hard to edit a contact; I want it editable in a
 * lot of places"), used by the full editor (ContactModal) and the inline fields on the person page, so both save the
 * same way: whatever you set is marked as yours (office, team, email) and never re-guessed over.
 */
export type ContactEdit = Partial<
  Pick<
    Contact,
    "name" | "firstName" | "lastName" | "bank" | "position" | "location" | "team" | "region" | "email" | "linkedin" | "phone" | "school" | "comment" | "status" | "sentAt" | "lastTouchAt" | "followUps" | "snoozeUntil"
  >
>;

export function editPatch(c: Contact, edit: ContactEdit, now = new Date().toISOString()): { patch: Partial<Contact>; event?: HistoryEvent } {
  const patch: Partial<Contact> = {};
  const changed = <K extends keyof ContactEdit>(k: K) => k in edit && edit[k] !== c[k];

  if (changed("name") && edit.name?.trim()) {
    const name = personName(edit.name);
    patch.name = name;
    // Typing a new full name re-splits it unless the first / last name were edited in the same save.
    if (!changed("firstName") && !changed("lastName")) {
      const { first, last } = splitName(name);
      patch.firstName = first;
      patch.lastName = last;
    }
  }
  if (changed("firstName")) patch.firstName = edit.firstName!.trim();
  if (changed("lastName")) patch.lastName = edit.lastName!.trim();
  for (const k of ["bank", "position", "linkedin"] as const) if (changed(k)) patch[k] = (edit[k] ?? "").trim();
  for (const k of ["school", "phone"] as const) if (changed(k)) patch[k] = (edit[k] ?? "").trim() || undefined;
  if (changed("comment")) patch.comment = edit.comment ?? "";

  if (changed("email")) {
    patch.email = (edit.email ?? "").trim();
    patch.emailSource = patch.email ? "manual" : undefined;
    patch.emailStatus = undefined;
  }

  // Office: a region picked, or a location typed (whose region follows it when it names one).
  const region = changed("region") ? edit.region! : undefined;
  if (changed("location") || region) {
    const loc = normLocation(changed("location") ? (edit.location ?? "") : c.location);
    const fromLoc = changed("location") ? detectRegion(loc) : "Other";
    const r = region ?? (fromLoc !== "Other" ? fromLoc : c.region);
    patch.location = region && !changed("location") ? locationForRegion(loc, r, detectRegion) : loc;
    patch.region = r;
    patch.regionSource = "manual";
  }

  if (changed("team")) {
    const t = normTeam(edit.team ?? "");
    patch.team = t || undefined;
    patch.teamSource = t ? "manual" : undefined;
    patch.teamRejected = undefined;
  }

  if (changed("sentAt")) patch.sentAt = edit.sentAt;
  if (changed("lastTouchAt")) {
    patch.lastTouchAt = edit.lastTouchAt;
    // The person page shows lastEmailedAt first: a date you type wins over the one read from Gmail.
    if (c.lastEmailedAt) patch.lastEmailedAt = edit.lastTouchAt;
  }
  if (changed("followUps")) patch.followUps = Math.max(0, Math.round(edit.followUps ?? 0));
  if (changed("snoozeUntil")) patch.snoozeUntil = edit.snoozeUntil;

  let event: HistoryEvent | undefined;
  if (changed("status")) {
    const s = edit.status!;
    patch.status = s;
    // Saying they were emailed / replied without a date: today, so follow-up timing has something to go on.
    const sent = patch.sentAt ?? c.sentAt;
    if ((s === "sent" || s === "followed_up") && !sent) patch.sentAt = now;
    if ((s === "sent" || s === "followed_up") && !(patch.lastTouchAt ?? c.lastTouchAt)) patch.lastTouchAt = patch.sentAt ?? sent ?? now;
    if ((s === "replied" || s === "call_scheduled") && !c.repliedAt) patch.repliedAt = now;
    event = {
      at: now,
      type: "status",
      note: `${STATUS_LABEL[c.status]} → ${STATUS_LABEL[s]}`,
    };
  }
  return { patch, event };
}
