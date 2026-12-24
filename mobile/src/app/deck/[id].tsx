import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { DECKS, type Card as Q } from "@/lib/prepDecks";
import { Button, Note, Screen } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

/**
 * Flashcards: the question, say your answer out loud, then "Show what to cover" to check yourself. "Again" puts the
 * card back at the end, "Got it" moves on. The round ends when every card is a "Got it".
 */
export default function Deck() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const deck = DECKS.find((d) => d.id === id);
  const [queue, setQueue] = useState<Q[]>(() => deck?.cards ?? []);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [again, setAgain] = useState(0);
  if (!deck) return <Screen edges={["bottom"]}><Note>That deck doesn&apos;t exist.</Note></Screen>;
  const card = queue[0];
  const total = deck.cards.length;
  const next = (ok: boolean) => {
    setShown(false);
    if (ok) setDone((n) => n + 1);
    else setAgain((n) => n + 1);
    setQueue((q) => (ok ? q.slice(1) : [...q.slice(1), q[0]]));
  };
  if (!card)
    return (
      <Screen edges={["bottom"]}>
        <Stack.Screen options={{ title: deck.title }} />
        <Text accessibilityRole="header" style={[type.title, { color: c.ink, marginTop: 32, textAlign: "center" }]}>
          Round done
        </Text>
        <Text style={[type.body, { color: c.muted, textAlign: "center" }]}>{again ? `${total} cards, ${again} needed another go.` : `All ${total} on the first try.`}</Text>
        <Button label="Go again" icon="refresh" onPress={() => (setQueue(deck.cards), setDone(0), setAgain(0))} />
        <Button label="Back to Prep" kind="ghost" onPress={() => router.back()} />
      </Screen>
    );
  return (
    <Screen edges={["bottom"]} scroll>
      <Stack.Screen options={{ title: deck.title }} />
      <View style={{ flexDirection: "row", gap: 4 }} accessibilityLabel={`${done} of ${total} done`}>
        {deck.cards.map((_, i) => (
          <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < done ? c.accent : c.line }} />
        ))}
      </View>
      <Pressable
        onPress={() => setShown(true)}
        accessibilityRole="button"
        accessibilityLabel={shown ? card.q : `${card.q} Tap to show what to cover.`}
        style={{ backgroundColor: c.card, borderRadius: 24, borderWidth: 1, borderColor: c.line, padding: space.l, minHeight: 320, gap: space.m }}
      >
        <Text style={[type.label, { color: c.muted }]}>{`Question ${done + 1} of ${total}`}</Text>
        <Text style={[type.title, { color: c.ink, fontSize: 26, lineHeight: 34 }]}>{card.q}</Text>
        {shown ? (
          <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.m, gap: 6 }}>
            <Text style={[type.label, { color: c.accentInk }]}>What to cover</Text>
            <Text style={[type.body, { color: c.ink2, fontSize: 18, lineHeight: 27 }]}>{card.a}</Text>
          </View>
        ) : (
          <Text style={[type.small, { color: c.muted, marginTop: "auto" }]}>Say your answer out loud, then check it.</Text>
        )}
      </Pressable>
      {shown ? (
        <View style={{ flexDirection: "row", gap: space.s }}>
          <Button label="Again" kind="secondary" icon="refresh" onPress={() => next(false)} style={{ flex: 1 }} />
          <Button label="Got it" icon="checkmark" onPress={() => next(true)} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button label="Show what to cover" icon="eye-outline" onPress={() => setShown(true)} />
      )}
    </Screen>
  );
}
