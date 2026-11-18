"use client";

/* ── Comparison vs global platforms (category-level, honest) ─────── */

import { Check, Languages, MessageCircle, Minus, Rocket, Sparkles, Timer, Users, Wand2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { Reveal, SECTION_WRAP, SectionHead } from "./shared";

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
    // ISSUE-108 band rhythm: muted band here (testimonials above are paper,
    // pricing below is paper — strict alternation page-wide).
    <section id="comparison" tabIndex={-1} className="scroll-mt-24 bg-muted/40 py-20 md:py-28">
      <div className={SECTION_WRAP}>
        <SectionHead eyebrow={t("landing.cmpEyebrow")} title={t("landing.cmpTitle")} sub={t("landing.cmpSub")} />
        <Reveal className="mt-12">
          {/* ISSUE-108: a real <table> (was a div grid — screen readers heard
              loose text with no row/column mapping; R2 a11y finding). scope'd
              th's give AT the full matrix; the Wasil column keeps its primary
              tint + Check markers. On narrow viewports the table scrolls
              horizontally inside the rounded frame (min-w keeps one-line cells
              readable instead of crushing them) and the first column sticks
              (A1-24: sticky start-0 — the logical inset-inline-start, RTL-safe
              — with a solid bg-card so scrolled cells hide behind the row
              labels); sm+ fits without scrolling. Grid/table auto-flow follows
              the inline direction — columns flip correctly under RTL. */}
          <div className="overflow-x-auto rounded-2xl border bg-card">
            {/* border-separate (NOT border-collapse): position:sticky on th
                cells silently fails under collapsed borders in Chromium —
                the sticky row-label column (A1-24) needs separated borders.
                Row dividers move to the cells (border-b) so the hairlines
                render identically. */}
            <table className="w-full min-w-[620px] border-separate border-spacing-0">
              <thead>
                <tr>
                  {/* Real capability header — this cell used to carry an sr-only
                      copy of the FIRST ROW's label ("Language"), mislabeling the
                      column for screen readers (WAVE-F audit). Sticky to match
                      the row-label column below (A1-24): a horizontal swipe
                      keeps both the column head and the row labels frozen. */}
                  <th scope="col" className="sticky start-0 z-10 border-e border-border/40 border-b border-border/70 bg-card px-4 py-3.5 text-start text-sm font-bold text-muted-foreground">
                    {t("landing.cmpCapabilityHeader")}
                  </th>
                  {/* Sparkles marks the Wasil column header (the brand column);
                      body cells keep the per-row Check markers. */}
                  <th scope="col" className="border-b border-s border-b-border/70 border-s-border/70 bg-primary/5 px-4 py-3.5 text-start text-sm font-bold text-primary">
                    <span className="flex items-center gap-2">
                      <Sparkles className="size-3.5 shrink-0" aria-hidden />
                      {t("landing.cmpColWasil")}
                    </span>
                  </th>
                  <th scope="col" className="border-b border-s border-b-border/70 border-s-border/70 px-4 py-3.5 text-start text-sm font-bold text-muted-foreground">
                    <span className="flex items-center gap-2">
                      <Minus className="size-4 shrink-0" aria-hidden />
                      {t("landing.cmpColOthers")}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  /* Row hover tint is hover-capable devices only (no sticky
                      hover on touch); muted/30 keeps it subtler than the
                      Wasil cell tint. */
                  <tr key={row.labelKey} className="transition-colors last:[&>*]:border-b-0 [@media(hover:hover)]:hover:bg-muted/30">
                    {/* Sticky row-label cell (A1-24): own solid bg-card so the
                        tr hover tint never bleeds through and scrolled cells
                        hide behind the label; border-e marks the frozen edge.
                        border-b on every cell replaces the tr border that
                        border-separate no longer draws. */}
                    <th scope="row" className="sticky start-0 z-10 border-e border-border/40 border-b border-border/60 bg-card px-4 py-4 text-start md:py-5">
                      <span className="flex items-center gap-2.5">
                        <row.icon className="size-4.5 shrink-0 text-muted-foreground/70" aria-hidden />
                        <span className="text-sm font-bold">{t(row.labelKey)}</span>
                      </span>
                    </th>
                    {/* Wasil cell — the check + tinted background carry the
                        column meaning everywhere (the header is one scroll
                        away on mobile). */}
                    <td className="border-b border-s border-b-border/60 border-s-border/70 bg-primary/5 px-4 py-4 md:py-5">
                      <span className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        <span className="text-sm font-medium leading-relaxed">{t(row.wasilKey)}</span>
                      </span>
                    </td>
                    <td className="border-b border-s border-b-border/60 border-s-border/70 px-4 py-4 md:py-5">
                      <span className="flex items-start gap-2">
                        <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" aria-hidden />
                        <span className="text-sm leading-relaxed text-muted-foreground">{t(row.othersKey)}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Summary strip — plain sentence (A1-27: the copy dropped its
              {count} interpolation, so no vars are passed); still claims
              nothing beyond what the table above shows. */}
          <p className="mt-4 flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <Check className="size-4 text-primary" aria-hidden />
            {t("landing.cmpSummary")}
          </p>
        </Reveal>
        {/* Conversion follow-through — ONE primary CTA (ISSUE-108 budget:
            the secondary pricing scroll-link is gone; pricing is the next
            section anyway). Pill geometry matches the hero/final CTAs. */}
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
