import { useState } from "react";
import { router } from "expo-router";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { owedThanks, sessionFollowUps, sessionName } from "@/lib/compose";
import { owedReplies } from "@/lib/reply";
import { EMAIL_FLOWS, useEmailFlow } from "@/lib/emailFlow";
import { Card, Choices, Empty, LinkRow, Note, Row, Screen, Section, Tile, TileGrid, Title } from "@/components/ui";

const when = (at: string) => {
  const d = new Date(at);
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};
const greeting = (h: number) => (h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

/**
 * Home, the website's PhoneHome word for word: the tiles for what you do on the go, Smart reply (who's waiting on an answer), who's
 * owed a thank-you, who you met at an info session, what's coming up, then the Together / Separate picker.
 */
export default function Home() {
  const { user } = useAuth();
  const { contacts, sessions, profile, syncing, error, refresh } = useData();
  const { flow, setFlow } = useEmailFlow();
  const together = flow === "together";
  const [now] = useState(() => Date.now());
  const owed = owedThanks(contacts, now);
  const met = sessionFollowUps(sessions, contacts, now);
  const waiting = owedReplies(contacts).length;
  const toReview = sessions.reduce((n, x) => n + (x.pending?.length ?? 0), 0);
  const first = (profile.name || user?.name || "").split(" ")[0];
  const soon = now + 14 * 86_400_000;
  const coming = [
    ...contacts.filter((c) => c.call?.at && Date.parse(c.call.at) > now && Date.parse(c.call.at) < soon).map((c) => ({ key: `c:${c.id}`, at: c.call!.at, title: `Chat with ${c.name}`, sub: c.bank, go: () => router.push(`/chat-prep/${c.id}`) })),
    ...sessions.filter((s) => Date.parse(s.start) > now && Date.parse(s.start) < soon).map((s) => ({ key: `s:${s.id}`, at: s.start, title: sessionName(s), sub: "Info session", go: () => router.push(`/session/${s.id}`) })),
  ]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, 5);
  const sessionHref = (sid: string, i: number) => ({ pathname: together ? "/thank-you" : "/session-email", params: { session: sid, person: String(i) } }) as const;

  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title>{`${greeting(new Date(now).getHours())}${first ? `, ${first}` : ""}`}</Title>
      {error ? <Note tone="amber">{`Couldn't refresh: ${error} Showing what's saved on this phone.`}</Note> : null}
      <TileGrid>
        {[
          together ? (
            <Tile key="ty" icon="heart-outline" label="Thank-you email" sub="After a coffee chat or an info session" badge={owed.length + met.length} onPress={() => router.push("/thank-you")} />
          ) : (
            <Tile key="ty" icon="heart-outline" label="Thank-you email" sub="After a coffee chat or call" badge={owed.length} onPress={() => router.push("/thank-you")} />
          ),
          ...(together ? [] : [<Tile key="se" icon="easel-outline" label="Info session email" sub="To someone you met there" badge={met.length} onPress={() => router.push("/session-email")} />]),
          <Tile key="inv" icon="calendar-outline" label="Calendar invite" sub="Set up a coffee chat" onPress={() => router.push("/invite")} />,
          <Tile key="notes" icon="create-outline" label="Info session notes" sub="Who you met, what they said" badge={toReview} onPress={() => router.push("/sessions")} />,
          <Tile key="prep" icon="cafe-outline" label="Prep for a chat" sub="Brief and questions" onPress={() => router.push("/prep")} />,
          <Tile key="int" icon="layers-outline" label="Interview prep" sub="Flashcards to practice" onPress={() => router.push("/practice")} />,
        ]}
      </TileGrid>
      <Card>
        <Row icon="sparkles-outline" title="Smart reply" sub={waiting ? `${waiting} ${waiting === 1 ? "person is" : "people are"} waiting on your answer` : "A draft answer to someone who wrote back"} onPress={() => router.push("/smart-reply")} last />
      </Card>

      <Section title="Owed a thank-you">
        {owed.length ? (
          <Card>
            {owed.slice(0, 6).map((c, i, a) => (
              <Row key={c.id} title={c.name} sub={`${c.bank} · Thank-you not sent yet`} action="Write" onPress={() => router.push({ pathname: "/thank-you", params: { id: c.id } })} last={i === a.length - 1} />
            ))}
          </Card>
        ) : (
          <Empty>Nobody right now. After your next chat, they&apos;ll show up here.</Empty>
        )}
      </Section>

      {met.length ? (
        <Section title="Met at an info session, not emailed yet">
          <Card>
            {met.slice(0, 6).map(({ s, p, i }, j, a) => (
              <Row key={`${s.id}:${i}`} title={p.name} sub={sessionName(s)} action="Write" onPress={() => router.push(sessionHref(s.id, i))} last={j === a.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}

      <Section title="Coming up">
        {coming.length ? (
          <Card>
            {coming.map((x, i, a) => (
              <Row key={x.key} icon="calendar-clear-outline" title={x.title} sub={`${when(x.at)} · ${x.sub}`} onPress={x.go} last={i === a.length - 1} />
            ))}
          </Card>
        ) : (
          <Empty>No chats or info sessions in the next two weeks.</Empty>
        )}
      </Section>

      <LinkRow label="Where every step stands" onPress={() => router.push("/pipeline")} />

      <Section title="Thank-you & info session emails">
        <Choices value={flow} options={EMAIL_FLOWS.map((f) => ({ id: f.id, label: f.label }))} onChange={setFlow} />
      </Section>
    </Screen>
  );
}
