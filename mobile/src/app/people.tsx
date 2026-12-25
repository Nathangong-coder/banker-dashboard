import { useState } from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { useData } from "@/lib/data";
import { Card, Empty, Field, Row, Screen, Title, initialsOf } from "@/components/ui";
import { type, useColors } from "@/lib/theme";

const STATUS: Record<string, string> = {
  new: "Not contacted",
  drafted: "Drafted",
  sent: "Emailed",
  followed_up: "Followed up",
  replied: "Replied",
  call_scheduled: "Chat booked",
  ignored: "Moved on",
};

/** Everyone in your tracker, searchable. People you're talking with come first. */
export default function People() {
  const c = useColors();
  const { contacts, ready } = useData();
  const [q, setQ] = useState("");
  const rank = (s?: string) => ["call_scheduled", "replied", "followed_up", "sent", "drafted", "new", "ignored"].indexOf(s ?? "new");
  const list = contacts
    .filter((x) => !q.trim() || `${x.name} ${x.bank} ${x.position ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => rank(a.status) - rank(b.status) || a.name.localeCompare(b.name));
  return (
    <Screen>
      <Title sub={`${contacts.length} in your tracker`}>People</Title>
      <Field label="Search" placeholder="Name, firm or title" value={q} onChangeText={setQ} autoCorrect={false} autoFocus clearButtonMode="while-editing" />
      {!list.length ? (
        ready ? <Empty>{q ? "Nobody matches that." : "Nobody here yet. Add people on the Coverage website."}</Empty> : <Text style={[type.small, { color: c.muted }]}>Loading…</Text>
      ) : (
        <Card>
          {list.slice(0, 80).map((item, index, a) => (
            <Row key={item.id} title={item.name} sub={`${item.bank}${item.position ? ` · ${item.position}` : ""} · ${STATUS[item.status ?? "new"] ?? item.status}`} initials={initialsOf(item.name)} onPress={() => router.push(`/person/${item.id}`)} last={index === a.length - 1} />
          ))}
        </Card>
      )}
    </Screen>
  );
}
