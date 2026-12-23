"use client";

import { useState } from "react";
import { Check, ExternalLink, Puzzle, Send } from "lucide-react";
import { useStore } from "@/lib/store";
import { useSession } from "@/lib/session";
import { useExtension } from "@/lib/applyBridge";
import { aiReady, hasKey } from "@/lib/keys";
import { SITE } from "@/lib/site";
import { bodyToHtml } from "@/lib/emailFormat";
import { EMAIL_FONTS, type EmailFont } from "@/lib/types";
import { ownEmail, sampleFirstEmail, sendTestDraft, sendTestText } from "@/lib/tourTests";
import { cn } from "@/lib/util";
import { AiVault, KeyVault } from "./KeyVault";
import { useSignatureLogoPreview } from "./SignatureLogo";
import { TelegramSetup } from "./TelegramSetup";
import { useExtensionOutdated } from "./ExtensionUpdateBar";
import { Button, Input, Select, Textarea, toast } from "./ui";

/**
 * The hands-on part of each section tour (owner, 2026-11-30: "make sure the Gmail [connection] is set… WhatsApp key
 * and tested… so they know how it works"). A task with `required` blocks Next until `useTaskDone` says it's done. In
 * the demo nothing can be connected, so tasks show what would happen and never block.
 */
export type TaskId = "google" | "emailLook" | "testDraft" | "ai" | "extension" | "finder" | "whatsapp";

/** Is this task done? (The demo counts everything as done: it can't connect anything.) */
export function useTaskDone(task?: TaskId): boolean {
  const s = useStore((st) => st.settings);
  const ext = useExtension((x) => x.version);
  const outdated = useExtensionOutdated();
  const demo = useSession((x) => x.mode === "demo");
  if (!task || demo) return true;
  switch (task) {
    case "google":
      return !!s.server?.email;
    case "emailLook":
      return true;
    case "testDraft":
      return !!s.onboarding?.tests?.draft;
    case "ai":
      return aiReady(s);
    case "extension":
      return !!ext && !outdated;
    case "finder":
      return hasKey(s, "apollo") || hasKey(s, "hunter");
    case "whatsapp":
      return !!((s.keys.telegramChat || (s.keys.whatsappPhone && s.keys.whatsappApiKey)) && s.onboarding?.tests?.text);
  }
}

const Done = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-center gap-1.5 text-[12.5px] text-green">
    <Check className="size-3.5" /> {children}
  </p>
);

function DemoNote() {
  return <p className="rounded bg-subtle px-2 py-1.5 text-[12px] text-muted">In the demo this is skipped. With your account, you can&apos;t move on until it works.</p>;
}

export function TourTask({ task, resumeUrl }: { task: TaskId; resumeUrl: string }) {
  const demo = useSession((x) => x.mode === "demo");
  if (demo && task !== "emailLook") return <DemoNote />;
  switch (task) {
    case "google":
      return <GoogleTask resumeUrl={resumeUrl} />;
    case "emailLook":
      return <EmailLookTask />;
    case "testDraft":
      return <TestDraftTask />;
    case "ai":
      return <AiTask />;
    case "extension":
      return <ExtensionTask resumeUrl={resumeUrl} />;
    case "finder":
      return <FinderTask />;
    case "whatsapp":
      return <TextsTask />;
  }
}

function GoogleTask({ resumeUrl }: { resumeUrl: string }) {
  const email = useStore((s) => s.settings.server?.email);
  const [busy, setBusy] = useState(false);
  if (email) return <Done>Google connected ({email}).</Done>;
  return (
    <div className="grid gap-1.5">
      <p className="text-[12px] text-muted">Google&apos;s screen opens; allow Gmail and Calendar. Google may warn the app isn&apos;t verified: press Advanced → Continue. You come back to this step.</p>
      <Button
        size="sm"
        variant="primary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const { connectServer } = await import("@/lib/serverSync");
            await connectServer(resumeUrl);
          } catch (e) {
            toast.err((e as Error).message);
            setBusy(false);
          }
        }}
      >
        Connect Google
      </Button>
    </div>
  );
}

/** What your emails will look like: font + signature, and your real first email filled for a sample banker. */
function EmailLookTask() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const logo = useSignatureLogoPreview();
  const sample = sampleFirstEmail();
  const font = EMAIL_FONTS[settings.emailStyle.font];
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[12px] text-muted">
          Font
          <Select className="mt-0.5 w-full" value={settings.emailStyle.font} onChange={(e) => setSettings((s) => ({ ...s, emailStyle: { ...s.emailStyle, font: e.target.value as EmailFont } }))}>
            {(Object.keys(EMAIL_FONTS) as EmailFont[]).map((f) => (
              <option key={f} value={f}>
                {EMAIL_FONTS[f].label}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[12px] text-muted">
          Signature lines (optional)
          <Textarea
            rows={2}
            className="mt-0.5"
            placeholder="Built from your profile"
            value={settings.profile.signature}
            onChange={(e) => setSettings((s) => ({ ...s, profile: { ...s.profile, signature: e.target.value } }))}
          />
        </label>
      </div>
      <div className="max-h-56 overflow-y-auto rounded border border-line bg-white px-3 py-2 text-[12.5px] text-[#222]">
        <div className="mb-1 border-b border-line pb-1 font-semibold">{sample.subject}</div>
        {/* Built from your own template and profile; bodyToHtml escapes them. */}
        <div dangerouslySetInnerHTML={{ __html: bodyToHtml(sample.body, font?.css, logo) }} />
      </div>
      <p className="text-[11.5px] text-muted">Your first-email template, filled for a made-up banker. Words in [brackets] are filled per person; the personal line comes only from facts on their LinkedIn.</p>
    </div>
  );
}

function TestDraftTask() {
  const google = useStore((s) => !!s.settings.server?.email);
  const tests = useStore((s) => s.settings.onboarding?.tests);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="grid gap-1.5">
      <p className="text-[12px] text-muted">
        Sends nothing: it puts your first email, addressed to you ({ownEmail() || "your email"}), in your Gmail drafts with your resume attached. Open it and check it looks right.
      </p>
      <Button
        size="sm"
        variant={tests?.draft ? "secondary" : "primary"}
        icon={<Send className="size-3.5" />}
        loading={busy}
        disabled={!google}
        title={google ? undefined : "Connect Google first (the step before)"}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await sendTestDraft();
            setMsg(r.messageId);
            toast.ok("A test draft is in your Gmail.");
          } catch (e) {
            toast.err((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {tests?.draft ? "Make it again" : "Put a test email in my Gmail drafts"}
      </Button>
      {tests?.draft && (
        <a
          href={msg ? `https://mail.google.com/mail/u/0/#drafts?compose=${encodeURIComponent(msg)}` : "https://mail.google.com/mail/u/0/#drafts"}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brass-ink hover:underline"
        >
          Open it in Gmail <ExternalLink className="size-3" />
        </a>
      )}
    </div>
  );
}

function AiTask() {
  const ok = useStore((s) => aiReady(s.settings));
  if (ok) return <Done>AI key added and tested.</Done>;
  return (
    <div className="grid gap-1.5">
      <p className="text-[12px] text-muted">Free: aistudio.google.com → Get API key → paste it here with Google Gemini picked. It&apos;s tested before it&apos;s saved.</p>
      <AiVault />
    </div>
  );
}

function ExtensionTask({ resumeUrl }: { resumeUrl: string }) {
  const v = useExtension((x) => x.version);
  const outdated = useExtensionOutdated();
  if (v && !outdated) return <Done>Extension connected (v{v}).</Done>;
  return (
    <div className="grid gap-1.5">
      <p className="text-[12px] text-muted">
        {outdated ? `Chrome is running v${outdated}: open chrome://extensions and press reload on Coverage.` : "Add it from the Chrome Web Store (new tab), then come back and press Check again."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {!outdated && (
          <a href={SITE.extension.chromeUrl || "/extension"} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1.5 rounded bg-brass-strong px-2.5 text-[12px] font-semibold text-white hover:bg-brass-hover">
            <Puzzle className="size-3.5" /> Add to Chrome
          </a>
        )}
        {/* A new extension can't reach a tab opened before it: reload, back on this step. */}
        <Button size="sm" onClick={() => window.location.assign(resumeUrl)}>
          Check again
        </Button>
      </div>
    </div>
  );
}

function FinderTask() {
  const ok = useStore((s) => hasKey(s.settings, "apollo") || hasKey(s.settings, "hunter"));
  if (ok) return <Done>Email finder added.</Done>;
  return (
    <div className="grid gap-1.5">
      <p className="text-[12px] text-muted">apollo.io → sign up (free) → Settings → Integrations → API → create a key. Coverage only keeps addresses Apollo marks verified.</p>
      <KeyVault service="apollo" placeholder="Apollo API key" />
    </div>
  );
}

/** Telegram first (free); WhatsApp through CallMeBot for whoever prefers it. */
function TextsTask() {
  const telegram = useStore((s) => !!s.settings.keys.telegramChat);
  const tested = useStore((s) => !!s.settings.onboarding?.tests?.text);
  const whatsapp = useStore((s) => !!(s.settings.keys.whatsappPhone && s.settings.keys.whatsappApiKey));
  const setSettings = useStore((s) => s.setSettings);
  const done = () => setSettings((s) => ({ ...s, onboarding: { ...s.onboarding, tests: { ...s.onboarding?.tests, text: new Date().toISOString() } } }));
  return (
    <div className="grid gap-2">
      {telegram ? tested ? <Done>Test text sent. Telegram is connected.</Done> : <Button size="sm" onClick={done}>The Telegram test arrived</Button> : <TelegramSetup onDone={done} />}
      <details open={whatsapp && !telegram}>
        <summary className="cursor-pointer text-[12px] text-muted">Use WhatsApp instead (CallMeBot, limited free messages)</summary>
        <div className="mt-1.5">
          <WhatsAppTask />
        </div>
      </details>
    </div>
  );
}

function WhatsAppTask() {
  const keys = useStore((s) => s.settings.keys);
  const profilePhone = useStore((s) => s.settings.profile.phone);
  const tested = useStore((s) => !!s.settings.onboarding?.tests?.text);
  const [phone, setPhone] = useState(keys.whatsappPhone || profilePhone);
  const [key, setKey] = useState(keys.whatsappApiKey);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-1.5">
      <ol className="list-decimal pl-4 text-[12px] text-muted">
        <li>
          On your phone, save <b className="text-ink">+34 694 23 41 84</b> as a contact (CallMeBot).
        </li>
        <li>
          WhatsApp it: <i>I allow callmebot to send me messages</i>. Your key arrives in about 2 minutes.
        </li>
        <li>Paste your number (with country code) and the key, then send yourself a test.</li>
      </ol>
      <div className="grid grid-cols-2 gap-1.5">
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+14255550123" aria-label="Your WhatsApp number" />
        <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="CallMeBot API key" aria-label="CallMeBot API key" type="password" />
      </div>
      <Button
        size="sm"
        variant={tested ? "secondary" : "primary"}
        loading={busy}
        disabled={!phone.trim() || !key.trim()}
        onClick={async () => {
          setBusy(true);
          try {
            await sendTestText(phone.trim(), key.trim());
            toast.ok("Sent. Check WhatsApp on your phone.");
          } catch (e) {
            toast.err((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {tested ? "Send another test" : "Send me a test text"}
      </Button>
      {tested && <Done>Test text sent and saved. Didn&apos;t get it? Check the number and send again.</Done>}
      <p className={cn("text-[11.5px] text-muted")}>The number and key are saved only after the test goes through.</p>
    </div>
  );
}
