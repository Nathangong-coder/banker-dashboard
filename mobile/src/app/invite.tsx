import { useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { inviteText } from "@/lib/compose";
import type { Contact } from "@/lib/types";
import { Button, Card, Field, Note, Row, Screen, Section, Title, initialsOf } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

/**
 * A coffee-chat invite in the owner's format ("Nathan <> Rohan Coffee Chat" / "Nathan (425-…) to call Rohan (415-…) at
 * 2:30 PM PT"), 30 minutes, on your Google Calendar with them as a guest (/api/mobile/invite). Who → when → check → send.
 */
const DAY = 86_400_000;
const TIMES = ["9:00 AM", "9:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM", "12:00 PM", "12:30 PM", "1:00 PM", "1:30 PM", "2:00 PM", "2:30 PM", "3:00 PM", "3:30 PM", "4:00 PM", "4:30 PM", "5:00 PM", "5:30 PM", "6:00 PM"];

function at(day: Date, time: string) {
  const m = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(time.trim());
  if (!m) return null;
  const h = (Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0);
  const d = new Date(day);
  d.setHours(h, Number(m[2]), 0, 0);
  return d;
}

export default function Invite() {
  const c = useColors();
  const { mode } = useAuth();
  const { contacts, profile } = useData();
  const params = useLocalSearchParams<{ id?: string; at?: string }>();
  // The time you just agreed to (Smart reply): filled in, you still press Send.
  const [agreed] = useState(() => (params.at && Date.parse(params.at) > Date.now() ? new Date(params.at) : null));
  const [who, setWho] = useState<Contact | null>(() => contacts.find((x) => x.id === params.id) ?? null);
  const [email, setEmail] = useState(who?.email ?? "");
  const [phone, setPhone] = useState(typeof who?.phone === "string" ? who.phone : "");
  const [search, setSearch] = useState("");
  const [today] = useState(() => Date.now());
  const days = useMemo(() => {
    const out: Date[] = agreed ? [new Date(agreed.toDateString())] : [];
    for (let t = today + DAY; out.length < 7; t += DAY) {
      const d = new Date(t);
      if (d.getDay() % 6 && d.toDateString() !== agreed?.toDateString()) out.push(new Date(d.toDateString()));
    }
    return out;
  }, [today, agreed]);
  const [day, setDay] = useState(0);
  const [time, setTime] = useState(() => agreed?.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ") ?? "2:30 PM");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // People who replied and have no chat booked come first (scheduling.ts#repliedToSchedule on the website).
  const ready = contacts.filter((x) => (x.status === "replied" || x.repliedAt) && !x.call).slice(0, 6);
  const matches = search.trim() ? contacts.filter((x) => `${x.name} ${x.bank}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8) : [];
  const start = at(days[day], time);
  const text = who && start ? inviteText({ myName: profile.name, myPhone: profile.phone, theirName: who.name, theirPhone: phone, at: start }) : null;
  const pick = (x: Contact) => (setWho(x), setEmail(x.email ?? ""), setPhone(typeof x.phone === "string" ? x.phone : ""), setSearch(""));

  const send = async () => {
    if (!who || !start || !text) return setError("Pick a time like 2:30 PM.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("Add their email address first.");
    if (start.getTime() < new Date().getTime()) return setError("That time has passed. Pick a later one.");
    setBusy(true);
    setError(null);
    try {
      if (mode === "demo") return setDone("https://calendar.google.com");
      const r = await api<{ url: string }>("/api/mobile/invite", { body: { email: email.trim(), title: text.title, description: text.description, start: start.toISOString(), minutes: 30, notify: true } });
      setDone(r.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Screen>
        <View style={{ alignItems: "center", gap: space.m, marginTop: 24 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="checkmark" size={48} color={c.accent} />
          </View>
          <Text accessibilityRole="header" style={[type.title, { color: c.ink, textAlign: "center" }]}>
            Invite sent
          </Text>
          <Text style={[type.body, { color: c.muted, textAlign: "center" }]}>{`${text?.title}, ${start?.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. Google emailed ${who?.name.split(" ")[0]} the invite.`}</Text>
        </View>
        {mode === "demo" ? <Note>Sample data: nothing was put on your calendar.</Note> : null}
        <Button label="Open Google Calendar" icon="open-outline" onPress={() => Linking.openURL(done)} />
        <Button label="Done" kind="ghost" onPress={() => router.back()} />
      </Screen>
    );

  return (
    <Screen>
      <Title back sub="Put a coffee chat on your calendar and invite them">Calendar invite</Title>
      <Section title="1 · Who is it with?">
        {who ? (
          <Card>
            <Row title={who.name} sub={who.bank} initials={initialsOf(who.name)} right={<Text style={{ color: c.accentInk, fontWeight: "700", fontSize: 16 }}>Change</Text>} onPress={() => setWho(null)} />
          </Card>
        ) : (
          <View style={{ gap: space.s }}>
            {ready.length ? (
              <Card>
                {ready.map((p, i, a) => (
                  <Row key={p.id} title={p.name} sub={`${p.bank} · replied, no chat booked`} initials={initialsOf(p.name)} onPress={() => pick(p)} last={i === a.length - 1} />
                ))}
              </Card>
            ) : null}
            <Field label="Search everyone" placeholder="Name or firm" value={search} onChangeText={setSearch} autoCorrect={false} />
            {matches.length ? (
              <Card>
                {matches.map((p, i, a) => (
                  <Row key={p.id} title={p.name} sub={p.bank} initials={initialsOf(p.name)} onPress={() => pick(p)} last={i === a.length - 1} />
                ))}
              </Card>
            ) : null}
          </View>
        )}
      </Section>

      {who ? (
        <>
          <Section title="2 · When?">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {days.map((d, i) => (
                <Chip key={i} on={i === day} label={d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} onPress={() => setDay(i)} />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {TIMES.map((t) => (
                <Chip key={t} on={t === time} label={t} onPress={() => setTime(t)} />
              ))}
            </ScrollView>
            <Text style={[type.small, { color: c.muted }]}>30 minutes, in your time zone.</Text>
          </Section>
          <Section title="3 · Their details">
            <Field label="Their email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="name@firm.com" />
            <Field label="Their phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="415-555-0100" />
          </Section>
          {text ? (
            <Section title="4 · Check the invite">
              <Card style={{ padding: 16, gap: 6 }}>
                <Text style={[type.h2, { color: c.ink, fontSize: 17 }]}>{text.title}</Text>
                <Text style={[type.body, { color: c.ink2 }]}>{text.description}</Text>
              </Card>
            </Section>
          ) : null}
          {error ? <Note tone="red">{error}</Note> : null}
          <Button label="Send invite" icon="calendar" onPress={send} busy={busy} />
          <Text style={[type.small, { color: c.muted, textAlign: "center" }]}>Google emails them the invite.</Text>
        </>
      ) : null}
    </Screen>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: "center", borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.card }}>
      <Text style={{ fontSize: 15, fontWeight: "600", color: on ? c.accentInk : c.ink }}>{label}</Text>
    </Pressable>
  );
}
