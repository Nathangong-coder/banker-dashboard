import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth";
import { DataProvider } from "@/lib/data";
import { EmailFlowProvider } from "@/lib/emailFlow";
import { loadTheme, useColors, useScheme } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();

/** Signed out → only the login screen; signed in (or the sample data) → every page, each with the website's header + ☰ menu. */
function Root() {
  const { mode } = useAuth();
  const c = useColors();
  useEffect(() => {
    if (mode !== "loading") SplashScreen.hideAsync();
  }, [mode]);
  useEffect(() => {
    loadTheme();
  }, []);
  if (mode === "loading") return null;
  const inside = mode === "account" || mode === "demo";
  return (
    // Every page draws the website's header itself (components/AppHeader.tsx), so the stack shows none.
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: "fade" }}>
      <Stack.Protected guard={inside}>
        <Stack.Screen name="index" />
        <Stack.Screen name="pipeline" />
        <Stack.Screen name="outreach" />
        <Stack.Screen name="followups" />
        <Stack.Screen name="smart-reply" />
        <Stack.Screen name="thank-you" />
        <Stack.Screen name="session-email" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="owed" />
        <Stack.Screen name="sessions" />
        <Stack.Screen name="session/[id]" />
        <Stack.Screen name="process" />
        <Stack.Screen name="prep" />
        <Stack.Screen name="practice" />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="people" />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="chat-prep/[id]" />
        <Stack.Screen name="deck/[id]" />
        <Stack.Screen name="settings" />
      </Stack.Protected>
      <Stack.Protected guard={!inside}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useScheme();
  return (
    <SafeAreaProvider>
      <ThemeProvider value={scheme === "dark" ? DarkTheme : DefaultTheme}>
        <AuthProvider>
          <DataProvider>
            <EmailFlowProvider>
              <Root />
            </EmailFlowProvider>
          </DataProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
