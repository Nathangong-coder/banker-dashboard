import localFont from "next/font/local";

/**
 * The landing pages' headline face (owner, 2026-11-30: "more like the HubSpot homepage", which sets its headlines in a
 * serif). Marketing pages only: the app itself stays on system-ui (docs/DESIGN.md T-1). Use with `font-display`
 * (`[font-family:var(--font-display)]`) on headings inside an element that has `display.variable`.
 */
export const display = localFont({ src: "../../app/fonts/source-serif-4.woff2", weight: "200 900", variable: "--font-display", display: "swap", adjustFontFallback: "Times New Roman" });
export const displayFont = "[font-family:var(--font-display),Georgia,serif]";
