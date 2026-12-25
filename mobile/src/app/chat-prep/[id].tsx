import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useData } from "@/lib/data";
import { WEBSITE } from "@/lib/api";
import { Button, Card, Field, Note, Screen, Section, Title } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

/**
 * Right before (and during) a coffee chat: who they are, what you have in common, your 30-second intro, and the
 * questions to ask, ticked off as you go. The brief is the website's "Prep me" (it reads their LinkedIn and the web);
 * ticks and notes save to your account, so the website's Prep page shows them too.
 */
export default function ChatPrep() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { contacts, generalQuestions, saveContact } = useData();
  const p = contacts.find((x) => x.id === id);
  const [notes, setNotes] = useState<string | undefined>(undefined);
  const [showIntro, setShowIntro] = useState(false);
  if (!p) return <Screen edges={["bottom"]}><Note>This person isn&apos;t on this phone yet. Pull down on Home to refresh.</Note></Screen>;
  const prep = p.prep ?? {};
  const asked = new Set(prep.asked ?? []);
  const toggle = (key: string) => {
    const next = new Set(asked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    saveContact({ ...p, prep: { ...prep, asked: [...next] } }).catch(() => null);
  };
  const questions = [...(prep.tailored ?? []).map((t, i) => ({ key: `t${i}`, q: t.question, why: t.why })), ...generalQuestions.map((q, i) => ({ key: `g${i}`, q, why: "" }))];

  return (
    <Screen edges={["bottom"]}>
      <Title back sub={`Prep for your chat · ${p.bank}`}>{p.name}</Title>
      {prep.brief ? (
        <Section title="Who they are">
          <Card style={{ padding: space.m, gap: space.s }}>
            <Text style={[type.body, { color: c.ink2 }]}>{prep.brief}</Text>
            {prep.commonGround?.length ? <Text style={[type.small, { color: c.accentInk, fontWeight: "600" }]}>{`In common: ${prep.commonGround.join(" · ")}`}</Text> : null}
          </Card>
        </Section>
      ) : (
        <Note>{`No brief for ${p.name.split(" ")[0]} yet. "Prep me" on the website reads their LinkedIn and writes one; the questions below work either way.`}</Note>
      )}
      {prep.intro ? (
        <Section title="Your 30-second intro">
          <Card style={{ padding: space.m }}>
            <Text style={[type.body, { color: c.ink2 }]} numberOfLines={showIntro ? undefined : 3}>
              {prep.intro}
            </Text>
            <Pressable onPress={() => setShowIntro((v) => !v)} accessibilityRole="button" style={{ marginTop: 8, minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: c.accentInk, fontWeight: "700", fontSize: 16 }}>{showIntro ? "Show less" : "Show all"}</Text>
            </Pressable>
          </Card>
        </Section>
      ) : null}
      <Section title={`Questions · ${[...asked].filter((k) => questions.some((q) => q.key === k)).length} of ${questions.length} asked`}>
        <Card>
          {questions.map((q, i) => {
            const on = asked.has(q.key);
            return (
              <Pressable
                key={q.key}
                onPress={() => toggle(q.key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={q.q}
                style={{ flexDirection: "row", gap: 14, padding: 16, minHeight: 64, borderBottomWidth: i === questions.length - 1 ? 0 : 1, borderBottomColor: c.line, alignItems: "flex-start" }}
              >
                <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={28} color={on ? c.accent : c.muted} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[type.body, { color: on ? c.muted : c.ink, textDecorationLine: on ? "line-through" : "none" }]}>{q.q}</Text>
                  {q.why ? <Text style={[type.small, { color: c.muted }]}>{q.why}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </Card>
      </Section>
      <Section title="Notes from the chat">
        <Field label="What they told you" hint="Dictate it on the walk out. It saves to their prep in your account." value={notes ?? prep.notes ?? ""} onChangeText={setNotes} multiline placeholder="Advice, names they mentioned, what to follow up on…" />
        {notes !== undefined && notes !== (prep.notes ?? "") ? <Button label="Save notes" icon="checkmark" onPress={() => saveContact({ ...p, prep: { ...prep, notes } }).then(() => setNotes(undefined))} /> : null}
      </Section>
      {!prep.brief ? <Button label="Make a brief on the website" kind="ghost" icon="open-outline" onPress={() => Linking.openURL(`${WEBSITE}/prep`)} /> : null}
    </Screen>
  );
}
