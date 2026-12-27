import { Linking, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useData } from "@/lib/data";
import { owedReplies } from "@/lib/reply";
import { Button, Card, Note, Row, Screen, Section, initialsOf, Title } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

/** A person, HubSpot-style: who they are, the three things you'd do from your phone, then what you know. */
export default function Person() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { contacts } = useData();
  const p = contacts.find((x) => x.id === id);
  if (!p) return <Screen edges={["bottom"]}><Note>This person isn&apos;t on this phone yet. Pull down on Home to refresh.</Note></Screen>;
  const linkedin = p.linkedin && /linkedin\.com\/in\//i.test(p.linkedin) ? p.linkedin : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${p.name} ${p.bank}`)}`;
  const chats = (p.chats ?? []).filter((h) => h.notes?.trim()).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Screen edges={["bottom"]}>
      <Title back sub={p.bank}>{p.name}</Title>
      <View style={{ alignItems: "center", gap: space.s, marginTop: space.s }}>
        <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: c.accentInk, fontSize: 28, fontWeight: "700" }}>{initialsOf(p.name)}</Text>
        </View>
        <Text accessibilityRole="header" style={[type.title, { color: c.ink, fontSize: 26, textAlign: "center" }]}>
          {p.name}
        </Text>
        <Text style={[type.body, { color: c.muted, textAlign: "center" }]}>{[p.position, p.bank, [p.region, p.team].filter((x) => x && x !== "Other").join(" ")].filter(Boolean).join(" · ")}</Text>
      </View>
      {owedReplies([p]).length ? <Button label="Write a reply" icon="sparkles-outline" onPress={() => router.push({ pathname: "/smart-reply", params: { id: p.id } })} /> : null}
      <Button label="Write a thank-you" kind={owedReplies([p]).length ? "secondary" : "primary"} icon="mail" onPress={() => router.push({ pathname: "/thank-you", params: { id: p.id } })} />
      <View style={{ flexDirection: "row", gap: space.s }}>
        <Button label="Prep" kind="secondary" icon="chatbubbles-outline" onPress={() => router.push(`/chat-prep/${p.id}`)} style={{ flex: 1 }} />
        <Button label="LinkedIn" kind="secondary" icon="logo-linkedin" onPress={() => Linking.openURL(linkedin)} style={{ flex: 1 }} />
      </View>
      <Section title="Contact">
        <Card>
          <Row title={p.email || "No email yet"} sub="Email" icon="mail-outline" onPress={p.email ? () => Linking.openURL(`mailto:${p.email}`) : undefined} />
          <Row title={p.call?.at ? new Date(p.call.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "No chat booked"} sub="Chat" icon="calendar-outline" last />
        </Card>
      </Section>
      {p.comment ? (
        <Section title="Your notes">
          <Note>{p.comment}</Note>
        </Section>
      ) : null}
      {chats.length ? (
        <Section title="Past chats">
          {chats.slice(0, 3).map((h) => (
            <Card key={h.id} style={{ padding: space.m, gap: 4 }}>
              <Text style={[type.label, { color: c.muted }]}>{new Date(h.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</Text>
              <Text style={[type.body, { color: c.ink2 }]}>{h.notes}</Text>
            </Card>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
