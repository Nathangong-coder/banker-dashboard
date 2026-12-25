import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth";
import { DataProvider } from "@/lib/data";
import { EmailFlowProvider } from "@/lib/emailFlow";
import { useColors } from "@/lib/theme";

SplashScreen.preventAutoHideAsync();

/** Signed out → only the login screen; signed in (or the sample data) → the tabs and the screens they open. */
function Root() {
  const { mode } = useAuth();
  const c = useColors();
  useEffect(() => {
    if (mode !== "loading") SplashScreen.hideAsync();
  }, [mode]);
  if (mode === "loading") return null;
  const inside = mode === "account" || mode === "demo";
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.accentInk, headerTitleStyle: { color: c.ink }, contentStyle: { backgroundColor: c.bg }, headerBackButtonDisplayMode: "minimal" }}>
      <Stack.Protected guard={inside}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="thank-you" options={{ title: "Thank-you email", presentation: "modal" }} />
        <Stack.Screen name="session-email" options={{ title: "Info session email", presentation: "modal" }} />
        <Stack.Screen name="invite" options={{ title: "Calendar invite", presentation: "modal" }} />
        <Stack.Screen name="sessions" options={{ title: "Info sessions" }} />
        <Stack.Screen name="session/[id]" options={{ title: "Info session" }} />
        <Stack.Screen name="person/[id]" options={{ title: "" }} />
        <Stack.Screen name="chat-prep/[id]" options={{ title: "Prep for the chat" }} />
        <Stack.Screen name="deck/[id]" options={{ title: "Practice" }} />
      </Stack.Protected>
      <Stack.Protected guard={!inside}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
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
