import { useMemo, useState } from "react";
import { Linking, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { compose, owedThanks, sessionFollowUps, sessionName, type Kind } from "@/lib/compose";
import { useEmailFlow } from "@/lib/emailFlow";
import type { InfoSession } from "@/lib/types";
import { Button, Card, Field, Note, Row, Screen, Section, Steps, Title } from "@/components/ui";
import { useColors } from "@/lib/theme";

/**
 * The website's QuickEmail on the phone, one decision per screen with the step bar:
 * - Together (default): who → it's for (their info session or a coffee chat; skipped when you didn't meet them at one)
 *   → what stood out → the email.
 * - Separate: this screen is chats only (who → note → email); session-email.tsx is which session → who → note → email.
 * The email lands in your Gmail drafts (resume attached for info sessions). Nothing is sent from here.
 */
interface Who {
  name: string;
  email: string;
  bank: string;
  chatAt?: string;
  sessions: InfoSession[];
}
type Step = "session" | "who" | "what" | "note" | "email";

export default function ThankYouRoute() {
  const { flow } = useEmailFlow();
  return <ThankYou key={flow} only={flow === "separate" ? "chat" : undefined} />;
}

/** `only` locks the kind: "chat" (Separate view's Thank-you email) or "session" (its Info session email). */
export function ThankYou({ only }: { only?: Kind }) {
  const c = useColors();
  const { mode } = useAuth();
  const { contacts, sessions, profile, templates } = useData();
  const params = useLocalSearchParams<{ id?: string; session?: string; person?: string }>();
  const [now] = useState(() => Date.now());
  const metSessions = (name: string) => sessions.filter((s) => (s.pending ?? []).some((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase())).sort((a, b) => b.start.localeCompare(a.start));

  const start = useMemo(() => {
    if (params.session) {
      const s = sessions.find((x) => x.id === params.session);
      const p = s?.pending?.[Number(params.person ?? 0)];
      if (s && p) return { who: { name: p.name, email: p.email ?? "", bank: p.firm || s.firm, sessions: [s] }, kind: "session" as Kind, session: s, note: p.note ?? "" };
      if (s) return { who: null, kind: "session" as Kind, session: s, note: "" };
    }
    if (params.id) {
      const p = contacts.find((x) => x.id === params.id);
      if (p) return { who: { name: p.name, email: p.email ?? "", bank: p.bank, chatAt: p.call?.at, sessions: [] }, kind: "chat" as Kind, session: undefined, note: "" };
    }
    return { who: null, kind: (only ?? "chat") as Kind, session: undefined, note: "" };
  }, [params.id, params.session, params.person, contacts, sessions, only]);

  const order: Step[] = only === "session" ? ["session", "who", "note", "email"] : only === "chat" ? ["who", "note", "email"] : ["who", "what", "note", "email"];
  const [step, setStep] = useState<Step>(() => (start.who ? "note" : only === "session" && !start.session ? "session" : "who"));
  const [who, setWho] = useState<Who | null>(start.who);
  const [kind, setKind] = useState<Kind>(only ?? start.kind);
  const [session, setSession] = useState<InfoSession | undefined>(start.session);
  const [note, setNote] = useState(start.note);
  const [draft, setDraft] = useState({ to: "", subject: "", body: "", resume: false });
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string; resume: boolean } | null>(null);
  const first = (who?.name ?? "").split(" ")[0];

  const owed = only === "session" ? [] : owedThanks(contacts, now);
  const met = only === "chat" ? [] : sessionFollowUps(sessions, contacts, now);
  const matches = search.trim() ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8) : [];

  const pickPerson = (w: Who, s?: InfoSession, n?: string) => {
    setWho(w);
    setError(null);
    if (only === "session" || s) {
      setKind("session");
      setSession(s ?? session);
      setNote(n ?? "");
      return setStep("note");
    }
    if (!only && w.sessions.length) return setStep("what");
    setKind("chat");
    setNote("");
    setStep("note");
  };
  const write = () => {
    if (!who) return;
    const d = compose({ kind, name: who.name, email: who.email, bank: kind === "session" && session ? session.firm || who.bank : who.bank, note, profile, templates, session, chatAt: who.chatAt });
    setDraft(d);
    setStep("email");
  };
  const back = () => {
    const i = order.indexOf(step);
    if (step === "note" && !only && kind === "chat" && !who?.sessions.length) return setStep("who");
    if (i <= 0) return router.canGoBack() ? router.back() : router.replace("/");
    setStep(order[i - 1]);
  };
  const put = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.to.trim())) return setError(`Add ${first || "their"}'s email address first.`);
    setBusy(true);
    setError(null);
    try {
      if (mode === "demo") return setDone({ url: "https://mail.google.com/mail/#drafts", resume: draft.resume });
      setDone(await api<{ url: string; resume: boolean }>("/api/mobile/draft", { body: { to: draft.to.trim(), subject: draft.subject, body: draft.body, resume: draft.resume } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Screen>
        <Title>In your Gmail drafts</Title>
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 16 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={34} color={c.accent} />
          </View>
          <Text style={{ fontSize: 15, color: c.muted, textAlign: "center" }}>{`To ${who?.name}. ${done.resume ? "Your resume is attached. " : ""}Open Gmail to send it or schedule it.`}</Text>
        </View>
        {mode === "demo" ? <Note>Sample data: nothing was put in Gmail.</Note> : null}
        <Button label="Open Gmail drafts" icon="open-outline" onPress={() => Linking.openURL(done.url)} />
        <Button label="Write another" kind="secondary" onPress={() => (setDone(null), setWho(null), setNote(""), setStep(order[0]))} />
      </Screen>
    );

  const title =
    step === "session"
      ? "Info session email"
      : step === "who"
        ? kind === "session" && only
          ? "Who did you meet?"
          : "Write a thank-you"
        : kind === "session"
          ? `Email ${first}`
          : `Thank ${first}`;

  return (
    <Screen>
      <View style={{ gap: 12 }}>
        <TitleBack title={title} sub={session && kind === "session" && step !== "session" && step !== "what" ? sessionName(session) : undefined} onBack={back} />
        <Steps count={order.length} at={order.indexOf(step)} />
      </View>

      {step === "session" ? (
        <Section title="Which info session?">
          <Card>
            {sessions
              .filter((s) => now - Date.parse(s.start) < 30 * 86_400_000 && Date.parse(s.start) <= now)
              .map((s, i, a) => (
                <Row key={s.id} icon="easel-outline" title={sessionName(s)} sub={`${new Date(s.start).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${s.pending?.length ?? 0} met`} onPress={() => (setSession(s), setStep("who"))} last={i === a.length - 1} />
              ))}
          </Card>
        </Section>
      ) : null}

      {step === "who" ? (
        <View style={{ gap: 20 }}>
          <Field label="Search a name or bank" placeholder="Search a name or bank" value={search} onChangeText={setSearch} autoCorrect={false} />
          {matches.length ? (
            <Card>
              {matches.map((p, i, a) => (
                <Row key={p.id} title={p.name} sub={p.bank} onPress={() => pickPerson({ name: p.name, email: p.email ?? "", bank: p.bank, chatAt: p.call?.at, sessions: metSessions(p.name) })} last={i === a.length - 1} />
              ))}
            </Card>
          ) : null}
          {only === "session" && session ? (
            <Section title={`Who you met at ${sessionName(session)}`}>
              <Card>
                {(session.pending ?? []).map((p, i, a) => (
                  <Row key={i} title={p.name} sub={[p.title, p.firm].filter(Boolean).join(" · ")} onPress={() => pickPerson({ name: p.name, email: p.email ?? "", bank: p.firm || session.firm, sessions: [session] }, session, p.note)} last={i === a.length - 1} />
                ))}
              </Card>
            </Section>
          ) : (
            <Section title={only ? "Owed a thank-you" : "Owed an email"}>
              {owed.length || met.length ? (
                <Card>
                  {owed.map((p) => (
                    <Row key={p.id} title={p.name} sub={`${p.bank} · Thank-you not sent yet`} onPress={() => pickPerson({ name: p.name, email: p.email ?? "", bank: p.bank, chatAt: p.call?.at, sessions: metSessions(p.name) })} />
                  ))}
                  {met.map(({ s, p, i }, j) => (
                    <Row key={`${s.id}:${i}`} title={p.name} sub={`${p.firm || s.firm} · Met at ${sessionName(s)}`} onPress={() => pickPerson({ name: p.name, email: p.email ?? "", bank: p.firm || s.firm, sessions: [s] }, only ? s : undefined, p.note)} last={j === met.length - 1} />
                  ))}
                </Card>
              ) : (
                <Note>Nobody&apos;s waiting on one. Search above for anyone else.</Note>
              )}
            </Section>
          )}
          <Button label="Someone new" kind="secondary" icon="person-add-outline" onPress={() => pickPerson({ name: "", email: "", bank: "", sessions: [] })} />
        </View>
      ) : null}

      {step === "what" && who ? (
        <Section title="It's for…">
          <Card>
            {who.sessions.map((s) => (
              <Row key={s.id} title={sessionName(s)} sub={`Info session · ${new Date(s.start).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · your info-session email`} onPress={() => (setKind("session"), setSession(s), setNote((s.pending ?? []).find((p) => p.name === who.name)?.note ?? ""), setStep("note"))} />
            ))}
            <Row title={who.chatAt ? `Your chat, ${new Date(who.chatAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "A coffee chat or call"} sub="A thank-you for their time" onPress={() => (setKind("chat"), setSession(undefined), setNote(""), setStep("note"))} last />
          </Card>
        </Section>
      ) : null}

      {step === "note" && who ? (
        <View style={{ gap: 14 }}>
          {!who.name || !contacts.some((x) => x.name === who.name) ? (
            <>
              <Field label="Their name" value={who.name} onChangeText={(name) => setWho({ ...who, name })} placeholder="First and last name" />
              <Field label="Their firm" value={who.bank} onChangeText={(bank) => setWho({ ...who, bank })} placeholder="e.g. Evercore" />
            </>
          ) : null}
          <Field
            label={kind === "session" ? `What did ${first || "they"} talk about?` : "What stood out?"}
            hint={`One thing, in your words. It goes into the email as written${kind === "session" ? ' ("I especially liked your perspective on …")' : ""}. Leave it empty to skip that line.`}
            value={note}
            onChangeText={setNote}
            multiline
            autoFocus
            placeholder={kind === "session" ? "how small deal teams give analysts more responsibility" : "their move from consulting into tech banking"}
          />
          <Button label="Write the email" onPress={write} />
        </View>
      ) : null}

      {step === "email" ? (
        <View style={{ gap: 14 }}>
          <Field label="To" value={draft.to} onChangeText={(to) => setDraft({ ...draft, to })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="their email address" />
          <Field label="Subject" value={draft.subject} onChangeText={(subject) => setDraft({ ...draft, subject })} />
          <Field label="Email" value={draft.body} onChangeText={(body) => setDraft({ ...draft, body })} multiline style={{ minHeight: 360, fontSize: 15, lineHeight: 22 }} />
          {draft.resume ? <Note>Your resume from the website will be attached.</Note> : null}
          {error ? <Note tone="red">{error}</Note> : null}
          <Button label="Put in Gmail drafts" icon="mail-outline" onPress={put} busy={busy} />
          <Text style={{ fontSize: 13, color: c.muted, textAlign: "center" }}>Nothing is sent. You send or schedule it from Gmail.</Text>
        </View>
      ) : null}
    </Screen>
  );
}

/** The title with the website's back arrow, which steps back through the flow before leaving it. */
function TitleBack({ title, sub, onBack }: { title: string; sub?: string; onBack: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Ionicons name="arrow-back" size={22} color={c.muted} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={{ padding: 10, marginLeft: -10 }} />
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
