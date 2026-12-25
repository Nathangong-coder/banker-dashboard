import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useData } from "@/lib/data";
import { STEPS } from "@/lib/nav";
import { coldSections, dueCount, outreachBanks, owedItems, processBoard, bankKey } from "@/lib/work";
import { upcomingChats } from "@/lib/compose";
import { Screen, Title } from "@/components/ui";
import { useColors } from "@/lib/theme";

/** Pipeline (the website's /todo dashboard): one card per step with its number, what's waiting, and where to go. */
export default function Pipeline() {
  const c = useColors();
  const { contacts, sessions, processAt, syncing, refresh } = useData();
  const [now] = useState(() => Date.now());
  const ready = outreachBanks(contacts)[0].rows.reduce((n, r) => n + r.ready, 0);
  const waiting = coldSections(contacts, now)[1].groups.reduce((n, g) => n + g.people.length, 0);
  const owed = owedItems(contacts, sessions, now).all.length;
  const board = processBoard(contacts, Object.fromEntries(Object.entries(processAt).map(([k, v]) => [bankKey(k), v])));
  const interviewing = board.filter((s) => ["first", "superday"].includes(s.id)).reduce((n, s) => n + s.banks.length, 0);
  const applied = board.find((s) => s.id === "applied")?.banks.length ?? 0;
  const lines: Record<number, [string, number]> = {
    1: [ready ? `${ready} ready to email` : "Nobody waiting for a first email", ready],
    2: [`${dueCount(contacts, now)} due · ${waiting} waiting on a reply`, dueCount(contacts, now)],
    3: [owed ? `${owed} to answer or thank` : "All caught up", owed],
    4: ["Rejections, rounds and offers (on the website)", 0],
    5: [`${applied} applied · ${interviewing} interviewing`, 0],
    6: [`${upcomingChats(contacts, now).length} chats this week`, 0],
  };
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub="Where every step stands">Pipeline</Title>
      {STEPS.map((s) => {
        const [line, n] = lines[s.n];
        const page = s.pages[0];
        return (
          <Pressable key={s.n} onPress={() => (page.web ? null : router.push(page.href as never))} accessibilityRole="link" style={({ pressed }) => [st.card, { backgroundColor: pressed ? c.bg : c.card, borderColor: c.line }]}>
            <View style={[st.num, { backgroundColor: c.navy }]}>
              <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>{s.n}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{s.label}</Text>
              <Text style={{ fontSize: 13, color: n ? c.accentInk : c.muted }}>{line}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.muted} />
          </Pressable>
        );
      })}
    </Screen>
  );
}

const st = StyleSheet.create({
  card: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
