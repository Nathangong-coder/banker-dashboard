import { useColorScheme } from "react-native";

/**
 * The website's tokens (src/app/globals.css: logo navy, the one green accent, Cosmos neutrals), sized up for thumbs:
 * 17 px body, 56 px buttons, 20 px card corners. Color is for status and the one action on a screen, never decoration.
 */
const light = {
  bg: "#f3f3f3",
  card: "#ffffff",
  ink: "#181818",
  ink2: "#2e2e2e",
  muted: "#5c5c5c",
  line: "#e5e5e5",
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
export const useColors = (): Colors => (useColorScheme() === "dark" ? dark : light);

export const type = {
  title: { fontSize: 28, fontWeight: "700" as const, letterSpacing: -0.3 },
  h2: { fontSize: 20, fontWeight: "700" as const },
  body: { fontSize: 17, lineHeight: 24 },
  small: { fontSize: 15, lineHeight: 21 },
  label: { fontSize: 13, fontWeight: "600" as const },
};
export const space = { s: 8, m: 16, l: 24 };
