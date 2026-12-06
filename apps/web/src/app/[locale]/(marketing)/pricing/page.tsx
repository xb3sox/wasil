import { formatPrice } from "@workspace/billing";
import { isKey } from "@workspace/i18n";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { claimKey, claims } from "~/config/claims";
import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getLocale, getTranslation } from "~/lib/i18n";
import { buildPricingJsonLd, toJsonLdScript } from "~/lib/json-ld";
import { getMetadata, seoOptions } from "~/lib/metadata";
import { toAbsoluteUrl } from "~/lib/seo";
import {
  freeMonthsPerYear,
  getPricingPlans,
} from "~/modules/billing/pricing/plans";
import { TurboLink } from "~/modules/common/turbo-link";
import { Container, Eyebrow } from "~/modules/marketing/home/primitives";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import type { PricingPlan } from "~/modules/billing/pricing/plans";

export const generateMetadata = getMetadata({
  title: `marketing:${claimKey("landing.pricing.title", claims.paymentsLive)}`,
  description: `marketing:${claimKey("landing.pricing.body", claims.paymentsLive)}`,
  canonical: pathsConfig.marketing.pricing,
});

const PricingPage = async () => {
  const [{ t }, billing, locale, session] = await Promise.all([
    getTranslation({ ns: "marketing" }),
    getTranslation({ ns: "billing" }),
    getLocale(),
    getSession(),
  ]);
  const plans = getPricingPlans();
  /** Billing keys come from config, so check them before translating. */
  const tb = (key: string) =>
    isKey(key, billing.i18n, "billing") ? billing.t(key) : key;
  const jsonLd = buildPricingJsonLd({
    url: toAbsoluteUrl(seoOptions, locale, pathsConfig.marketing.pricing),
    name: t("product.title"),
    description: t(claimKey("landing.pricing.body", claims.paymentsLive)),
    offers: plans.map((plan) => ({
      name: tb(plan.name),
      price: plan.monthly / 100,
      currency: plan.currency,
    })),
  });

  return (
    <section
      aria-labelledby="pricing-title"
      className="py-16 sm:py-24 lg:py-32"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(jsonLd) }}
      />
      <Container>
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
          <Eyebrow>{t("landing.pricing.eyebrow")}</Eyebrow>
          <h1
            id="pricing-title"
            className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl rtl:leading-snug"
          >
            {t(claimKey("landing.pricing.title", claims.paymentsLive))}
          </h1>
          <p className="text-muted-foreground text-lg text-pretty">
            {t(claimKey("landing.pricing.body", claims.paymentsLive))}
          </p>
        </div>

        <ul className="mx-auto mt-12 grid max-w-5xl gap-6 md:grid-cols-3">
          {plans.map((plan) => (
            <li
              key={plan.id}
              className="bg-card data-[featured=true]:border-primary flex flex-col gap-5 rounded-2xl border p-6"
              data-featured={plan.badge ? "true" : "false"}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{tb(plan.name)}</h2>
                {plan.badge && (
                  <span className="bg-primary text-primary-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                    {tb(plan.badge)}
                  </span>
                )}
              </div>
              <p className="text-muted-foreground text-sm">
                {tb(plan.description)}
              </p>
              <PlanPrice plan={plan} locale={locale} t={t} />
              <ul className="flex flex-col gap-2 text-sm">
                {plan.conversations !== null && (
                  <li className="flex items-center gap-2 font-medium">
                    <Icons.Check className="size-4 shrink-0" />
                    {t("landing.pricing.conversations", {
                      count: plan.conversations,
                      formatted: plan.conversations.toLocaleString(locale),
                    })}
                  </li>
                )}
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-center gap-2">
                    <Icons.Check className="size-4 shrink-0" />
                    {tb(`feature.${toFeatureKey(feature)}`)}
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                {plan.monthly === 0 || claims.paymentsLive ? (
                  <CtaButton
                    initialSession={session}
                    className={buttonVariants({ className: "w-full" })}
                  />
                ) : (
                  <TurboLink
                    href={pathsConfig.marketing.contact}
                    className={buttonVariants({
                      variant: "outline",
                      className: "w-full",
                    })}
                  >
                    {t("landing.pricing.cta")}
                  </TurboLink>
                )}
              </div>
            </li>
          ))}
        </ul>

        <p className="text-muted-foreground mx-auto mt-8 max-w-2xl text-center text-sm">
          {t("landing.pricing.vatNote")}
        </p>
      </Container>
    </section>
  );
};

const PlanPrice = ({
  plan,
  locale,
  t,
}: {
  plan: PricingPlan;
  locale: string;
  t: Awaited<ReturnType<typeof getTranslation>>["t"];
}) => {
  const months = freeMonthsPerYear(plan);
  return (
    <div className="flex flex-col gap-1">
      <p className="flex items-baseline gap-1">
        <span className="text-3xl font-semibold tabular-nums">
          {formatPrice(
            { amount: plan.monthly, currency: plan.currency },
            locale,
          )}
        </span>
        <span className="text-muted-foreground text-sm">
          {t("landing.pricing.perMonth")}
        </span>
      </p>
      {plan.yearly !== null && months > 0 && (
        <p className="text-muted-foreground text-xs">
          {t("landing.pricing.yearly", {
            price: formatPrice(
              { amount: plan.yearly, currency: plan.currency },
              locale,
            ),
            count: months,
          })}
        </p>
      )}
    </div>
  );
};

/** `WEBSITE_WIDGET` → `websiteWidget`, the billing.json `feature.*` key. */
const toFeatureKey = (feature: string) =>
  feature
    .toLowerCase()
    .replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

export default PricingPage;
