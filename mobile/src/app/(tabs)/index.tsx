import { useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { owedThanks, upcomingChats } from "@/lib/compose";
import { Card, Note, Row, Screen, Section, Tile, Title, initialsOf } from "@/components/ui";

const time = (at: string) => {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? "Today" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

/**
 * Home = four big things you do on your phone, then who's waiting on you. Like HubSpot / Salesforce mobile: quick
 * actions first, the list of today's work under them, no dashboards.
 */
export default function Home() {
  const { user, mode } = useAuth();
  const { contacts, sessions, profile, syncing, error, refresh } = useData();
  const owed = owedThanks(contacts);
  const coming = upcomingChats(contacts);
  const [now] = useState(() => Date.now());
  // A session happening now or that ended in the last 12 hours opens straight away.
  const live = sessions.find((s) => Date.parse(s.start) <= now && now - Date.parse(s.end) < 12 * 3_600_000);
  const first = (user?.name || profile.name || "").split(" ")[0];
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub={mode === "demo" ? "Sample data: nothing here is saved or sent." : owed.length ? `${owed.length} ${owed.length === 1 ? "person is" : "people are"} waiting on a thank-you.` : "You're all caught up on thank-yous."}>
        {first ? `Hi, ${first}` : "Hi"}
      </Title>
      {error ? <Note tone="amber">{`Couldn't refresh: ${error} Showing what's saved on this phone.`}</Note> : null}
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Tile icon="mail" label="Thank-you email" sub="After a chat or info session" badge={owed.length} onPress={() => router.push("/thank-you")} />
        <Tile icon="create" label="Info session notes" sub={live ? `${live.firm}, now` : "Who you met, what they said"} tone="blue" onPress={() => router.push(live ? `/session/${live.id}` : "/sessions")} />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Tile icon="chatbubbles" label="Prep for a chat" sub={coming[0] ? `${coming[0].name.split(" ")[0]}, ${time(coming[0].call!.at)}` : "Questions and their story"} tone="amber" onPress={() => router.push(coming[0] ? `/chat-prep/${coming[0].id}` : "/people")} />
        <Tile icon="school" label="Interview prep" sub="Technicals and your story" tone="navy" onPress={() => router.push("/prep")} />
      </View>
      {owed.length ? (
        <Section title="Owed a thank-you">
          <Card>
            {owed.slice(0, 6).map((c, i, a) => (
              <Row key={c.id} title={c.name} sub={`${c.bank} · talked ${time(c.call!.at)}`} initials={initialsOf(c.name)} onPress={() => router.push({ pathname: "/thank-you", params: { id: c.id } })} last={i === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
      {coming.length ? (
        <Section title="Coming up">
          <Card>
            {coming.slice(0, 5).map((c, i, a) => (
              <Row key={c.id} title={c.name} sub={`${c.bank} · ${time(c.call!.at)}`} initials={initialsOf(c.name)} onPress={() => router.push(`/chat-prep/${c.id}`)} last={i === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}
