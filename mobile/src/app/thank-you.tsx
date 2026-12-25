import { useMemo, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { compose, owedThanks, sessionName, type Kind } from "@/lib/compose";
import { useEmailFlow } from "@/lib/emailFlow";
import type { InfoSession } from "@/lib/types";
import { Button, Card, Field, Note, Row, Screen, Section, initialsOf } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

/**
 * A thank-you in four short steps on one screen: who it's for → after a chat or an info session → what stood out
 * (your words, dictate it) → check the email → "Put in Gmail drafts". Nothing is sent from here: it lands in your
 * Gmail drafts (resume attached for info sessions), to send or schedule from Gmail.
 *
 * Opened from Home (`?id=<contact>`), a person's page, or an info session (`?session=<id>&person=<index>`).
 */
interface Who {
  name: string;
  email: string;
  bank: string;
  chatAt?: string;
  sessionId?: string;
}

export default function ThankYouRoute() {
  // Separate view (lib/emailFlow.tsx): this screen is chats only; info sessions have their own (session-email.tsx).
  const { flow } = useEmailFlow();
  return <ThankYou only={flow === "separate" ? "chat" : undefined} />;
}

/** `only` locks the kind: "chat" (Separate view's Thank-you email) or "session" (its Info session email). */
export function ThankYou({ only }: { only?: Kind }) {
  const c = useColors();
  const { mode } = useAuth();
  const { contacts, sessions, profile, templates } = useData();
  const params = useLocalSearchParams<{ id?: string; session?: string; person?: string }>();

  const initial = useMemo<Who | null>(() => {
    if (params.id) {
      const p = contacts.find((x) => x.id === params.id);
      if (p) return { name: p.name, email: p.email ?? "", bank: p.bank, chatAt: p.call?.at };
    }
    if (params.session) {
      const s = sessions.find((x) => x.id === params.session);
      const p = s?.pending?.[Number(params.person ?? 0)];
      if (s && p) return { name: p.name, email: p.email ?? "", bank: p.firm || s.firm, sessionId: s.id };
    }
    return null;
  }, [params.id, params.session, params.person, contacts, sessions]);

  const [who, setWho] = useState<Who | null>(initial);
  const [kind, setKindRaw] = useState<Kind>(only ?? (initial?.sessionId ? "session" : "chat"));
  const setKind = (k: Kind) => setKindRaw(only ?? k);
  const [sessionId, setSessionId] = useState<string | undefined>(initial?.sessionId ?? sessions[0]?.id);
  const [note, setNote] = useState(() => (initial?.sessionId ? (sessions.find((s) => s.id === initial.sessionId)?.pending?.[Number(params.person ?? 0)]?.note ?? "") : ""));
  const [search, setSearch] = useState("");
  const [edited, setEdited] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string; resume: boolean } | null>(null);

  const session: InfoSession | undefined = sessions.find((s) => s.id === sessionId);
  const draft = who ? compose({ kind, name: who.name, email: who.email, bank: who.bank, note, profile, templates, session, chatAt: who.chatAt }) : null;
  const subject = edited?.subject ?? draft?.subject ?? "";
  const body = edited?.body ?? draft?.body ?? "";

  const owed = only === "session" ? [] : owedThanks(contacts);
  const metAtSessions = only === "chat" ? [] : sessions.flatMap((s) => (s.pending ?? []).map((p, i) => ({ s, p, i }))).slice(0, 8);
  const matches = search.trim() ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8) : [];

  const put = async () => {
    if (!who || !draft) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(who.email.trim())) return setError("Add their email address first.");
    setBusy(true);
    setError(null);
    try {
      if (mode === "demo") {
        setDone({ url: "https://mail.google.com/mail/#drafts", resume: draft.resume });
        return;
      }
      const r = await api<{ url: string; resume: boolean }>("/api/mobile/draft", { body: { to: who.email.trim(), subject, body, resume: draft.resume } });
      setDone(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Screen edges={["bottom"]}>
        <View style={{ alignItems: "center", gap: space.m, marginTop: 48 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={48} color={c.accent} />
          </View>
          <Text accessibilityRole="header" style={[type.title, { color: c.ink, textAlign: "center" }]}>
            In your Gmail drafts
          </Text>
          <Text style={[type.body, { color: c.muted, textAlign: "center" }]}>
            {`To ${who?.name}. ${done.resume ? "Your resume is attached. " : ""}Open Gmail to send it or schedule it for the morning.`}
          </Text>
        </View>
        {mode === "demo" ? <Note>Sample data: nothing was put in Gmail.</Note> : null}
        <Button label="Open Gmail" icon="open-outline" onPress={() => Linking.openURL(done.url)} />
        <Button label="Write another" kind="secondary" onPress={() => (setDone(null), setWho(null), setNote(""), setEdited(null))} />
        <Button label="Done" kind="ghost" onPress={() => router.back()} />
      </Screen>
    );

  return (
    <Screen edges={["bottom"]}>
      <Section title="1 · Who is it for?">
        {who ? (
          <Card>
            <Row title={who.name} sub={who.bank} initials={initialsOf(who.name)} right={<Text style={{ color: c.accentInk, fontWeight: "700", fontSize: 16 }}>Change</Text>} onPress={() => (setWho(null), setEdited(null))} />
          </Card>
        ) : (
          <View style={{ gap: space.s }}>
            {owed.length ? (
              <Card>
                {owed.slice(0, 4).map((p, i, a) => (
                  <Row key={p.id} title={p.name} sub={`${p.bank} · you talked recently`} initials={initialsOf(p.name)} onPress={() => (setWho({ name: p.name, email: p.email ?? "", bank: p.bank, chatAt: p.call?.at }), setKind("chat"))} last={i === a.length - 1} />
                ))}
              </Card>
            ) : null}
            {metAtSessions.length ? (
              <Card>
                {metAtSessions.slice(0, 4).map(({ s, p, i }, j, a) => (
                  <Row
                    key={`${s.id}:${i}`}
                    title={p.name}
                    sub={`Met at ${sessionName(s)}`}
                    initials={initialsOf(p.name)}
                    onPress={() => (setWho({ name: p.name, email: p.email ?? "", bank: p.firm || s.firm, sessionId: s.id }), setKind("session"), setSessionId(s.id), setNote(p.note ?? ""))}
                    last={j === a.length - 1}
                  />
                ))}
              </Card>
            ) : null}
            <Field label="Search everyone" placeholder="Name or firm" value={search} onChangeText={setSearch} autoCorrect={false} />
            {matches.length ? (
              <Card>
                {matches.map((p, i, a) => (
                  <Row key={p.id} title={p.name} sub={p.bank} initials={initialsOf(p.name)} onPress={() => (setWho({ name: p.name, email: p.email ?? "", bank: p.bank, chatAt: p.call?.at }), setSearch(""))} last={i === a.length - 1} />
                ))}
              </Card>
            ) : null}
            <Button label="Someone new" kind="secondary" icon="person-add-outline" onPress={() => setWho({ name: "", email: "", bank: "" })} />
          </View>
        )}
        {who && (!who.email || !contacts.some((x) => x.name === who.name)) ? (
          <View style={{ gap: space.s }}>
            {!contacts.some((x) => x.name === who.name) ? (
              <>
                <Field label="Their name" value={who.name} onChangeText={(name) => setWho({ ...who, name })} placeholder="First and last name" />
                <Field label="Their firm" value={who.bank} onChangeText={(bank) => setWho({ ...who, bank })} placeholder="e.g. Evercore" />
              </>
            ) : null}
            <Field label="Their email" value={who.email} onChangeText={(email) => setWho({ ...who, email })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@firm.com" />
          </View>
        ) : null}
      </Section>

      {who ? (
        <>
          {only === "chat" ? null : (
          <Section title={only ? "2 · Which info session?" : "2 · After a…"}>
            {only ? null : (
              <View style={{ flexDirection: "row", gap: space.s }}>
                <Choice icon="chatbubbles-outline" label="Coffee chat" on={kind === "chat"} onPress={() => (setKind("chat"), setEdited(null))} />
                <Choice icon="people-outline" label="Info session" on={kind === "session"} onPress={() => (setKind("session"), setEdited(null))} />
              </View>
            )}
            {kind === "session" && sessions.length > 1 ? (
              <Card>
                {sessions.slice(0, 4).map((s, i, a) => (
                  <Row key={s.id} title={sessionName(s)} sub={new Date(s.start).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} icon={s.id === sessionId ? "radio-button-on" : "radio-button-off"} onPress={() => (setSessionId(s.id), setEdited(null))} right={<View />} last={i === a.length - 1} />
                ))}
              </Card>
            ) : null}
          </Section>
          )}

          <Section title={only === "chat" ? "2 · What stood out?" : "3 · What stood out?"}>
            <Field
              label={kind === "session" ? "I especially liked your perspective on…" : "I especially enjoyed hearing about…"}
              hint="Your words go in the email as you type them. Tap the microphone on your keyboard to dictate."
              value={note}
              onChangeText={(t) => (setNote(t), setEdited(null))}
              multiline
              placeholder={kind === "session" ? "how small deal teams give analysts more responsibility" : "your move from consulting into tech M&A"}
            />
          </Section>

          <Section title={only === "chat" ? "3 · Check the email" : "4 · Check the email"}>
            <Field label="Subject" value={subject} onChangeText={(s) => setEdited({ subject: s, body })} />
            <Field label="Email" value={body} onChangeText={(b) => setEdited({ subject, body: b })} multiline style={{ minHeight: 320, fontSize: 16, lineHeight: 23 }} />
            {draft?.resume ? <Note>Your resume from the website will be attached.</Note> : null}
          </Section>

          {error ? <Note tone="red">{error}</Note> : null}
          <Button label="Put in Gmail drafts" icon="mail" onPress={put} busy={busy} />
          <Text style={[type.small, { color: c.muted, textAlign: "center" }]}>Nothing is sent. You send or schedule it from Gmail.</Text>
        </>
      ) : null}
    </Screen>
  );
}

function Choice({ icon, label, on, onPress }: { icon: "chatbubbles-outline" | "people-outline"; label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={{ flex: 1, minHeight: 64, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.card, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}
    >
      <Ionicons name={icon} size={22} color={on ? c.accentInk : c.ink2} />
      <Text style={{ fontSize: 17, fontWeight: "700", color: on ? c.accentInk : c.ink }}>{label}</Text>
    </Pressable>
  );
}
