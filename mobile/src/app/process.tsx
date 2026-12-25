import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useData } from "@/lib/data";
import { bankKey, processBoard } from "@/lib/work";
import { WEBSITE } from "@/lib/api";
import { Button, Card, Screen, Title } from "@/components/ui";
import { useColors } from "@/lib/theme";

/**
 * The Process tracker on a phone (the website's ProcessPhone): the steps top to bottom instead of side by side, each with
 * its banks. Steps you set on the website are used; a bank you haven't placed shows where your emails put it.
 */
export default function Process() {
  const c = useColors();
  const { contacts, processAt, syncing, refresh } = useData();
  const placed = Object.fromEntries(Object.entries(processAt).map(([k, v]) => [bankKey(k), v]));
  const steps = processBoard(contacts, placed);
  const [open, setOpen] = useState<Record<string, boolean>>({ networking: true, applied: true, first: true, superday: true, offer: true });
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub="Each firm's recruiting step, Watching to Offer">Process tracker</Title>
      {steps.map((s, i) => {
        const on = open[s.id] ?? false;
        return (
          <Card key={s.id}>
            <Pressable onPress={() => setOpen({ ...open, [s.id]: !on })} accessibilityRole="button" accessibilityState={{ expanded: on }} style={[st.head, { borderBottomColor: c.line, borderBottomWidth: on && s.banks.length ? StyleSheet.hairlineWidth : 0 }]}>
              <View style={[st.num, { backgroundColor: s.banks.length ? c.navy : c.line }]}>
                <Text style={{ color: s.banks.length ? "#fff" : c.muted, fontSize: 12, fontWeight: "700" }}>{i + 1}</Text>
              </View>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: c.ink }}>{s.label}</Text>
              <Text style={{ fontSize: 14, color: c.muted }}>{s.banks.length}</Text>
              <Ionicons name={on ? "chevron-up" : "chevron-down"} size={16} color={c.muted} />
            </Pressable>
            {on
              ? s.banks.map((b, j) => (
                  <View key={b.key} style={[st.bank, { borderBottomColor: c.line, borderBottomWidth: j === s.banks.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: b.talked ? c.accent : b.emailed ? c.blue : c.line2 }} />
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: "500", color: c.ink }} numberOfLines={1}>
                      {b.bank}
                    </Text>
                    <Text style={{ fontSize: 13, color: c.muted }}>{`${b.talked} talked · ${b.emailed} emailed`}</Text>
                  </View>
                ))
              : null}
          </Card>
        );
      })}
      <Button label="Move banks on the website" kind="secondary" icon="open-outline" onPress={() => Linking.openURL(`${WEBSITE}/process`)} />
    </Screen>
  );
}

const st = StyleSheet.create({
  head: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  bank: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
});
