import { useState } from "react";
import { router } from "expo-router";
import { useData } from "@/lib/data";
import { Card, Empty, Row, Screen, Section, Title } from "@/components/ui";

const when = (at: string) => new Date(at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Coffee chat prep (the website's /prep on a phone): your next chats first, then people who replied and recent chats. */
export default function Prep() {
  const { contacts } = useData();
  const [now] = useState(() => Date.now());
  const next = contacts.filter((c) => c.call?.at && Date.parse(c.call.at) >= now - 3_600_000).sort((a, b) => Date.parse(a.call!.at) - Date.parse(b.call!.at));
  const replied = contacts.filter((c) => !c.call && (c.status === "replied" || c.repliedAt));
  const past = contacts.filter((c) => c.call?.at && Date.parse(c.call.at) < now - 3_600_000).sort((a, b) => Date.parse(b.call!.at) - Date.parse(a.call!.at)).slice(0, 8);
  const list = (xs: typeof contacts, sub: (c: (typeof contacts)[number]) => string) => (
    <Card>
      {xs.map((c, i, a) => (
        <Row key={c.id} title={c.name} sub={sub(c)} action={c.prep?.brief ? "Open" : undefined} onPress={() => router.push(`/chat-prep/${c.id}`)} last={i === a.length - 1} />
      ))}
    </Card>
  );
  return (
    <Screen>
      <Title sub="Brief, questions and notes for a chat">Coffee chat prep</Title>
      <Section title="Your next chats">{next.length ? list(next, (c) => `${c.bank} · ${when(c.call!.at)}${c.prep?.brief ? "" : " · no brief yet"}`) : <Empty>No chats booked. Send a calendar invite from Replies.</Empty>}</Section>
      {replied.length ? <Section title="Replied, no chat booked yet">{list(replied, (c) => c.bank)}</Section> : null}
      {past.length ? <Section title="Recent chats">{list(past, (c) => `${c.bank} · ${when(c.call!.at)}`)}</Section> : null}
    </Screen>
  );
}
