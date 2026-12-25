import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useData } from "@/lib/data";
import type { InfoSession } from "@/lib/types";
import { Button, Card, Field, Note, Row, Screen, Section, Title } from "@/components/ui";
import { space } from "@/lib/theme";

const day = (at: string) => new Date(at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/**
 * Info sessions: the ones on your calendar (the website reads them) and ones you start here. Starting one takes a firm
 * name and nothing else, so you can begin typing names while the speaker is still introducing themselves.
 */
export default function Sessions() {
  const { sessions, saveSession } = useData();
  const [firm, setFirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const soon = sessions.filter((s) => Date.parse(s.end) >= now - 12 * 3_600_000).sort((a, b) => a.start.localeCompare(b.start));
  const past = sessions.filter((s) => Date.parse(s.end) < now - 12 * 3_600_000);

  const start = async () => {
    const name = firm.trim();
    if (!name) return setError("Type the firm's name first.");
    const at = new Date();
    const s: InfoSession = { id: `man_${Crypto.randomUUID().slice(0, 12)}`, title: `${name} Info Session`, firm: name, start: at.toISOString(), end: new Date(at.getTime() + 3_600_000).toISOString(), allDay: false, source: "manual", attended: true, people: [], pending: [] };
    try {
      await saveSession(s);
      setFirm("");
      router.push(`/session/${s.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen>
      <Title>Info sessions</Title>
      <Section title="At one right now?">
        <View style={{ gap: space.s }}>
          <Field label="Firm" placeholder="e.g. Moelis" value={firm} onChangeText={(t) => (setFirm(t), setError(null))} onSubmitEditing={start} returnKeyType="go" />
          {error ? <Note tone="red">{error}</Note> : null}
          <Button label="Start taking notes" icon="create" onPress={start} />
        </View>
      </Section>
      {soon.length ? (
        <Section title="Today and coming up">
          <Card>
            {soon.map((s, i, a) => (
              <Row key={s.id} title={s.title} sub={`${day(s.start)}${s.pending?.length ? ` · ${s.pending.length} ${s.pending.length === 1 ? "person" : "people"} noted` : ""}`} icon="calendar-outline" onPress={() => router.push(`/session/${s.id}`)} last={i === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
      {past.length ? (
        <Section title="Earlier">
          <Card>
            {past.slice(0, 20).map((s, i, a) => (
              <Row key={s.id} title={s.title} sub={`${day(s.start)} · ${s.pending?.length ?? 0} noted, ${s.people.length} in your tracker`} icon="time-outline" onPress={() => router.push(`/session/${s.id}`)} last={i === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}
