"use client";

/* ── Comparison vs global platforms — the visible-dimension scorecard ──
   REV-D: ONE frame, 6 dimensions × 3 columns (Wasil | dimension | others).
   The old two-panel split hid the dimension names in sr-only prefixes; now
   every dimension label is VISIBLE (center column on md+, the mini-card
   header on phones) — the matrix argues its own axes. Grid order flows
   start→end, so the Wasil column leads in BOTH locales (no hardcoded
   left/right anywhere). Mobile stacks each dimension into a bordered
   mini-card (label row, then the ✓ Wasil / − others compact lines).

   Honesty laws: every Wasil phrase is a verified platform fact
   (docs/security-endpoint-audit.md, src/lib/plans.ts); the "others" phrases
   describe category-level patterns published on global platforms' own sites
   — no named-competitor claims. Screen readers get the column name as an
   sr-only prefix per cell, so the matrix semantics survive without a table. */

import {
  Check,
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
import { openDemoWidget, Reveal, SECTION_WRAP, SectionHead } from "./shared";

// One list drives every row of the scorecard (row parity is structural,
// not copy-pasted).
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
    // below is paper — strict alternation page-wide). REV-B #2: full
    // bg-muted + border-y hairlines — the old /40 tint was imperceptible in
    // light mode, so the alternation read as two paper sections in a row.
    <section id="comparison" tabIndex={-1} className="scroll-mt-24 border-y border-border/60 bg-muted py-16 md:py-24">
      <div className={SECTION_WRAP}>
        <SectionHead eyebrow={t("landing.cmpEyebrow")} title={t("landing.cmpTitle")} sub={t("landing.cmpSub")} />
        {/* ONE scorecard frame (REV-D): header row + 6 dimension rows,
            rounded outer frame, overflow-hidden keeps the Wasil column tint
            inside. A single up-Reveal settles the whole frame as one block. */}
        <Reveal variant="up" className="mt-10">
          <div className="overflow-hidden rounded-2xl border bg-card">
            {/* Header row — mobile: Wasil badge at the inline start, the
                muted badge at the inline end; md+: the same 3-col grid the
                rows use, so each badge sits over its column in both locales
                (grid order, never hardcoded left/right). The center column
                belongs to the dimension labels — no badge needed there. */}
            <div className="flex items-center justify-between gap-3 border-b border-border/60 px-3 py-4 md:grid md:grid-cols-[1.2fr_0.8fr_1.2fr] md:px-0">
              <div className="flex min-w-0 items-center gap-2.5 md:ps-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
                  <Sparkles className="size-4" aria-hidden />
                </span>
                <h3 className="truncate text-sm font-bold text-primary">{t("landing.cmpColWasil")}</h3>
              </div>
              <span className="hidden md:block" aria-hidden />
              <div className="flex min-w-0 items-center gap-2.5 md:pe-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Languages className="size-4" aria-hidden />
                </span>
                <h3 className="truncate text-sm font-bold text-muted-foreground">{t("landing.cmpColOthers")}</h3>
              </div>
            </div>
            {/* Rows — the single COMPARISON_ROWS list keeps the two sides in
                lockstep. Mobile: each dimension is a bordered mini-card
                (label row, then the two compact lines); md+: one 3-col row
                with the dimension label centered between the phrases. The
                Wasil cell carries the brand tint (lighter in light mode,
                stronger in dark); order-* utilities move the DOM-first
                dimension label from its mobile header slot into the md
                center column without duplicating markup. */}
            <div className="flex flex-col gap-2.5 p-3 md:gap-0 md:p-0">
              {COMPARISON_ROWS.map((row) => (
                <div
                  key={row.labelKey}
                  className="max-md:rounded-xl max-md:border max-md:p-3 md:border-t md:border-border/60"
                >
                  <div className="flex flex-col gap-2 md:grid md:grid-cols-[1.2fr_0.8fr_1.2fr]">
                    {/* Dimension label — VISIBLE now: mobile card header on
                        top, md center cell (order-2 slots it between the
                        two phrases). */}
                    <div className="flex items-center gap-1.5 md:order-2 md:justify-center md:px-2 md:py-4">
                      <row.icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      <p className="text-xs font-medium text-muted-foreground">{t(row.labelKey)}</p>
                    </div>
                    {/* Wasil cell — leading column in both locales. */}
                    <div className="flex items-center gap-2 rounded-lg bg-primary/[0.06] px-3 py-2.5 dark:bg-primary/10 md:order-1 md:rounded-none md:px-4 md:py-4">
                      {/* sr-only column name keeps the matrix semantics for
                          screen readers (no table element). */}
                      <span className="sr-only">{`${t("landing.cmpColWasil")}: `}</span>
                      <Check className="size-4 shrink-0 text-success" aria-hidden />
                      <span className="min-w-0 text-sm font-semibold">{t(row.wasilKey)}</span>
                    </div>
                    {/* Others cell — flat, muted, clearly second (REV-B #6:
                        no icon squares, the iconless flatness IS the
                        argument). */}
                    <div className="flex items-center gap-2 px-3 py-2.5 md:order-3 md:px-4 md:py-4">
                      <span className="sr-only">{`${t("landing.cmpColOthers")}: `}</span>
                      <Minus className="size-4 shrink-0 text-muted-foreground/50" aria-hidden />
                      <span className="min-w-0 text-sm text-muted-foreground">{t(row.othersKey)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
        {/* Conversion follow-through — ONE primary CTA; pill geometry matches
            the hero/final CTAs. REV-C CTA #6: the label is a TRY promise
            (cmpCta), so it opens the demo widget (signup only as the
            not-yet-booted fallback) instead of routing to a form the label
            never promised. */}
        <Reveal className="mt-8 flex justify-center">
          <Button
            size="lg"
            className="h-12 rounded-full px-8 text-base shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/30"
            onClick={() => openDemoWidget(onAuth)}
          >
            {t("landing.cmpCta")}
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
