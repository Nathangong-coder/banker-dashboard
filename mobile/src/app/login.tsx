import { useState } from "react";
import { Image, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { API_URL } from "@/lib/api";
import { Button, Field, Note } from "@/components/ui";
import { space, type, useColors } from "@/lib/theme";

const LOCAL = /\/\/(127\.0\.0\.1|localhost)[:/]/.test(API_URL);

/**
 * One screen, one job: sign in with the Google account you use on the website. The sample data is there for anyone
 * who wants to look first. A local server (developing) also offers its test login.
 */
export default function Login() {
  const c = useColors();
  const { signIn, tryDemo, devSignIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devEmail, setDevEmail] = useState("phone-test@example.com");
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1, padding: space.l, justifyContent: "space-between" }}>
        <View style={{ marginTop: 48, gap: space.m }}>
          <Image source={require("@/assets/images/icon.png")} style={{ width: 72, height: 72, borderRadius: 18 }} accessibilityIgnoresInvertColors />
          <Text accessibilityRole="header" style={[type.title, { color: c.ink, fontSize: 34 }]}>
            Coverage
          </Text>
          <Text style={[type.body, { color: c.ink2, fontSize: 19, lineHeight: 27 }]}>Thank-you emails, info session notes and interview prep, right after the conversation.</Text>
        </View>
        <View style={{ gap: space.m, marginBottom: 12 }}>
          {error ? <Note tone="red">{error}</Note> : null}
          <Button label="Continue with Google" icon="logo-google" onPress={() => run(signIn)} busy={busy} />
          <Button label="Look around with sample data" kind="secondary" onPress={tryDemo} disabled={busy} />
          {LOCAL ? (
            <View style={{ gap: space.s, marginTop: space.s }}>
              <Field label="Test login (local server)" value={devEmail} onChangeText={setDevEmail} autoCapitalize="none" keyboardType="email-address" />
              <Button label="Sign in for testing" kind="ghost" onPress={() => run(() => devSignIn(devEmail))} disabled={busy} />
            </View>
          ) : null}
          <Text style={[type.small, { color: c.muted, textAlign: "center" }]}>Same account as the Coverage website. Nothing is sent without you.</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}
