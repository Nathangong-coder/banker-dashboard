import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, usePathname } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/data";
import { useEmailFlow } from "@/lib/emailFlow";
import { STEPS, type NavPage } from "@/lib/nav";
import { dueCount, owedItems } from "@/lib/work";
import { WEBSITE } from "@/lib/api";
import { toggleTheme, useColors, useScheme } from "@/lib/theme";

/** The website's phone header (Shell + AppNav#MobileMenu): ☰, logo, search, light / dark, you; the demo bar under it. */
export function AppHeader() {
  const c = useColors();
  const scheme = useScheme();
  const { mode, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <>
      <View style={[s.bar, { backgroundColor: c.card, borderBottomColor: c.line }]}>
        <IconButton icon="menu" label="Menu" onPress={() => setOpen(true)} />
        <Pressable onPress={() => router.navigate("/")} accessibilityRole="link" accessibilityLabel="Coverage home" style={[s.logo, { backgroundColor: c.navy }]}>
          <Ionicons name="trending-up" size={18} color="#fff" />
          <View style={[s.dot, { backgroundColor: "#2fbf8a" }]} />
        </Pressable>
        <Pressable onPress={() => router.navigate("/people")} accessibilityRole="search" accessibilityLabel="Search people and banks" style={[s.search, { borderColor: c.line2, backgroundColor: c.card }]}>
          <Ionicons name="search" size={16} color={c.muted} />
          <Text style={{ color: c.muted, fontSize: 15 }} numberOfLines={1}>
            Search people, banks
          </Text>
        </Pressable>
        <IconButton icon={scheme === "dark" ? "sunny-outline" : "moon-outline"} label={scheme === "dark" ? "Light mode" : "Dark mode"} onPress={() => toggleTheme(scheme)} />
        <IconButton icon="person-outline" label="You and settings" onPress={() => router.navigate("/settings")} />
      </View>
      {mode === "demo" ? (
        <View style={{ backgroundColor: c.accentSoft, paddingHorizontal: 16, paddingVertical: 10, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
          <Text style={{ fontSize: 13.5, color: c.accentInk }}>
            <Text style={{ fontWeight: "700" }}>Demo</Text> · made-up bankers, jobs and chats. Nothing you do here is saved.
          </Text>
          <Text onPress={signOut} accessibilityRole="link" style={{ fontSize: 13.5, fontWeight: "600", color: c.accentInk, textDecorationLine: "underline" }}>
            Sign in with Google to set up your own
          </Text>
        </View>
      ) : null}
      <Menu open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function IconButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={({ pressed }) => [s.icon, { opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={22} color={c.ink2} />
    </Pressable>
  );
}

/** ☰: Home, Pipeline, the 6 steps with their phone pages and counts, Settings & more, light / dark, sign in / out. */
function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useColors();
  const path = usePathname();
  const scheme = useScheme();
  const { mode, signOut } = useAuth();
  const { contacts, sessions } = useData();
  const { flow } = useEmailFlow();
  const badges = { due: dueCount(contacts), owed: owedItems(contacts, sessions).all.length, sessions: sessions.reduce((n, x) => n + (x.pending?.length ?? 0), 0) };
  const go = (href: string, web?: boolean) => {
    onClose();
    if (web) return Linking.openURL(`${WEBSITE}${href}`);
    router.navigate(href as never);
  };
  const item = ({ href, label, icon, badge, web, top }: NavPage & { top?: boolean }) => {
    const on = path === href.split("?")[0];
    const n = badge ? badges[badge] : 0;
    return (
      <Pressable key={href} onPress={() => go(href, web)} accessibilityRole="link" accessibilityState={{ selected: on }} style={({ pressed }) => [s.item, { paddingLeft: top ? 16 : 64, backgroundColor: on ? c.accentSoft : pressed ? c.bg : "transparent" }]}>
        {top ? <Ionicons name={icon} size={20} color={on ? c.accentInk : c.ink2} /> : null}
        <Text style={{ flex: 1, fontSize: 16, color: on ? c.accentInk : c.ink, fontWeight: on ? "600" : "400" }}>{label}</Text>
        {web ? <Ionicons name="open-outline" size={16} color={c.muted} /> : null}
        {n ? (
          <View style={[s.count, { backgroundColor: c.accent }]}>
            <Text style={{ color: c.onAccent, fontSize: 12, fontWeight: "600" }}>{n}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: "row" }}>
        <SafeAreaView edges={["top", "bottom"]} style={[s.drawer, { backgroundColor: c.card }]}>
          <View style={[s.drawerHead, { borderBottomColor: c.line }]}>
            <Text style={{ fontSize: 17, fontWeight: "600", color: c.ink }}>Coverage</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" hitSlop={8} style={s.icon}>
              <Ionicons name="close" size={24} color={c.ink2} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            {item({ href: "/", label: "Home", icon: "home-outline", top: true })}
            {item({ href: "/pipeline", label: "Pipeline", icon: "grid-outline", top: true })}
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 6 }} />
            <Text style={{ fontSize: 13, color: c.muted, paddingHorizontal: 16, paddingVertical: 8 }}>Process</Text>
            {STEPS.map((st) => (
              <View key={st.n}>
                <Pressable onPress={() => go(st.pages[0].href, st.pages[0].web)} accessibilityRole="link" accessibilityHint={st.job} style={({ pressed }) => [s.step, { backgroundColor: pressed ? c.bg : "transparent" }]}>
                  <View style={[s.num, { backgroundColor: c.navy }]}>
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>{st.n}</Text>
                  </View>
                  <Text style={{ fontSize: 16, fontWeight: "500", color: c.ink }}>{st.label}</Text>
                </Pressable>
                {st.pages
                  .filter((p) => !(p.separateOnly && flow === "together"))
                  .map((p) => item(p))}
              </View>
            ))}
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 6 }} />
            {item({ href: "/settings", label: "Settings & more", icon: "settings-outline", top: true })}
            <Pressable onPress={() => toggleTheme(scheme)} accessibilityRole="button" style={({ pressed }) => [s.item, { paddingLeft: 16, backgroundColor: pressed ? c.bg : "transparent" }]}>
              <Ionicons name={scheme === "dark" ? "sunny-outline" : "moon-outline"} size={20} color={c.ink2} />
              <Text style={{ fontSize: 16, color: c.ink }}>{scheme === "dark" ? "Light mode" : "Dark mode"}</Text>
            </Pressable>
            <Pressable onPress={() => (onClose(), signOut())} accessibilityRole="button" style={({ pressed }) => [s.item, { paddingLeft: 16, backgroundColor: pressed ? c.bg : "transparent" }]}>
              <Ionicons name={mode === "demo" ? "log-in-outline" : "log-out-outline"} size={20} color={c.ink2} />
              <Text style={{ fontSize: 16, color: c.ink }}>{mode === "demo" ? "Sign in" : "Sign out"}</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
        <Pressable onPress={onClose} accessibilityLabel="Close menu" style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bar: { height: 56, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  logo: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center", marginHorizontal: 2 },
  dot: { position: "absolute", top: 5, right: 5, width: 6, height: 6, borderRadius: 3 },
  search: { flex: 1, height: 38, borderWidth: 1, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10 },
  drawer: { width: "82%", maxWidth: 360 },
  drawerHead: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 16, paddingRight: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  item: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 14, paddingRight: 16 },
  step: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16 },
  num: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  count: { minWidth: 26, height: 22, borderRadius: 5, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
});
