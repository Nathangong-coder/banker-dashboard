"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { BOT_TOKEN } from "@/lib/telegram";
import { syncServer } from "@/lib/serverSync";
import { Button, Input, toast } from "@/components/ui";

/**
 * Your own Telegram bot in two steps (owner, 2026-12-22: CallMeBot ran out of messages): paste the token @BotFather
 * gives you, press Start in the bot, and Coverage finds the chat. Saved only once a real test message arrived.
 */
export function TelegramSetup({ onDone }: { onDone?: () => void }) {
  const setSettings = useStore((s) => s.setSettings);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  /** The bot is right but you haven't pressed Start in it yet. */
  const [bot, setBot] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  const go = async () => {
    const t = token.trim();
    if (!BOT_TOKEN.test(t)) return setProblem("That isn't a bot token. It looks like 123456789:AAE…");
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "telegram", title: "Coverage is connected", message: "Your 9 PM text and alerts arrive here.", telegram: { token: t } }),
      });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; start?: boolean; bot?: string; chat?: string; error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      if (j.start || !j.chat) setBot(j.bot ?? "");
      else {
        setSettings((x) => ({ ...x, keys: { ...x.keys, telegramToken: t, telegramChat: j.chat, telegramBot: j.bot } }));
        toast.ok("Test sent. Check Telegram.");
        // The server learns the bot now, so tonight's text already uses it.
        if (useStore.getState().settings.server?.email) void syncServer().catch(() => undefined);
        onDone?.();
      }
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-2 text-[12.5px] text-ink-2">
      <ol className="list-decimal space-y-1 pl-4">
        <li>
          In Telegram, open{" "}
          <a className="text-brass-ink underline" href="https://t.me/BotFather" target="_blank" rel="noreferrer">
            @BotFather
          </a>
          , send <span className="font-mono">/newbot</span> and pick a name. It replies with a token.
        </li>
        <li>Open your new bot from the link in that reply and press Start.</li>
        <li>Paste the token here.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          aria-label="Telegram bot token"
          placeholder="123456789:AAE…"
          className="w-full sm:w-72"
          value={token}
          onChange={(e) => {
            setToken(e.target.value);
            setBot(null);
            setProblem("");
          }}
        />
        <Button size="sm" variant="brass" loading={busy} disabled={!token.trim()} onClick={() => void go()}>
          {bot === null ? "Send a test and use it" : "I pressed Start: try again"}
        </Button>
      </div>
      {bot !== null && (
        <p className="text-amber" role="status">
          The token works. Now{" "}
          {bot ? (
            <a className="underline" href={`https://t.me/${encodeURIComponent(bot)}?start=coverage`} target="_blank" rel="noreferrer">
              open @{bot}
            </a>
          ) : (
            "open your bot"
          )}{" "}
          and press Start, so it&apos;s allowed to write to you.
        </p>
      )}
      {problem && (
        <p className="text-red" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Forget the bot here and on the server. */
export function removeTelegram() {
  const st = useStore.getState();
  st.setSettings((x) => ({ ...x, keys: { ...x.keys, telegramToken: "", telegramChat: "", telegramBot: "" } }));
  if (st.settings.server?.email) void syncServer().catch(() => undefined);
}
