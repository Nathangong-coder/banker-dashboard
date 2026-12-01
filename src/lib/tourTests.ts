"use client";

import { blobs, useStore } from "./store";
import { googleClientId } from "./keys";
import { fillPlaceholders } from "./template";
import { normalizeBody, withSignature } from "./emailFormat";
import { EMAIL_FONTS, type Contact } from "./types";

/**
 * The real tests the section tours ask for (owner, 2026-11-30: "make sure the Gmail [connection] is set… for texting,
 * make sure it's on that WhatsApp API key and tested"). Each writes `settings.onboarding.tests` only when it worked.
 */

const stamp = (patch: { draft?: string; draftId?: string; text?: string }) =>
  useStore.getState().setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, tests: { ...s.onboarding?.tests, ...patch } } }));

/** Your own address: the connected Google account, else the email in your profile. */
export const ownEmail = () => {
  const s = useStore.getState().settings;
  return s.server?.email || s.profile.email;
};

/** A made-up banker at a firm you picked, so the test email reads like a real one. */
function sampleBanker(): Contact {
  const st = useStore.getState();
  const rp = st.settings.recruiting;
  const focus = rp?.cycles.find((c) => c.summer === rp.focus) ?? rp?.cycles[0];
  return {
    id: "tour:sample",
    name: "Jordan Lee",
    firstName: "Jordan",
    lastName: "Lee",
    bank: focus?.firms[0] ?? "Evercore",
    region: "NY",
    location: focus?.offices[0] ?? "NY",
    team: focus?.teams[0] ?? "Generalist",
    position: "Investment Banking Analyst",
    email: ownEmail(),
    linkedin: "",
    comment: "",
    status: "new",
    source: "manual",
    followUps: 0,
    history: [],
  };
}

/** Your first-email template filled for the sample banker; AI lines shown as a marked placeholder (no AI call). */
export function sampleFirstEmail(): { subject: string; body: string } {
  const st = useStore.getState();
  const t = st.templates.find((x) => x.id === "tpl_outreach") ?? st.templates.find((x) => x.kind === "initial");
  const c = sampleBanker();
  if (!t) return { subject: "Test from Coverage", body: withSignature(`Hi ${c.firstName},\n\nThis is how your emails will look.\n\nSincerely,\n${st.settings.profile.name.split(/\s+/)[0] || "Me"}`, st.settings.profile) };
  const fill = (text: string) =>
    fillPlaceholders(text, c, st.settings)
      .replace(/\[\[AI:[^\]]*\]\]/g, "[a personal line from their LinkedIn goes here]")
      .replace(/\{\{[^}]+\}\}/g, (m) => `[${m.slice(2, -2)}]`);
  return { subject: fill(t.subject), body: normalizeBody(withSignature(fill(t.body), st.settings.profile)) };
}

/** Put the sample first email in YOUR Gmail drafts (to yourself, resume attached), exactly as bankers will get it. */
export async function sendTestDraft(): Promise<{ id: string; messageId: string }> {
  const st = useStore.getState();
  const to = ownEmail();
  if (!to) throw new Error("Add your email (Settings → Profile) or connect Google first.");
  const { connectGmail, upsertDraft } = await import("./gmail");
  const clientId = googleClientId(st.settings);
  await connectGmail(clientId);
  const { subject, body } = sampleFirstEmail();
  const resume = await blobs.resume();
  const r = await upsertDraft(clientId, st.settings.onboarding?.tests?.draftId, {
    to,
    subject: `[Test] ${subject}`,
    body,
    attachment: resume ?? undefined,
    font: EMAIL_FONTS[st.settings.emailStyle.font]?.css,
  });
  stamp({ draft: new Date().toISOString(), draftId: r.id });
  return { id: r.id, messageId: r.message.id };
}

/** Text yourself on WhatsApp through CallMeBot; saves the number and key only if it went through. */
export async function sendTestText(phone: string, apiKey: string) {
  const res = await fetch("/api/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel: "whatsapp", title: "Coverage is set up ✅", message: "This is where your 9 PM list arrives every night: thank-yous, replies you owe, follow-ups due.", whatsapp: { phone, apiKey } }),
  });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `The text didn't go through (HTTP ${res.status}). Check the number (with country code) and the key.`);
  useStore.getState().setSettings((s) => ({ ...s, keys: { ...s.keys, whatsappPhone: phone, whatsappApiKey: apiKey } }));
  stamp({ text: new Date().toISOString() });
}
