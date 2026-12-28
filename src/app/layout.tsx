import type { Metadata, Viewport } from "next";
import { SITE } from "@/lib/site";
import localFont from "next/font/local";
import { Shell } from "@/components/Shell";
import { HOME_SCRIPT } from "@/lib/homeScript";
import "./globals.css";

// Lexend Deca everywhere, headings included (owner, 2026-10-19). Mono is only for code-like text (cell refs, ids).
// The files are in the repo, not next/font/google: that downloads them during the build, and two Vercel builds failed on Google's answer (2026-12-27).
const sans = localFont({ src: "./fonts/lexend-deca.woff2", weight: "100 900", variable: "--font-app-sans", display: "swap" });
const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500" },
  ],
  variable: "--font-app-mono",
  display: "swap",
  adjustFontFallback: false,
});

/** Sets <html data-theme> from Settings → Appearance before the first paint, so a non-default theme doesn't flash. */
const THEME_SCRIPT = `try{var t=localStorage.getItem("coverage:theme");if(t&&/^(crm|dark|recruitly|slate|cream|navy|graphite)$/.test(t))document.documentElement.dataset.theme=t}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name}: ${SITE.tagline}`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  // No canonical or og:url here: every page inherits this, and they all used to say they were copies of "/". Public
  // pages name their own; app pages (behind sign-in, empty for Google) say noindex in their layout.tsx.
  openGraph: { type: "website", siteName: SITE.name, title: `${SITE.name}: ${SITE.tagline}`, description: SITE.description },
  twitter: { card: "summary_large_image", title: `${SITE.name}: ${SITE.tagline}`, description: SITE.description },
  manifest: "/manifest.webmanifest",
  // Google Search Console ownership (the OAuth consent screen's home page must be a site you verified): the tag's
  // content value, set as GOOGLE_SITE_VERIFICATION in Vercel.
  ...(process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
};

export const viewport: Viewport = { themeColor: "#0e1a2b", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + HOME_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
