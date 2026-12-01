import { Source_Serif_4 } from "next/font/google";

/**
 * The landing pages' headline face (owner, 2026-11-30: "more like the HubSpot homepage", which sets its headlines in a
 * serif). Marketing pages only: the app itself stays on system-ui (docs/DESIGN.md T-1). Use with `font-display`
 * (`[font-family:var(--font-display)]`) on headings inside an element that has `display.variable`.
 */
export const display = Source_Serif_4({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-display", display: "swap" });
export const displayFont = "[font-family:var(--font-display),Georgia,serif]";
