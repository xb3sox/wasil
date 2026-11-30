import { buttonVariants } from "@workspace/ui-web/button";

import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { getMetadata } from "~/lib/metadata";
import { Container, Eyebrow } from "~/modules/marketing/home/primitives";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import type { Metadata } from "next";

/**
 * Prices are an open owner decision: no plans, prices or feature lists are
 * published. Keep this out of search results until prices exist.
 */
export const generateMetadata = async (
  props: Parameters<ReturnType<typeof getMetadata>>[0],
): Promise<Metadata> => ({
  ...(await getMetadata({
    title: "marketing:landing.pricing.title",
    description: "marketing:landing.pricing.body",
  })(props)),
  robots: { index: false, follow: true },
});

const PricingPage = async () => {
  const [{ t }, session] = await Promise.all([
    getTranslation({ ns: "marketing" }),
    getSession(),
  ]);

  return (
    <section
      aria-labelledby="pricing-title"
      className="py-16 sm:py-24 lg:py-32"
    >
      <Container>
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
          <Eyebrow>{t("landing.pricing.eyebrow")}</Eyebrow>
          <h1
            id="pricing-title"
            className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl rtl:leading-snug"
          >
            {t("landing.pricing.title")}
          </h1>
          <p className="text-muted-foreground text-lg text-pretty">
            {t("landing.pricing.body")}
          </p>
          <CtaButton
            initialSession={session}
            label={t("landing.final.cta")}
            className={buttonVariants({ size: "lg", className: "mt-2" })}
          />
        </div>
      </Container>
    </section>
  );
};

export default PricingPage;
