import { config } from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { getLocale, getTranslation } from "~/lib/i18n";
import { buildLandingJsonLd } from "~/lib/json-ld";
import { getMetadata, seoOptions } from "~/lib/metadata";
import { toAbsoluteUrl } from "~/lib/seo";
import { FinalCta, PricingNote } from "~/modules/marketing/home/closing";
import { Dialects } from "~/modules/marketing/home/dialects";
import { Faq } from "~/modules/marketing/home/faq";
import { FAQ_ITEMS } from "~/modules/marketing/home/faq-items";
import { Handoff } from "~/modules/marketing/home/handoff";
import { Hero } from "~/modules/marketing/home/hero";
import { HowItWorks } from "~/modules/marketing/home/how-it-works";
import { Deferred } from "~/modules/marketing/home/primitives";
import {
  Channels,
  Grounded,
  LeadsAndAppointments,
} from "~/modules/marketing/home/proof";

export const generateMetadata = getMetadata({
  title: "marketing:landing.meta.title",
  description: "marketing:landing.meta.description",
  canonical: pathsConfig.index,
});

/** Organization, WebSite, WebPage, SoftwareApplication and the visible FAQ. */
const JsonLd = async () => {
  const [locale, { t }] = await Promise.all([
    getLocale(),
    getTranslation({ ns: "marketing" }),
  ]);
  const base = appConfig.url.replace(/\/+$/, "");

  const graph = buildLandingJsonLd({
    base,
    url: toAbsoluteUrl(seoOptions, locale, pathsConfig.index),
    locale,
    locales: config.locales,
    name: t("product.title"),
    title: t("landing.meta.title"),
    description: t("landing.meta.description"),
    productDescription: t("product.description"),
    // Same keys the visible FAQ renders, so the two cannot drift apart.
    faq: FAQ_ITEMS.map((item) => ({
      question: t(`landing.faq.items.${item}.q`),
      answer: t(`landing.faq.items.${item}.a`),
    })),
  });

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
      <Deferred>
        <HowItWorks />
      </Deferred>
      <Deferred>
        <Grounded />
      </Deferred>
      {/* Placeholder heights close to the real ones (phone, then desktop):
          hash links scroll by them before the sections render. */}
      <Deferred className="[contain-intrinsic-size:auto_41rem] lg:[contain-intrinsic-size:auto_31rem]">
        <Dialects />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_82rem] lg:[contain-intrinsic-size:auto_52rem]">
        <Handoff />
      </Deferred>
      <Deferred>
        <LeadsAndAppointments />
      </Deferred>
      <Deferred>
        <Channels />
      </Deferred>
      <Deferred>
        <PricingNote />
      </Deferred>
      <Deferred>
        <Faq />
      </Deferred>
      <Deferred>
        <FinalCta />
      </Deferred>
    </>
  );
}
