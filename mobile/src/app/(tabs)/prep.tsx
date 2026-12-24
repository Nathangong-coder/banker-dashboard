import { router } from "expo-router";
import { useData } from "@/lib/data";
import { upcomingChats } from "@/lib/compose";
import { DECKS } from "@/lib/prepDecks";
import { Card, Row, Screen, Section, Title, initialsOf } from "@/components/ui";

/** Prep: your next chats, then practice decks for interviews. */
export default function Prep() {
  const { contacts } = useData();
  const coming = upcomingChats(contacts);
  return (
    <Screen>
      <Title sub="Practice out loud, a few cards at a time.">Prep</Title>
      {coming.length ? (
        <Section title="Your next chats">
          <Card>
            {coming.slice(0, 4).map((c, i, a) => (
              <Row key={c.id} title={c.name} sub={`${c.bank} · ${new Date(c.call!.at).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" })}`} initials={initialsOf(c.name)} onPress={() => router.push(`/chat-prep/${c.id}`)} last={i === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
      <Section title="Interview practice">
        <Card>
          {DECKS.map((d, i) => (
            <Row key={d.id} title={d.title} sub={`${d.cards.length} questions · ${d.blurb}`} icon={d.icon} onPress={() => router.push(`/deck/${d.id}`)} last={i === DECKS.length - 1} />
          ))}
        </Card>
      </Section>
    </Screen>
  );
}
