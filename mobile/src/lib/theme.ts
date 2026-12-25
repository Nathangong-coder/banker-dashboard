import { useSyncExternalStore } from "react";
import { Appearance, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * The website's tokens (src/app/globals.css: logo navy, the one green accent, Cosmos neutrals) and its phone sizes, so the
 * app looks like the phone website (owner, 2026-12-25). Color is for status and the one action on a screen.
 */
const light = {
  bg: "#f3f3f3",
  card: "#ffffff",
  ink: "#181818",
  ink2: "#2e2e2e",
  muted: "#5c5c5c",
  line: "#e5e5e5",
  line2: "#c9c9c9",
  navy: "#0e1a2b",
  accent: "#1f7a5c",
  accentSoft: "#e6f2ed",
  accentInk: "#175c45",
  amber: "#8c4b02",
  amberSoft: "#fbf3e0",
  red: "#b60554",
  redSoft: "#fef0f3",
  blue: "#0b5cab",
  blueSoft: "#eef4ff",
  onAccent: "#ffffff",
};
const dark: typeof light = {
  bg: "#0b1422",
  card: "#132033",
  ink: "#f3f5f8",
  ink2: "#d9dee6",
  muted: "#9aa6b6",
  line: "#22324a",
  line2: "#33476a",
  navy: "#0e1a2b",
  accent: "#2f9d77",
  accentSoft: "#163a31",
  accentInk: "#7fd6b2",
  amber: "#f2b66b",
  amberSoft: "#3a2a12",
  red: "#ff86b2",
  redSoft: "#3a1424",
  blue: "#8ab8ff",
  blueSoft: "#15284a",
  onAccent: "#ffffff",
};
export type Colors = typeof light;
/** Light / dark: yours from the header switch, else the phone's setting. */
let picked: "light" | "dark" | null = null;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => listeners.delete(f));
export function useScheme(): "light" | "dark" {
  const system = useColorScheme() === "dark" ? "dark" : "light";
  const mine = useSyncExternalStore(subscribe, () => picked, () => null);
  return mine ?? system;
}
export const useColors = (): Colors => (useScheme() === "dark" ? dark : light);

/** The website's phone sizes (PhoneHome / AppNav at 390 px): 24 px page titles, 15 px rows, 12.5–13 px secondary text. */
export const type = {
  title: { fontSize: 24, fontWeight: "700" as const, letterSpacing: -0.2 },
  h2: { fontSize: 16, fontWeight: "600" as const },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: "600" as const },
};
export const space = { s: 8, m: 16, l: 20 };
/** Corners like the website: 8 px controls, 12 px lists, 16 px tiles. */
export const radius = { control: 8, list: 12, tile: 16 };

/** The header's light / dark switch (the website's sun / moon), kept on this phone. */
const THEME_KEY = "coverage.theme";
function pick(v: "light" | "dark") {
  picked = v;
  // On a phone the system bars follow too (Appearance.setColorScheme isn't there on the web preview).
  if (typeof Appearance.setColorScheme === "function") Appearance.setColorScheme(v);
  listeners.forEach((f) => f());
}
export async function loadTheme() {
  const v = await AsyncStorage.getItem(THEME_KEY).catch(() => null);
  if (v === "light" || v === "dark") pick(v);
}
export function toggleTheme(now: "light" | "dark") {
  const next = now === "dark" ? "light" : "dark";
  pick(next);
  AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
}
