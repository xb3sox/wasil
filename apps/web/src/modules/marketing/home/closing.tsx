import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import { Container, Eyebrow } from "./primitives";

/** Prices are an open decision: say so plainly instead of showing plans. */
export const PricingNote = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-title"
      className="scroll-mt-20 py-16 sm:py-20"
    >
      <Container>
        <div className="bg-card flex flex-col gap-6 rounded-2xl border p-6 shadow-sm sm:p-10 md:flex-row md:items-center md:justify-between">
          <div className="flex max-w-2xl flex-col gap-3">
            <Eyebrow>{t("landing.pricing.eyebrow")}</Eyebrow>
            <h2
              id="pricing-title"
              className="text-2xl leading-tight font-semibold text-balance sm:text-3xl rtl:leading-snug"
            >
              {t("landing.pricing.title")}
            </h2>
            <p className="text-muted-foreground text-pretty">
              {t("landing.pricing.body")}
            </p>
          </div>
          <TurboLink
            href={pathsConfig.marketing.contact}
            className={buttonVariants({
              variant: "outline",
              size: "lg",
              className: "shrink-0",
            })}
          >
            {t("landing.pricing.cta")}
          </TurboLink>
        </div>
      </Container>
    </section>
  );
};

export const FinalCta = async () => {
  const [{ t }, session] = await Promise.all([
    getTranslation({ ns: "marketing" }),
    getSession(),
  ]);

  return (
    <section aria-labelledby="final-title" className="py-16 sm:py-24">
      <Container>
        <div className="bg-ai text-ai-foreground flex flex-col items-center gap-6 rounded-2xl px-6 py-14 text-center sm:px-12 sm:py-20">
          <h2
            id="final-title"
            className="text-foreground max-w-2xl text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl rtl:leading-snug"
          >
            {t("landing.final.title")}
          </h2>
          <p className="max-w-xl text-lg text-pretty">
            {t("landing.final.subtitle")}
          </p>
          <div className="flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
            <CtaButton
              initialSession={session}
              label={t("landing.final.cta")}
              className={buttonVariants({ size: "lg", className: "text-base" })}
            />
            <TurboLink
              href={pathsConfig.marketing.contact}
              className={buttonVariants({
                size: "lg",
                variant: "outline",
                className: "text-base",
              })}
            >
              {t("landing.final.secondary")}
              <Icons.ArrowRight
                aria-hidden
                className="size-4 rtl:-scale-x-100"
              />
            </TurboLink>
          </div>
        </div>
      </Container>
    </section>
  );
};
