import { useState } from "react";
import { router } from "expo-router";
import { useData } from "@/lib/data";
import { sessionName } from "@/lib/compose";
import { Card, Empty, Row, Screen, Section, Title } from "@/components/ui";

const when = (at: string) => new Date(at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Calendar (the website's /calendar): coffee chats and info sessions, coming up then the last three weeks. */
export default function Calendar() {
  const { contacts, sessions } = useData();
  const [now] = useState(() => Date.now());
  const items = [
    ...contacts.filter((c) => c.call?.at).map((c) => ({ key: `c:${c.id}`, at: c.call!.at, title: `Chat with ${c.name}`, sub: c.bank, icon: "cafe-outline" as const, go: () => router.push(`/chat-prep/${c.id}`) })),
    ...sessions.map((s) => ({ key: `s:${s.id}`, at: s.start, title: sessionName(s), sub: "Info session", icon: "easel-outline" as const, go: () => router.push(`/session/${s.id}`) })),
  ];
  const ahead = items.filter((x) => Date.parse(x.at) >= now - 3_600_000).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const past = items.filter((x) => Date.parse(x.at) < now - 3_600_000 && now - Date.parse(x.at) < 21 * 86_400_000).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const list = (xs: typeof items) => (
    <Card>
      {xs.map((x, i, a) => (
        <Row key={x.key} icon={x.icon} title={x.title} sub={`${when(x.at)} · ${x.sub}`} onPress={x.go} last={i === a.length - 1} />
      ))}
    </Card>
  );
  return (
    <Screen>
      <Title sub="Coffee chats and info sessions on your calendar">Calendar</Title>
      <Section title="Coming up">{ahead.length ? list(ahead) : <Empty>Nothing on the calendar yet.</Empty>}</Section>
      {past.length ? <Section title="Last three weeks">{list(past)}</Section> : null}
    </Screen>
  );
}
