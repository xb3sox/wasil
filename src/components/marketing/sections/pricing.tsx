"use client";

/* ── Pricing ─────────────────────────────────────────────────────── */

import * as React from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtSAR } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { Reveal, SectionHead, TILE_SURFACE } from "./shared";

const PLAN_KEYS = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"] as const;

// Feature escalation: each paid tier opens with "Everything in {prev}, plus"
// so the ladder reads as growth, not four unrelated lists (WAVE-F audit).
const ESCALATION_FROM: Partial<Record<(typeof PLAN_KEYS)[number], (typeof PLAN_KEYS)[number]>> = {
  GROWTH: "STARTER",
  BUSINESS: "GROWTH",
};

type Billing = "monthly" | "annual";

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  // PRESENTATIONAL only: annual re-prices the card display (price × 10 = 12
  // months for the price of 10); the CTAs still subscribe the monthly plan —
  // the honest checkout note under the toggle says exactly that (WASIL
  // honesty rule: no fabricated capability).
  const [billing, setBilling] = React.useState<Billing>("monthly");
  const annual = billing === "annual";

  return (
    <section
      id="pricing"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted/40 py-20 focus-visible:outline-none md:py-28"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHead
          eyebrow={t("landing.pricingEyebrow")}
          title={t("landing.pricingTitle")}
          sub={t("landing.pricingSub")}
        />
        {/* Billing cadence — segmented control on a muted track. aria-pressed
            exposes the selection to AT; the pressed style mirrors the page's
            primary pill. Presentational price display — see the checkout
            note below. */}
        <Reveal className="mt-10 flex flex-col items-center gap-2.5">
          <div
            role="group"
            aria-label={t("landing.pricingEyebrow")}
            className="inline-flex items-center rounded-full bg-muted p-1"
          >
            <Button
              type="button"
              variant="ghost"
              aria-pressed={billing === "monthly"}
              onClick={() => setBilling("monthly")}
              className={cn(
                "h-8 rounded-full px-4 text-sm font-semibold",
                billing === "monthly"
                  ? // dark:hover override pairs with the ghost variant's own
                    // dark:hover:bg-muted so the pressed pill never flips to
                    // the track color on hover.
                    "bg-primary text-primary-foreground shadow-sm hover:bg-primary/80 hover:text-primary-foreground dark:hover:bg-primary/80"
                  : "text-muted-foreground",
              )}
            >
              {t("landing.billingMonthly")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-pressed={billing === "annual"}
              onClick={() => setBilling("annual")}
              className={cn(
                "h-8 rounded-full px-4 text-sm font-semibold",
                billing === "annual"
                  ? "bg-primary text-primary-foreground shadow-sm hover:bg-primary/80 hover:text-primary-foreground dark:hover:bg-primary/80"
                  : "text-muted-foreground",
              )}
            >
              {t("landing.billingAnnual")}
            </Button>
          </div>
          {annual ? (
            <p className="text-xs font-bold text-primary">{t("landing.annualNote")}</p>
          ) : null}
          {/* Honest checkout note — ALWAYS visible, not gated behind the
              annual toggle: the monthly-only billing reality must be legible
              at rest (honesty law), text-xs minimum. */}
          <p
            className={cn(
              "max-w-md text-center text-xs text-muted-foreground",
              lang === "ar" ? "leading-loose" : "leading-relaxed",
            )}
          >
            {t("landing.annualCheckoutNote")}
          </p>
        </Reveal>
        {/* pt-3.5: headroom for the popular badge (absolute -top-3.5) so the
            adjacent card tops stay visually aligned (WAVE-F audit). The row
            gap clears the 14px badge overhang at every breakpoint — 2px at
            390px (gap-4, single column), 10px from md up (gap-6, two/four
            columns). */}
        <div className="mt-10 grid items-stretch gap-4 pt-3.5 md:grid-cols-2 md:gap-6 xl:grid-cols-4">
          {PLAN_KEYS.map((key, i) => {
            const plan = PLANS[key];
            const popular = Boolean(plan.popular);
            const features = lang === "ar" ? plan.featuresAr : plan.featuresEn;
            const prevId = ESCALATION_FROM[key];
            const prevName = prevId ? (lang === "ar" ? PLANS[prevId].nameAr : PLANS[prevId].nameEn) : null;
            // TRIAL → free-start label; STARTER/GROWTH → the shared
            // "get started"; BUSINESS → talk to sales (the enterprise path
            // the section already exposes via the sales mailbox).
            const ctaLabel =
              key === "TRIAL"
                ? t("landing.planCtaTrial")
                : key === "BUSINESS"
                  ? t("landing.planCtaSales")
                  : t("landing.pricingCta");
            return (
              <Reveal key={plan.id} delay={i * 0.07} className="h-full">
                <div className="relative h-full">
                  {popular ? (
                    <div aria-hidden className="absolute inset-x-0 -top-3.5 z-10 flex justify-center">
                      {/* shadcn Badge (default variant) + rounded-full — was a
                          hand-rolled span with the same tokens (ISSUE-078). */}
                      <Badge className="rounded-full px-3.5 py-1 text-xs font-bold shadow-md">
                        {t("landing.popularBadge")}
                      </Badge>
                    </div>
                  ) : null}
                  <article
                    className={cn(
                      TILE_SURFACE,
                      "relative flex flex-col p-6",
                      popular && "border-primary/40 bg-gradient-to-b from-primary/[0.07] to-transparent shadow-xl ring-2 ring-primary",
                    )}
                  >
                    <h3 className="text-lg font-bold">{lang === "ar" ? plan.nameAr : plan.nameEn}</h3>
                    {/* Price at the 4xl step (5xl on md+ where cards have
                        room) — a pricing card's numeral is the conversion
                        surface and used to render smaller than the section h2
                        it answers to (ISSUE-089 audit). tracking-tight pairs
                        with rtl:tracking-normal per the type-scale law; the
                        row wraps instead of clipping the widest figure
                        ("SAR 9,990" in the xl 4-col grid). Annual selection
                        re-prices to priceSAR × 10 (2 months free), labeled
                        per year. */}
                    <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
                      {plan.priceSAR === 0 ? (
                        <span className="text-4xl font-bold tracking-tight whitespace-nowrap md:text-5xl rtl:tracking-normal">
                          {t("landing.priceFree")}
                        </span>
                      ) : (
                        <>
                          <span className="text-4xl font-bold tracking-tight tabular-nums whitespace-nowrap md:text-5xl rtl:tracking-normal">
                            {fmtSAR(annual ? plan.priceSAR * 10 : plan.priceSAR, lang)}
                          </span>
                          <span className="text-sm font-medium text-muted-foreground">
                            {annual ? t("landing.priceUnitYear") : t("landing.priceUnit")}
                          </span>
                        </>
                      )}
                    </p>
                    <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/70 pt-4">
                      {prevName ? (
                        <li className="flex items-start gap-2 text-sm">
                          <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                          <span className="font-semibold text-foreground">
                            {t("landing.planEscalation", { plan: prevName })}
                          </span>
                        </li>
                      ) : null}
                      {features.map((f) => (
                        <li key={f} className="flex items-start gap-2 text-sm">
                          <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                          <span className="leading-relaxed text-muted-foreground">{f}</span>
                        </li>
                      ))}
                    </ul>
                    {/* Pill geometry — the page's primary conversion CTAs are
                        rounded-full (hero/final/comparison); the pricing
                        buttons were the last rounded-md holdouts. h-11: card
                        scale between the h-12 hero row and h-8 header.
                        BUSINESS routes to the real sales mailbox instead of
                        the signup form — the label must not lie. */}
                    {key === "BUSINESS" ? (
                      <>
                        <a
                          href="mailto:sales@wasil.ai"
                          className={buttonVariants({ variant: "outline", className: "mt-6 h-11 w-full rounded-full font-bold" })}
                        >
                          {ctaLabel}
                        </a>
                        {/* Honesty bridge (ISSUE-107): BUSINESS is ALSO self-serve
                            in-app (billing view) — a customer who upgrades inside
                            the app never contacts sales; the landing card must not
                            imply sales is the only path. */}
                        <p className="mt-2 text-center text-xs text-muted-foreground">{t("landing.pricingSelfServe")}</p>
                      </>
                    ) : (
                      <Button
                        variant={popular ? "default" : "outline"}
                        className="mt-6 h-11 w-full rounded-full font-bold"
                        onClick={() => onAuth("signup")}
                      >
                        {ctaLabel}
                      </Button>
                    )}
                  </article>
                </div>
              </Reveal>
            );
          })}
        </div>
        <Reveal className="mx-auto mt-10 max-w-2xl text-center">
          <p className={cn("text-sm text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
            {t("landing.pricingNote")}
          </p>
          <p className="mt-2 text-sm font-semibold">{t("landing.pricingEnterprise")}</p>
          {/* Actionable contact — the enterprise line previously ended in dead text. */}
          <a
            href="mailto:sales@wasil.ai"
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
          >
            {t("landing.pricingEnterpriseCta")}
          </a>
        </Reveal>
      </div>
    </section>
  );
}
