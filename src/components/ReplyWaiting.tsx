"use client";

import Link from "@/components/Link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, CalendarPlus, Check, ExternalLink, TriangleAlert } from "lucide-react";
import { demoReplies } from "@/lib/demoReplies";
import { gmailThreadUrl } from "@/lib/gmailLinks";
import type { ReplyItem } from "@/lib/replyAlert";
import { firstNames, introDraft, introWhy, recipientsOf, thanksForIntro } from "@/lib/replyIntro";
import { withSignature } from "@/lib/emailFormat";
import { alertsApi } from "@/lib/replyAlertsClient";
import { askSignIn, signInHref, useSession } from "@/lib/session";
import { readReply, replyProblems } from "@/lib/smartReply";
import { schedulingOf } from "@/lib/scheduling";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/util";
import { BigButton, Field } from "./QuickEmail";
import { Input, Select, toast } from "./ui";

/** "3 min ago", "2 h ago". */
export const since = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 36 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** "About when you're free (the fixed rules and Jev agree)" → "The fixed rules and Jev agree": the line above says the rest. */
const reason = (why: string) => why.replace(/^.*\((.)(.* agree)\)$/, (_, a: string, b: string) => a.toUpperCase() + b);

/**
 * One email waiting on you (/reply?i=…): where the alert on your phone lands. What they wrote, what it's about, and the
 * reply ready to check: Send, or Gmail drafts, or nothing. Sending always takes your press here.
 */
export function ReplyWaiting() {
  const id = useSearchParams().get("i") ?? "";
  const mode = useSession((s) => s.mode);
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const [item, setItem] = useState<ReplyItem | null>(null);
  const [gone, setGone] = useState("");
  const [email, setEmail] = useState({ subject: "", body: "", resume: false, intro: false });
  /** The other version's text (to the colleague / to who introduced them), kept while you switch. */
  const [other, setOther] = useState<{ body: string; resume: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const show = (i: ReplyItem) => {
    setItem(i);
    setEmail({ subject: i.draft?.subject ?? `Re: ${i.subject.replace(/^re:\s*/i, "")}`, body: i.draft?.body ?? "", resume: !!i.draft?.resume, intro: !!i.draft?.intro?.length });
  };

  useEffect(() => {
    if (mode === "loading") return;
    const t = setTimeout(async () => {
      if (mode === "demo") {
        const d = demoReplies(contacts, settings).find((x) => x.id === id);
        if (d) show(d);
        return;
      }
      try {
        show((await alertsApi<{ item: ReplyItem }>("/item", { id, do: "open" })).item);
      } catch (e) {
        setGone((e as Error).message);
      }
    }, 0);
    return () => clearTimeout(t);
    // Read once per email; typing in the boxes must not load it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, mode]);

  if (mode === "demo" && !id.startsWith("demo-"))
    return (
      <Shell>
        <p className="text-[15px] text-ink-2">Sign in to see this email and your reply.</p>
        <a href={signInHref()} className="flex min-h-12 items-center justify-center rounded-xl bg-brass-strong text-[16px] font-semibold text-white">
          Sign in with Google
        </a>
      </Shell>
    );
  if (gone) return <Shell title="Not here any more">{<p className="text-[15px] text-ink-2">{gone}</p>}</Shell>;
  if (!item) return <Shell>{<p className="text-[14px] text-muted">Loading the email…</p>}</Shell>;

  const first = item.from.name.split(" ")[0];
  const act = async (what: "send" | "draft" | "dismiss" | "stop") => {
    if (askSignIn(what === "send" ? "send this reply" : "use reply alerts")) return;
    setBusy(what);
    try {
      const r = await alertsApi<{ item: ReplyItem; url?: string }>("/item", { id: item.id, do: what, ...(what === "send" || what === "draft" ? email : {}) });
      setItem(r.item);
      if (r.url) setDraftUrl(r.url);
      if (what === "stop") toast.ok("It won't go out by itself.");
    } catch (e) {
      toast.err((e as Error).message);
      // It may have been handled somewhere else in the meantime (the call, Gmail).
      if (mode !== "demo") void alertsApi<{ item: ReplyItem }>("/item", { id: item.id, do: "open" }).then((r) => r.item.state !== item.state && setItem(r.item), () => undefined);
    } finally {
      setBusy("");
    }
  };
  // The people they introduced you to, or whoever else was on their email.
  const people = item.draft?.intro ?? item.copied?.slice(0, 3) ?? [];
  const names = firstNames(people);
  const goes = recipientsOf(item.from.email, email.intro ? people : undefined);
  const switchTo = (intro: boolean) => {
    if (intro === email.intro) return;
    const c = contacts.find((x) => x.id === item.contactId) ?? { firstName: first, name: item.from.name, bank: item.bank, phone: "", region: "NY" as const, location: "" };
    const fresh = () => {
      if (!intro) return { body: withSignature(thanksForIntro(first, people, settings.profile), settings.profile), resume: false };
      const read = readReply({ text: item.text, said: new Date(item.receivedAt), c, myTz: schedulingOf(settings).availability.tz, tz: item.draft?.tz });
      const d = introDraft({ c, people, fromEmail: item.from.email, read: { ...read, asksTimes: false, times: [] }, settings, now: new Date() });
      return { body: withSignature(d.body, settings.profile), resume: d.resume };
    };
    const next = other ?? fresh();
    setOther({ body: email.body, resume: email.resume });
    setEmail({ ...email, ...next, intro });
  };
  const problems = replyProblems(email.body, email.resume);
  const done = item.state !== "waiting" && item.state !== "drafted";
  const about = item.noReply
    ? item.why
    : item.draft?.intro?.length
      ? introWhy(item.draft.intro)
      : item.about === "availability"
      ? item.sure
        ? "About your availability"
        : "Maybe about your availability"
      : item.sure
        ? "Not about your availability"
        : "Probably not about your availability";

  return (
    <Shell title={done ? (item.state === "sent" ? "Sent" : item.state === "answered" ? "Already answered" : "Dismissed") : `${first} emailed you`} sub={`${[item.from.name, item.bank].filter(Boolean).join(" · ")} · ${since(item.receivedAt)}`}>
      {item.test && <p className="rounded-lg bg-blue-soft px-3 py-2 text-[13.5px] text-blue">This is your test. {first} is made up, and a reply only goes to your own inbox.</p>}
      <blockquote className="max-h-[40vh] overflow-y-auto rounded-xl border border-line bg-panel p-4 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">{item.text || "Open it in Gmail to read it."}</blockquote>

      {done ? (
        <>
          <p className="flex items-start gap-2.5 rounded-xl border border-line bg-green-soft p-4 text-[15px] text-ink">
            <Check className="mt-0.5 size-5 shrink-0 text-green" aria-hidden="true" />
            <span>
              {item.state === "sent"
                ? `Your reply went out ${item.doneBy === "call" ? "from the call" : item.doneBy === "auto" ? "by itself" : ""} ${item.doneAt ? since(item.doneAt) : ""}, ${item.draft?.intro?.length ? `to ${firstNames(item.draft.intro)} with ${first} in bcc, in the same thread` : `in your thread with ${first}`}.`.replace(/\s+/g, " ").replace(" ,", ",")
                : item.state === "answered"
                  ? "You answered this one in Gmail."
                  : "Nothing was sent."}
            </span>
          </p>
          {item.state === "sent" && item.draft?.kind === "confirm" && !item.draft.intro?.length && item.draft.at && item.contactId && (
            <Link href={`/invite?id=${encodeURIComponent(item.contactId)}&at=${encodeURIComponent(item.draft.at)}&tz=${encodeURIComponent(item.draft.tz)}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brass-strong text-[16px] font-semibold text-white">
              <CalendarPlus className="size-4" aria-hidden="true" /> Send the calendar invite
            </Link>
          )}
        </>
      ) : (
        <>
          <div className="text-[14px] text-ink">
            <span className="flex items-center gap-2 font-semibold">
              <span className={cn("size-2 shrink-0 rounded-full", !item.sure && !item.draft?.intro ? "bg-amber" : item.about === "availability" ? "bg-green" : "bg-blue")} aria-hidden="true" />
              {about}
            </span>
            {!item.noReply && !item.draft?.intro?.length && <span className="mt-0.5 block text-[13px] text-muted">{reason(item.why)}.</span>}
          </div>
          {item.error && <p className="rounded-lg bg-red-soft px-3 py-2 text-[13.5px] text-red">{item.error}</p>}
          {item.autoAt && (
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-soft px-3 py-2 text-[14px] text-amber">
              Goes out by itself at {new Date(item.autoAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.
              <button type="button" onClick={() => void act("stop")} disabled={!!busy} className="min-h-11 font-semibold underline md:min-h-8">
                Stop it
              </button>
            </p>
          )}
          {!item.noReply && (
            <>
              {!item.draft && <p className="text-[14px] text-ink-2">There&apos;s no reply written for this one. Write yours below.</p>}
              {(item.draft?.notes.length ?? 0) > 0 && (
                <ul className="grid gap-1 text-[13px] text-amber">
                  {item.draft!.notes.map((n) => (
                    <li key={n} className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">{n}</span>
                    </li>
                  ))}
                </ul>
              )}
              {people.length > 0 && (
                <Field label="Who it goes to">
                  <Select className="h-11 w-full text-[16px] md:h-9 md:text-[14px]" value={email.intro ? "intro" : "them"} onChange={(e) => switchTo(e.target.value === "intro")}>
                    <option value="intro">
                      {names}, with {first} in bcc
                    </option>
                    <option value="them">Only {first}</option>
                  </Select>
                </Field>
              )}
              <Field label={`Your reply to ${goes.to}${goes.bcc ? `, bcc ${goes.bcc}` : ""}${item.draft?.writtenBy === "ai" ? " (written by AI: read it first)" : ""}`}>
                <textarea value={email.body} onChange={(e) => setEmail({ ...email, body: e.target.value })} rows={16} className="rounded-lg border border-line-2 bg-panel p-3 text-[16px] leading-relaxed text-ink focus:border-brass-strong focus:outline-none md:text-[15px]" />
              </Field>
              <details className="text-[14px]">
                <summary className="min-h-11 cursor-pointer py-2.5 text-[13px] font-medium text-brass-ink">Subject and resume</summary>
                <div className="grid gap-3">
                  <Field label="Subject">
                    <Input value={email.subject} onChange={(e) => setEmail({ ...email, subject: e.target.value })} className="h-11 text-[16px]" />
                  </Field>
                  <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
                    <input type="checkbox" checked={email.resume} onChange={(e) => setEmail({ ...email, resume: e.target.checked })} className="size-5 accent-brass-strong" />
                    Attach my resume
                  </label>
                </div>
              </details>
              {problems.length > 0 && (
                <ul className="grid gap-1 rounded-lg bg-amber-soft px-3 py-2 text-[13.5px] text-amber" role="status">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              <BigButton onClick={() => (problems.length ? toast.err(problems[0]) : void act("send"))} busy={!!busy}>
                {busy === "send" ? "Sending…" : `Send to ${email.intro ? names : first} now`}
              </BigButton>
              <button type="button" onClick={() => (problems.length ? toast.err(problems[0]) : void act("draft"))} disabled={!!busy} className="min-h-12 rounded-xl border border-line-2 bg-panel text-[15px] font-medium text-ink disabled:opacity-60">
                {item.state === "drafted" ? "Put this version in Gmail drafts too" : "Put in Gmail drafts instead"}
              </button>
              {(draftUrl || item.state === "drafted") && (
                <a href={draftUrl || gmailThreadUrl(item.threadId)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center gap-1.5 text-[14px] font-medium text-brass-ink">
                  It&apos;s in your Gmail drafts. Open it <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              )}
            </>
          )}
          <button type="button" onClick={() => void act("dismiss")} disabled={!!busy} className="min-h-11 text-[14px] font-medium text-muted hover:text-ink">
            {item.noReply ? "Done with this one" : "No reply needed"}
          </button>
        </>
      )}
      <a href={gmailThreadUrl(item.threadId)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center gap-1.5 text-[13px] font-medium text-brass-ink">
        Open the thread in Gmail <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </Shell>
  );
}

function Shell({ title = "Your reply", sub, children }: { title?: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-center gap-2">
        <Link href="/reply-alerts" aria-label="All reply alerts" className="-ml-2 grid size-11 shrink-0 place-items-center text-muted">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight font-bold text-ink">{title}</h1>
          {sub && <p className="truncate text-[13px] text-muted">{sub}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
