import { Linking } from "react-native";
import { useData } from "@/lib/data";
import { outreachBanks } from "@/lib/work";
import { WEBSITE } from "@/lib/api";
import { Button, Card, Count, Empty, Note, Row, Screen, Section, Title } from "@/components/ui";

/**
 * Outreach home (the website's /outreach, first emails): banks by where they stand. Finding people and drafting run on
 * the computer (the Chrome extension and the Gmail drafts), so the phone shows the board and links there.
 */
export default function Outreach() {
  const { contacts, syncing, refresh } = useData();
  const sections = outreachBanks(contacts);
  return (
    <Screen refreshing={syncing} onRefresh={refresh}>
      <Title sub="Firms missing people: find, draft and schedule first emails">Outreach home</Title>
      <Note>Finding people and writing first emails happen on your computer. Here you can see where each bank stands.</Note>
      {!contacts.length ? <Empty>No banks yet. Add people on the Coverage website.</Empty> : null}
      {sections.map((s) =>
        s.rows.length ? (
          <Section key={s.id} title={`${s.title} · ${s.rows.length}`}>
            <Card>
              {s.rows.map((r, i, a) => (
                <Row
                  key={r.bank}
                  title={r.bank}
                  sub={`${[...r.desks].join(", ")} · ${r.found} found · ${r.emailed} emailed${r.noEmail ? ` · ${r.noEmail} need an email` : ""}`}
                  right={s.id === "ready" ? <Count n={r.ready} label="ready" tone="accent" /> : s.id === "email" ? <Count n={r.noEmail} label="no email" /> : null}
                  last={i === a.length - 1}
                />
              ))}
            </Card>
          </Section>
        ) : null,
      )}
      <Button label="Open Outreach on the website" kind="secondary" icon="open-outline" onPress={() => Linking.openURL(`${WEBSITE}/outreach`)} />
    </Screen>
  );
}
