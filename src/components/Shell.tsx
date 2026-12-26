"use client";

import Link from "@/components/Link";
import { usePathname, useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { KeyRound, Loader2, Settings2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useExtensionBridge } from "@/lib/applyBridge";
import { useSaveShortcut } from "./useSaveShortcut";
import { coldDueCount } from "@/lib/followupsOverview";
import { todoItems } from "@/lib/todoList";
import { queueCounts } from "@/lib/queues";
import { upkeepPatches } from "@/lib/contactUpkeep";
import { properBankName } from "@/lib/banks";
import { Toaster, toast } from "./ui";
import { GmailSyncWidget } from "./GmailSyncWidget";
import { MobileMenu, ProfileMenu, SideNav, ThemeToggle } from "./AppNav";
import { CategoryBar, NewMenu, SyncButton } from "./NavBar";
import { MainNav, RailNav, SubBar } from "./NavViews";
import { useNavLayout } from "@/lib/navLayout";
import { GlobalSearch } from "./GlobalSearch";
import { lastRun, runBackgroundJobs, syncEveryMs } from "@/lib/backgroundJobs";
import { ConsentBanner } from "./Consent";
import { aiReady, googleClientId, hasKey } from "@/lib/keys";
import { NO_MEETINGS } from "@/lib/meetings";
import { sendWhatsAppDigest, textTime, whatsappDigest } from "@/lib/reminders";
import { sendPhone, type PhoneChannel } from "@/lib/phone";
import { telegramFor } from "@/lib/telegram";
import { alertText, newlyDue } from "@/lib/followUpAlerts";
import { syncServer } from "@/lib/serverSync";
import { setSignatureLogoSource } from "@/lib/gmail";
import { savedSignatureLogo } from "@/lib/signatureLogo";
import { Logo } from "./Logo";
import { Tour, startTour, tourFromUrl } from "./Tour";
import { HelpButton, SetupNudge } from "./HelpMenu";
import { ExtensionUpdateBar } from "./ExtensionUpdateBar";
import { AnnouncementBar } from "./AnnouncementBar";
import { useBoot } from "./useBoot";
import { ContactEditorHost } from "./EditContact";
import { EmailFinderHost } from "./FindEmail";
import { TasteFullHost } from "./TasteFull";
import { DesktopTodos } from "./DesktopTodos";
import { useSession } from "@/lib/session";
import { useLandingHome } from "@/lib/homeGate";
import { DemoBar, LegacyBar, MoveData, SignInNeededModal, SignInScreen, SyncBadge, linkServerAccount } from "./Account";

// Every Gmail draft gets the signature logo saved in Settings (gmail.ts stays store-free for the check scripts).
setSignatureLogoSource(savedSignatureLogo);

/** Pages that render without waiting for the local store (no personal data on them). */
const PUBLIC_PATHS = ["/privacy", "/terms", "/capture", "/agent-practice", "/welcome", "/extension", "/extension/privacy", "/extension/support", "/waitlist", "/connect", "/connectors", "/review-login"];
/** Pages with their own chrome (the landing page): no app header or sidebar. */
const BARE_PATHS = ["/welcome", "/extension", "/extension/privacy", "/extension/support", "/waitlist", "/connect", "/connectors", "/review-login"];

/**
 * Edits made in Excel while the dashboard is open (Referral? ticked, a status changed) are read back when you come
 * back to the tab and every minute while it's visible, so the stats follow the spreadsheet without a re-import.
 */
function useExcelEdits(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { pickUpExcelEdits } = await import("@/lib/actions");
      if (await pickUpExcelEdits()) toast.info("Picked up your edits from Excel.");
    };
    check();
    const timer = setInterval(check, 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [ready]);
}

/** While the dashboard is open, raise one browser notification per day for due follow-ups. */
function useDailyNudge(due: number) {
  useEffect(() => {
    if (!due || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const today = new Date().toDateString();
    try {
      if (localStorage.getItem("nudged") === today) return;
      localStorage.setItem("nudged", today);
    } catch {
      return;
    }
    new Notification("Follow-ups due", { body: `${due} banker${due > 1 ? "s" : ""} to follow up with today.` });
  }, [due]);
}

/**
 * Follow-ups due (owner, 2026-12-15: day 7 "starts fully sending notifications reminding you to follow-up"): from
 * 9 AM, each person whose follow-up is due gets one alert (lib/followUpAlerts.ts), together in one message per check:
 * a browser notification, ntfy and WhatsApp, each when set up and not turned off (Settings → Email → Sending →
 * Follow-up timing). Marked in `scheduled` (synced, so another browser doesn't repeat it) and localStorage (other tabs).
 * The 9 PM text keeps listing them until they're done.
 */
function useFollowUpAlerts(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const run = async () => {
      const now = new Date();
      if (now.getHours() < 9) return;
      const s = useStore.getState();
      const items = newlyDue(s.contacts, s.banks, s.settings.followUp, s.scheduled, now);
      if (!items.length) return;
      const k = s.settings.keys;
      const on = s.settings.followUp.alerts ?? {};
      const browser = on.browser !== false && typeof Notification !== "undefined" && Notification.permission === "granted";
      const ntfy = on.ntfy !== false && !!k.ntfyTopic;
      const whatsapp = on.whatsapp !== false && !!k.whatsappPhone && !!k.whatsappApiKey;
      const telegram = on.telegram !== false && !!k.telegramToken && !!k.telegramChat;
      if (!browser && !ntfy && !whatsapp && !telegram) return;
      const lock = `fualert:${items.map((x) => x.key).join("|")}`;
      try {
        if (localStorage.getItem(lock)) return;
        localStorage.setItem(lock, now.toISOString());
      } catch {
        /* no storage: the synced marks below still stop repeats */
      }
      for (const x of items) s.markScheduled(x.key, now.toISOString());
      const { title, message } = alertText(items);
      if (browser) new Notification(title, { body: message, tag: "coverage-followups" });
      const send = (channel: PhoneChannel) =>
        sendPhone(channel, title, `${message}\n${window.location.origin}/followups`).catch((e) => toast.err(`Follow-up alert (${channel}) didn't go out: ${(e as Error).message}`));
      if (telegram) await send("telegram");
      if (ntfy) await send("ntfy");
      if (whatsapp) await send("whatsapp");
    };
    void run();
    const timer = setInterval(() => void run(), 10 * 60_000);
    return () => clearInterval(timer);
  }, [ready]);
}

/**
 * The 9 PM list on Telegram (else WhatsApp through CallMeBot), sent by this browser when automatic sending isn't on: Monday–Thursday nights,
 * the first time the dashboard is open at or after 9 PM (a tab left open fires at 9). A night the dashboard is never
 * opened gets no message; the server (Follow-ups → Reminders → Automatic sending) sends it with the dashboard closed.
 */
function useDailyWhatsApp(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      const s = useStore.getState();
      const k = s.settings.keys;
      const channel: PhoneChannel | null = telegramFor(s.settings) ? "telegram" : k.whatsappPhone && k.whatsappApiKey && s.settings.alerts?.whatsappDaily !== false ? "whatsapp" : null;
      if (!channel) return;
      // The server sends it (at 9 PM even with the dashboard closed); don't double up.
      if (s.settings.server?.email) return;
      const now = new Date();
      const at = textTime(now.toLocaleDateString("en-CA"));
      if (now < at) {
        timer = setTimeout(run, Math.min(at.getTime() - now.getTime() + 1000, 2 ** 31 - 1));
        return;
      }
      const digest = whatsappDigest(s.contacts, s.banks, s.settings.followUp, { layout: s.settings.textLayout });
      const key = `whatsapp:${digest?.day ?? now.toLocaleDateString("en-CA")}`;
      if (!digest || s.scheduled[key]) return;
      // Other open tabs: only one sends.
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, now.toISOString());
      } catch {
        /* no storage: the persisted marker below still stops repeats */
      }
      s.markScheduled(key, now.toISOString());
      try {
        const n = await sendWhatsAppDigest(digest, (title, message) => sendPhone(channel, title, message));
        toast.ok(`${channel === "telegram" ? "Telegram" : "WhatsApp"}: sent tonight's list${digest.count ? ` (${digest.count} ${digest.count > 1 ? "people" : "person"}${n > 1 ? `, ${n} messages` : ""})` : ""}.`);
      } catch (e) {
        // Let a later page load retry today.
        const rest = { ...useStore.getState().scheduled };
        delete rest[key];
        useStore.setState({ scheduled: rest });
        try {
          localStorage.removeItem(key);
        } catch {}
        toast.err(`WhatsApp reminder failed: ${(e as Error).message}`);
      }
    };
    run();
    return () => clearTimeout(timer);
  }, [ready]);
}

/**
 * Keep the server's copy current (lib/serverSync.ts): the send queue and the next two weeks of 9am texts, pushed a few
 * seconds after anything changes and every 10 minutes (which also pulls in sends the server made while away).
 */
/** When the server last got a sync from this tab, and the send queue it got (module-level: survives re-renders). */
const lastServerSync = { at: 0, sends: "" };

/** Names First Last + automatic move-ons (lib/contactUpkeep.ts): after load, after changes, and every 10 minutes. */
function useContactUpkeep(ready: boolean) {
  const contacts = useStore((s) => s.contacts);
  const fu = useStore((s) => s.settings.followUp);
  const banks = useStore((s) => s.banks);
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      const st = useStore.getState();
      // Bank settings are keyed by the bank's name: follow a spelling fix ("Jeffries|SF" → "Jefferies|SF").
      const moved = Object.keys(st.banks).filter((k) => properBankName(k.split("|")[0]) !== k.split("|")[0]);
      if (moved.length) {
        const banks = { ...st.banks };
        for (const k of moved) {
          const [b, ...rest] = k.split("|");
          const to = [properBankName(b), ...rest].join("|");
          banks[to] = { ...banks[k], ...(banks[to] ?? {}), key: to, name: properBankName(b) };
          delete banks[k];
        }
        useStore.setState({ banks });
      }
      const list = upkeepPatches(st.contacts, st.settings.followUp, st.banks, new Date(), st.settings.profile.phone);
      if (list.length) st.updateContacts(list);
    };
    const t = setTimeout(run, 1500);
    const i = setInterval(run, 10 * 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [ready, contacts, fu, banks]);
}

/**
 * The background jobs (Gmail scans, conversations, the AI's noise read, calendar chats, chat docs, the server sync,
 * the browser's Gmail sync) on one schedule: `settings.syncEvery` (default every 6 hours; "manual" = only the Sync
 * button). Checked 30 s after load and every 5 minutes while the tab is visible (lib/backgroundJobs.ts).
 */
function useSentScan(ready: boolean) {
  const every = useStore((s) => s.settings.syncEvery);
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const ms = syncEveryMs({ syncEvery: every });
      if (ms !== null && Date.now() - lastRun() >= ms) void runBackgroundJobs();
    };
    const t = setTimeout(check, 30_000);
    const i = setInterval(check, 5 * 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [ready, every]);
}

/**
 * Applications (owner, 2026-12-01: "auto-update banks when I apply… text me right away"): the firms' "thank you for
 * applying" emails are read 40 s after load and every 15 minutes while the tab is visible (one Gmail search; only new
 * emails are opened), and any change to your applications (that scan, the extension's "I submitted it", a status you
 * set) runs lib/appliedRun.ts a few seconds later: the text, To-do reminders, the bank to Applied, opened dates.
 */
function useApplications(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const scan = () => {
      if (document.visibilityState !== "visible") return;
      void import("@/lib/appEmailsRun").then((m) => m.scanApplicationEmails({ interactive: false })).catch(() => undefined);
    };
    const t = setTimeout(scan, 40_000);
    const i = setInterval(scan, 15 * 60_000);
    let soon: ReturnType<typeof setTimeout> | undefined;
    const notice = () => {
      clearTimeout(soon);
      soon = setTimeout(() => void import("@/lib/appliedRun").then((m) => m.noticeApplied()).catch(() => undefined), 4_000);
    };
    notice();
    const unsub = useStore.subscribe((s, prev) => {
      if (s.apply.jobs !== prev.apply.jobs || s.apply.finder?.found !== prev.apply.finder?.found) notice();
    });
    return () => {
      clearTimeout(t);
      clearInterval(i);
      clearTimeout(soon);
      unsub();
    };
  }, [ready]);
}

/**
 * Application portals, once a day (owner, 2026-12-26): the extension re-reads the Workday portals it has read before,
 * in a window behind yours, and only the ones you're still signed in to. A look 2 minutes after load, then every half hour.
 */
function useDailyPortals(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      void import("@/lib/portalRun").then((m) => m.dailyPortalCheck()).catch(() => undefined);
    };
    const t = setTimeout(check, 2 * 60_000);
    const i = setInterval(check, 30 * 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [ready]);
}

function useServerSync(ready: boolean) {
  const connected = useStore((s) => !!s.settings.server?.email);
  // Open tracking reads its pixel hits through the same sync, with or without automatic sending.
  const tracking = useStore((s) => !!s.settings.tracking?.on || s.tracking.messages.length > 0);
  const syncing = connected || tracking;
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  // Only the send queue and the text settings sync right away (a few seconds later, at most every 2 minutes unless the
  // queue changed). Contact edits wait for the schedule (owner, 2026-11-23: it ran ~15×/hour on every contact change).
  const sends = contacts
    .filter((c) => c.serverSend)
    .map((c) => `${c.serverSend!.draftId}@${c.serverSend!.sendAt}`)
    .join(",");
  useEffect(() => {
    if (!ready || !syncing) return;
    const run = () => {
      lastServerSync.at = Date.now();
      lastServerSync.sends = sends;
      return syncServer().catch(() => undefined);
    };
    const wait = sends !== lastServerSync.sends ? 4000 : Math.max(4000, lastServerSync.at + 120_000 - Date.now());
    const t = setTimeout(run, wait);
    // Before the 9 PM text: a tab open between 7 and 9 PM sends a fresh plan (at most hourly), so tonight's list
    // reflects today even with a 6-hour (or manual) background schedule.
    const evening = setInterval(() => {
      const h = new Date().getHours();
      if (h >= 19 && h < 21 && Date.now() - lastServerSync.at > 3600_000) void run();
    }, 10 * 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(evening);
    };
  }, [ready, syncing, sends, settings.followUp, settings.keys.whatsappPhone, settings.keys.whatsappApiKey, settings.keys.ntfyTopic, settings.keys.ntfyServer, settings.alerts]);
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const layout = useNavLayout();
  // Sticky things under the header sit at 92 px (header + the top bar); View 2 has no top bar (globals.css [data-nav]).
  useEffect(() => {
    document.documentElement.dataset.nav = layout;
  }, [layout]);
  const { ready: booted, move, finishMove } = useBoot();
  const mode = useSession((s) => s.mode);
  const ready = booted && mode !== "blocked";
  // "/" is the landing page for anyone new, and until we know who this is (lib/homeGate.ts).
  const landingHome = useLandingHome() && !move;
  const isPublic = landingHome || PUBLIC_PATHS.includes(path) || path.startsWith("/welcome/");
  useSaveShortcut();
  // The header's counts follow a moment after a change, so what you clicked or typed shows first.
  const contacts = useDeferredValue(useStore((s) => s.contacts));
  const banks = useStore((s) => s.banks);
  const fu = useStore((s) => s.settings.followUp);
  const settings = useStore((s) => s.settings);
  const due = useMemo(
    () =>
      // Same number as Cold outreach's Due list and its Overview (lib/followupsOverview.ts): went-cold follow-ups aren't in it.
      coldDueCount(contacts, banks, fu),
    [contacts, banks, fu],
  );
  // The daily "N due" notification only when the per-person alerts' browser channel is off.
  useDailyNudge(ready && settings.followUp.alerts?.browser === false ? due : 0);
  useFollowUpAlerts(ready && mode !== "demo");
  useDailyWhatsApp(ready);
  useExcelEdits(ready);
  useServerSync(ready);
  useContactUpkeep(ready);
  useSentScan(ready && mode !== "demo");
  useApplications(ready && mode !== "demo");
  useDailyPortals(ready && mode !== "demo");
  // The demo's made-up data never goes to the extension (it would fill real forms with it).
  useExtensionBridge(ready && mode !== "demo");
  useAccountLink(mode === "account");
  useFirstRunSetup(ready && mode === "account" && !isPublic, path);
  // ?tour=1 (the landing page's "Try the live demo") or ?tour=<id>&tstep=<n> (back from Google's screen or a reload
  // mid-tour): start that tour there once the page is up.
  useEffect(() => {
    if (!ready || isPublic) return;
    const want = tourFromUrl();
    if (!want) return;
    const q = new URLSearchParams(window.location.search);
    q.delete("tour");
    q.delete("tstep");
    window.history.replaceState(null, "", window.location.pathname + (q.size ? `?${q}` : ""));
    const t = setTimeout(() => startTour(want.id, want.step), 600);
    return () => clearTimeout(t);
  }, [ready, isPublic]);
  // The server switched to a backup model (primary hit a rate/quota limit): say so once per model.
  useEffect(() => {
    const seen = new Set<string>();
    // Say which models were skipped and why, once per distinct situation this session.
    const on = (e: Event) => {
      const { model, skipped } = (e as CustomEvent<{ model: string; skipped: { model: string; reason: string }[] }>).detail;
      const why = skipped.map((s) => `${s.model} ${s.reason}`).join("; ");
      const key = `${model}|${why}`;
      if (seen.has(key)) return;
      seen.add(key);
      toast.info(`${why ? `${why}. ` : ""}Answered by ${model.split("/").pop()} instead.`);
    };
    // A model used up its daily quota on a key: it's skipped (no wasted round trips) until midnight PT.
    const onSpent = (e: Event) => {
      const fresh = (e as CustomEvent<string[]>).detail.filter((m) => !seen.has(`spent:${m}`));
      if (!fresh.length) return;
      fresh.forEach((m) => seen.add(`spent:${m}`));
      toast.info(`${fresh.join(", ")} used up today's quota. Skipping straight to your next model until midnight PT.`);
    };
    window.addEventListener("ai-fallback", on);
    window.addEventListener("ai-exhausted", onSpent);
    return () => {
      window.removeEventListener("ai-fallback", on);
      window.removeEventListener("ai-exhausted", onSpent);
    };
  }, []);
  const keyCount = [
    hasKey(settings, "apollo") || hasKey(settings, "hunter"),
    hasKey(settings, "serper"),
    aiReady(settings),
    !!googleClientId(settings),
  ].filter(Boolean).length;

  const toReview = useStore((s) => s.infoSessions.reduce((n, x) => n + (x.pending?.length ?? 0), 0));
  // To-do: what's due now (overdue + today), the same list the page shows (lib/todoList.ts).
  const reminders = useStore((s) => s.coverage.reminders);
  const meetings = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  // A clock that moves every 10 minutes, so things that come due while the tab is open are counted.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setClock(Date.now()), 10 * 60_000);
    return () => clearInterval(i);
  }, []);
  // One job per page (spec 2026-12-18): Today counts only its own queue (what you owe people talking to you), Send
  // emails the follow-ups due, Scheduled what's on its way: every to-do in exactly one queue (lib/queues.ts).
  const counts = useMemo(() => queueCounts(todoItems(contacts, banks, fu, reminders, clock, undefined, meetings), contacts, clock, settings), [contacts, banks, fu, reminders, meetings, clock, settings]);
  // Counts sit on the tool that clears them (owner, 2026-12-19: the 7 stages): Inbox → What you owe, Follow-ups →
  // Follow-ups due. Today is a dashboard and has no count of its own.
  const badge = (href: string) => (href === "/owed" ? counts.today : href === "/followups" ? counts.followUpsDue : href === "/info-sessions" ? toReview : 0);

  if (landingHome || BARE_PATHS.includes(path) || path.startsWith("/welcome/"))
    return (
      <>
        {children}
        <Toaster />
        <ConsentBanner />
      </>
    );

  // docs/DESIGN.md G-1 (global header: navy, 48 px, logo, search, utilities) + G-2 (white navigation bar of tabs).
  // The navigation itself follows the layout picked per browser (lib/navLayout.ts): View 1 · A / C or View 2.
  const side = isPublic ? null : layout === "2" ? <MainNav path={path} badge={badge} /> : layout === "1c" ? <RailNav path={path} badge={badge} /> : <SideNav path={path} badge={badge} />;
  return (
    <div className="flex min-h-screen flex-col">
      {/* Two rows (owner, 2026-11-23): logo + search + utilities, then the categories (components/NavBar.tsx). */}
      <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-top-line bg-top pr-2 text-top-ink md:gap-3 md:px-3">
        <MobileMenu path={path} badge={badge} footer={ready ? <GmailSyncWidget /> : null} />
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <Logo size={26} />
          <span className="hidden text-[15px] font-semibold tracking-tight sm:inline">Coverage</span>
        </Link>
        <div className="flex min-w-0 flex-1 justify-center">{ready && !isPublic && <GlobalSearch className="w-full max-w-[560px]" />}</div>
        <div className="flex shrink-0 items-center gap-1">
          {ready && !isPublic && layout === "2" && <NewMenu />}
          {ready && !isPublic && <SyncButton />}
          <Link
            href="/settings?tab=data"
            title={`${keyCount}/4 services connected`}
            className="hidden h-8 items-center gap-1.5 rounded px-2 text-[12px] text-top-muted hover:bg-hover hover:text-top-ink 2xl:flex"
          >
            <KeyRound className="size-3.5" />
            {keyCount}/4
          </Link>
          <SyncBadge />
          {ready && !isPublic && <HelpButton />}
          <ThemeToggle />
          {/* Settings one click away (owner, 2026-12-01: "can't navigate nor find the link"); it was only in the profile menu. */}
          {!isPublic && (
            <Link href="/settings" title="Settings" aria-label="Settings" className={`grid size-8 place-items-center rounded hover:bg-hover ${path === "/settings" ? "text-top-ink" : "text-top-muted hover:text-top-ink"}`}>
              <Settings2 className="size-4" />
            </Link>
          )}
          <ProfileMenu path={path} />
        </div>
      </header>
      {!isPublic && layout !== "2" && <CategoryBar path={path} badge={badge} />}
      {booted && !isPublic && mode === "demo" && <DemoBar />}
      {booted && !isPublic && mode === "legacy" && <LegacyBar />}
      {ready && !isPublic && mode === "account" && <AnnouncementBar />}
      {ready && !isPublic && mode !== "demo" && <ExtensionUpdateBar />}
      {ready && !isPublic && <DesktopTodos />}

      <div className="flex min-h-0 flex-1">
        {side}
        <div className="min-w-0 flex-1">
        {!isPublic && layout === "2" && ready && <SubBar path={path} badge={badge} />}
        <main className="min-w-0 px-4 pt-3 pb-16 md:px-3 md:pb-6">
          {/* Legal pages and the 404 don't need the store: render them straight away (crawlers and Google's reviewers read them). */}
          {isPublic ? (
            <div className="mx-auto max-w-[1440px]">{children}</div>
          ) : move ? (
            <MoveData legacy={move.legacy} onDone={finishMove} />
          ) : booted && mode === "blocked" ? (
            <SignInScreen />
          ) : ready ? (
            <div className="mx-auto max-w-[1440px]">{children}</div>
          ) : (
            <div className="flex h-[60vh] items-center justify-center text-muted">
              <Loader2 className="size-5 animate-spin" />
            </div>
          )}
        </main>
        </div>
      </div>
      <Toaster />
      <Tour />
      {ready && !isPublic && <SetupNudge />}
      {ready && !isPublic && <ContactEditorHost />}
      {ready && !isPublic && <EmailFinderHost />}
      {ready && !isPublic && <TasteFullHost />}
      <SignInNeededModal />
      <ConsentBanner />
    </div>
  );
}

/**
 * A new, empty account goes to the guided setup first, and stays there until it's finished (owner, 2026-11-30: a friend
 * needs onboarding; "make it required, not a skip for now"). Anyone with contacts or a workbook never sees it.
 * Settings and the pages its steps link to stay reachable (keys, Google's return).
 */
const SETUP_OK = ["/connect", "/connectors", "/start", "/settings", "/extension", "/privacy", "/terms", "/admin"];
function useFirstRunSetup(on: boolean, path: string) {
  const router = useRouter();
  const done = useStore((s) => !!s.settings.onboarding?.doneAt);
  const empty = useStore((s) => s.contacts.length === 0 && !s.workbook);
  useEffect(() => {
    if (on && empty && !done && !SETUP_OK.some((p) => path === p || path.startsWith(`${p}/`))) router.replace("/start");
  }, [on, empty, done, path, router]);
}

/** Signed in: tie this browser's automatic-sending account to the user whenever it isn't yet (or was just made). */
function useAccountLink(on: boolean) {
  const serverId = useStore((s) => s.settings.server?.id);
  const linked = useSession((s) => s.user?.accountId);
  useEffect(() => {
    if (on && serverId && serverId !== linked) void linkServerAccount().catch(() => undefined);
  }, [on, serverId, linked]);
}
