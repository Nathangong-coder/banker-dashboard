import { useState } from "react";
import { Linking } from "react-native";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { WEBSITE } from "@/lib/api";
import { Button, Card, Choices, Note, Row, Screen, Section, Title } from "@/components/ui";
import { EMAIL_FLOWS, useEmailFlow } from "@/lib/emailFlow";

/** You: the account, when the phone last read it, the website, sign out, delete the account (two taps, stated plainly). */
export default function You() {
  const { user, mode, signOut, deleteAccount } = useAuth();
  const { contacts, sessions, syncing, error, refresh } = useData();
  const { flow, setFlow } = useEmailFlow();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <Screen>
      <Title sub={user?.email}>Settings & more</Title>
      <Note>Templates, outreach rules and the spreadsheet are easier on a computer: open the Coverage website.</Note>
      {mode === "demo" ? <Note>You&apos;re looking at sample data. Sign in to use your own account.</Note> : null}
      <Section title="Your account">
        <Card>
          <Row title={`${contacts.length} people · ${sessions.length} info sessions`} sub={syncing ? "Refreshing…" : error ? `Couldn't refresh: ${error}` : "Up to date with the website"} icon="sync-outline" onPress={mode === "account" ? refresh : undefined} />
          <Row title="Open the Coverage website" sub="Templates, your spreadsheet, outreach and settings" icon="globe-outline" onPress={() => Linking.openURL(WEBSITE)} />
          <Row title="Privacy" sub="What Coverage keeps and why" icon="shield-checkmark-outline" onPress={() => Linking.openURL(`${WEBSITE}/privacy`)} last />
        </Card>
      </Section>
      <Section title="Thank-you & info session emails">
        <Choices value={flow} options={EMAIL_FLOWS} onChange={setFlow} />
      </Section>
      <Button label={mode === "demo" ? "Leave sample data" : "Sign out"} kind="secondary" icon="log-out-outline" onPress={signOut} />
      {mode === "account" ? (
        confirm ? (
          <Card style={{ padding: 16, gap: 12 }}>
            <Note tone="red">This deletes your Coverage account for good: your people, notes, files and settings, on the website too. Your Gmail and your spreadsheet file aren&apos;t touched.</Note>
            {failed ? <Note tone="red">{failed}</Note> : null}
            <Button
              label="Delete everything"
              kind="danger"
              icon="trash-outline"
              busy={busy}
              onPress={async () => {
                setBusy(true);
                setFailed(null);
                try {
                  await deleteAccount();
                } catch (e) {
                  setFailed((e as Error).message);
                  setBusy(false);
                }
              }}
            />
            <Button label="Keep my account" kind="secondary" onPress={() => setConfirm(false)} />
          </Card>
        ) : (
          <Button label="Delete my account" kind="ghost" onPress={() => setConfirm(true)} />
        )
      ) : null}
    </Screen>
  );
}
