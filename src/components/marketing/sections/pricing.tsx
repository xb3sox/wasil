"use client";

/* ── Pricing ─────────────────────────────────────────────────────── */

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtSAR } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

const PLAN_KEYS = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"] as const;

// Feature escalation: each paid tier opens with "Everything in {prev}, plus"
// so the ladder reads as growth, not four unrelated lists (WAVE-F audit).
const ESCALATION_FROM: Partial<Record<(typeof PLAN_KEYS)[number], (typeof PLAN_KEYS)[number]>> = {
  GROWTH: "STARTER",
  BUSINESS: "GROWTH",
};

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();

  return (
    <section
      id="pricing"
      tabIndex={-1}
      className="scroll-mt-24 border-t border-border/60 py-20 md:py-28"
    >
      {/* ISSUE-108 band rhythm: paper here (comparison above is muted, FAQ
          below is muted — strict alternation page-wide). */}
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.pricingEyebrow")}
          title={t("landing.pricingTitle")}
          sub={t("landing.pricingSub")}
        />
        {/* Annual offer — static (ISSUE-109 A1-04): the billing-cadence toggle
            was presentational-only (re-priced the cards while CTAs subscribed
            monthly); the honest annual offer now reads as a line + contact path
            instead of a control that implies a checkout that doesn't exist. */}
        <Reveal className="mt-10 flex flex-col items-center gap-2">
          <p className="text-sm font-semibold text-foreground">{t("landing.annualLine")}</p>
          <a
            href="mailto:sales@wasil.ai"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
          >
            {t("landing.pricingEnterpriseCta")}
          </a>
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
                        ("SAR 9,990" in the xl 4-col grid). */}
                    <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
                      {plan.priceSAR === 0 ? (
                        <span className="text-4xl font-bold tracking-tight whitespace-nowrap md:text-5xl rtl:tracking-normal">
                          {t("landing.priceFree")}
                        </span>
                      ) : (
                        <>
                          <span className="text-4xl font-bold tracking-tight tabular-nums whitespace-nowrap md:text-5xl rtl:tracking-normal">
                            {fmtSAR(plan.priceSAR, lang)}
                          </span>
                          <span className="text-sm font-medium text-muted-foreground">
                            {t("landing.priceUnit")}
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
                        ISSUE-108: the CTA cluster is pinned with mt-auto so
                        buttons align across cards regardless of feature-list
                        length (VLM full-page scan). BUSINESS routes to the
                        real sales mailbox instead of the signup form — the
                        label must not lie. */}
                    {key === "BUSINESS" ? (
                      <div className="mt-auto pt-6">
                        {/* Honesty bridge (ISSUE-107, QA S6): BUSINESS is also
                            manageable in-app (Billing view) — the landing card must
                            not imply sales is the only path. The note states plan
                            MANAGEMENT only; paid activation is not available
                            server-side yet and is never promised here. Sits ABOVE
                            the button so all four CTAs bottom-align on one row
                            (ISSUE-108). */}
                        <p className="mb-2 text-center text-xs text-muted-foreground">{t("landing.pricingSelfServe")}</p>
                        <a
                          href="mailto:sales@wasil.ai"
                          className={buttonVariants({ variant: "outline", className: "h-11 w-full rounded-full font-bold" })}
                        >
                          {ctaLabel}
                        </a>
                      </div>
                    ) : (
                      <div className="mt-auto pt-6">
                        <Button
                          variant={popular ? "default" : "outline"}
                          className="h-11 w-full rounded-full font-bold"
                          onClick={() => onAuth("signup")}
                        >
                          {ctaLabel}
                        </Button>
                        {/* A1-14: the trial's no-card objection answered at the
                            CTA itself, not a footnote elsewhere. TRIAL only —
                            the paid tiers take a card. */}
                        {key === "TRIAL" ? (
                          <p className="mt-2 text-center text-xs text-muted-foreground">{t("landing.trustNoCard")}</p>
                        ) : null}
                      </div>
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
