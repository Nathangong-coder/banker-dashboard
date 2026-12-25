import { router } from "expo-router";
import { DECKS } from "@/lib/prepDecks";
import { Card, Row, Screen, Title } from "@/components/ui";

/** Interview practice (the website's /practice): flashcard decks, a few cards at a time, out loud. */
export default function Practice() {
  return (
    <Screen>
      <Title sub="Flashcards: your story, accounting, valuation, deals">Interview practice</Title>
      <Card>
        {DECKS.map((d, i) => (
          <Row key={d.id} title={d.title} sub={`${d.cards.length} questions · ${d.blurb}`} icon={d.icon} onPress={() => router.push(`/deck/${d.id}`)} last={i === DECKS.length - 1} />
        ))}
      </Card>
    </Screen>
  );
}
