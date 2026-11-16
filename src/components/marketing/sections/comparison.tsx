"use client";

/* ── Comparison vs global platforms (category-level, honest) ─────── */

import { Check, Languages, MessageCircle, Minus, Rocket, Sparkles, Timer, Users, Wand2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { Reveal, scrollToSection, SectionHead } from "./shared";

// Every "Wasil" cell is a verified platform fact (see docs/security-endpoint-audit.md
// and src/lib/plans.ts); the "others" column describes category-level patterns
// published on global platforms' own sites — no named-competitor claims.
const COMPARISON_ROWS: {
  icon: LucideIcon;
  labelKey: string;
  wasilKey: string;
  othersKey: string;
}[] = [
  { icon: Languages, labelKey: "landing.cmpRow1Label", wasilKey: "landing.cmpRow1Wasil", othersKey: "landing.cmpRow1Others" },
  { icon: Timer, labelKey: "landing.cmpRow2Label", wasilKey: "landing.cmpRow2Wasil", othersKey: "landing.cmpRow2Others" },
  { icon: MessageCircle, labelKey: "landing.cmpRow3Label", wasilKey: "landing.cmpRow3Wasil", othersKey: "landing.cmpRow3Others" },
  { icon: Users, labelKey: "landing.cmpRow4Label", wasilKey: "landing.cmpRow4Wasil", othersKey: "landing.cmpRow4Others" },
  { icon: Rocket, labelKey: "landing.cmpRow5Label", wasilKey: "landing.cmpRow5Wasil", othersKey: "landing.cmpRow5Others" },
  { icon: Wand2, labelKey: "landing.cmpRow6Label", wasilKey: "landing.cmpRow6Wasil", othersKey: "landing.cmpRow6Others" },
];

export function Comparison({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t } = useI18n();
  return (
    <section id="comparison" tabIndex={-1} className="scroll-mt-24 py-20 md:py-28 focus-visible:outline-none">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t("landing.cmpEyebrow")} title={t("landing.cmpTitle")} sub={t("landing.cmpSub")} />
        <Reveal className="mt-12">
          <div className="overflow-hidden rounded-2xl border bg-card">
            {/* Column headers (sm+ only — stacked cards below are self-explanatory
                via the check/minus markers). Grid auto-placement follows the
                inline direction, so columns flip correctly under RTL. */}
            <div className="hidden grid-cols-[0.85fr_1.35fr_1.3fr] sm:grid">
              {/* Real capability header — this cell used to carry an sr-only copy
                  of the FIRST ROW's label ("Language"), mislabeling the column
                  for screen readers (WAVE-F audit). */}
              <div className="flex items-center px-4 py-3.5">
                <span className="text-sm font-bold text-muted-foreground">{t("landing.cmpCapabilityHeader")}</span>
              </div>
              {/* Sparkles marks the Wasil column header (the brand column);
                  body cells keep the per-row Check markers. */}
              <div className="flex items-center gap-2 border-s border-border/70 bg-primary/5 px-4 py-3.5 text-sm font-bold text-primary">
                <Sparkles className="size-3.5" aria-hidden />
                {t("landing.cmpColWasil")}
              </div>
              <div className="flex items-center gap-2 border-s border-border/70 px-4 py-3.5 text-sm font-bold text-muted-foreground">
                <Minus className="size-4" aria-hidden />
                {t("landing.cmpColOthers")}
              </div>
            </div>
            <ul className="divide-y divide-border/70">
              {COMPARISON_ROWS.map((row) => (
                /* Row hover tint is hover-capable devices only (no sticky
                    hover on touch); muted/30 keeps it subtler than the
                    Wasil cell tint. */
                <li
                  key={row.labelKey}
                  className="grid gap-3 px-4 py-4 transition-colors [@media(hover:hover)]:hover:bg-muted/30 sm:grid-cols-[0.85fr_1.35fr_1.3fr] sm:gap-0 sm:px-0 sm:py-0"
                >
                  <div className="flex items-center gap-2.5 sm:px-4 sm:py-4 md:py-5">
                    <row.icon className="size-4.5 shrink-0 text-muted-foreground/70" aria-hidden />
                    <span className="text-sm font-bold">{t(row.labelKey)}</span>
                  </div>
                  {/* Wasil cell — the check + tinted background carry the column
                      meaning on mobile where the header row is hidden; the
                      primary-tinted border adds column emphasis in the stacked
                      variant while the sm+ reset keeps the shared hairline
                      grammar (WAVE-F). */}
                  <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-3 sm:rounded-none sm:border-y-0 sm:border-e-0 sm:border-s sm:border-border/70 sm:px-4 sm:py-4 md:py-5">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span className="text-sm font-medium leading-relaxed">{t(row.wasilKey)}</span>
                  </div>
                  <div className="flex items-start gap-2 rounded-xl bg-muted/40 px-3.5 py-3 sm:rounded-none sm:border-s sm:border-border/70 sm:px-4 sm:py-4 md:py-5">
                    <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" aria-hidden />
                    <span className="text-sm leading-relaxed text-muted-foreground">{t(row.othersKey)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {/* Summary strip — quantifies the table honestly from its own row
              count (no invented claims): "6 of 6 capabilities included". */}
          <p className="mt-4 flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <Check className="size-4 text-primary" aria-hidden />
            {t("landing.cmpSummary", { count: COMPARISON_ROWS.length })}
          </p>
        </Reveal>
        {/* Conversion follow-through — the page's strongest persuasion
            surface used to dead-end with no next step (ISSUE-089). Pill
            geometry matches the hero/final CTAs (h-12 rounded-full). */}
        <Reveal className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            size="lg"
            className="h-12 rounded-full px-8 text-base shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/30"
            onClick={() => onAuth("signup")}
          >
            {t("landing.ctaStart")}
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 rounded-full bg-card/60 px-8 text-base backdrop-blur-sm hover:bg-card"
            onClick={() => scrollToSection("pricing")}
          >
            {t("landing.navPricing")}
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
