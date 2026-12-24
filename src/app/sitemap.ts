import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { PRODUCTS } from "@/components/landing/features";

/**
 * Only the pages meant for Google: the public ones, each its own canonical. App pages sit behind sign-in and say
 * noindex, so listing them only produced "Crawled - currently not indexed". Change `updated` when a page's text does
 * (Google ignores dates that move on every deploy).
 */
const PAGES: { path: string; updated: string }[] = [
  { path: "", updated: "2026-12-24" },
  ...PRODUCTS.map((p) => ({ path: `/welcome/${p.id}`, updated: "2026-12-24" })),
  { path: "/connectors", updated: "2026-12-24" },
  { path: "/extension", updated: "2026-12-24" },
  { path: "/extension/support", updated: "2026-12-24" },
  { path: "/extension/privacy", updated: "2026-12-24" },
  { path: "/privacy", updated: "2026-12-24" },
  { path: "/terms", updated: "2026-12-24" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map(({ path, updated }) => ({ url: `${SITE.url}${path}`, lastModified: updated }));
}
