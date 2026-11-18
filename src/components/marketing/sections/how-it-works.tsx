"use client";

/* ── How it works — steps + real product mock ────────────────────── */

// ISSUE-108: the section was the page's weakest visually (four uniform
// numbered text cards, zero product UI — R2 audit). Now a split layout:
// the four steps run as a compact vertical timeline (start-edge spine at
// every breakpoint — the old desktop rail only decorated a 4-across row),
// and the right half is a static mock of the actual builder: filled wizard
// fields, the step-3 playground exchange, and the publish state. Static by
// law (ISSUE-089) — the mock shows, it never plays.

import { Bot, FlaskConical, FolderUp, PenLine, Rocket, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { GlyphStep, IconTile, Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

const STEPS: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: PenLine, titleKey: "landing.howStep1Title", descKey: "landing.howStep1Desc" },
  { icon: FolderUp, titleKey: "landing.howStep2Title", descKey: "landing.howStep2Desc" },
  { icon: FlaskConical, titleKey: "landing.howStep3Title", descKey: "landing.howStep3Desc" },
  { icon: Rocket, titleKey: "landing.howStep4Title", descKey: "landing.howStep4Desc" },
];

/** Static builder mock — every label resolves from the dict (howMock* keys),
 *  mirroring the real wizard surfaces: business name + goal fields, the
 *  playground Q/A (the section's live step), and the ready-to-publish state. */
function BuilderMock() {
  const { t } = useI18n();
  return (
    <div className={cn(TILE_SURFACE, "p-6")}>
      {/* Builder chrome: badge + current step + 4-dot progress (step 3 active). */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconTile icon={Bot} />
          <div>
            <p className="text-sm font-bold">{t("landing.howMockBadge")}</p>
            <p className="text-xs text-muted-foreground">{t("landing.howMockStep")}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5" aria-hidden>
          {[0, 1, 2, 3].map((d) => (
            <span
              key={d}
              className={cn("size-2 rounded-full", d < 3 ? "bg-primary" : "bg-border")}
            />
          ))}
        </div>
      </div>

      {/* Steps 1–2 recap: filled read-only fields (input-look, not inputs —
          nothing here is editable; decorative mock, clearly framed as such). */}
      <div className="mt-5 grid gap-3">
        <div className="rounded-xl border bg-background px-3.5 py-2.5">
          <p className="text-xs font-medium text-muted-foreground">{t("landing.howMockNameLabel")}</p>
          <p className="mt-1 text-sm font-medium">{t("landing.howMockNameValue")}</p>
        </div>
        <div className="rounded-xl border bg-background px-3.5 py-2.5">
          <p className="text-xs font-medium text-muted-foreground">{t("landing.howMockGoalLabel")}</p>
          <p className="mt-1 text-sm font-medium">{t("landing.howMockGoalValue")}</p>
        </div>
      </div>

      {/* Step 3 — the playground exchange (conversation-card grammar: customer
          bubble at inline-start, agent reply at inline-end tinted primary). */}
      <div className="mt-5 rounded-xl border border-primary/20 bg-primary/5 p-4">
        <div className="flex flex-col gap-2.5">
          <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md border bg-card px-3.5 py-2 text-sm leading-relaxed shadow-sm">
            {t("landing.howMockPlayQ")}
          </p>
          <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground">
            {t("landing.howMockPlayA")}
          </p>
        </div>
      </div>

      {/* Step 4 preview — publish-ready state. */}
      <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-success/30 bg-success/10 px-3.5 py-2.5">
        <Rocket className="size-4 shrink-0 text-success" aria-hidden />
        <p className="text-sm font-semibold">{t("landing.howMockPubState")}</p>
      </div>
    </div>
  );
}

export function HowItWorks() {
  const { t } = useI18n();
  return (
    /* Contrast band (DESIGN-DECISIONS §1.1): sits on bg-muted/40, so no top
       hairline — the band itself marks the paper→band transition. */
    <section
      id="how"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted/40 py-20 md:py-28"
    >
      <div className={SECTION_WRAP}>
        <SectionHead eyebrow={t("landing.howEyebrow")} title={t("landing.howTitle")} sub={t("landing.howSub")} />
        <div className="mt-12 grid items-start gap-6 lg:grid-cols-2 lg:gap-10">
          {/* Left — the four steps as a vertical timeline. The start-edge
              dashed spine chains the step chips top-to-bottom in the reading
              direction at EVERY breakpoint (the old desktop-only horizontal
              rail is gone — one grammar, no breakpoint switch). */}
          <ol className="grid gap-4 border-s-2 border-dashed border-primary/20 ps-6">
            {STEPS.map((step, i) => (
              <li key={step.titleKey}>
                <Reveal delay={i * 0.08} className="h-full">
                  <article className={cn(TILE_SURFACE, "flex items-start gap-4 p-5")}>
                    {/* GlyphStep carries the numeral + "/ total" ghost — the h3
                        never repeats the number (WAVE-F). Numerals stay Latin
                        (direction-neutral; matches fmtNumber's
                        ar-SA-u-nu-latn convention). */}
                    <GlyphStep index={i + 1} total={STEPS.length} className="shrink-0" />
                    <div className="min-w-0">
                      <h3 className="text-base font-bold md:text-lg">{t(step.titleKey)}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                    </div>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
          {/* Right — the builder mock (visual anchor; sticky-ish calm: it
              simply sits, staggered after the steps). */}
          <Reveal delay={0.12} className="lg:sticky lg:top-24">
            <BuilderMock />
          </Reveal>
        </div>
        {/* Inline conversion strip (O4 — the hero→comparison stretch carried
            zero conversion points, UX-RESEARCH §4): the section takes NO
            onAuth prop, so the CTA is a next/link to /login?mode=signup —
            SPA-navigates like every other CTA on the page (A1-12) while still
            rendering a real anchor: deep-linkable, middle-clickable,
            consistent with the redesign's anchor law. buttonVariants
            (comparison.tsx import pattern) with pill geometry echoing the
            hero/comparison CTAs (h-11 rounded-full). */}
        <Reveal className="mt-10 md:mt-12">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card px-6 py-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <IconTile icon={Sparkles} />
              <p className="text-sm font-medium md:text-base">{t("landing.howCtaLine")}</p>
            </div>
            <Link
              href="/login?mode=signup"
              className={cn(buttonVariants({ variant: "default" }), "h-11 shrink-0 rounded-full px-6")}
            >
              {t("landing.ctaStart")}
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
