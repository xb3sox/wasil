"use client";

/* ── Pricing ─────────────────────────────────────────────────────── */

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtSAR } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { Reveal, SectionHead, TILE_SURFACE } from "./shared";

const PLAN_KEYS = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"] as const;

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  return (
    <section id="pricing" tabIndex={-1} className="scroll-mt-24 bg-muted/40 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead
          eyebrow={t("landing.pricingEyebrow")}
          title={t("landing.pricingTitle")}
          sub={t("landing.pricingSub")}
        />
        <div className="mt-14 grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLAN_KEYS.map((key, i) => {
            const plan = PLANS[key];
            const popular = Boolean(plan.popular);
            const features = lang === "ar" ? plan.featuresAr : plan.featuresEn;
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
                    {/* Price at the 4xl step — a pricing card's numeral is the
                        conversion surface and used to render smaller than the
                        section h2 it answers to (ISSUE-089 audit). */}
                    <p className="mt-4 flex items-baseline gap-1.5">
                      {plan.priceSAR === 0 ? (
                        <span className="text-4xl font-bold">{t("landing.priceFree")}</span>
                      ) : (
                        <>
                          <span className="text-4xl font-bold tabular-nums">
                            {fmtSAR(plan.priceSAR, lang)}
                          </span>
                          <span className="text-sm font-medium text-muted-foreground">
                            {t("landing.priceUnit")}
                          </span>
                        </>
                      )}
                    </p>
                    <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/70 pt-4">
                      {features.map((f) => (
                        <li key={f} className="flex items-start gap-2 text-sm">
                          <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                          <span className="leading-relaxed text-muted-foreground">{f}</span>
                        </li>
                      ))}
                    </ul>
                    {/* Pill geometry — the page's primary conversion CTAs are
                        rounded-full (hero/final/comparison); the pricing
                        buttons were the last rounded-md holdouts. h-11: card
                        scale between the h-12 hero row and h-8 header. */}
                    <Button
                      variant={popular ? "default" : "outline"}
                      className="mt-6 h-11 w-full rounded-full font-bold"
                      onClick={() => onAuth("signup")}
                    >
                      {t("landing.pricingCta")}
                    </Button>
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
