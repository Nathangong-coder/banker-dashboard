import type { Metadata } from "next";
import { HomeSwitch } from "@/components/HomeSwitch";
import { Landing } from "@/components/landing/Landing";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: `${SITE.name}: recruiting, simplified` },
  description: SITE.description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: SITE.name, title: `${SITE.name}: recruiting, simplified`, description: SITE.description, url: "/" },
};

/** What the site and the app are, for search engines (schema.org). Only what the page itself says. */
const ABOUT = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE.url}/#org`, name: SITE.name, url: SITE.url, logo: `${SITE.url}/icon-512.png`, email: SITE.contact },
    { "@type": "WebSite", "@id": `${SITE.url}/#site`, name: SITE.name, url: SITE.url, publisher: { "@id": `${SITE.url}/#org` } },
    {
      "@type": "SoftwareApplication",
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Chrome",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@id": `${SITE.url}/#org` },
    },
  ],
};

/**
 * "/" is the landing page for anyone new (and for Google, which gets all of it in the HTML) and the dashboard for
 * everyone else. It used to be a spinner that sent visitors to /welcome by script, so Google saw an empty home page.
 */
export default function Page() {
  return (
    <>
      <JsonLd data={ABOUT} />
      <HomeSwitch landing={<Landing />} />
    </>
  );
}
