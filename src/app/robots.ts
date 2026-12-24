import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/**
 * Crawlers: pages yes, the API no. App pages stay crawlable on purpose: Google has to open one to read its noindex
 * (blocking them here would leave their bare addresses in the index).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
