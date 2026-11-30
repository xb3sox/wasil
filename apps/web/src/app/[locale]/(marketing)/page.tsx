import { config, getPathname } from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { getLocale, getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { FinalCta, PricingNote } from "~/modules/marketing/home/closing";
import { Faq } from "~/modules/marketing/home/faq";
import { Hero } from "~/modules/marketing/home/hero";
import { HowItWorks } from "~/modules/marketing/home/how-it-works";
import {
  ArabicFirst,
  Channels,
  Grounded,
  LeadsAndAppointments,
  SharedInbox,
} from "~/modules/marketing/home/proof";

export const generateMetadata = getMetadata({
  title: "marketing:landing.meta.title",
  description: "marketing:landing.meta.description",
  canonical: pathsConfig.index,
});

/**
 * Structured data limited to facts the page states: who we are, the site and
 * the product. No offers, prices, ratings or reviews.
 */
const JsonLd = async () => {
  const [locale, { t }] = await Promise.all([
    getLocale(),
    getTranslation({ ns: "marketing" }),
  ]);
  const base = appConfig.url.replace(/\/+$/, "");
  const url = `${base}${getPathname({ locale, path: pathsConfig.index })}`;

  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${base}/#organization`,
        name: appConfig.name,
        url: base,
        logo: `${base}/icon.svg`,
      },
      {
        "@type": "WebSite",
        "@id": `${base}/#website`,
        name: appConfig.name,
        url: base,
        inLanguage: [...config.locales],
        publisher: { "@id": `${base}/#organization` },
      },
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: t("landing.meta.title"),
        description: t("landing.meta.description"),
        inLanguage: locale,
        isPartOf: { "@id": `${base}/#website` },
      },
      {
        "@type": "SoftwareApplication",
        name: appConfig.name,
        url,
        description: t("product.description"),
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        inLanguage: ["ar", "en"],
        publisher: { "@id": `${base}/#organization` },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(graph).replace(/</g, "\\u003c"),
      }}
    />
  );
};

export default function HomePage() {
  return (
    <>
      <JsonLd />
      <Hero />
      <HowItWorks />
      <Grounded />
      <ArabicFirst />
      <SharedInbox />
      <LeadsAndAppointments />
      <Channels />
      <PricingNote />
      <Faq />
      <FinalCta />
    </>
  );
}
