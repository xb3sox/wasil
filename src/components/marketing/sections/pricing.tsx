"use client";

/* ── Pricing — the metered ladder ────────────────────────────────── */

import {
  BookOpen,
  Bot,
  Check,
  MessageSquare,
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

const PLAN_KEYS = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"] as const;

// Feature escalation: each paid tier opens with "Everything in {prev}, plus"
// so the ladder reads as growth, not four unrelated lists (WAVE-F audit).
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

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();

  return (
    <section
      id="pricing"
      tabIndex={-1}
      className="scroll-mt-24 border-t border-border/60 py-20 md:py-28"
    >
      {/* Band rhythm: paper here (comparison above is muted, FAQ below is
          muted — strict alternation page-wide). A MAJOR beat (kept at
          py-20/28 — the conversion surface earns the room). */}
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.pricingEyebrow")}
          title={t("landing.pricingTitle")}
        />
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
            // the section also exposes via the sales mailbox).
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
                  {/* GROWTH earns the feature-ring gradient border (the rare
                      decoration, hero-adjacent showcase surfaces only) — it
                      paints its own border + fill, so TILE_SURFACE's
                      border/bg pair must NOT layer on top. */}
                  <article
                    className={cn(
                      "relative flex h-full flex-col rounded-2xl p-6",
                      popular ? "feature-ring shadow-xl shadow-primary/20" : TILE_SURFACE,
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
                        wraps instead of clipping the widest figure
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
                      {features.map((f) => (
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
        {/* Consolidated footnote row — the annual offer, the payments note,
            and the enterprise contact lived in three separate centered
            blocks; one quiet row now carries them all (the annual line is
            static per A1-04 — the billing-cadence toggle was
            presentational-only and read as a dark pattern). */}
        <Reveal className="mt-8">
          <div className="flex flex-col items-center justify-center gap-x-6 gap-y-2 text-center sm:flex-row sm:flex-wrap">
            <p className="text-xs font-semibold text-foreground">{t("landing.annualLine")}</p>
            <p className={cn("text-xs text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
              {t("landing.pricingNote")}
            </p>
            <p className="text-xs text-muted-foreground">{t("landing.pricingEnterprise")}</p>
            <a
              href="mailto:sales@wasil.ai"
              className="inline-flex min-h-11 items-center text-xs font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
            >
              {t("landing.pricingEnterpriseCta")}
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
