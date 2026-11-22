"use client";

/* ── Pricing — the paid ladder + honest trial banner ─────────────── */

import {
  Check,
  CreditCard,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtSAR } from "@/lib/format";
import { PLANS } from "@/lib/plans";
import { Reveal, SECTION_WRAP, SectionHead, IconTile, TILE_SURFACE } from "./shared";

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

// NOTE (ISSUE-127 simplification): the plan's numeric limits (agents /
// messages / sources / members) live in the feature checklist itself — the
// old icon "quota strip" above the checklist duplicated 4 of its 5 rows
// verbatim and inflated the cards (VLM audit), so it was removed.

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
            line (14 days, no card, then pick — matching faqA6 exactly); the
            soft primary tint keeps it subordinate to the ladder below.
            Single [0.04] tint in BOTH themes (flat token law, ISSUE-045 —
            final-cta's identical panel grammar carries no dark: override).
            The banner's own "Start free" button is gone (ISSUE-127 P9):
            its label duplicated this line's "14 days free" AND the hero's
            primary CTA — the ladder's card CTAs directly below carry the
            signup action, so the strip now reads as a disclosure, not a
            second decision row. */}
        {/* ISSUE-127 P18 (hairline tiers): border-primary/20 → /15 — the
            note above cites final-cta's panel as the IDENTICAL grammar and
            its hairline is /15; the /20 was a tier drift between the two
            [0.04] tint panels. The icon square also now renders through the
            shared IconTile (tile icons via the shared primitive) —
            byte-identical output (size-10 rounded-xl chip, size-5 icon),
            one source of truth. */}
        <Reveal className="mt-10 flex items-center gap-3 rounded-2xl border border-primary/15 bg-primary/[0.04] px-6 py-5">
          <IconTile icon={Timer} />
          <p className="text-sm font-semibold md:text-base">{t("landing.pricingTrialHead")}</p>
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
                    {/* Plain-text pick (ISSUE-127 P9) — replaces the badge
                        pill and the gradient hairline that sat under the
                        name; the feature-ring + primary CTA carry the rest
                        of the card's emphasis. Readable text (the old badge
                        was aria-hidden) — the pick now reaches SRs too. */}
                    {popular ? (
                      <span className="text-xs font-bold text-primary">{t("landing.popularBadge")}</span>
                    ) : null}
                  </div>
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
                  {/* Feature checklist — the plan's numeric limits lead the
                      list (agents / messages / sources / members straight
                      from plans.ts, honesty law), so the card carries each
                      number exactly once. */}
                  <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/70 pt-4">
                    {prevName ? (
                      <li className="flex items-start gap-2 text-sm">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        {/* ISSUE-127 P18: leading-relaxed joins the sibling
                            checklist rows — this was the only bare-leading
                            text-sm span in the list. */}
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
            can't share a line). capSecurityTitle dropped — the chips are
            self-explanatory in this company. */}
        {/* ISSUE-127 P18 (hairline tiers): /70 → /60 — this divider sits
            directly on the section's paper ground, not on a card surface;
            the /70 tier belongs to in-surface dividers (the plan checklists
            above), while every on-section-ground divider page-wide (proof
            rail, how-it-works rails) carries the /60 section tier. */}
        <Reveal className="mt-8 border-t border-border/60 pt-6">
          {/* ISSUE-127 P18: sm:flex was a dead class (the base `flex` already
              applies) and flex-col was never overridden — the sm+ row never
              flipped horizontal, so justify-between packed the two clusters
              on the COLUMN axis and the documented start/end single-line
              layout never rendered. sm:flex-row restores it (and wraps
              gracefully between sm and xl, as the note below describes). */}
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
