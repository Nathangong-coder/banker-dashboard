import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { radius, space, type, useColors } from "@/lib/theme";
import { AppHeader } from "./AppHeader";

/**
 * The app's building blocks, drawn like the phone website (owner, 2026-12-25: "the app should look extremely similar
 * to the mobile website"): the website's header + ☰ menu on every page, 24 px page titles, 13 px muted section labels,
 * white lists with hairline dividers, a 2-column tile grid on Home, 44 pt targets.
 */
export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Screen({ children, scroll = true, refreshing, onRefresh, header = true }: { children: ReactNode; scroll?: boolean; edges?: ("top" | "bottom")[]; refreshing?: boolean; onRefresh?: () => void; header?: boolean }) {
  const c = useColors();
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: header ? c.card : c.bg }}>
      {header ? <AppHeader /> : null}
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={{ padding: space.m, paddingBottom: 56, gap: space.l }}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, padding: space.m, gap: space.l }}>{children}</View>
        )}
      </View>
    </SafeAreaView>
  );
}

/** A page title like the website's (24 px bold), with a back arrow inside flows and one muted line under it. */
export function Title({ children, sub, back }: { children: ReactNode; sub?: string; back?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {back ? (
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={{ width: 40, height: 44, marginLeft: -8, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="arrow-back" size={22} color={c.muted} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text accessibilityRole="header" style={[type.title, { color: c.ink }]}>
          {children}
        </Text>
        {sub ? <Text style={[type.small, { color: c.muted }]}>{sub}</Text> : null}
      </View>
    </View>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.s }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text accessibilityRole="header" style={[type.label, { color: c.muted }]}>
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/** A Home tile like the website's: soft icon square top-left, a count top-right, title + one line at the bottom. */
export function Tile({ icon, label, sub, onPress, badge }: { icon: IconName; label: string; sub?: string; onPress: () => void; tone?: string; badge?: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}${badge ? `, ${badge} waiting` : ""}`}
      accessibilityHint={sub}
      style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? c.bg : c.card, borderColor: c.line }]}
    >
      <View style={[styles.tileIcon, { backgroundColor: c.accentSoft }]}>
        <Ionicons name={icon} size={22} color={c.accentInk} />
      </View>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 16, lineHeight: 19, fontWeight: "600", color: c.ink }} numberOfLines={2}>
          {label}
        </Text>
        {sub ? (
          <Text style={{ fontSize: 12.5, lineHeight: 16, color: c.muted }} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.accent }]}>
          <Text style={{ color: c.onAccent, fontWeight: "600", fontSize: 12 }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Two tiles per row, like the website's grid; an odd one out keeps its half width. */
export function TileGrid({ children }: { children: ReactNode[] }) {
  const rows: ReactNode[][] = [];
  children.forEach((t, i) => (i % 2 ? rows[rows.length - 1].push(t) : rows.push([t])));
  return (
    <View style={{ gap: 12 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12 }}>
          {r}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

export function Button({ label, onPress, kind = "primary", icon, busy, disabled, style }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "ghost" | "danger"; icon?: IconName; busy?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const c = useColors();
  const bg = kind === "primary" ? c.accent : kind === "secondary" ? c.card : "transparent";
  const fg = kind === "primary" ? c.onAccent : kind === "danger" ? c.red : kind === "ghost" ? c.accentInk : c.accentInk;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, borderColor: kind === "secondary" ? c.line2 : "transparent", opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.card, borderRadius: radius.list, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, overflow: "hidden" }, style]}>{children}</View>;
}

/** A list row like the website's: two lines, an optional green action word ("Write"), a chevron. */
export function Row({ title, sub, onPress, icon, initials, right, action, last }: { title: string; sub?: string; onPress?: () => void; icon?: IconName; initials?: string; right?: ReactNode; action?: string; last?: boolean }) {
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
          <Text style={{ color: c.accentInk, fontWeight: "600", fontSize: 13 }}>{initials}</Text>
        </View>
      ) : icon ? (
        <Ionicons name={icon} size={20} color={c.muted} />
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: "500", color: c.ink }} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={{ fontSize: 12.5, color: c.muted }} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right ?? null}
      {action ? <Text style={{ fontSize: 13, fontWeight: "500", color: c.accentInk }}>{action}</Text> : null}
      {right === undefined && onPress ? <Ionicons name="chevron-forward" size={16} color={c.muted} /> : null}
    </Pressable>
  );
}

/** A plain line in a bordered box: empty states and links like "Where every step stands". */
export function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={({ pressed }) => [{ minHeight: 48, borderRadius: radius.list, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, backgroundColor: pressed ? c.bg : c.card, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]}>
      <Text style={{ fontSize: 14, fontWeight: "500", color: c.ink }}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={c.muted} />
    </Pressable>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ borderRadius: radius.list, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 16, paddingVertical: 12 }}>
      <Text style={{ fontSize: 14, color: c.muted }}>{children}</Text>
    </View>
  );
}

export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: c.muted }}>{label}</Text>
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={label}
        accessibilityHint={hint}
        {...p}
        style={[styles.input, { color: c.ink, backgroundColor: c.card, borderColor: c.line2, minHeight: p.multiline ? 110 : 44, textAlignVertical: p.multiline ? "top" : "center" }, p.style]}
      />
      {hint ? <Text style={{ fontSize: 13, color: c.muted }}>{hint}</Text> : null}
    </View>
  );
}

/** One quiet line: an error in red, a note in muted, a success in green. */
export function Note({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "red" | "green" | "amber" }) {
  const c = useColors();
  const [bg, fg] = { muted: [c.card, c.muted], red: [c.redSoft, c.red], green: [c.accentSoft, c.accentInk], amber: [c.amberSoft, c.amber] }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.control, borderWidth: tone === "muted" ? StyleSheet.hairlineWidth : 0, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 10 }}>
      <Text style={{ fontSize: 13.5, lineHeight: 19, color: fg }}>{children}</Text>
    </View>
  );
}

/** The website's step bar above a flow: a segment per step, filled up to where you are. */
export function Steps({ count, at }: { count: number; at: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 6 }} accessibilityLabel={`Step ${at + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= at ? c.accent : c.line }} />
      ))}
    </View>
  );
}

/** A small count on the right of a row, red when it's due (the website's "2 due"). */
export function Count({ n, tone = "muted", label }: { n: number | string; tone?: "muted" | "red" | "accent"; label?: string }) {
  const c = useColors();
  const color = tone === "red" ? c.red : tone === "accent" ? c.accentInk : c.muted;
  return <Text style={{ fontSize: 14, fontWeight: "500", color }}>{label ? `${n} ${label}` : String(n)}</Text>;
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const styles = StyleSheet.create({
  tile: { flex: 1, minHeight: 132, borderRadius: radius.tile, borderWidth: StyleSheet.hairlineWidth, padding: 16, justifyContent: "space-between", shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
  tileIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 12, right: 12, minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  button: { minHeight: 44, borderRadius: radius.control, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});

/** A two-option picker (Together / Separate), like the website's EmailFlowPicker. */
export function Choices<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string; hint?: string }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 6 }}>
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
            style={{ flex: 1, minHeight: 44, borderRadius: radius.control, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.card, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", gap: 8, alignItems: "flex-start" }}
          >
            <View style={{ marginTop: 5, width: 8, height: 8, borderRadius: 4, backgroundColor: on ? c.accent : "transparent", borderWidth: on ? 0 : 1, borderColor: c.line2 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13.5, fontWeight: "600", color: c.ink }}>{o.label}</Text>
              {o.hint ? <Text style={{ fontSize: 12, color: c.muted }}>{o.hint}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Smart reply, not built yet (the website's SmartReplyButton big): dashed, never pressable. */
export function ComingSoon({ icon, label, sub }: { icon: IconName; label: string; sub: string }) {
  const c = useColors();
  return (
    <View accessibilityLabel={`${label}, coming soon`} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.tile, borderWidth: 1, borderStyle: "dashed", borderColor: c.line2 }}>
      <Ionicons name={icon} size={22} color={c.muted} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: "600", color: c.ink }}>{label}</Text>
        <Text style={{ fontSize: 12.5, color: c.muted }}>{sub}</Text>
      </View>
      <Text style={{ fontSize: 12, fontWeight: "600", color: c.muted, backgroundColor: c.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 }}>Coming soon</Text>
    </View>
  );
}
