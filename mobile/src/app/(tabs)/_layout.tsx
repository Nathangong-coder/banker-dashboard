import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useColors } from "@/lib/theme";

/** Four tabs, labels always shown (a bar of icons alone is a guessing game): Home, People, Prep, You. */
export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 13, fontWeight: "600" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color, size }) => <Ionicons name="home" color={String(color)} size={size} /> }} />
      <Tabs.Screen name="people" options={{ title: "People", tabBarIcon: ({ color, size }) => <Ionicons name="people" color={String(color)} size={size} /> }} />
      <Tabs.Screen name="prep" options={{ title: "Prep", tabBarIcon: ({ color, size }) => <Ionicons name="school" color={String(color)} size={size} /> }} />
      <Tabs.Screen name="you" options={{ title: "You", tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={String(color)} size={size} /> }} />
    </Tabs>
  );
}
