import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useData } from "@/lib/data";
import { coldSections, dueCount, followUpDue, type DeskGroup } from "@/lib/work";
import { Card, Count, Empty, Row, Screen, Title } from "@/components/ui";
import { useColors } from "@/lib/theme";

/**
 * Follow-ups due (the website's Cold outreach, coldSections.ts): sections Talking / Waiting on replies / Gone quiet, a row
 * per bank · office · team with "N due", opening to the people there. Drafting follow-ups stays on the website.
 */
export default function Followups() {
  const c = useColors();
  const { contacts, syncing, refresh } = useData();
  const [now] = useState(() => Date.now());
  const sections = coldSections(contacts, now);
  const due = dueCount(contacts, now);
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub={due ? `${due} follow-up${due === 1 ? "" : "s"} due. Draft and schedule them on the website.` : "Nothing due right now."}>Follow-ups due</Title>
      {sections.every((s) => !s.groups.length) ? <Empty>Nobody emailed yet. First emails start on Outreach home.</Empty> : null}
      {sections.map((s) =>
        s.groups.length ? (
          <Card key={s.id}>
            <SectionHead title={s.title} tone={s.tone} count={`${s.groups.length} ${s.groups.length === 1 ? "office" : "offices"}`} due={s.groups.reduce((n, g) => n + g.due, 0)} line={s.line} folded={s.id === "quiet"}>
              {s.groups.map((g, i) => (
                <Group key={g.key} g={g} now={now} last={i === s.groups.length - 1} />
              ))}
            </SectionHead>
          </Card>
        ) : null,
      )}
    </Screen>
  );
}

function SectionHead({ title, tone, count, due: d, line, folded, children }: { title: string; tone: "green" | "blue" | "muted"; count: string; due: number; line: string; folded?: boolean; children: ReactNode }) {
    const c = useColors();
    const [open, setOpen] = useState(!folded);
    const dot = tone === "green" ? c.accent : tone === "blue" ? c.blue : c.muted;
    return (
      <>
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={[st.head, { borderBottomColor: c.line, borderBottomWidth: open ? StyleSheet.hairlineWidth : 0 }]}>
          <Ionicons name={open ? "chevron-down" : "chevron-forward"} size={16} color={c.muted} style={{ marginTop: 3 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
              <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{title}</Text>
              <Text style={{ fontSize: 13.5, color: c.muted }}>{count}</Text>
              {d ? <Text style={{ fontSize: 13.5, color: c.red }}>{`· ${d} follow-up${d === 1 ? "" : "s"} due`}</Text> : null}
            </View>
            <Text style={{ fontSize: 13, color: c.muted }}>{line}</Text>
          </View>
        </Pressable>
        {open ? children : null}
      </>
    );
}

function Group({ g, now, last }: { g: DeskGroup; now: number; last: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${g.bank} ${g.desk}${g.due ? `, ${g.due} due` : ""}`} style={({ pressed }) => [st.group, { backgroundColor: pressed ? c.bg : "transparent" }]}>
        <Ionicons name={open ? "chevron-down" : "chevron-forward"} size={16} color={c.muted} />
        <Text style={{ flex: 1, fontSize: 15, color: c.ink }} numberOfLines={1}>
          <Text style={{ fontWeight: "600" }}>{g.bank}</Text>
          <Text style={{ color: c.muted, fontSize: 13.5 }}>{g.desk ? `  ${g.desk}` : ""}</Text>
        </Text>
        {g.due ? <Count n={g.due} label="due" tone="red" /> : null}
      </Pressable>
      {open
        ? g.people.map((p) => {
            const f = followUpDue(p, now);
            const sub = f ? `Follow-up #${f.step} ${f.due ? (f.late ? `· ${f.late} day${f.late === 1 ? "" : "s"} late` : "· due") : `· draft ahead (day ${f.days})`}` : p.status === "replied" || p.repliedAt ? "Replied" : p.status === "ignored" ? "Moved on" : "Waiting on a reply";
            return <Row key={p.id} title={p.name} sub={`${p.position ? `${p.position} · ` : ""}${sub}`} onPress={() => router.push(`/person/${p.id}`)} last />;
          })
        : null}
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  group: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 },
});
