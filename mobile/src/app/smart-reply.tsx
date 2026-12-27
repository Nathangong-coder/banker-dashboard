import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { signatureBlock } from "@/lib/compose";
import { useData } from "@/lib/data";
import { demoReply, owedReplies, problemsIn, savedText, writeReply, type ReplyDraft } from "@/lib/reply";
import { useColors } from "@/lib/theme";
import type { Contact } from "@/lib/types";
import { Button, Card, Empty, Field, Note, Row, Screen, Section, Steps } from "@/components/ui";

/**
 * Smart reply (the website's SmartReplyFlow), one decision per screen: who wrote back → what they said → a draft to check →
 * your Gmail drafts, in their thread. The server writes the draft (/api/mobile/reply) and nothing is ever sent:
 * "Put in Gmail drafts" makes one draft, and only when you press it.
 */
type Step = "who" | "read" | "draft" | "done";
const ago = (at: string, now: number) => {
  const d = Math.floor((now - Date.parse(at)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const dayOf = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export default function SmartReply() {
  const c = useColors();
  const { mode } = useAuth();
  const { contacts, profile, saveContact, saveReminder } = useData();
  const params = useLocalSearchParams<{ id?: string }>();
  const [now] = useState(() => Date.now());
  const [id, setId] = useState(params.id ?? "");
  const who = contacts.find((x) => x.id === id);
  const [step, setStep] = useState<Step>(who ? "read" : "who");
  const [search, setSearch] = useState("");
  const [pasted, setPasted] = useState("");
  const [reply, setReply] = useState<ReplyDraft | null>(null);
  const [email, setEmail] = useState({ to: "", bcc: "", subject: "", body: "", resume: false });
  const [remind, setRemind] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState<{ url: string; resume: boolean } | null>(null);
  const run = useRef(0);
  const first = who?.firstName || (who?.name ?? "").split(" ")[0];
  const owed = owedReplies(contacts);
  const matches = search.trim() ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8) : [];
  const text = reply?.theirs.text ?? (who ? (mode === "demo" ? demoReply(who.id, "")?.theirs.text : savedText(who)) : undefined);

  const pick = (x: Contact) => {
    run.current++;
    setId(x.id);
    setReply(null);
    setPasted("");
    setNotice("");
    setError(null);
    setBusy(false);
    setStep("read");
  };
  /** Ask the server for the draft; `next` = another kind, time or zone. Their newest email is read from Gmail each time. */
  const write = async (next: { kind?: string; at?: string } = {}) => {
    if (!who) return;
    const mine = ++run.current;
    setBusy(true);
    setError(null);
    try {
      const sample = mode === "demo" ? demoReply(who.id, signatureBlock(profile)) : undefined;
      if (mode === "demo" && !sample) throw new Error("Sign in to write a reply to anyone else. The sample data has one for Daniel and one for Ruby.");
      const r = sample ?? (await writeReply({ id: who.id, ...(pasted.trim() ? { text: pasted.trim().slice(0, 6000) } : {}), ...next }));
      if (run.current !== mine) return;
      setReply(r);
      // You read their email before you see an answer to it: nothing was saved here, or they've written again since.
      const seen = (text ?? "").trim();
      if (mode !== "demo" && !pasted.trim() && (!seen || !r.theirs.text.trim().startsWith(seen.slice(0, 1400)))) {
        setNotice(seen ? `${first} has written again. This is their newest email.` : "");
        setStep("read");
        return;
      }
      setNotice("");
      setRemind(true);
      setEmail((e) => ({ to: r.draft.to ?? (step === "draft" && e.to && !e.bcc ? e.to : (who.email ?? "")), bcc: r.draft.bcc ?? "", subject: r.draft.subject, body: r.draft.body, resume: r.draft.resume }));
      setStep("draft");
    } catch (e) {
      if (run.current === mine) setError((e as Error).message);
    } finally {
      if (run.current === mine) setBusy(false);
    }
  };
  const problems = problemsIn(email.body, email.resume);
  const put = async () => {
    if (!who || !reply) return;
    if (problems.length) return setError(problems[0]);
    if (!email.to.split(",").every((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.trim()))) return setError(`Add ${first || "their"}'s email address first.`);
    if (!email.subject.trim()) return setError("Add a subject first.");
    setBusy(true);
    setError(null);
    try {
      const at = new Date().toISOString();
      const old = who.replyDraft as { gmailDraftId?: string; to?: string } | undefined;
      const made =
        mode === "demo"
          ? { id: "sample", url: "https://mail.google.com/mail/#drafts", resume: email.resume }
          : await api<{ id: string; url: string; resume: boolean }>("/api/mobile/draft", {
              body: {
                to: email.to.trim(),
                ...(email.bcc.trim() ? { bcc: email.bcc.trim() } : {}),
                subject: email.subject,
                body: email.body,
                resume: email.resume,
                ...(reply.theirs.threadId ? { threadId: reply.theirs.threadId } : {}),
                ...(reply.theirs.inReplyTo ? { inReplyTo: reply.theirs.inReplyTo } : {}),
                ...(old?.gmailDraftId && old.to && old.to === reply.theirs.id ? { draftId: old.gmailDraftId } : {}),
              },
            });
      setDone(made);
      setStep("done");
      // The draft is in Gmail; if saving that on your account fails, say so without losing the draft's screen.
      try {
        const history = Array.isArray(who.history) ? who.history : [];
        await saveContact({ ...who, handledAt: at, replyDraft: { gmailDraftId: made.id, to: reply.theirs.id, at }, ...(reply.draft.phone && !who.phone ? { phone: reply.draft.phone } : {}), history: [...history, { at, type: "note", note: "Reply put in Gmail drafts (Smart reply)" }] });
        if (reply.reminder && remind) await saveReminder(reply.reminder);
      } catch (e) {
        setError(`The draft is in Gmail, but Coverage couldn't mark it: ${(e as Error).message}`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const restart = () => {
    run.current++;
    setId("");
    setReply(null);
    setDone(null);
    setSearch("");
    setPasted("");
    setError(null);
    setStep("who");
  };
  const back = () => {
    setError(null);
    if (step === "draft") return setStep("read");
    if (step === "read" && !params.id) return restart();
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };
  // Opened on someone (?id=) before the account's people finished loading: go to their email once they're here.
  useEffect(() => {
    if (step !== "who" || !params.id || id !== params.id || !who) return;
    const h = setTimeout(() => setStep("read"), 0);
    return () => clearTimeout(h);
  }, [step, params.id, id, who]);

  if (step === "done" && done && who)
    return (
      <Screen>
        <Heading title="In your Gmail drafts" />
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 16 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={34} color={c.accent} />
          </View>
          <Text style={{ fontSize: 15, color: c.muted, textAlign: "center" }}>
            {`To ${email.bcc ? `${email.to}, with ${first} in bcc` : who.name}, in your thread with them. ${done.resume ? "Your resume is attached. " : ""}Give it a last read in Gmail and press Send.${reply?.reminder && remind ? ` You'll be reminded on ${dayOf(reply.reminder.due)}.` : ""}`}
          </Text>
        </View>
        {mode === "demo" ? <Note>Sample data: nothing was put in Gmail.</Note> : null}
        {email.resume && !done.resume ? <Note tone="amber">Your resume isn&apos;t on it: Coverage has none saved. Attach it in Gmail.</Note> : null}
        {error ? <Note tone="amber">{error}</Note> : null}
        <Button label="Open it in Gmail" icon="open-outline" onPress={() => Linking.openURL(done.url)} />
        {reply?.draft.kind === "confirm" && reply.draft.at && !reply.draft.theyInvite ? (
          <Button label="Send the calendar invite" kind="secondary" icon="calendar-outline" onPress={() => router.push({ pathname: "/invite", params: { id: who.id, at: reply.draft.at! } })} />
        ) : null}
        <Button label="Answer someone else" kind="secondary" onPress={restart} />
      </Screen>
    );

  return (
    <Screen>
      <View style={{ gap: 12 }}>
        <Heading title={step === "who" || !who ? "Who are you answering?" : step === "read" ? `What ${first} said` : email.bcc ? "Your introduction" : `Reply to ${first}`} sub={step !== "who" && who ? [who.name, who.bank, who.position].filter(Boolean).join(" · ") : undefined} onBack={back} />
        <Steps count={3} at={step === "who" ? 0 : step === "read" ? 1 : 2} />
      </View>

      {step === "who" ? (
        <View style={{ gap: 20 }}>
          <Field label="Search a name or bank" placeholder="Search a name or bank" value={search} onChangeText={setSearch} autoCorrect={false} />
          {matches.length ? (
            <Card>
              {matches.map((p, i, a) => (
                <Row key={p.id} title={p.name} sub={p.bank} onPress={() => pick(p)} last={i === a.length - 1} />
              ))}
            </Card>
          ) : null}
          <Section title="Waiting on your answer">
            {owed.length ? (
              <Card>
                {owed.map((p, i, a) => (
                  <Row key={p.id} title={p.name} sub={`${p.bank} · Wrote ${ago(p.lastHeardAt!, now)}`} onPress={() => pick(p)} last={i === a.length - 1} />
                ))}
              </Card>
            ) : (
              <Empty>Nobody&apos;s waiting on a reply. Search above for anyone else.</Empty>
            )}
          </Section>
        </View>
      ) : null}

      {step === "read" && who ? (
        <View style={{ gap: 14 }}>
          {text ? (
            <Card style={{ padding: 16 }}>
              <Text selectable style={{ fontSize: 15, lineHeight: 22, color: c.ink }}>
                {text}
              </Text>
            </Card>
          ) : (
            <Field label={`Paste what ${first} wrote (optional)`} hint="Leave it empty to read their latest email from Gmail." value={pasted} onChangeText={setPasted} multiline />
          )}
          {notice ? <Note tone="amber">{notice}</Note> : null}
          {error ? <Note tone="red">{error}</Note> : null}
          <Button label={text || pasted.trim() ? "Write a reply" : "Read their email"} icon={text || pasted.trim() ? "sparkles-outline" : "mail-open-outline"} onPress={() => write()} busy={busy} />
        </View>
      ) : null}

      {step === "draft" && who && reply ? (
        <View style={{ gap: 14 }}>
          <Card style={{ padding: 16, gap: 10 }}>
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 14.5, fontWeight: "600", color: c.ink }}>{`${reply.draft.why}.`}</Text>
              {reply.draft.quote ? <Text style={{ fontSize: 13, fontStyle: "italic", color: c.muted }}>{`“${reply.draft.quote.slice(0, 180)}”`}</Text> : null}
            </View>
            {reply.kinds.length > 1 ? <Chips label={reply.draft.suggestedBy ? "Written by AI: read it first. Or pick a kind" : "Kind of reply"} value={reply.draft.suggestedBy && reply.draft.kind !== "intro" ? "" : reply.draft.kind} options={reply.kinds} disabled={busy} onPick={(kind) => write({ kind })} /> : null}
            {reply.draft.kind === "confirm" && reply.times.length > 1 ? <Chips label="Which time" value={reply.draft.at ?? ""} options={reply.times.map((x) => ({ id: x.at, label: x.label }))} disabled={busy} onPick={(at) => write({ kind: "confirm", at })} /> : null}
            {reply.draft.notes.map((n) => (
              <Text key={n} style={{ fontSize: 13, lineHeight: 18, color: c.amber }}>
                {n}
              </Text>
            ))}
          </Card>
          <Field label="To" value={email.to} onChangeText={(to) => setEmail({ ...email, to })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="their email address" />
          {email.bcc ? <Field label="Bcc" value={email.bcc} onChangeText={(bcc) => setEmail({ ...email, bcc })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /> : null}
          <Field label="Subject" value={email.subject} onChangeText={(subject) => setEmail({ ...email, subject })} />
          <Field label="Email" value={email.body} onChangeText={(body) => setEmail({ ...email, body })} multiline style={{ minHeight: 360, fontSize: 15, lineHeight: 22 }} />
          <Tick label="Attach my resume" on={email.resume} onPress={() => setEmail({ ...email, resume: !email.resume })} />
          {reply.reminder ? <Tick label={`Remind me to reach out on ${dayOf(reply.reminder.due)}`} on={remind} onPress={() => setRemind(!remind)} /> : null}
          {problems.map((p) => (
            <Note key={p} tone="amber">
              {p}
            </Note>
          ))}
          {error && !problems.includes(error) ? <Note tone="red">{error}</Note> : null}
          <Button label="Put in Gmail drafts" icon="mail-outline" onPress={put} busy={busy} />
          <Text style={{ fontSize: 13, color: c.muted, textAlign: "center" }}>Nothing is sent. You send it from Gmail when it reads right.</Text>
        </View>
      ) : null}
    </Screen>
  );
}

function Chips({ label, value, options, disabled, onPick }: { label: string; value: string; options: { id: string; label: string }[]; disabled: boolean; onPick: (id: string) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: c.muted }}>{label}</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Pressable
              key={o.id}
              disabled={disabled || on}
              onPress={() => onPick(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled }}
              accessibilityLabel={o.label}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 4, borderWidth: 1, borderColor: on ? c.accent : c.line2, backgroundColor: on ? c.accentSoft : c.card }}
            >
              <Text style={{ fontSize: 13.5, fontWeight: on ? "600" : "400", color: on ? c.accentInk : c.ink }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Tick({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.accent : c.muted} />
      <Text style={{ flex: 1, fontSize: 15, color: c.ink }}>{label}</Text>
    </Pressable>
  );
}

/** The title with the website's back arrow, which steps back through the flow before leaving it. */
function Heading({ title, sub, onBack }: { title: string; sub?: string; onBack?: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -10, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="arrow-back" size={22} color={c.muted} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: "700", color: c.ink }}>
          {title}
        </Text>
        {sub ? (
          <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
