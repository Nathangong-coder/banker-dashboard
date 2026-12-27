"use client";

import Link from "@/components/Link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { callApi } from "@/lib/api";
import { demoReplies } from "@/lib/demoReplies";
import { busyTimes, calendarConnected } from "@/lib/gcal";
import { googleClientId, modelOptions, replySettings, strongestModel, usableKeys } from "@/lib/keys";
import { AUTO_CHOICES, DEFAULT_ALERTS, TEST_BANKER, TEST_EMAILS, stepTimes, type AlertConfig, type Decision, type ReplyItem, type TestKind } from "@/lib/replyAlert";
import { introWhy } from "@/lib/replyIntro";
import { phoneLabel } from "@/lib/phoneNumber";
import { alertsApi, type AlertStatus } from "@/lib/replyAlertsClient";
import { askSignIn, useSession } from "@/lib/session";
import { serverCall } from "@/lib/serverSync";
import { useStore } from "@/lib/store";
import { AI_PROVIDERS, type AiProvider } from "@/lib/types";
import { cn } from "@/lib/util";
import { since } from "./ReplyWaiting";
import { Button, Card, CardHeader, Field, Input, PageHeader, Segmented, Select, Switch, Textarea, toast } from "./ui";

const DEMO_STATUS: AlertStatus = { config: DEFAULT_ALERTS, google: null, instant: { ready: false, watching: false }, phone: null, shared: true, pushover: false, texts: [], jev: false, ai: null };
const STATE: Record<ReplyItem["state"], string> = { waiting: "Waiting on you", sent: "Sent", drafted: "In Gmail drafts", answered: "Answered in Gmail", dismissed: "Dismissed" };
const CHANNEL: Record<string, string> = { call: "phone call", sms: "text message", pushover: "Pushover", telegram: "Telegram", ntfy: "ntfy", whatsapp: "WhatsApp" };
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** Setup, the emails waiting on you, and the test (owner, 2026-12-26). lib/replyAlert.ts has the rules. */
export function ReplyAlerts() {
  const mode = useSession((s) => s.mode);
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const [st, setSt] = useState<AlertStatus | null>(null);
  const [items, setItems] = useState<ReplyItem[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const r = await alertsApi<AlertStatus & { items: ReplyItem[] }>("");
      setSt(r);
      setItems(r.items);
      setError("");
      return r;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };
  useEffect(() => {
    if (mode === "loading") return;
    const t = setTimeout(() => {
      if (mode === "account") return void load();
      setSt(DEMO_STATUS);
      setItems(demoReplies(contacts, settings));
    }, 0);
    return () => clearTimeout(t);
    // Read once; nothing polls (the test below does its own looking).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const save = async (patch: Partial<AlertConfig>, pushover?: { user: string; token: string } | null) => {
    if (!st || askSignIn("turn on reply alerts")) return false;
    const before = st;
    setSt({ ...st, config: { ...st.config, ...patch } });
    setSaving(true);
    try {
      setSt(await alertsApi<AlertStatus>("", { config: { ...st.config, ...patch }, ...(pushover !== undefined ? { pushover } : {}) }));
      return true;
    } catch (e) {
      setSt(before);
      toast.err((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (error && !st)
    return (
      <>
        <PageHeader title="Reply alerts" />
        <Card className="p-4 text-[13px] text-ink-2">
          {error}{" "}
          <button type="button" onClick={() => void load()} className="font-medium text-brass-ink underline">
            Try again
          </button>
        </Card>
      </>
    );
  if (!st)
    return (
      <>
        <PageHeader title="Reply alerts" />
        <Card className="p-4 text-[13px] text-muted">Loading…</Card>
      </>
    );
  const cfg = st.config;
  const real = items.filter((i) => !i.test);
  const waiting = real.filter((i) => i.state === "waiting" || i.state === "drafted");
  const past = real.filter((i) => !waiting.includes(i)).slice(0, 10);

  return (
    <>
      <PageHeader
        title="Reply alerts"
        right={
          <div className="w-[72px]">
            <Switch checked={cfg.on} disabled={saving} onChange={(on) => void save({ on }).then((ok) => ok && toast.ok(on ? "On. From now on, a banker's email reaches you." : "Off."))} label={cfg.on ? "On" : "Off"} />
          </div>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <Card>
            <CardHeader title={waiting.length ? `Waiting on you (${waiting.length})` : "Waiting on you"} />
            {waiting.length ? (
              <ul className="divide-y divide-line">
                {waiting.map((i) => (
                  <ItemRow key={i.id} i={i} />
                ))}
              </ul>
            ) : (
              <p className="p-4 text-[13px] text-muted">{cfg.on ? "No banker is waiting on a reply." : "Turn alerts on, and a banker's email shows up here with a reply written."}</p>
            )}
            {past.length > 0 && (
              <details className="border-t border-line">
                <summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium text-brass-ink">Last two weeks ({past.length})</summary>
                <ul className="divide-y divide-line border-t border-line">
                  {past.map((i) => (
                    <ItemRow key={i.id} i={i} />
                  ))}
                </ul>
              </details>
            )}
          </Card>
          <Test st={st} onItems={setItems} reload={load} />
          <TryIt />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <HowYoureTold st={st} saving={saving} save={save} reload={load} onStatus={setSt} />
          <Setup st={st} />
          <Sending cfg={cfg} saving={saving} save={save} />
        </div>
      </div>
    </>
  );
}

function ItemRow({ i }: { i: ReplyItem }) {
  const about = i.noReply ? i.why : i.draft?.intro?.length ? introWhy(i.draft.intro) : `${i.sure ? "" : "Not sure: "}${i.about === "availability" ? "about your availability" : "not about your availability"}`;
  return (
    <li>
      <Link href={`/reply?i=${i.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-subtle">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-ink">
            <span className="font-semibold">{i.from.name}</span>
            {i.bank && <span className="text-muted"> · {i.bank}</span>}
          </span>
          <span className="block truncate text-[12px] text-muted">
            {about.charAt(0).toUpperCase() + about.slice(1)}
            {i.state !== "waiting" ? ` · ${STATE[i.state]}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-[12px] text-muted">{since(i.receivedAt)}</span>
        <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

/* ---------------- how you're told ---------------- */

/** Coverage's shared number: type your phone, answer the call, type the code it reads. */
function YourPhone({ st, onStatus, done, own, turnOn }: { st: AlertStatus; onStatus: (s: AlertStatus) => void; done: () => void; own: () => void; turnOn: () => Promise<boolean> }) {
  const mine = useStore((s) => s.settings.profile.phone);
  const [phone, setPhone] = useState(st.phone?.shared ? phoneLabel(st.phone.myPhone) : mine);
  const [calling, setCalling] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (askSignIn("add your phone")) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const call = () =>
    run(async () => {
      setCalling((await alertsApi<{ calling: string }>("/phone", { do: "call", phone })).calling);
      setCode("");
    });
  const confirm = () =>
    run(async () => {
      onStatus(await alertsApi<AlertStatus>("/phone", { do: "confirm", code: code.trim() }));
      if (!st.config.call) await turnOn();
      done();
      toast.ok("That's your phone. Now save Coverage's number as a contact, so it gets past silent mode.");
    });
  const remove = () =>
    run(async () => {
      onStatus(await alertsApi<AlertStatus>("/phone", { do: "remove" }));
      done();
      toast.ok("Removed. Coverage won't call you.");
    });
  return (
    <div className="mt-2 grid gap-2">
      {calling ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          <Field label={`Code from the call to ${phoneLabel(calling)}`}>
            <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="6 digits" autoFocus />
          </Field>
          <Button size="sm" variant="brass" type="submit" loading={busy} disabled={code.length !== 6}>
            Confirm
          </Button>
          <Button size="sm" variant="ghost" type="button" disabled={busy} onClick={() => setCalling("")}>
            Didn&apos;t get it
          </Button>
        </form>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void call();
          }}
        >
          <Field label="Your phone">
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="(425) 555-0123" />
          </Field>
          <Button size="sm" variant="brass" type="submit" loading={busy} disabled={!phone.trim()}>
            Call me with a code
          </Button>
          {st.phone?.shared && (
            <Button size="sm" variant="ghost" type="button" disabled={busy} onClick={() => void remove()}>
              Stop calling this phone
            </Button>
          )}
        </form>
      )}
      <p className="text-[12px] text-muted">
        Free. By adding it you agree to automated calls from Coverage when a banker writes. Turn them off here any time. US and Canada.{" "}
        <button type="button" onClick={own} className="font-medium text-brass-ink underline">
          Use my own Twilio number
        </button>
      </p>
    </div>
  );
}

type Save = (patch: Partial<AlertConfig>, pushover?: { user: string; token: string } | null) => Promise<boolean>;

function HowYoureTold({ st, saving, save, reload, onStatus }: { st: AlertStatus; saving: boolean; save: Save; reload: () => Promise<unknown>; onStatus: (s: AlertStatus) => void }) {
  const cfg = st.config;
  const [open, setOpen] = useState<"phone" | "twilio" | "pushover" | null>(null);
  const keys = useStore((s) => s.settings.keys);
  const [tw, setTw] = useState({ sid: keys.twilioSid ?? "", token: keys.twilioToken ?? "", number: keys.twilioFrom ?? "", myPhone: keys.twilioTo ?? "" });
  const [po, setPo] = useState({ user: "", token: "" });
  const [busy, setBusy] = useState(false);
  const saveTwilio = async () => {
    if (askSignIn("connect your Twilio number")) return;
    setBusy(true);
    try {
      await serverCall("/api/server/twilio/setup", tw);
      // Picked your own number: Coverage's stops ringing you.
      if (st.phone?.shared) await alertsApi("/phone", { do: "remove" });
      await reload();
      setOpen(null);
      toast.ok("Connected. Now save that number as a contact and turn on Emergency Bypass for it.");
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const savePushover = async () => {
    setBusy(true);
    if (await save({ pushover: true }, po)) {
      setOpen(null);
      setPo({ user: "", token: "" });
      toast.ok("Saved. Run the test to hear it.");
    }
    setBusy(false);
  };
  const ownNumber = (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <Field label="Account SID">
        <Input value={tw.sid} onChange={(e) => setTw({ ...tw, sid: e.target.value })} placeholder="AC…" autoComplete="off" />
      </Field>
      <Field label="Auth Token">
        <Input type="password" value={tw.token} onChange={(e) => setTw({ ...tw, token: e.target.value })} autoComplete="off" />
      </Field>
      <Field label="Twilio number">
        <Input value={tw.number} onChange={(e) => setTw({ ...tw, number: e.target.value })} placeholder="+13105550123" />
      </Field>
      <Field label="Your phone">
        <Input value={tw.myPhone} onChange={(e) => setTw({ ...tw, myPhone: e.target.value })} placeholder="+14255550123" />
      </Field>
      <div className="sm:col-span-2">
        <Button size="sm" variant="brass" loading={busy} onClick={() => void saveTwilio()}>
          Connect number
        </Button>
      </div>
    </div>
  );
  return (
    <Card>
      <CardHeader title="How you're told" />
      <div className="divide-y divide-line">
        <Way
          title="Phone call"
          line={st.phone ? `${phoneLabel(st.phone.number)} rings ${phoneLabel(st.phone.myPhone)}. It rings again if you miss it.` : "Rings your phone when a banker writes. The surest way past silent mode."}
          on={cfg.call}
          ready={!!st.phone}
          saving={saving}
          onChange={(call) => void save({ call })}
          setUp={() => setOpen(open === "phone" ? null : "phone")}
          setUpLabel={st.phone ? "Change" : "Add your phone"}
        >
          {open === "phone" && (st.shared ? <YourPhone st={st} onStatus={onStatus} done={() => setOpen(null)} own={() => setOpen("twilio")} turnOn={() => save({ call: true })} /> : ownNumber)}
          {open === "twilio" && ownNumber}
          {st.phone && (
            <Help label="Get past silent mode">
              <li>Save {phoneLabel(st.phone.number)} as a contact called Coverage.</li>
              <li>iPhone: open that contact → Edit → Ringtone → turn on Emergency Bypass.</li>
              <li>Android: star the contact, then let starred contacts through Do Not Disturb.</li>
            </Help>
          )}
        </Way>
        <Way
          title="Pushover"
          line="A push that repeats every minute until you open it. On iPhone it can sound through silent mode."
          on={cfg.pushover}
          ready={st.pushover}
          saving={saving}
          onChange={(pushover) => void save({ pushover })}
          setUp={() => setOpen(open === "pushover" ? null : "pushover")}
          setUpLabel={st.pushover ? "Change keys" : "Set up"}
        >
          <Help label="Get past silent mode">
            <li>Install Pushover and sign in. Your user key is on its home page.</li>
            <li>Make an application called Coverage at pushover.net/apps/build and copy its token.</li>
            <li>iPhone: Pushover → Settings → turn on Critical Alerts for emergency messages.</li>
          </Help>
          {open === "pushover" && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Field label="User key">
                <Input value={po.user} onChange={(e) => setPo({ ...po, user: e.target.value })} autoComplete="off" />
              </Field>
              <Field label="Application token">
                <Input type="password" value={po.token} onChange={(e) => setPo({ ...po, token: e.target.value })} autoComplete="off" />
              </Field>
              <div className="flex gap-2 sm:col-span-2">
                <Button size="sm" variant="brass" loading={busy} onClick={() => void savePushover()}>
                  Save keys
                </Button>
                {st.pushover && (
                  <Button size="sm" variant="ghost" onClick={() => void save({ pushover: false }, null).then(() => setOpen(null))}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
          )}
        </Way>
        {st.phone?.texts && (
          <Way
            title="Text message"
            line={st.phone.shared ? "From the same number." : "From your Twilio number. US carriers block these until you register it, so keep the call on."}
            on={cfg.sms}
            ready
            saving={saving}
            onChange={(sms) => void save({ sms })}
          />
        )}
        <Way
          title="Your other channels"
          line={st.texts.length ? `${st.texts.map((c) => CHANNEL[c]).join(", ")}. A backup: these stay quiet in silent mode.` : "Telegram, ntfy or WhatsApp, set up on the Reminders page. They stay quiet in silent mode."}
          on={cfg.texts}
          ready={st.texts.length > 0}
          saving={saving}
          onChange={(texts) => void save({ texts })}
        />
        <div className="px-4 py-3">
          <Switch checked={!!cfg.quiet} disabled={saving} onChange={(on) => void save({ quiet: on ? { from: 23, to: 7 } : null })} label="Quiet hours" hint="No calls then, only a normal push." />
          {cfg.quiet && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
              From
              <HourPick label="Quiet from" value={cfg.quiet.from} onChange={(from) => void save({ quiet: { ...cfg.quiet!, from } })} />
              to
              <HourPick label="Quiet until" value={cfg.quiet.to} onChange={(to) => void save({ quiet: { ...cfg.quiet!, to } })} />
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

const HourPick = ({ value, onChange, label }: { value: number; onChange: (h: number) => void; label: string }) => (
  <Select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
    {Array.from({ length: 24 }, (_, h) => (
      <option key={h} value={h}>
        {hour(h)}
      </option>
    ))}
  </Select>
);

function Way(o: { title: string; line: string; on: boolean; ready: boolean; saving: boolean; onChange: (v: boolean) => void; setUp?: () => void; setUpLabel?: string; children?: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      {o.ready ? (
        <Switch checked={o.on} disabled={o.saving} onChange={o.onChange} label={o.title} hint={o.line} />
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] text-ink">{o.title}</div>
            <div className="text-[12px] text-muted">{o.line}</div>
          </div>
          {o.setUp ? (
            <Button size="sm" onClick={o.setUp}>
              {o.setUpLabel}
            </Button>
          ) : (
            <span className="shrink-0 text-[12px] text-muted">Not set up</span>
          )}
        </div>
      )}
      {o.ready && o.setUp && (
        <button type="button" onClick={o.setUp} className="min-h-6 text-[12px] font-medium text-brass-ink hover:underline">
          {o.setUpLabel}
        </button>
      )}
      {o.children}
    </div>
  );
}

const Help = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <details className="mt-1 text-[12px] text-ink-2">
    <summary className="min-h-6 w-fit cursor-pointer font-medium text-brass-ink">{label}</summary>
    <ol className="mt-1 list-decimal space-y-1 pl-4">{children}</ol>
  </details>
);

/* ---------------- what it needs ---------------- */

function Setup({ st }: { st: AlertStatus }) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const strongest = strongestModel(settings);
  const picked = settings.ai.reply;
  const models = useMemo(() => {
    const providers = [...new Set(usableKeys(settings, "ai").flatMap((k) => (k.provider ? [k.provider] : [])))];
    return providers.map((p) => ({ p, list: modelOptions(settings, p) })).filter((x) => x.list.length);
  }, [settings]);
  const g = st.google;
  const rows: { ok: boolean; label: string; line: string; href?: string; to?: string }[] = [
    { ok: !!g?.read, label: "Reads your Gmail", line: g?.read ? g.email : "Connect Google and allow reading email.", href: "/settings?tab=account", to: g ? "Reconnect" : "Connect" },
    { ok: st.instant.ready && (st.instant.watching || !st.config.on), label: "Instant", line: st.instant.ready ? (st.instant.watching ? "Gmail tells Coverage within seconds." : "Ready. Starts when you turn alerts on.") : "Not set up on this site yet, so emails are found about once an hour." },
    { ok: !!g?.calendar, label: "Knows when you're free", line: g?.calendar ? "Your Google Calendar plus your weekly hours." : "Without your calendar, a reply with times always waits for you.", href: "/settings?tab=email&sub=scheduling", to: "Your hours" },
    { ok: st.jev, label: "Jev", line: st.jev ? "Decides whether an email is about your availability." : "Add a Jev key so a second reader checks every email.", href: "/settings?tab=data", to: st.jev ? "Keys" : "Add key" },
  ];
  return (
    <Card>
      <CardHeader title="What it uses" />
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start gap-2.5 px-4 py-2.5">
            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", r.ok ? "bg-green" : "bg-amber")} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-ink">
                {r.label}
                {!r.ok && <span className="sr-only"> (not ready)</span>}
              </span>
              <span className="block text-[12px] break-words text-muted">{r.line}</span>
            </span>
            {r.href && (
              <Link href={r.href} className="shrink-0 text-[12px] font-medium text-brass-ink hover:underline">
                {r.to}
              </Link>
            )}
          </li>
        ))}
        <li className="px-4 py-3">
          {models.length ? (
            <Field label="Model that writes suggested replies">
              <Select
                className="w-full"
                value={picked ? `${picked.provider}|${picked.model}` : ""}
                onChange={(e) => {
                  const [provider, model] = e.target.value.split("|");
                  setSettings((x) => ({ ...x, ai: { ...x.ai, reply: model ? { provider: provider as AiProvider, model } : undefined } }));
                }}
              >
                <option value="">Your strongest{strongest ? ` (${strongest.model})` : ""}</option>
                {models.map(({ p, list }) => (
                  <optgroup key={p} label={AI_PROVIDERS[p].label}>
                    {list.map((m) => (
                      <option key={m} value={`${p}|${m}`}>
                        {m}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="text-[12px] text-muted">
              <Link href="/settings?tab=data" className="font-medium text-brass-ink underline">
                Add an AI key
              </Link>{" "}
              to get a suggested reply when an email isn&apos;t about your availability.
            </p>
          )}
        </li>
      </ul>
    </Card>
  );
}

function Sending({ cfg, saving, save }: { cfg: AlertConfig; saving: boolean; save: Save }) {
  return (
    <Card>
      <CardHeader title="Sending" />
      <div className="grid gap-2 px-4 py-3 text-[13px] text-ink-2">
        <p>You send it: press Send on the page, or press 2 on the call after hearing it read out. A suggested reply can only be sent from the page.</p>
        <Field label="If I don't answer, send my availability by itself" hint="Only when it's surely about your availability, your calendar was read, and an alert reached you.">
          <Select className="w-full" value={cfg.autoAfter} disabled={saving} onChange={(e) => void save({ autoAfter: Number(e.target.value) })}>
            {AUTO_CHOICES.map((m) => (
              <option key={m} value={m}>
                {m ? `After ${m} minutes` : "Never"}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Card>
  );
}

/* ---------------- the live test ---------------- */

const KINDS: readonly (readonly [TestKind, string])[] = [
  ["availability", "Asks for times"],
  ["other", "Asks a question"],
  ["intro", "Introduces a colleague"],
  ["custom", "Your own"],
];

function Test({ st, onItems, reload }: { st: AlertStatus; onItems: (i: ReplyItem[]) => void; reload: () => Promise<{ items: ReplyItem[] } | null> }) {
  const [kind, setKind] = useState<TestKind>("availability");
  const [text, setText] = useState("");
  const [nonce, setNonce] = useState("");
  const [phase, setPhase] = useState<"idle" | "starting" | "waiting" | "found" | "missed">("idle");
  const [item, setItem] = useState<ReplyItem | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);

  const look = async (n: string) => {
    const r = await reload();
    const hit = r?.items.find((i) => i.test?.nonce === n) ?? null;
    if (hit && live.current) setItem(hit);
    if (r) onItems(r.items);
    return hit;
  };
  const start = async () => {
    if (askSignIn("run the test")) return;
    setPhase("starting");
    setItem(null);
    try {
      const r = await alertsApi<{ nonce: string; instant: boolean }>("/test", { do: "start", kind, text: text || undefined });
      setNonce(r.nonce);
      setPhase("waiting");
      // Up to two minutes; at 45 s without Gmail's knock, look directly.
      for (let n = 0; n < 30 && live.current; n++) {
        await new Promise((ok) => setTimeout(ok, 4000));
        if (n === 11) await alertsApi("/test", { do: "check" }).catch(() => undefined);
        const hit = await look(r.nonce);
        if (hit?.steps.some((s) => s.step === "alerted")) return void setPhase("found");
      }
      if (live.current) setPhase("missed");
    } catch (e) {
      toast.err((e as Error).message);
      if (live.current) setPhase("idle");
    }
  };
  const running = phase === "starting" || phase === "waiting";
  return (
    <Card>
      <CardHeader title="Test it on your phone" sub={`Emails you a made-up banker's message (${TEST_BANKER.name}, New York), then does everything for real. A reply only goes to you.`} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <Segmented value={kind} onChange={setKind} options={KINDS} />
        {kind === "custom" ? (
          <Textarea aria-label="Your own test email" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write what a banker might say" />
        ) : (
          <blockquote className="rounded border border-line bg-subtle px-3 py-2 text-[12.5px] whitespace-pre-wrap text-ink-2">{TEST_EMAILS[kind].split("\n\nBest,")[0]}</blockquote>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" loading={running} disabled={!st.config.on && st !== DEMO_STATUS} onClick={() => void start()}>
            {running ? "Waiting for it to arrive" : "Run the test"}
          </Button>
          {!st.config.on && <span className="text-[12px] text-muted">Turn alerts on first (top right).</span>}
        </div>
        {phase === "missed" && <p className="rounded bg-red-soft px-3 py-2 text-[13px] text-red">Nothing arrived in two minutes. Check that Google is connected, then run it again.</p>}
        {item && item.test?.nonce === nonce && <Result item={item} onLook={() => void look(nonce)} />}
      </div>
    </Card>
  );
}

function Result({ item, onLook }: { item: ReplyItem; onLook: () => void }) {
  return (
    <div className="rounded border border-line">
      <ol className="divide-y divide-line">
        {stepTimes(item.steps).map((s) => (
          <li key={s.step} className="flex justify-between gap-3 px-3 py-1.5 text-[13px]">
            <span className="text-ink">
              {s.label}
              {s.step === "noticed" && <span className="text-muted"> ({item.via === "instant" ? "instantly" : "by checking"})</span>}
            </span>
            <span className="num text-muted">{s.after} s</span>
          </li>
        ))}
      </ol>
      <div className="grid gap-1 border-t border-line px-3 py-2 text-[13px] text-ink-2">
        <span>
          {item.why}. {item.oneTap ? "Ready to send in one press." : "Needs a look before it's sent."}
        </span>
        {item.alerts.length ? (
          item.alerts.map((a) => (
            <span key={a.channel} className={a.ok ? "text-green" : "text-red"}>
              {a.ok ? `Told you by ${CHANNEL[a.channel]}` : `${CHANNEL[a.channel]} failed: ${a.note ?? "no reason given"}`}
            </span>
          ))
        ) : (
          <span className="text-amber">No alert went out: set up at least one way to be told.</span>
        )}
        <span className="flex flex-wrap gap-x-4">
          <Link href={`/reply?i=${item.id}`} className="font-medium text-brass-ink underline">
            {item.state === "waiting" ? "Open the reply and send it" : "Open it"}
          </Link>
          <button type="button" onClick={onLook} className="font-medium text-brass-ink underline">
            Update this list
          </button>
        </span>
      </div>
    </div>
  );
}

/* ---------------- try an email (nothing sent) ---------------- */

interface Tried {
  decision: Decision;
  read: { quote?: string };
  reply: { kind: string; body: string; notes: string[]; writtenBy: string; model?: string };
}

/** Paste any email and see the decision and the reply. Nothing is saved or sent. */
function TryIt() {
  const settings = useStore((s) => s.settings);
  const templates = useStore((s) => s.templates);
  const [text, setText] = useState("");
  const [ny, setNy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Tried | null>(null);
  const run = async () => {
    if (askSignIn("try an email with your keys")) return;
    setBusy(true);
    try {
      const now = new Date();
      const id = googleClientId(settings);
      const cal = calendarConnected(id) ? await busyTimes(id, now, new Date(now.getTime() + 30 * 86_400_000)).catch(() => undefined) : undefined;
      const first = text.match(/\n\s*(?:best|thanks|regards|cheers|sincerely)[^\n]{0,12},?\s*\n+\s*([A-Z][a-z]+)/i)?.[1] ?? "Jordan";
      setOut(
        await callApi<Tried>(
          "/api/replies/suggest",
          { contact: { id: "try", name: `${first} Banker`, firstName: first, bank: "", region: ny ? "NY" : "SF", location: ny ? "New York" : "San Francisco" }, text, at: now.toISOString(), profile: settings.profile, scheduling: settings.scheduling, templates, busy: cal },
          replySettings(settings),
          { task: "draft.suggest" },
        ),
      );
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Try an email" sub="Paste one to see what Coverage decides and writes. Nothing is saved or sent." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <Textarea aria-label="A banker's email" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="What they wrote" />
        <div className="flex flex-wrap items-center gap-3">
          <Button loading={busy} disabled={!text.trim()} onClick={() => void run()}>
            Write a reply
          </Button>
          <label className="flex items-center gap-2 text-[12px] text-muted">
            They&apos;re in
            <Select value={ny ? "NY" : "SF"} onChange={(e) => setNy(e.target.value === "NY")}>
              <option value="NY">New York</option>
              <option value="SF">San Francisco</option>
            </Select>
          </label>
        </div>
        {out && (
          <div className="grid gap-2 rounded border border-line p-3 text-[13px]">
            <span className="flex items-start gap-2 font-semibold text-ink">
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", !out.decision.sure ? "bg-amber" : out.decision.about === "availability" ? "bg-green" : "bg-blue")} aria-hidden="true" />
              {out.decision.why}.
            </span>
            {out.reply.notes.map((n) => (
              <span key={n} className="text-[12px] text-amber">
                {n}
              </span>
            ))}
            <pre className="font-[inherit] whitespace-pre-wrap text-ink">{out.reply.body}</pre>
            <span className="text-[12px] text-muted">{out.reply.writtenBy === "ai" ? `Written by ${out.reply.model ?? "AI"}` : "Your template with your free times"}</span>
          </div>
        )}
      </div>
    </Card>
  );
}
