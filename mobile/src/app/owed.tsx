import { useState } from "react";
import { router } from "expo-router";
import { useData } from "@/lib/data";
import { owedItems } from "@/lib/work";
import { Card, ComingSoon, Empty, Row, Screen, Section, Title } from "@/components/ui";

const ago = (at: string, now: number) => {
  const d = Math.floor((now - Date.parse(at)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

/** What you owe (the website's /owed): thank-yous, replies and info-session emails, oldest first. */
export default function Owed() {
  const { contacts, sessions, syncing, refresh } = useData();
  const [now] = useState(() => Date.now());
  const { overdue, today, all } = owedItems(contacts, sessions, now);
  const list = (xs: typeof all) => (
    <Card>
      {xs.map((x, i, a) => (
        <Row key={x.key} title={x.c.name} sub={`${x.c.bank} · ${x.what} · ${ago(x.at, now)}`} action="Open" onPress={() => router.push(x.href as never)} last={i === a.length - 1} />
      ))}
    </Card>
  );
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub="Replies, thank-yous and info-session emails, by when they're due">What you owe</Title>
      <ComingSoon icon="sparkles-outline" label="Smart reply" sub="Drafts replies for you to check. Never sends." />
      {!all.length ? <Empty>You&apos;re all caught up.</Empty> : null}
      {overdue.length ? <Section title="Overdue">{list(overdue)}</Section> : null}
      {today.length ? <Section title="Today">{list(today)}</Section> : null}
    </Screen>
  );
}
