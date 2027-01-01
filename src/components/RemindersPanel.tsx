"use client";

import { useMemo, useState } from "react";
import Link from "@/components/Link";
import { Bell, CalendarPlus, DoorOpen, MailCheck, MailSearch, MessageSquare, Send, Smartphone } from "lucide-react";
import { bankKey, useStore } from "@/lib/store";
import { nextAction } from "@/lib/followups";
import { callApi } from "@/lib/api";
import { buildIcs } from "@/lib/ics";
import { digestText, nightPlan, sendWhatsAppDigest, textTime, upcomingDigests, whatsappDigest } from "@/lib/reminders";
import { officeGapItems, officeGaps } from "@/lib/officeGaps";
import { download, fmtDate } from "@/lib/util";
import { Badge, Button, Card, CardHeader, Checkbox, toast } from "@/components/ui";
import { asksFrom, progressFor, useServerStatus } from "@/lib/serverSync";
import { AutoSendCard } from "@/components/AutoSend";
import { TelegramSetup, removeTelegram } from "@/components/TelegramSetup";


export function Reminders() {
  const { contacts, banks, settings, scheduled, markScheduled, setSettings } = useStore();
  const k = settings.keys;
  const [busy, setBusy] = useState<string | null>(null);
  const [perm, setPerm] = useState(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
  const digests = useMemo(() => upcomingDigests(contacts, banks, settings.followUp, 35), [contacts, banks, settings.followUp]);
  const todayDigest = digests[0]?.date === new Date().toLocaleDateString("en-CA") ? digests[0] : undefined;

  const send = async (channel: "telegram" | "ntfy" | "twilio" | "whatsapp", message: string, at?: Date, title = "Follow-ups due") =>
    callApi(
      "/api/notify",
      {
        channel,
        title,
        message,
        at: at?.toISOString(),
        telegram: k.telegramToken && k.telegramChat ? { token: k.telegramToken, chat: k.telegramChat } : undefined,
        ntfy: k.ntfyTopic ? { server: k.ntfyServer || "https://ntfy.sh", topic: k.ntfyTopic } : undefined,
        twilio: k.twilioSid
          ? { sid: k.twilioSid, token: k.twilioToken, from: k.twilioFrom || undefined, messagingServiceSid: k.twilioMessagingServiceSid || undefined, to: k.twilioTo }
          : undefined,
        whatsapp: k.whatsappPhone && k.whatsappApiKey ? { phone: k.whatsappPhone, apiKey: k.whatsappApiKey } : undefined,
      },
      settings,
    );

  const schedule = async (channel: "ntfy" | "twilio") => {
    const maxDays = channel === "ntfy" ? 3 : 35;
    const horizon = Date.now() + maxDays * 86_400_000;
    const list = digests.filter((d) => d.when.getTime() <= horizon && !scheduled[`${channel}:${d.date}`]);
    if (!list.length) return toast.info("Nothing new to schedule in that window.");
    setBusy(channel);
    let n = 0;
    for (const d of list) {
      try {
        const at = d.when.getTime() < Date.now() + 20 * 60_000 ? undefined : d.when;
        await send(channel, digestText(d), at, `${d.items.length} follow-up${d.items.length > 1 ? "s" : ""} due`);
        markScheduled(`${channel}:${d.date}`, new Date().toISOString());
        n++;
      } catch (e) {
        toast.err((e as Error).message);
        break;
      }
    }
    setBusy(null);
    if (n) toast.ok(`Scheduled ${n} daily reminder${n > 1 ? "s" : ""} via ${channel === "ntfy" ? "push" : "SMS"}.`);
  };

  const test = async (channel: "telegram" | "ntfy" | "twilio" | "whatsapp") => {
    setBusy(`test-${channel}`);
    try {
      const wa = channel === "whatsapp" || channel === "telegram" ? whatsappDigest(contacts, banks, settings.followUp, { progress: progressFor(useStore.getState()), layout: settings.textLayout, asksAt: asksFrom(useStore.getState()) }) : null;
      if (wa) {
        const n = await sendWhatsAppDigest(wa, (title, message) => send(channel, message, undefined, title));
        toast.ok(`Sent${n > 1 ? ` as ${n} messages` : ""}. Check your phone.`);
      } else {
        await send(channel, todayDigest ? digestText(todayDigest) : "Test from your networking dashboard ✔ (nothing due today)", undefined, "Coverage test");
        toast.ok("Sent. Check your phone.");
      }
    } catch (e) {
      toast.err((e as Error).message);
    }
    setBusy(null);
  };

  const ics = () => {
    const events = contacts.flatMap((c) => {
      const a = nextAction(c, settings.followUp, banks[bankKey(c.bank, c.region)]);
      if ((a.kind !== "follow_up" && a.kind !== "move_on") || !a.due) return [];
      const start = a.due < new Date() ? new Date() : a.due;
      return [
        {
          uid: `${c.id}-${c.followUps}`,
          start,
          title: `${a.kind === "follow_up" ? "Follow up" : "Move on?"}: ${c.name} (${c.bank})`,
          description: `${c.position} · ${c.bank} ${c.region}\nEmail: ${c.email}\nFirst emailed: ${fmtDate(c.sentAt)} · follow-ups: ${c.followUps}`,
          url: c.linkedin || undefined,
        },
      ];
    });
    if (!events.length) return toast.info("No follow-up dates to export yet.");
    download(buildIcs(events), "follow-ups.ics", "text/calendar");
    toast.ok(`Exported ${events.length} reminders. Open the file to add them to Google or Apple Calendar.`);
  };

  const telegramReady = !!(k.telegramToken && k.telegramChat);
  const ntfyReady = !!k.ntfyTopic;
  const twilioReady = !!(k.twilioSid && k.twilioToken && k.twilioTo && (k.twilioFrom || k.twilioMessagingServiceSid));
  const whatsappReady = !!(k.whatsappPhone && k.whatsappApiKey);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
      <NightTextPreview />
      <Card className="overflow-hidden">
        <CardHeader title="Upcoming reminder digests" sub="Push / SMS / calendar: one message per day at 9am, listing everyone to follow up with" />
        {digests.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-muted">No follow-ups scheduled in the next 5 weeks.</div>
        ) : (
          <ul className="max-h-[520px] divide-y divide-line overflow-y-auto">
            {digests.map((d) => (
              <li key={d.date} className="px-5 py-2.5 hover:bg-subtle">
                <div className="flex items-center gap-2 text-[12.5px] font-medium">
                  {d.when.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  <span className="num rounded-full bg-track px-1.5 text-[11px] text-muted">{d.items.length}</span>
                  {scheduled[`ntfy:${d.date}`] && <Badge tone="green">push</Badge>}
                  {scheduled[`twilio:${d.date}`] && <Badge tone="green">SMS</Badge>}
                </div>
                <div className="mt-0.5 truncate text-[12px] text-muted">{d.items.map((i) => i.c.name).join(", ")}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="space-y-6">
        <AutoSendCard />
        <Card>
          <CardHeader title="Alert channels" sub="Where your daily follow-up list goes. Keys and numbers live in Settings → Reminders." />
          <ul className="divide-y divide-line">
            <Channel
              icon={<Bell />}
              title="Browser notifications"
              sub="A daily alert whenever this dashboard is open"
              status={
                perm === "granted" ? <Badge tone="green">On</Badge> : <Badge tone="neutral">{perm === "denied" ? "Blocked in browser settings" : perm === "unsupported" ? "Not supported here" : "Off"}</Badge>
              }
            >
              {perm === "default" && (
                <Button size="sm" onClick={async () => setPerm(await Notification.requestPermission())}>
                  Enable
                </Button>
              )}
            </Channel>

            <Channel
              icon={<Send />}
              title="Telegram"
              sub={
                telegramReady ? (
                  <>
                    Free, through your own bot{k.telegramBot ? <> (<span className="font-mono">@{k.telegramBot}</span>)</> : null}. {settings.alerts?.telegramNight !== false ? "The server sends your 9 PM text and alerts here when automatic sending is on." : "The server's 9 PM text and alerts aren't sent here."}
                  </>
                ) : (
                  <>
                    <span className="mb-1.5 block">Free and no message limit you&apos;d reach: the replacement for CallMeBot.</span>
                    <TelegramSetup />
                  </>
                )
              }
            >
              {telegramReady && (
                <>
                  <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
                    <Checkbox checked={settings.alerts?.telegramNight !== false} onChange={(on) => setSettings((x) => ({ ...x, alerts: { ...x.alerts, telegramNight: on } }))} />
                    9 PM text and alerts
                  </label>
                  <Button size="sm" variant="ghost" loading={busy === "test-telegram"} onClick={() => test("telegram")}>
                    Send me tonight&apos;s list
                  </Button>
                  <Button size="sm" variant="ghost" onClick={removeTelegram}>
                    Remove
                  </Button>
                </>
              )}
            </Channel>

            <Channel
              icon={<Smartphone />}
              title="Phone push (ntfy)"
              sub={
                ntfyReady ? (
                  <>
                    Free push through the ntfy app (topic <span className="font-mono">{k.ntfyTopic}</span>).{" "}
                    {settings.alerts?.ntfyNight !== false ? "Your 9 PM text goes here too; the server sends it when automatic sending is on." : "The 9 PM text isn't sent here."}
                  </>
                ) : (
                  <NtfySetup onSaved={(topic) => setSettings((x) => ({ ...x, keys: { ...x.keys, ntfyTopic: topic, ntfyServer: x.keys.ntfyServer || "https://ntfy.sh" } }))} />
                )
              }
            >
              {ntfyReady && (
                <>
                  <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
                    <Checkbox checked={settings.alerts?.ntfyNight !== false} onChange={(on) => setSettings((x) => ({ ...x, alerts: { ...x.alerts, ntfyNight: on } }))} />
                    9 PM text here
                  </label>
                  <Button size="sm" variant="ghost" loading={busy === "test-ntfy"} onClick={() => test("ntfy")}>
                    Send me a test
                  </Button>
                  <Button size="sm" variant="brass" loading={busy === "ntfy"} onClick={() => schedule("ntfy")}>
                    Schedule next 3 days
                  </Button>
                </>
              )}
            </Channel>

            <Channel
              icon={<MessageSquare />}
              title="Text messages (Twilio)"
              sub={
                twilioReady ? (
                  "SMS digests. Scheduling up to 35 days out needs a Messaging Service SID."
                ) : (
                  <SetupHint text="Add your Twilio Account SID, auth token, a From number or Messaging Service, and your phone number in" />
                )
              }
            >
              {twilioReady && (
                <>
                  <Button size="sm" variant="ghost" loading={busy === "test-twilio"} onClick={() => test("twilio")}>
                    Text me today’s list
                  </Button>
                  <Button size="sm" variant="brass" loading={busy === "twilio"} disabled={!k.twilioMessagingServiceSid} onClick={() => schedule("twilio")}>
                    Schedule upcoming
                  </Button>
                </>
              )}
            </Channel>

            <Channel
              icon={<MessageSquare />}
              title="WhatsApp (CallMeBot)"
              sub={
                whatsappReady ? (
                  <span title="With automatic sending on, the server sends it even when the dashboard is closed; otherwise it goes out the first time the dashboard is open after 9 PM.">
                    Your list at 9 PM every night (CallMeBot limits its free messages): today&apos;s thank-yous, replies and check-ins owed, and follow-ups due before the next text. The server sends it when automatic sending is on.
                  </span>
                ) : (
                  <SetupHint text="Message +34 694 23 41 84 on WhatsApp: “I allow callmebot to send me messages”, then paste the API key it replies with into" />
                )
              }
              status={whatsappReady && scheduled[`whatsapp:${new Date().toLocaleDateString("en-CA")}`] ? <Badge tone="green">sent today</Badge> : undefined}
            >
              {whatsappReady && (
                <>
                  <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
                    <Checkbox checked={settings.alerts?.whatsappDaily !== false} onChange={(on) => setSettings((x) => ({ ...x, alerts: { ...x.alerts, whatsappDaily: on } }))} />
                    Send automatically
                  </label>
                  <Button size="sm" variant="ghost" loading={busy === "test-whatsapp"} onClick={() => test("whatsapp")}>
                    WhatsApp me today’s list
                  </Button>
                </>
              )}
            </Channel>

            <Channel icon={<Bell />} title="Reply alerts" sub="Your phone rings when a banker emails you, even on silent, with a reply ready to send.">
              <Link href="/reply-alerts" className="text-[13px] font-medium text-brass-ink hover:underline">
                Set up
              </Link>
            </Channel>

            <AppliedTexts />

            <NewsTexts />

            <OpeningAlerts />

            <Channel icon={<CalendarPlus />} title="Calendar" sub="Each follow-up becomes an all-day event with a 9am alert on your phone">
              <Button size="sm" onClick={ics} icon={<CalendarPlus className="size-3.5" />}>
                Download .ics
              </Button>
            </Channel>
          </ul>
        </Card>
      </div>
    </div>
  );
}

/** One alert channel: icon, name, one muted line, its status and buttons on the right. */
/** A text when a firm confirms your application, with who to tell there (lib/appliedWatch.ts). */
function AppliedTexts() {
  const on = useStore((s) => s.settings.alerts?.applied !== false);
  const connected = useStore((s) => !!s.settings.server?.email);
  const setSettings = useStore((s) => s.setSettings);
  const status = useServerStatus((s) => s.status);
  const a = status?.applied;
  const line = !connected
    ? "Only while Coverage is open. Turn on automatic sending to get it with Coverage closed too."
    : status && !status.gmailRead
      ? "Only while Coverage is open. Reconnect Google with Gmail read access to get it with Coverage closed too."
      : a?.error
        ? `Last check had a problem: ${a.error}`
        : a?.at
          ? `Last checked ${fmtDate(a.at)}${a.last ? ` · newest: ${a.last.firm}, ${fmtDate(a.last.at)}` : ""}.`
          : "First check runs within the hour, 8 AM – 10 PM.";
  return (
    <Channel
      icon={<MailCheck />}
      title="Applied texts"
      sub={
        <>
          A text when a firm confirms your application, with who you&apos;ve talked to there so you can tell them.
          {on && <span className={`mt-0.5 block ${a?.error ? "text-amber" : ""}`}>{line}</span>}
        </>
      }
    >
      <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
        <Checkbox checked={on} onChange={(v) => setSettings((x) => ({ ...x, alerts: { ...x.alerts, applied: v } }))} />
        Text me
      </label>
    </Channel>
  );
}

const NEWS_WORD: Record<string, string> = { interview: "interview", assessment: "online test", offer: "offer", rejection: "not moving forward" };
/** A text for application news read in Gmail: interview, test to do, offer, a no (lib/stageWatch.ts). */
function NewsTexts() {
  const on = useStore((s) => s.settings.alerts?.news !== false);
  const connected = useStore((s) => !!s.settings.server?.email);
  const setSettings = useStore((s) => s.setSettings);
  const status = useServerStatus((s) => s.status);
  const a = status?.applied;
  const line = !connected
    ? "Needs automatic sending: the server reads the emails."
    : status && !status.gmailRead
      ? "Reconnect Google with Gmail read access to turn this on."
      : a?.error
        ? `Last check had a problem: ${a.error}`
        : a?.at
          ? `Last checked ${fmtDate(a.at)}${a.lastNews ? ` · newest: ${a.lastNews.firm}, ${NEWS_WORD[a.lastNews.kind] ?? a.lastNews.kind}, ${fmtDate(a.lastNews.at)}` : ""}.`
          : "First check runs within the hour, 8 AM – 10 PM.";
  return (
    <Channel
      icon={<MailSearch />}
      title="Application news"
      sub={
        <>
          A text within the hour when a firm invites you to interview, sends an online test (and again the day before it&apos;s due), makes an offer or says no. Your applications and To-do update the next time Coverage opens.
          {on && <span className={`mt-0.5 block ${a?.error ? "text-amber" : ""}`}>{line}</span>}
        </>
      }
    >
      <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
        <Checkbox checked={on} onChange={(v) => setSettings((x) => ({ ...x, alerts: { ...x.alerts, news: v } }))} />
        Text me
      </label>
    </Channel>
  );
}

/** A text when a bank on your list opens its application and you haven't applied (lib/openings.ts). */
function OpeningAlerts() {
  const on = useStore((s) => s.settings.alerts?.openings !== false);
  const connected = useStore((s) => !!s.settings.server?.email);
  const setSettings = useStore((s) => s.setSettings);
  const status = useServerStatus((s) => s.status);
  const o = status?.openings;
  const last = [o?.mailAt, o?.boardsAt].filter(Boolean).sort().pop();
  const line = !connected
    ? "Needs automatic sending: the server does the checking."
    : status && !status.gmailRead
      ? "Reading career sites only. Reconnect Google with Gmail read access to add Adventis' emails."
      : o?.error
        ? `Last check had a problem: ${o.error}`
        : last
          ? `Last checked ${fmtDate(last)} · ${o!.found} ${o!.found === 1 ? "bank" : "banks"} on your list open at your offices.`
          : "First check runs within the hour, 8 AM – 10 PM.";
  return (
    <Channel
      icon={<DoorOpen />}
      title="Opening alerts"
      sub={
        <>
          A text through ntfy or WhatsApp when a bank on your list opens for your summer and you haven&apos;t applied, once per bank.
          {on && <span className={`mt-0.5 block ${o?.error ? "text-amber" : ""}`}>{line}</span>}
        </>
      }
    >
      <label className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap">
        <Checkbox checked={on} onChange={(v) => setSettings((x) => ({ ...x, alerts: { ...x.alerts, openings: v } }))} />
        Text me
      </label>
    </Channel>
  );
}

function Channel({ icon, title, sub, status, children }: { icon: React.ReactNode; title: string; sub: React.ReactNode; status?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-3.5">
      <span className="mt-0.5 text-muted [&>svg]:size-4">{icon}</span>
      <div className="min-w-0 flex-1 basis-[200px]">
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
          {title}
          {status}
        </div>
        <div className="mt-0.5 text-[12px] text-muted">{sub}</div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-1.5">{children}</div>}
    </li>
  );
}

/** A random topic nobody can guess: "coverage-" + 12 base32 characters. */
function newTopic() {
  const abc = "abcdefghijklmnopqrstuvwxyz234567";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `coverage-${Array.from(bytes, (b) => abc[b & 31]).join("")}`;
}

/** No ntfy topic yet: offer a generated one; it's saved only after a test push to it goes through. */
function NtfySetup({ onSaved }: { onSaved: (topic: string) => void }) {
  const [topic] = useState(newTopic);
  const [busy, setBusy] = useState(false);
  const settings = useStore((s) => s.settings);
  const use = async () => {
    setBusy(true);
    try {
      await callApi("/api/notify", { channel: "ntfy", title: "Coverage test", message: "ntfy is set up. Your 9 PM text will arrive here.", ntfy: { server: settings.keys.ntfyServer || "https://ntfy.sh", topic } }, settings);
      onSaved(topic);
      toast.ok("Sent a test push. If it arrived, you're set.");
    } catch (e) {
      toast.err((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <span className="block space-y-1.5">
      <span className="block">
        Install the ntfy app (<a className="text-brass-ink underline" href="https://ntfy.sh" target="_blank" rel="noreferrer">ntfy.sh</a>) and subscribe to this topic:{" "}
        <span className="font-mono text-ink">{topic}</span>. Your 9 PM text and alerts go there. Anyone who knows the topic can read it.
      </span>
      <span className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="brass" loading={busy} onClick={use}>
          Send a test and use it
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(topic).then(() => toast.ok("Copied."))}>
          Copy topic
        </Button>
      </span>
    </span>
  );
}

function SetupHint({ text }: { text: string }) {
  return (
    <>
      {text}{" "}
      <Link href="/settings?tab=reminders" className="font-medium text-brass-ink underline">
        Settings
      </Link>
      .
    </>
  );
}

/** What tonight's 9 PM WhatsApp text will say (every night), from the same plan + big-banks summary the server gets. */
function NightTextPreview() {
  const contacts = useStore((s) => s.contacts);
  const banks = useStore((s) => s.banks);
  const followUp = useStore((s) => s.settings.followUp);
  const coverage = useStore((s) => s.coverage);
  const next = useMemo(() => {
    const st = useStore.getState();
    const plan = nightPlan(contacts, banks, followUp, 2, [], asksFrom(st));
    const day = Object.keys(plan).sort()[0] ?? null;
    let office: ReturnType<typeof officeGapItems> = [];
    try {
      office = officeGapItems(officeGaps({ contacts, tables: st.tables, targets: st.targets, coverage, banks, followUp }), Math.max(1, followUp.livePerBank));
    } catch {
      /* coverage couldn't be built */
    }
    const d = whatsappDigest(contacts, banks, followUp, { progress: progressFor(st), extraItems: office, maxLen: 4000, layout: st.settings.textLayout, asksAt: asksFrom(st) });
    return d ? { day: day ?? d.day, messages: d.messages } : null;
  }, [contacts, banks, followUp, coverage]);
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title={next ? `Next 9 PM text · ${textTime(next.day).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}` : "Next 9 PM text"}
        sub="Every night, as up to 3 messages. The server adds Google Calendar calls (the past week's thank-yous, tomorrow's calls) when it sends; check-ins stop once you mark someone referred or Done."
      />
      {next ? (
        <div className="p-4">
          <pre className="max-h-[360px] overflow-y-auto rounded-lg border border-line bg-subtle p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-ink-2">{next.messages.join("\n\n")}</pre>
        </div>
      ) : (
        <div className="p-6 text-center text-[13px] text-muted">Nothing to send in the next week.</div>
      )}
    </Card>
  );
}

