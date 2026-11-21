"use client";
// Landing hero — The Living Instrument (ISSUE-127). Left: mono eyebrow →
// 3-line H1 → sub → dual CTAs → plain-text trust row. Right: ONE instrument
// (hero-console.tsx) replacing the old 3-card chat stack — the page's single
// ambient moment now lives inside a precision frame with a WORKING input.
// Background: the decorative substrate (grid + beam, restored and rebuilt
// per the hero-background polish pass) lives in the aria-hidden layer at
// the top of the JSX below — purely additive, behind the content spine.

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { HeroConsole } from "./hero-console";
import { openDemoWidget } from "./sections/shared";

// Plain-text trust row — composed from the strongest verifiable trio (no
// chip chrome: the audit's "chips compete with CTAs" verdict; text reads as
// metadata, not as a second decision row). "Free trial" is GONE — it
// duplicated the "Start free" CTA word-for-word; the 5-minute launch claim
// (scoped to the website-agent workflow, honesty law) is the stronger,
// differentiated signal.
const TRUST_KEYS = [
  "landing.trustReady",
  "landing.trustNoCard",
  "landing.trustNoCode",
] as const;

export function Hero({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  const isAr = lang === "ar";
  const reduce = useReducedMotion();
  const sectionRef = React.useRef<HTMLElement | null>(null);

  // Intentional fold fade-bleed (ISSUE-127 mobile mandate): while the hero
  // still crosses the fold, a paper-colored veil fades the viewport's bottom
  // edge so the console sinks into the page instead of being hard-sliced
  // mid-element. Disengages (+96px early) once the hero's end clears the
  // fold, so the proof band and the console's input are never veiled.
  const [foldVeil, setFoldVeil] = React.useState(false);
  React.useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      setFoldVeil(r.bottom > window.innerHeight + 96);
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section id="top" ref={sectionRef} className="relative scroll-mt-24 overflow-hidden">
      {/* Decorative background — restored by the hero-background polish pass
          (the P11 flat-surface cut had removed it entirely). Three purely
          presentational layers, all aria-hidden and pointer-dead, inside ONE
          overflow-hidden containment boundary so nothing can leak scroll
          width. The content spine below is `relative`, so it stacks above
          without needing z-indexes. Every color is a theme token via
          color-mix — no literal hex/rgba anywhere. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Grid substrate (.hero-grid, globals.css) — token-colored hairline
            field masked to fade before the section's edges. Fully symmetric
            pattern + centered mask: reads identically in RTL and LTR. */}
        <div className="hero-grid absolute inset-0" />
        {/* Atmosphere — ONE quiet primary wash (7% alpha, blur-3xl) hugging
            the instrument column; logical `end` mirrors with the console in
            RTL. Deliberately one blob, not the pre-P11 trio: depth without
            glow-slop. */}
        <div className="absolute top-[28%] end-[-6%] size-[27rem] rounded-full bg-primary/[0.07] blur-3xl" />
        {/* Spotlight — the hero's single authored light-source moment: a
            centered conic shaft entering from above the fold. NOTE: the old
            beam used `from 180deg`, which aims the colored wedge UP from the
            apex — outside the element — so it never actually painted
            (verified in-browser); `from 0deg` aims it down into the section.
            Centered via left-1/2 + the `translate` property, NOT mx-auto:
            the beam is wider than the mobile viewport, and over-constrained
            auto margins resolve to the START edge per direction (off-center
            + RTL-asymmetric); `translate` also composes cleanly with
            framer's `transform: scaleX` (CSS Transforms L2 order). Entrance
            only (1.2s ease-out, one shot, no loop); reduced-motion users
            get the static frame at half strength with a zero-length
            transition, so the hydration-time `reduce` flip lands instantly
            (the settle-guard pattern). */}
        <motion.div
          initial={reduce ? { opacity: 0.5 } : { opacity: 0, scaleX: 0.55 }}
          animate={reduce ? { opacity: 0.5 } : { opacity: 1, scaleX: 1 }}
          transition={
            reduce ? { duration: 0 } : { duration: 1.2, ease: [0.23, 1, 0.32, 1] }
          }
          className="absolute left-1/2 -top-28 h-[440px] w-[min(760px,132vw)] -translate-x-1/2 blur-xl"
          style={{
            background:
              "conic-gradient(from 0deg at 50% 0%, transparent 40%, color-mix(in oklab, var(--primary) 20%, transparent) 50%, transparent 60%)",
            maskImage: "linear-gradient(to bottom, black, transparent 86%)",
            WebkitMaskImage: "linear-gradient(to bottom, black, transparent 86%)",
          }}
        />
      </div>

      {/* Page-wide 6xl content spine (equal-edges law). Asymmetric columns
          (ISSUE-127): the copy column carries the display headline and earns
          the wider share — measured fits: "for your customers" ≈ 590px at
          60px, so the H1's 3-line law needs ~600px+ at the xl cap; the
          instrument frame stays compact at 0.82fr. */}
      <div className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 pb-14 pt-10 sm:px-6 md:pb-16 md:pt-14 lg:grid-cols-[1.18fr_0.82fr] lg:gap-12">
        <div className="text-center lg:text-start">
          {/* Mono eyebrow — the bilingual product truth (a capability, not an
              origin). Latin takes the telemetry treatment; Arabic keeps its
              natural spacing (tracking would break glyph joining). The lead
              mark is a filled tick (registration-mark grammar), not a hairline
              rule — a stray line read as an artifact (VLM round 2). */}
          <p
            className={cn(
              "animate-in-up flex items-center justify-center gap-2.5 text-primary lg:justify-start",
              isAr ? "text-xs font-bold" : "telemetry",
            )}
          >
            <span aria-hidden className="h-3 w-[3px] rounded-[1px] bg-primary" />
            {t("landing.heroBadge")}
          </p>

          {/* QA S3 — deterministic accessible name: aria-label wins over
              contents so the SR name is ALWAYS the two phrases joined by one
              explicit space (identical to the rendered copy). */}
          <h1
            aria-label={`${t("landing.heroTitle1")} ${t("landing.heroTitle2")}`}
            className={cn(
              // text-pretty (not balance): pretty only avoids orphans.
              // 2-line law (ISSUE-127 simplification): heroTitle2 renders as
              // a BLOCK — the accent phrase always leads its own line, so
              // the simplified title1 holds one line at every cap and the H1
              // settles at 2 lines total (a tighter, calmer hero).
              "animate-in-up mt-4 text-4xl font-bold text-pretty sm:text-5xl",
              isAr
                ? // Arabic: glyph density earns the xl step-up; leading
                  // stays loose so diacritics never collide.
                  "leading-[1.35] tracking-normal lg:text-5xl xl:text-6xl"
                : "leading-[1.15] tracking-tight lg:text-[3.375rem] xl:text-6xl",
            )}
            style={{ animationDelay: "0.08s" }}
          >
            {t("landing.heroTitle1")}{" "}
            {/* Accent phrase — static two-tone gradient (.gradient-text —
                paint-only, glyph shaping intact, theme-adaptive). block:
                always leads its own line (see the 2-line-law note above). */}
            <span className="gradient-text block">{t("landing.heroTitle2")}</span>
          </h1>

          <p
            className={cn(
              "animate-in-up mx-auto mt-4 max-w-xl text-base text-muted-foreground lg:mx-0",
              isAr ? "leading-loose" : "leading-relaxed",
            )}
            style={{ animationDelay: "0.16s" }}
          >
            {t("landing.heroSub")}
          </p>

          <div
            className="animate-in-up mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
            style={{ animationDelay: "0.24s" }}
          >
            {/* Press physics (ISSUE-127 calibration): CTAs respond to PRESS,
                not float — one active scale, no hover lift or shadow settle. */}
            <Button
              size="lg"
              className="h-12 rounded-full px-8 text-base transition active:scale-[0.97]"
              onClick={() => onAuth("signup")}
            >
              {t("landing.ctaStart")}
              <ArrowRight className="flip-rtl" aria-hidden />
            </Button>
            {/* "Try the agent" opens the embedded public demo widget that
                floats on this page; falls back to the SIGN-UP form if the
                widget hasn't booted (a try intent must not dead-end). */}
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-full px-8 text-base transition hover:border-primary/40 active:scale-[0.97]"
              onClick={() => openDemoWidget(onAuth)}
            >
              <MessageCircle aria-hidden />
              {t("landing.ctaDemo")}
            </Button>
          </div>

          {/* Plain-text trust row — one quiet line of metadata under the
              decision row. Mobile wraps as centered text (no chip borders to
              break mid-wrap); lg pins inline-start with the copy. */}
          <ul
            className="animate-in-up mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground lg:mx-0 lg:justify-start"
            style={{ animationDelay: "0.32s" }}
          >
            {TRUST_KEYS.map((key, i) => (
              <li key={key} className="flex items-center gap-1.5">
                {i > 0 ? (
                  <span aria-hidden className="me-3 text-border">
                    ·
                  </span>
                ) : null}
                <Check className="size-3.5 shrink-0 text-primary" aria-hidden />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        {/* The Living Console — the hero's single visual anchor. Mobile:
            pe on the inner frame reserves the floating demo-widget zone so
            the send control never sits under the FAB (ISSUE-127 clearance). */}
        <div className="animate-in-up mx-auto w-full max-w-md lg:max-w-lg" style={{ animationDelay: "0.28s" }}>
          <HeroConsole />
        </div>
      </div>

      {/* Hairline fade that hands off to the proof band (symmetric — reads
          identically in RTL and LTR). */}
      <div
        aria-hidden
        className="relative mx-auto h-px max-w-6xl bg-gradient-to-r from-transparent via-border/80 to-transparent"
      />

      {/* The fold veil — see the state hook above. Mobile only. Steeper
          two-stop gradient (via-60%): the launcher zone at the bottom must
          sit over fully-faded paper, never over legible transcript text
          (VLM mobile round: the returns-policy chip peeked through). */}
      {foldVeil ? (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-28 bg-gradient-to-b from-transparent via-background/60 to-background lg:hidden"
        />
      ) : null}
    </section>
  );
}
