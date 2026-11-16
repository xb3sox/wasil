"use client";

/* ── How it works ────────────────────────────────────────────────── */

import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { FlaskConical, FolderUp, PenLine, Rocket, Sparkles, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { GlyphStep, IconTile, Reveal, SectionHead, TILE_SURFACE } from "./shared";

const STEPS: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: PenLine, titleKey: "landing.howStep1Title", descKey: "landing.howStep1Desc" },
  { icon: FolderUp, titleKey: "landing.howStep2Title", descKey: "landing.howStep2Desc" },
  { icon: FlaskConical, titleKey: "landing.howStep3Title", descKey: "landing.howStep3Desc" },
  { icon: Rocket, titleKey: "landing.howStep4Title", descKey: "landing.howStep4Desc" },
];

export function HowItWorks() {
  const { t, lang } = useI18n();
  const reduce = useReducedMotion();
  return (
    /* Contrast band (DESIGN-DECISIONS §1.1): sits on bg-muted/40, so no top
       hairline — the band itself marks the paper→band transition. */
    <section
      id="how"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted/40 py-20 md:py-28 focus-visible:outline-none"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t("landing.howEyebrow")} title={t("landing.howTitle")} sub={t("landing.howSub")} />
        <div className="relative isolate mt-12" style={{ "--rail-top": "40px" } as CSSProperties}>
          {/* Desktop connector rail (lg only): dashed line behind the step
              chips, visible in the gaps between cards. isolate + -z-10 keep it
              under the cards even mid-Reveal. transform-origin follows the
              reading direction; a static line renders under reduced motion.
              --rail-top = card padding-top (p-6 → 24px) + GlyphStep chip
              half-height (size-8 → 16px): derived, not a magic number
              (ISSUE-089) — updated from 46px when the marker moved to the
              shared GlyphStep primitive. */}
          {reduce ? (
            <div
              aria-hidden
              className="absolute top-(--rail-top) hidden start-[12.5%] end-[12.5%] border-t-2 border-dashed border-primary/30 lg:block"
            />
          ) : (
            <motion.div
              aria-hidden
              className="absolute top-(--rail-top) hidden start-[12.5%] end-[12.5%] border-t-2 border-dashed border-primary/30 lg:block"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.9, ease: "easeOut" }}
              style={{ transformOrigin: lang === "ar" ? "right" : "left" }}
            />
          )}
          {/* Mobile spine (<md): a start-edge dotted connector runs down the
              single column, visually chaining the step chips (WAVE-F). The
              desktop rail above takes over from lg. */}
          <ol className="grid gap-4 md:gap-6 border-s-2 border-dashed border-primary/20 ps-6 md:border-s-0 md:ps-0 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.titleKey}>
                <Reveal delay={i * 0.08} className="h-full">
                  <article className={cn(TILE_SURFACE, "p-6")}>
                    {/* GlyphStep carries the numeral + "/ total" ghost — the h3
                        never repeats the number (WAVE-F). Numerals stay Latin
                        (direction-neutral; matches fmtNumber's
                        ar-SA-u-nu-latn convention). */}
                    <GlyphStep index={i + 1} total={STEPS.length} />
                    <h3 className="mt-4 text-lg font-bold">{t(step.titleKey)}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
        {/* Inline conversion strip (O4 — the hero→comparison stretch carried
            zero conversion points, UX-RESEARCH §4): the section takes NO
            onAuth prop, so the CTA is a real anchor to /login?mode=signup —
            deep-linkable, middle-clickable, consistent with the redesign's
            anchor law. buttonVariants (comparison.tsx import pattern) with
            pill geometry echoing the hero/comparison CTAs (h-11 rounded-full). */}
        <Reveal className="mt-10 md:mt-12">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card px-6 py-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <IconTile icon={Sparkles} />
              <p className="text-sm font-medium md:text-base">{t("landing.howCtaLine")}</p>
            </div>
            <a
              href="/login?mode=signup"
              className={cn(buttonVariants({ variant: "default" }), "h-11 shrink-0 rounded-full px-6")}
            >
              {t("landing.ctaStart")}
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
