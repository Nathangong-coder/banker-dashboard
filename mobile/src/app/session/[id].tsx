import { useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useData } from "@/lib/data";
import type { InfoSession, SessionPerson } from "@/lib/types";
import { Button, Card, Field, Note, Row, Screen, Section, initialsOf, Title } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

/**
 * One info session. The big button adds someone you met (a name is enough; title, email and what they said if you
 * have them). They go to the website's info session page to confirm into your tracker, and each one has
 * "Write thank-you", which uses what they said. General notes for the session sit at the bottom.
 */
export default function SessionScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { sessions, saveSession } = useData();
  const s = sessions.find((x) => x.id === id);
  const [adding, setAdding] = useState<SessionPerson | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [notes, setNotes] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  if (!s) return <Screen edges={["bottom"]}><Note>This session isn&apos;t on this phone yet. Pull down on Home to refresh.</Note></Screen>;

  const save = async (next: InfoSession) => {
    setError(null);
    try {
      await saveSession(next);
    } catch (e) {
      setError(`Saved on this phone, but not in your account yet: ${(e as Error).message}`);
    }
  };
  const people = s.pending ?? [];
  const keepPerson = async () => {
    if (!adding?.name.trim()) return setError("Add their name first.");
    const p = { ...adding, name: adding.name.trim(), firm: adding.firm?.trim() || s.firm };
    const list = editing === null ? [...people, p] : people.map((x, i) => (i === editing ? p : x));
    setAdding(null);
    setEditing(null);
    await save({ ...s, pending: list });
  };

  return (
    <Screen edges={["bottom"]}>
      <Title back sub="Who you met, what they said">{s.firm}</Title>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={[type.title, { color: c.ink, fontSize: 24 }]}>
          {s.title}
        </Text>
        <Text style={[type.small, { color: c.muted }]}>{new Date(s.start).toLocaleString("en-US", { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</Text>
      </View>
      {error ? <Note tone="red">{error}</Note> : null}

      {adding ? (
        <Card style={{ padding: space.m, gap: space.m }}>
          <Field label="Name" value={adding.name} onChangeText={(name) => setAdding({ ...adding, name })} placeholder="First and last name" autoFocus />
          <Field label="What did they say?" hint="This is what your thank-you mentions. Dictate it if that's faster." value={adding.note ?? ""} onChangeText={(note) => setAdding({ ...adding, note })} multiline placeholder="how small deal teams give analysts more responsibility" />
          <Field label="Title (optional)" value={adding.title ?? ""} onChangeText={(title) => setAdding({ ...adding, title })} placeholder="Associate" />
          <Field label="Email (optional)" value={adding.email ?? ""} onChangeText={(email) => setAdding({ ...adding, email })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <Button label={editing === null ? "Save this person" : "Save changes"} icon="checkmark" onPress={keepPerson} />
          <Button label="Cancel" kind="ghost" onPress={() => (setAdding(null), setEditing(null))} />
        </Card>
      ) : (
        <Button label="Add someone you met" icon="person-add" onPress={() => (setAdding({ name: "", firm: s.firm }), setEditing(null))} />
      )}

      {people.length ? (
        <Section title={`People you met · ${people.length}`}>
          <Card>
            {people.map((p, i) => (
              <View key={`${p.name}:${i}`}>
                <Row title={p.name} sub={[p.title, p.note ? `“${p.note}”` : "No note yet"].filter(Boolean).join(" · ")} initials={initialsOf(p.name)} onPress={() => (setAdding(p), setEditing(i))} right={<Text style={{ color: c.muted, fontSize: 15 }}>Edit</Text>} last />
                <View style={{ paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: i === people.length - 1 ? 0 : 1, borderBottomColor: c.line }}>
                  <Button label="Write thank-you" kind="secondary" icon="mail-outline" onPress={() => router.push({ pathname: "/thank-you", params: { session: s.id, person: String(i) } })} />
                </View>
              </View>
            ))}
          </Card>
          <Text style={[type.small, { color: c.muted, paddingHorizontal: 4 }]}>They&apos;re on the website&apos;s Info sessions page to add to your tracker.</Text>
        </Section>
      ) : null}

      <Section title="Session notes">
        <Field
          label="Anything worth remembering"
          value={notes ?? s.notes ?? ""}
          onChangeText={setNotes}
          onBlur={() => notes !== undefined && notes !== (s.notes ?? "") && save({ ...s, notes })}
          multiline
          placeholder="Program structure, what they look for, questions to ask later…"
        />
        {notes !== undefined && notes !== (s.notes ?? "") ? <Button label="Save notes" icon="checkmark" onPress={() => save({ ...s, notes })} /> : null}
      </Section>
      <Button label="All info sessions" kind="ghost" icon="list-outline" onPress={() => router.push("/sessions")} />
    </Screen>
  );
}
