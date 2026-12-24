import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useData } from "@/lib/data";
import { Field, Note, Row, Title, initialsOf } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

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
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.m, gap: 0, paddingBottom: 48 }}
        ListHeaderComponent={
          <View style={{ gap: space.m, marginBottom: space.m }}>
            <Title sub={`${contacts.length} in your tracker`}>People</Title>
            <Field label="Search" placeholder="Name, firm or title" value={q} onChangeText={setQ} autoCorrect={false} clearButtonMode="while-editing" />
          </View>
        }
        ListEmptyComponent={ready ? <Note>{q ? "Nobody matches that." : "Nobody here yet. Add people on the Coverage website."}</Note> : <Text style={[type.small, { color: c.muted }]}>Loading…</Text>}
        renderItem={({ item, index }) => (
          <View style={{ backgroundColor: c.card, borderTopLeftRadius: index === 0 ? 18 : 0, borderTopRightRadius: index === 0 ? 18 : 0, borderBottomLeftRadius: index === list.length - 1 ? 18 : 0, borderBottomRightRadius: index === list.length - 1 ? 18 : 0, overflow: "hidden" }}>
            <Row title={item.name} sub={`${item.bank}${item.position ? ` · ${item.position}` : ""} · ${STATUS[item.status ?? "new"] ?? item.status}`} initials={initialsOf(item.name)} onPress={() => router.push(`/person/${item.id}`)} last={index === list.length - 1} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}
