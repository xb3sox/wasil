import { config } from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { getLocale, getTranslation } from "~/lib/i18n";
import { buildLandingJsonLd } from "~/lib/json-ld";
import { getMetadata, seoOptions } from "~/lib/metadata";
import { toAbsoluteUrl } from "~/lib/seo";
import { Bento } from "~/modules/marketing/home/bento";
import { Channels } from "~/modules/marketing/home/channels";
import { FinalCta, PricingNote } from "~/modules/marketing/home/closing";
import { Dialects } from "~/modules/marketing/home/dialects";
import {
  isDirection,
  LandingDirection,
} from "~/modules/marketing/home/directions";
import { Faq } from "~/modules/marketing/home/faq";
import { FAQ_ITEMS } from "~/modules/marketing/home/faq-items";
import { Handoff } from "~/modules/marketing/home/handoff";
import { HashScroll } from "~/modules/marketing/home/hash-scroll";
import { Hero } from "~/modules/marketing/home/hero";
import { Leads } from "~/modules/marketing/home/leads";
import { Deferred } from "~/modules/marketing/home/primitives";
import { ProofStrip } from "~/modules/marketing/home/proof-strip";
import { Security } from "~/modules/marketing/home/security";
import { Trained } from "~/modules/marketing/home/trained";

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

/**
 * The landing (#271): hero, proof strip, dialects, trained on your content
 * (the "how it works" target), handoff (night band), leads, bento, channels,
 * security (night band), pricing note, FAQ, final call to action.
 *
 * Every block below the hero is `Deferred`. Its placeholder heights (phone,
 * then desktop) are close to the real ones: hash links scroll by them before
 * the blocks render.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ direction?: string }>;
}) {
  // Dev-only design directions; production never reads the query, so the
  // page stays static there.
  const direction =
    process.env.NODE_ENV === "development"
      ? (await searchParams).direction
      : undefined;

  return (
    <>
      <JsonLd />
      {isDirection(direction) ? (
        <LandingDirection direction={direction} />
      ) : (
        <>
          <Hero />
          <Deferred className="[contain-intrinsic-size:auto_36rem] sm:[contain-intrinsic-size:auto_19rem] lg:[contain-intrinsic-size:auto_12rem]">
            <ProofStrip />
          </Deferred>
          <Deferred className="[contain-intrinsic-size:auto_44rem] sm:[contain-intrinsic-size:auto_45rem] lg:[contain-intrinsic-size:auto_36rem]">
            <Dialects />
          </Deferred>
        </>
      )}
      <HashScroll />
      <Deferred className="[contain-intrinsic-size:auto_106rem] sm:[contain-intrinsic-size:auto_109rem] lg:[contain-intrinsic-size:auto_78rem]">
        <Trained />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_80rem] sm:[contain-intrinsic-size:auto_67rem] lg:[contain-intrinsic-size:auto_54rem]">
        <Handoff />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_66rem] sm:[contain-intrinsic-size:auto_60rem] lg:[contain-intrinsic-size:auto_42rem]">
        <Leads />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_141rem] sm:[contain-intrinsic-size:auto_110rem] lg:[contain-intrinsic-size:auto_87rem]">
        <Bento />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_60rem] sm:[contain-intrinsic-size:auto_66rem] lg:[contain-intrinsic-size:auto_44rem]">
        <Channels />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_78rem] sm:[contain-intrinsic-size:auto_58rem] lg:[contain-intrinsic-size:auto_46rem]">
        <Security />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_18rem] sm:[contain-intrinsic-size:auto_16rem] lg:[contain-intrinsic-size:auto_12.5rem]">
        <PricingNote />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_52rem] sm:[contain-intrinsic-size:auto_57rem] lg:[contain-intrinsic-size:auto_50rem]">
        <Faq />
      </Deferred>
      <Deferred className="[contain-intrinsic-size:auto_39rem] sm:[contain-intrinsic-size:auto_43rem] lg:[contain-intrinsic-size:auto_43rem]">
        <FinalCta />
      </Deferred>
    </>
  );
}
