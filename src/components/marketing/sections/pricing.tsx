"use client";

/* ── Pricing — the paid ladder + honest trial banner + cadence toggle ── */

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import NumberFlow from "@number-flow/react";
import {
  Check,
  CreditCard,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { numberLocale } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { Reveal, SECTION_WRAP, SectionHead, IconTile, TILE_SURFACE, scrollToSection } from "./shared";

// REV-C R2: TRIAL leaves the grid — its card implied a perpetual free
// plan and contradicted faqA6 (14 free days, then pause or pick). The
// ladder is the three PAID tiers; the banner above states the trial.
const PLAN_KEYS = ["STARTER", "GROWTH", "BUSINESS"] as const;

// Escalation ladder: each paid tier opens with "Everything in {prev}, plus"
// so the ladder reads as growth, not unrelated lists (WAVE-F audit).
const ESCALATION_FROM: Partial<Record<(typeof PLAN_KEYS)[number], (typeof PLAN_KEYS)[number]>> = {
  GROWTH: "STARTER",
  BUSINESS: "GROWTH",
};

// Security flank (REV-C R4) — moved from the showcase section: security
// answers the PRICE objection, so the chips land where it peaks, right
// under the ladder. Verified facts; dict keys stay test-pinned.
const SECURITY_KEYS = [
  "landing.capIsolation",
  "landing.capRoles",
  "landing.capAudit",
  "landing.cap2fa",
] as const;

// Billing cadence (Wave P23): plans.ts carries ONE real price — the monthly
// priceSAR. The annual figure is arithmetic, never invention: the published
// annual offer (landing.annualLine, "2 months free") prices the year at 10
// monthly bills. The toggle therefore re-prices from the same source of
// truth the monthly cards print; CTAs stay cadence-agnostic (signup /
// sales mailbox — paid activation happens in-app, see pricingPayNote).
type Cadence = "monthly" | "annual";
const ANNUAL_BILLED_MONTHS = 10; // 12 − the 2 free months annualLine publishes

// Currency word beside the numeral — the fmtSAR convention (ر.س after the
// number in Arabic, SAR before it in English), kept in sync with
// src/lib/format.ts. A currency code, not copy: it rides the code the same
// way fmtSAR's does.
function sarWord(lang: string): string {
  return lang === "ar" ? "ر.س" : "SAR";
}

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  const reduce = useReducedMotion();
  const [cadence, setCadence] = React.useState<Cadence>("monthly");
  const annual = cadence === "annual";

  return (
    <section
      id="pricing"
      tabIndex={-1}
      className="scroll-mt-24 py-20 md:py-28"
    >
      {/* Band rhythm: paper here (comparison above is muted, FAQ below is
          muted — strict alternation page-wide). No border-t anymore: the
          comparison band above now carries its own border-b, and the two
          hairlines stacked into a double line (REV-C R2). A MAJOR beat
          (kept at py-20/28 — the conversion surface earns the room). */}
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.pricingEyebrow")}
          title={t("landing.pricingTitle")}
        />
        {/* Trial banner (REV-C R2) — replaces the TRIAL card. One honest
            line (14 days, no card, then pick — matching faqA6 exactly); the
            soft primary tint keeps it subordinate to the ladder below.
            Single [0.04] tint in BOTH themes (flat token law, ISSUE-045).
            The banner's own "Start free" button is gone (ISSUE-127 P9):
            the ladder's card CTAs directly below carry the signup action. */}
        <Reveal className="mt-10 flex items-center gap-3 rounded-2xl border border-primary/15 bg-primary/[0.04] px-6 py-5">
          <IconTile icon={Timer} />
          <p className="text-sm font-semibold md:text-base">{t("landing.pricingTrialHead")}</p>
        </Reveal>
        {/* Cadence toggle (Wave P23) — the pricing-4 frequency toggle
            re-authored through the section's own grammar: the LangPill
            segmented-pill shape (border + bg-card, selected = solid
            primary), token colors only (no blend modes), full-width at
            390px (grid-cols-2), 44px touch targets, ≤150ms color fades.
            The save chip fades in beside it on annual — the offer in the
            product's own words (annualLine's fact), no invented %. */}
        <Reveal className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <div
            role="group"
            aria-label={t("landing.billingPeriodLabel")}
            className="grid w-full grid-cols-2 rounded-full border bg-card p-1 sm:w-fit"
          >
            {(["monthly", "annual"] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cadence === c}
                onClick={() => setCadence(c)}
                className={cn(
                  "min-h-11 rounded-full px-6 text-sm font-semibold transition-colors duration-150",
                  cadence === c
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c === "monthly" ? t("landing.billingMonthly") : t("landing.billingAnnual")}
              </button>
            ))}
          </div>
          <AnimatePresence>
            {annual ? (
              <motion.span
                key="annual-save-chip"
                initial={reduce ? undefined : { opacity: 0, y: 4 }}
                animate={reduce ? undefined : { opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: 4 }}
                transition={{ duration: 0.15 }}
                className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary"
              >
                {t("landing.annualSaveChip")}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </Reveal>
        {/* ISSUE-127 P9: the "Recommended" pick is a plain-text label in
            the plan-name row — the old absolute -top-3.5 badge pill overhung
            the card frame and pushed the row out of alignment. Every card
            now shares one header line, so the tops align structurally and
            no pt-3.5 headroom hack is needed. */}
        <div className="mt-6 grid items-stretch gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
          {PLAN_KEYS.map((key, i) => {
            const plan = PLANS[key];
            const popular = Boolean(plan.popular);
            const features = lang === "ar" ? plan.featuresAr : plan.featuresEn;
            const prevId = ESCALATION_FROM[key];
            const prevName = prevId ? (lang === "ar" ? PLANS[prevId].nameAr : PLANS[prevId].nameEn) : null;
            // STARTER/GROWTH → the shared "get started"; BUSINESS → talk to
            // sales (the enterprise path the section also exposes via the
            // sales mailbox).
            const ctaLabel = key === "BUSINESS" ? t("landing.planCtaSales") : t("landing.pricingCta");
            // One source of truth: monthly priceSAR, or ×10 for the annual
            // bill (12 − 2 free months, per landing.annualLine).
            const price = annual ? plan.priceSAR * ANNUAL_BILLED_MONTHS : plan.priceSAR;
            return (
              <Reveal
                key={plan.id}
                delay={i * 0.07}
                // BUSINESS spans the md 2-col grid's full second row so the
                // ladder never orphans a half-width card; xl restores 1/3.
                className={cn("h-full", key === "BUSINESS" && "md:col-span-2 xl:col-span-1")}
              >
                {/* GROWTH earns the feature-ring gradient border (the rare
                    decoration, hero-adjacent showcase surfaces only) — it
                    paints its own border + fill, so TILE_SURFACE's
                    border/bg pair must NOT layer on top. Flat by law: no
                    lift, no colored shadow — the ring + primary CTA carry
                    the card's emphasis. */}
                <article
                  className={cn(
                    "flex h-full flex-col rounded-2xl p-6",
                    popular ? "feature-ring" : TILE_SURFACE,
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold">{lang === "ar" ? plan.nameAr : plan.nameEn}</h3>
                    {/* Plain-text pick (ISSUE-127 P9) — the feature-ring +
                        primary CTA carry the rest of the card's emphasis.
                        Readable text — the pick reaches SRs too. */}
                    {popular ? (
                      <span className="text-xs font-bold text-primary">{t("landing.popularBadge")}</span>
                    ) : null}
                  </div>
                  {/* Animated price (Wave P23): NumberFlow tweens the numeral
                      between cadences (180ms, motion-safe — it defers to
                      prefers-reduced-motion by default), while the currency
                      word + cadence unit stay static spans. The 4xl step (5xl
                      on md+) is the pricing card's conversion surface
                      (ISSUE-089 audit); tracking-tight pairs with
                      rtl:tracking-normal per the type-scale law; the row
                      wraps instead of clipping the widest figure in the
                      xl 3-col grid. */}
                  <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
                    {lang === "en" ? (
                      <span className="text-base font-semibold text-muted-foreground">{sarWord(lang)}</span>
                    ) : null}
                    <NumberFlow
                      value={price}
                      locales={numberLocale(lang)}
                      format={{ maximumFractionDigits: 0 }}
                      transformTiming={{ duration: 180 }}
                      className="text-4xl font-bold tracking-tight tabular-nums whitespace-nowrap md:text-5xl rtl:tracking-normal"
                    />
                    {lang === "ar" ? (
                      <span className="text-base font-semibold text-muted-foreground">{sarWord(lang)}</span>
                    ) : null}
                    <span className="text-sm font-medium text-muted-foreground">
                      {annual ? t("landing.priceUnitAnnual") : t("landing.priceUnit")}
                    </span>
                  </p>
                  {/* Feature checklist — the plan's numeric limits lead the
                      list (agents / messages / sources / members straight
                      from plans.ts, honesty law), so the card carries each
                      number exactly once. */}
                  <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/70 pt-4">
                    {prevName ? (
                      <li className="flex items-start gap-2 text-sm">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        <span className="leading-relaxed font-semibold text-foreground">
                          {t("landing.planEscalation", { plan: prevName })}
                        </span>
                      </li>
                    ) : null}
                    {/* Quick-Wins: at most 5 feature rows per card — the
                        landing card scans, the full list lives in-app
                        (Billing/plan picker). plans.ts is NOT trimmed. */}
                    {features.slice(0, 5).map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        <span className="leading-relaxed text-muted-foreground">{f}</span>
                      </li>
                    ))}
                  </ul>
                  {/* Pill geometry — the page's primary conversion CTAs are
                      rounded-full; CTA cluster pinned with mt-auto so
                      buttons align across cards (ISSUE-108). BUSINESS
                      routes to the real sales mailbox — the label must not
                      lie. */}
                  {key === "BUSINESS" ? (
                    <div className="mt-auto pt-6">
                      {/* Honesty bridge (ISSUE-107, QA S6): BUSINESS is also
                          manageable in-app (Billing view) — the landing card
                          must not imply sales is the only path. States plan
                          MANAGEMENT only; paid activation is not available
                          server-side yet and is never promised here. */}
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
                    </div>
                  )}
                </article>
              </Reveal>
            );
          })}
        </div>
        {/* Merged trust + footnotes row (Quick-Wins W3-c) — the security
            flank and the three separate footnote blocks collapse into ONE
            quiet closing row under the ladder: security answers the price
            objection, so the chips ride the inline start; on sm+ the VAT /
            payments footnotes + the enterprise contact sit on the inline end
            (the row wraps gracefully between sm and xl where both clusters
            can't share a line). */}
        <Reveal className="mt-8 border-t border-border/60 pt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            {/* Security + billing chips (REV-C R4 — moved from the showcase
                section; verified facts, dict keys stay test-pinned). */}
            <div className="flex flex-wrap gap-2">
              {SECURITY_KEYS.map((key) => (
                <Badge key={key} variant="outline" className="h-7 rounded-full px-3">
                  {t(key)}
                </Badge>
              ))}
              {/* Stripe-ready billing — the honest payments claim (sandbox
                  checkout; no Mada/Apple Pay wording). */}
              <Badge variant="outline" className="h-7 gap-1.5 rounded-full px-3">
                <CreditCard aria-hidden />
                {t("landing.showBilling")}
              </Badge>
            </div>
            {/* Footnotes + enterprise contact — the annual offer restated,
                the two payment notes (VAT at checkout · sandbox billing) with
                a middot separator, the enterprise path, and the quiet
                cross-link up to the comparison scorecard (Wave P23). */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <p className="text-xs font-semibold text-foreground">{t("landing.annualLine")}</p>
              <p className={cn("text-xs text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
                {/* ISSUE-118: currency stated explicitly for international
                    visitors (prices render via ر.س / SAR). */}
                {t("landing.pricingCurrencyNote")} <span aria-hidden>·</span> {t("landing.pricingVatNote")} <span aria-hidden>·</span> {t("landing.pricingPayNote")}
              </p>
              <p className="text-xs text-muted-foreground">{t("landing.pricingEnterprise")}</p>
              <a
                href="mailto:sales@wasil.ai"
                className="inline-flex min-h-11 items-center text-xs font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
              >
                {t("landing.pricingEnterpriseCta")}
              </a>
              <button
                type="button"
                onClick={() => scrollToSection("comparison")}
                className="inline-flex min-h-11 items-center text-xs font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
              >
                {t("landing.pricingCompareLink")}
              </button>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
