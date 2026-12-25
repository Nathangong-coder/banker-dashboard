import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { owedThanks, sessionFollowUps, sessionName, upcomingChats } from "@/lib/compose";
import { Card, Choices, ComingSoon, Note, Row, Screen, Section, Tile, Title, initialsOf } from "@/components/ui";
import { EMAIL_FLOWS, useEmailFlow } from "@/lib/emailFlow";

const time = (at: string) => {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return `${today ? "Today" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

/**
 * Home = the big things you do on your phone, then who's waiting on you. Like HubSpot / Salesforce mobile: quick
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
  const met = sessionFollowUps(sessions, contacts);
  // Together (one Thank-you screen for chats and info sessions) or Separate (a tile each), like the website.
  const { flow, setFlow } = useEmailFlow();
  const together = flow === "together";
  const sessionHref = (sid: string, i: number) => ({ pathname: together ? "/thank-you" : "/session-email", params: { session: sid, person: String(i) } }) as const;
  const tiles = [
    <Tile key="ty" icon="mail" label="Thank-you email" sub={together ? "After a chat or info session" : "After a coffee chat or call"} badge={together ? owed.length + met.length : owed.length} onPress={() => router.push("/thank-you")} />,
    ...(together ? [] : [<Tile key="se" icon="people" label="Info session email" sub="To someone you met there" badge={met.length} onPress={() => router.push("/session-email")} />]),
    <Tile key="inv" icon="calendar" label="Calendar invite" sub="Set up a coffee chat" tone="blue" onPress={() => router.push("/invite")} />,
    <Tile key="notes" icon="create" label="Info session notes" sub={live ? `${live.firm}, now` : "Who you met, what they said"} tone="blue" onPress={() => router.push(live ? `/session/${live.id}` : "/sessions")} />,
    <Tile key="prep" icon="chatbubbles" label="Prep for a chat" sub={coming[0] ? `${coming[0].name.split(" ")[0]}, ${time(coming[0].call!.at)}` : "Questions and their story"} tone="amber" onPress={() => router.push(coming[0] ? `/chat-prep/${coming[0].id}` : "/people")} />,
    <Tile key="int" icon="school" label="Interview prep" sub="Technicals and your story" tone="navy" onPress={() => router.push("/prep")} />,
  ];
  const rows = tiles.reduce<ReactNode[][]>((acc, t, i) => (i % 2 ? acc[acc.length - 1].push(t) : acc.push([t]), acc), []);
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub={mode === "demo" ? "Sample data: nothing here is saved or sent." : owed.length ? `${owed.length} ${owed.length === 1 ? "person is" : "people are"} waiting on a thank-you.` : "You're all caught up on thank-yous."}>
        {first ? `Hi, ${first}` : "Hi"}
      </Title>
      {error ? <Note tone="amber">{`Couldn't refresh: ${error} Showing what's saved on this phone.`}</Note> : null}
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12 }}>
          {r}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
      <ComingSoon icon="sparkles-outline" label="Smart reply" sub="Quick replies to emails that come in while you're busy" />
      {owed.length ? (
        <Section title="Owed a thank-you">
          <Card>
            {owed.slice(0, 6).map((c, i, a) => (
              <Row key={c.id} title={c.name} sub={`${c.bank} · talked ${time(c.call!.at)}`} initials={initialsOf(c.name)} onPress={() => router.push({ pathname: "/thank-you", params: { id: c.id } })} last={i === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
      {met.length ? (
        <Section title="Met at an info session, not emailed yet">
          <Card>
            {met.slice(0, 6).map(({ s, p, i }, j, a) => (
              <Row key={`${s.id}:${i}`} title={p.name} sub={sessionName(s)} initials={initialsOf(p.name)} onPress={() => router.push(sessionHref(s.id, i))} last={j === a.length - 1} />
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
      <Section title="Thank-you & info session emails">
        <Choices value={flow} options={EMAIL_FLOWS.map((f) => ({ id: f.id, label: f.label }))} onChange={setFlow} />
      </Section>
    </Screen>
  );
}
