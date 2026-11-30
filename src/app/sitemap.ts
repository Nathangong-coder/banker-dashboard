import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** Every page. App pages show a sign-in-free shell to crawlers; the legal pages are the ones with indexable text. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [
    ["", 1],
    ["/welcome", 0.9],
    ["/welcome/outreach", 0.8],
    ["/welcome/followups", 0.8],
    ["/welcome/coverage", 0.8],
    ["/welcome/prep", 0.8],
    ["/outreach", 0.6],
    ["/extension", 0.8],
    ["/extension/privacy", 0.5],
    ["/extension/support", 0.4],
    ["/coverage", 0.6],
    ["/process", 0.5],
    ["/find", 0.6],
    ["/drafts", 0.6],
    ["/tracking", 0.4],
    ["/templates", 0.5],
    ["/applications", 0.5],
    ["/followups", 0.6],
    ["/sheet", 0.5],
    ["/lab", 0.4],
    ["/prep", 0.4],
    ["/info-sessions", 0.4],
    ["/log", 0.4],
    ["/calendar", 0.4],
    ["/settings", 0.3],
    ["/privacy", 0.5],
    ["/terms", 0.5],
  ];
  const lastModified = new Date();
  return pages.map(([path, priority]) => ({ url: `${SITE.url}${path}`, lastModified, changeFrequency: "monthly", priority }));
}
