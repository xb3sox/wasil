"use client";

/* ── Pricing — the paid ladder + honest trial banner ─────────────── */

import {
  BookOpen,
  Bot,
  Check,
  CreditCard,
  MessageSquare,
  Timer,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, fmtSAR } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

// REV-C R2: TRIAL leaves the grid — its card implied a perpetual free
// plan and contradicted faqA6 (14 free days, then pause or pick). The
// ladder is the three PAID tiers; the banner above states the trial.
const PLAN_KEYS = ["STARTER", "GROWTH", "BUSINESS"] as const;

// Feature escalation: each paid tier opens with "Everything in {prev}, plus"
// so the ladder reads as growth, not unrelated lists (WAVE-F audit).
const ESCALATION_FROM: Partial<Record<(typeof PLAN_KEYS)[number], (typeof PLAN_KEYS)[number]>> = {
  GROWTH: "STARTER",
  BUSINESS: "GROWTH",
};

// Quota strip — the four numeric limits render as scannable icon stats.
// Values come from PLANS at render time (nothing hardcoded here), so the
// strip can never drift from plans.ts — honesty law.
const QUOTAS: { icon: LucideIcon; labelKey: string; pick: (plan: (typeof PLANS)[(typeof PLAN_KEYS)[number]]) => number }[] = [
  { icon: Bot, labelKey: "landing.planQAgents", pick: (p) => p.agents },
  { icon: MessageSquare, labelKey: "landing.planQMsgs", pick: (p) => p.messagesPerMonth },
  { icon: BookOpen, labelKey: "landing.planQSources", pick: (p) => p.knowledgeSources },
  { icon: Users, labelKey: "landing.planQMembers", pick: (p) => p.members },
];

// Security flank (REV-C R4) — moved from the showcase section: security
// answers the PRICE objection, so the chips land where it peaks, right
// under the ladder. Verified facts; dict keys stay test-pinned.
const SECURITY_KEYS = [
  "landing.capIsolation",
  "landing.capRoles",
  "landing.capAudit",
  "landing.cap2fa",
] as const;

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();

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
            line (14 days, no card, then pick — matching faqA6 exactly) +
            one CTA; the soft primary tint keeps it subordinate to the
            ladder below. */}
        <Reveal className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary/20 bg-primary/[0.04] px-6 py-5 dark:bg-primary/10 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Timer className="size-5" aria-hidden />
            </span>
            <p className="text-sm font-semibold md:text-base">{t("landing.pricingTrialHead")}</p>
          </div>
          <Button className="h-11 shrink-0 rounded-full px-6" onClick={() => onAuth("signup")}>
            {t("landing.ctaStart")}
          </Button>
        </Reveal>
        {/* pt-3.5: headroom for the popular badge (absolute -top-3.5) so the
            adjacent card tops stay visually aligned (WAVE-F audit). The row
            gap clears the 14px badge overhang at every breakpoint — 2px at
            390px (gap-4, single column), 10px from md up (gap-6, two/three
            columns). */}
        <div className="mt-6 grid items-stretch gap-4 pt-3.5 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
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
            return (
              <Reveal
                key={plan.id}
                delay={i * 0.07}
                // BUSINESS spans the md 2-col grid's full second row so the
                // ladder never orphans a half-width card; xl restores 1/3.
                className={cn("h-full", key === "BUSINESS" && "md:col-span-2 xl:col-span-1")}
              >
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
                  {/* GROWTH earns the feature-ring gradient border (the rare
                      decoration, hero-adjacent showcase surfaces only) — it
                      paints its own border + fill, so TILE_SURFACE's
                      border/bg pair must NOT layer on top. REV-B #10: the
                      popular card carries the primary CTA, so hover lift
                      feedback is honest affordance (motion-safe per the
                      motion law). */}
                  <article
                    className={cn(
                      "relative flex h-full flex-col rounded-2xl p-6",
                      popular
                        ? "feature-ring shadow-xl shadow-primary/20 transition-all motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-2xl motion-safe:hover:shadow-primary/25"
                        : TILE_SURFACE,
                    )}
                  >
                    <h3 className="text-lg font-bold">{lang === "ar" ? plan.nameAr : plan.nameEn}</h3>
                    {/* GROWTH accent — a token-gradient hairline under the plan
                        name; the ring + badge + shadow carry the rest. */}
                    {popular ? (
                      <span
                        aria-hidden
                        className="mt-2 h-1 w-12 rounded-full bg-gradient-to-r from-transparent via-primary/60 to-transparent"
                      />
                    ) : null}
                    {/* Price at the 4xl step (5xl on md+ where cards have
                        room) — a pricing card's numeral is the conversion
                        surface (ISSUE-089 audit). tracking-tight pairs with
                        rtl:tracking-normal per the type-scale law; the row
                        wraps instead of clipping the widest figure in the
                        xl 3-col grid. All ladder plans are paid — the old
                        TRIAL free-price branch is gone (REV-C R2). */}
                    <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-4xl font-bold tracking-tight tabular-nums whitespace-nowrap md:text-5xl rtl:tracking-normal">
                        {fmtSAR(plan.priceSAR, lang)}
                      </span>
                      <span className="text-sm font-medium text-muted-foreground">
                        {t("landing.priceUnit")}
                      </span>
                    </p>
                    {/* Quota strip — the plan's four numeric limits as icon
                        stats (wraps safely at 375px). The aria-label carries
                        the plan name so screen readers get "Growth: 10
                        agents…". */}
                    <ul
                      aria-label={lang === "ar" ? plan.nameAr : plan.nameEn}
                      className="mt-4 flex flex-wrap gap-x-3.5 gap-y-1.5 rounded-xl border bg-background/60 px-3 py-2.5"
                    >
                      {QUOTAS.map((q) => (
                        <li key={q.labelKey} className="flex items-center gap-1.5">
                          <q.icon className="size-3.5 shrink-0 text-primary" aria-hidden />
                          <span className="text-xs font-bold tabular-nums">{fmtNumber(q.pick(plan), lang)}</span>
                          <span className="text-2xs text-muted-foreground">{t(q.labelKey)}</span>
                        </li>
                      ))}
                    </ul>
                    <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/70 pt-4">
                      {prevName ? (
                        <li className="flex items-start gap-2 text-sm">
                          <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                          <span className="font-semibold text-foreground">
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
                </div>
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
            can't share a line). capSecurityTitle dropped — the chips are
            self-explanatory in this company. */}
        <Reveal className="mt-8 border-t border-border/70 pt-6">
          <div className="flex flex-col gap-4 sm:flex sm:flex-wrap sm:items-center sm:justify-between">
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
            {/* Footnotes + enterprise contact — the annual offer, the two
                payment notes (VAT at checkout · sandbox billing) with a
                middot separator, and the enterprise path (annual line stays
                static per A1-04 — the billing-cadence toggle was
                presentational-only and read as a dark pattern). */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <p className="text-xs font-semibold text-foreground">{t("landing.annualLine")}</p>
              <p className={cn("text-xs text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
                {/* ISSUE-118: currency stated explicitly for international
                    visitors (prices render via fmtSAR = ر.س / SAR). */}
                {t("landing.pricingCurrencyNote")} <span aria-hidden>·</span> {t("landing.pricingVatNote")} <span aria-hidden>·</span> {t("landing.pricingPayNote")}
              </p>
              <p className="text-xs text-muted-foreground">{t("landing.pricingEnterprise")}</p>
              <a
                href="mailto:sales@wasil.ai"
                className="inline-flex min-h-11 items-center text-xs font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
              >
                {t("landing.pricingEnterpriseCta")}
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
