"use client";

/* ── How it works ────────────────────────────────────────────────── */

import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { FlaskConical, FolderUp, PenLine, Rocket, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { Reveal, SectionHead, TILE_SURFACE } from "./shared";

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
    <section id="how" tabIndex={-1} className="scroll-mt-24 bg-muted/40 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead eyebrow={t("landing.howEyebrow")} title={t("landing.howTitle")} sub={t("landing.howSub")} />
        <div className="relative isolate mt-12" style={{ "--rail-top": "46px" } as CSSProperties}>
          {/* Desktop connector rail (lg only): dashed line behind the step
              chips, visible in the gaps between cards. isolate + -z-10 keep it
              under the cards even mid-Reveal. transform-origin follows the
              reading direction; a static line renders under reduced motion.
              --rail-top = card padding-top (p-6 → 24px) + chip half-height
              (size-11 → 22px): replaces the bare top-[45px] magic number
              (off-center by 1px) with its derivation (ISSUE-089). */}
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
              desktop rail below takes over from lg. */}
          <ol className="grid gap-5 border-s-2 border-dashed border-primary/20 ps-6 md:border-s-0 md:ps-0 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.titleKey}>
                <Reveal delay={i * 0.08} className="h-full">
                  <article className={cn(TILE_SURFACE, "p-6")}>
                    {/* The chip carries the numeral — the h3 used to repeat it
                        ("1. أنشئ وكيلك") which read as duplication (WAVE-F). */}
                    <span className="flex size-11 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground shadow-sm">
                      {fmtNumber(i + 1, lang)}
                    </span>
                    <h3 className="mt-4 text-lg font-bold">{t(step.titleKey)}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
