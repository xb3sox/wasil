"use client";

/* ── Comparison vs global platforms — the split scorecard ──────────
   The old 3-column table was the densest text block on the page AND the only
   section requiring horizontal dragging on mobile (620px inside a 343px
   frame). Now: two panels — Wasil's half is elevated, brand-tinted, check
   rows; the "global platforms" half is flat, muted, minus rows. The surface
   contrast IS the argument; each row is an icon + short phrase.

   Honesty laws: every Wasil phrase is a verified platform fact
   (docs/security-endpoint-audit.md, src/lib/plans.ts); the "others" phrases
   describe category-level patterns published on global platforms' own sites
   — no named-competitor claims. Screen readers get the capability name as an
   sr-only prefix per row, so the matrix semantics survive without a table. */

import {
  Check,
  ChevronsDown,
  Languages,
  MessageCircle,
  Minus,
  Receipt,
  Rocket,
  Sparkles,
  Users,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { Reveal, SECTION_WRAP, SectionHead } from "./shared";

// One list drives BOTH panels (row parity is structural, not copy-pasted).
const COMPARISON_ROWS: { icon: LucideIcon; labelKey: string; wasilKey: string; othersKey: string }[] = [
  { icon: Languages, labelKey: "landing.cmpRow1Label", wasilKey: "landing.cmpS1W", othersKey: "landing.cmpS1O" },
  { icon: Receipt, labelKey: "landing.cmpRow2Label", wasilKey: "landing.cmpS2W", othersKey: "landing.cmpS2O" },
  { icon: MessageCircle, labelKey: "landing.cmpRow3Label", wasilKey: "landing.cmpS3W", othersKey: "landing.cmpS3O" },
  { icon: Users, labelKey: "landing.cmpRow4Label", wasilKey: "landing.cmpS4W", othersKey: "landing.cmpS4O" },
  { icon: Rocket, labelKey: "landing.cmpRow5Label", wasilKey: "landing.cmpS5W", othersKey: "landing.cmpS5O" },
  { icon: Wand2, labelKey: "landing.cmpRow6Label", wasilKey: "landing.cmpS6W", othersKey: "landing.cmpS6O" },
];

export function Comparison({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t } = useI18n();
  return (
    // Band rhythm: muted band here (testimonials above are paper, pricing
    // below is paper — strict alternation page-wide).
    <section id="comparison" tabIndex={-1} className="scroll-mt-24 bg-muted/40 py-16 md:py-24">
      <div className={SECTION_WRAP}>
        <SectionHead eyebrow={t("landing.cmpEyebrow")} title={t("landing.cmpTitle")} sub={t("landing.cmpSub")} />
        <Reveal className="mt-10">
          <div className="grid gap-4 md:gap-0">
            {/* One card, two halves — the md hairline divider is logical
                (border-s) so it flips with the reading direction. Rounded
                outer frame, overflow-hidden keeps the internal tint inside. */}
            <div className="grid gap-4 overflow-hidden rounded-2xl border bg-card md:grid-cols-2 md:gap-0">
              {/* ── Wasil panel — elevated + brand-tinted ── */}
              <div
                aria-label={t("landing.cmpColWasil")}
                className="relative flex flex-col bg-gradient-to-b from-primary/[0.07] to-transparent p-6 md:p-8"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                    <Sparkles className="size-4.5" aria-hidden />
                  </span>
                  <h3 className="text-base font-bold text-primary">{t("landing.cmpColWasil")}</h3>
                </div>
                <ul className="mt-5 flex flex-col gap-1">
                  {COMPARISON_ROWS.map((row) => (
                    <li
                      key={row.wasilKey}
                      className="flex items-center gap-3 border-b border-border/50 py-3 last:border-b-0"
                    >
                      {/* sr-only capability name preserves the old table's
                          "what dimension" for screen readers. */}
                      <span className="sr-only">{`${t(row.labelKey)}: `}</span>
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <row.icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-semibold">{t(row.wasilKey)}</span>
                      <Check className="size-5 shrink-0 text-success" aria-hidden />
                    </li>
                  ))}
                </ul>
              </div>

              {/* ── Others panel — flat, muted, clearly second ── */}
              <div
                aria-label={t("landing.cmpColOthers")}
                className="flex flex-col border-border/70 bg-muted/30 p-6 md:border-s md:p-8"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Languages className="size-4.5" aria-hidden />
                  </span>
                  <h3 className="text-base font-bold text-muted-foreground">{t("landing.cmpColOthers")}</h3>
                </div>
                <ul className="mt-5 flex flex-col gap-1">
                  {COMPARISON_ROWS.map((row) => (
                    <li
                      key={row.othersKey}
                      className="flex items-center gap-3 border-b border-border/40 py-3 last:border-b-0"
                    >
                      <span className="sr-only">{`${t(row.labelKey)}: `}</span>
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground/70">
                        <row.icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 text-sm text-muted-foreground">{t(row.othersKey)}</span>
                      <Minus className="size-4 shrink-0 text-muted-foreground/50" aria-hidden />
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Mobile stacking seam — the two panels become one column; a
                centered direction-free glyph marks the deliberate "vs" fold
                (hidden on md where the panels sit side by side). */}
            <div aria-hidden className="flex justify-center md:hidden">
              <ChevronsDown className="size-4 text-muted-foreground/40" />
            </div>
          </div>
          {/* Summary strip — plain honest sentence (A1-27). */}
          <p className="mt-5 flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <Check className="size-4 text-primary" aria-hidden />
            {t("landing.cmpSummary")}
          </p>
        </Reveal>
        {/* Conversion follow-through — ONE primary CTA; pill geometry matches
            the hero/final CTAs. */}
        <Reveal className="mt-8 flex justify-center">
          <Button
            size="lg"
            className="h-12 rounded-full px-8 text-base shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/30"
            onClick={() => onAuth("signup")}
          >
            {t("landing.cmpCta")}
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
