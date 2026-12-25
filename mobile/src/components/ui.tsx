import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { space, type, useColors } from "@/lib/theme";

/**
 * The app's few building blocks (HubSpot / Salesforce mobile: one big action per screen, record rows with a chevron,
 * quick actions as tiles). Everything you can press is at least 56 pt tall and says what it does in words.
 */
export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Screen({ children, scroll = true, edges = ["top"], refreshing, onRefresh }: { children: ReactNode; scroll?: boolean; edges?: ("top" | "bottom")[]; refreshing?: boolean; onRefresh?: () => void }) {
  const c = useColors();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ padding: space.m, paddingBottom: 48, gap: space.m }}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, padding: space.m, gap: space.m }}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      <Text accessibilityRole="header" style={[type.title, { color: c.ink }]}>
        {children}
      </Text>
      {sub ? <Text style={[type.small, { color: c.muted }]}>{sub}</Text> : null}
    </View>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.s }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 }}>
        <Text accessibilityRole="header" style={[type.label, { color: c.muted, fontSize: 15 }]}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/** A big action tile: icon, what it does, one short line under it. */
export function Tile({ icon, label, sub, onPress, tone = "accent", badge }: { icon: IconName; label: string; sub?: string; onPress: () => void; tone?: "accent" | "blue" | "amber" | "navy"; badge?: number }) {
  const c = useColors();
  const tint = { accent: [c.accentSoft, c.accent], blue: [c.blueSoft, c.blue], amber: [c.amberSoft, c.amber], navy: [c.blueSoft, c.navy] }[tone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}${badge ? `, ${badge} waiting` : ""}`}
      accessibilityHint={sub}
      style={({ pressed }) => [styles.tile, { backgroundColor: c.card, borderColor: c.line, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      <View style={[styles.tileIcon, { backgroundColor: tint[0] }]}>
        <Ionicons name={icon} size={30} color={tint[1]} />
      </View>
      <Text style={[type.h2, { color: c.ink, fontSize: 19 }]} numberOfLines={2}>
        {label}
      </Text>
      {sub ? (
        <Text style={[type.small, { color: c.muted }]} numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.accent }]}>
          <Text style={{ color: c.onAccent, fontWeight: "700", fontSize: 14 }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Button({ label, onPress, kind = "primary", icon, busy, disabled, style }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "ghost" | "danger"; icon?: IconName; busy?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const c = useColors();
  const bg = kind === "primary" ? c.accent : kind === "secondary" ? c.card : "transparent";
  const fg = kind === "primary" ? c.onAccent : kind === "danger" ? c.red : kind === "ghost" ? c.accentInk : c.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: kind === "secondary" ? c.line : "transparent", opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={22} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 18, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.card, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, overflow: "hidden" }, style]}>{children}</View>;
}

/** A record row: initials or an icon, two lines, a chevron (or your own right side). */
export function Row({ title, sub, onPress, icon, initials, right, last }: { title: string; sub?: string; onPress?: () => void; icon?: IconName; initials?: string; right?: ReactNode; last?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={sub ? `${title}, ${sub}` : title}
      style={({ pressed }) => [styles.row, { borderBottomColor: c.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, backgroundColor: pressed ? c.bg : "transparent" }]}
    >
      {initials !== undefined ? (
        <View style={[styles.avatar, { backgroundColor: c.accentSoft }]}>
          <Text style={{ color: c.accentInk, fontWeight: "700", fontSize: 16 }}>{initials}</Text>
        </View>
      ) : icon ? (
        <View style={[styles.avatar, { backgroundColor: c.bg }]}>
          <Ionicons name={icon} size={22} color={c.muted} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.body, { color: c.ink, fontWeight: "600" }]} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={[type.small, { color: c.muted }]} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={20} color={c.muted} /> : null)}
    </Pressable>
  );
}

export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[type.label, { color: c.ink2, fontSize: 15 }]}>{label}</Text>
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={label}
        accessibilityHint={hint}
        {...p}
        style={[
          styles.input,
          { color: c.ink, backgroundColor: c.card, borderColor: c.line, minHeight: p.multiline ? 120 : 56, textAlignVertical: p.multiline ? "top" : "center" },
          p.style,
        ]}
      />
      {hint ? <Text style={[type.small, { color: c.muted, fontSize: 14 }]}>{hint}</Text> : null}
    </View>
  );
}

/** One quiet line: an error in red, a note in muted, a success in green. */
export function Note({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "red" | "green" | "amber" }) {
  const c = useColors();
  const [bg, fg] = { muted: [c.card, c.muted], red: [c.redSoft, c.red], green: [c.accentSoft, c.accentInk], amber: [c.amberSoft, c.amber] }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 14, padding: 14 }}>
      <Text style={[type.small, { color: fg }]}>{children}</Text>
    </View>
  );
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const styles = StyleSheet.create({
  tile: { flex: 1, minHeight: 156, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, padding: 18, gap: 8 },
  tileIcon: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  badge: { position: "absolute", top: 14, right: 14, minWidth: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  button: { minHeight: 56, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20 },
  row: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 },
});

/** A two-option picker (Together / Separate): big targets, the picked one in the accent. */
export function Choices<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string; hint?: string }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 10 }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            accessibilityHint={o.hint}
            style={{ flex: 1, minHeight: 52, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.card, padding: 12, gap: 2, justifyContent: "center" }}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: on ? c.accentInk : c.ink }}>{o.label}</Text>
            {o.hint ? <Text style={[type.small, { color: c.muted }]}>{o.hint}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Smart reply, not built yet: shown so you know it's coming, never pressable. */
export function ComingSoon({ icon, label, sub }: { icon: IconName; label: string; sub: string }) {
  const c = useColors();
  return (
    <View accessibilityLabel={`${label}, coming soon`} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 18, borderWidth: 1, borderStyle: "dashed", borderColor: c.line }}>
      <Ionicons name={icon} size={26} color={c.muted} />
      <View style={{ flex: 1 }}>
        <Text style={[type.h2, { color: c.ink, fontSize: 17 }]}>{label}</Text>
        <Text style={[type.small, { color: c.muted }]}>{sub}</Text>
      </View>
      <Text style={{ fontSize: 13, fontWeight: "600", color: c.muted, backgroundColor: c.bg, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}>Coming soon</Text>
    </View>
  );
}
