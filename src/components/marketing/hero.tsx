"use client";
// Landing hero — headline, CTAs, trust chips, and the animated chat mock.

import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { HeroChat } from "./hero-chat";
import { openDemoWidget } from "./sections/shared";

// Proof chips under the CTAs — exactly three. ISSUE-117 swap: the old trio
// (5-minute / bilingual / no-code) duplicated the facts band DIRECTLY below
// (fact1 "5 دقائق", fact3 "عربي + إنجليزي") — adjacent-adjacent repetition,
// the exact violation the no-duplicate-adjacency law exists for. The new
// trio is the canonical SaaS objection set (price-to-try / skill / cost):
// no-card (FinalCta's far-bottom repeat is a funnel bookend, not adjacency),
// no-code (unique), free trial (owned mid-page by the pricing banner only).
// Dict keys stay untouched.
const TRUST_KEYS = [
  "landing.trustNoCard",
  "landing.trustNoCode",
  "landing.trustTrial",
] as const;

export function Hero({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  const isAr = lang === "ar";
  const reduce = useReducedMotion();

  return (
    <section id="top" className="relative scroll-mt-24 overflow-hidden">
      {/* Decorative background — static token-colored grid lines (.grid-pattern
          in globals.css: border-derived lines, 44px cells, same radial mask
          the old animated squares used). Replaced the pulsing-squares block
          (ISSUE-089): the hero's ONE ambient moment is the scripted chat
          demo below — 6 concurrent loops broke the page's own
          one-motion-moment law. */}
      <div aria-hidden className="grid-pattern pointer-events-none absolute inset-0" />
      {/* Spotlight beam — premium light-source moment (pattern re-derived
          from smoothui header-5, re-skinned: brand token via color-mix
          instead of violet rgba, theme-adaptive, works in light AND dark).
          Centered + symmetric = direction-free in RTL. Entrance only; under
          reduced-motion it stays static at the resting opacity. */}
      <motion.div
        aria-hidden
        initial={reduce ? { opacity: 0.55 } : { opacity: 0, scaleX: 0.55 }}
        animate={reduce ? { opacity: 0.55 } : { opacity: 0.85, scaleX: 1 }}
        transition={{ duration: 1.2, ease: [0.23, 1, 0.32, 1] }}
        className="pointer-events-none absolute -top-24 left-1/2 h-[430px] w-[min(720px,110vw)] -translate-x-1/2 blur-xl"
        style={{
          background:
            "conic-gradient(from 180deg at 50% 0%, transparent 38%, color-mix(in oklab, var(--primary) 22%, transparent) 50%, transparent 62%)",
          maskImage: "linear-gradient(to bottom, black, transparent 92%)",
          WebkitMaskImage: "linear-gradient(to bottom, black, transparent 92%)",
        }}
      />
      {/* Blur blobs live in a clipped containment layer so they can never
          bleed past the hero onto the proof band — one overflow boundary
          instead of relying on the section's own paint order. ISSUE-108: a
          third ground-level blob deepens the teal mesh (gradient-craft
          backdrop v2 — token colors only, still theme-adaptive). */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-28 start-[12%] size-96 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute top-40 end-[5%] size-72 rounded-full bg-accent/40 blur-3xl" />
        <div className="absolute -bottom-24 start-[30%] size-80 rounded-full bg-primary/[0.07] blur-3xl" />
      </div>

      {/* ISSUE-108 D36b: the hero joins the page-wide 6xl content spine
          (was 7xl — the only section wider than every other; equal-edges law). */}
      <div className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-4 pb-12 pt-10 sm:px-6 md:pb-14 md:pt-14 lg:grid-cols-2">
        <div className="text-center lg:text-start">
          {/* Live-status pill (pattern from the registry conversion heroes):
              solid success dot. The animate-ping loop was dropped with the
              hero's other ambient loops (ISSUE-089) — the chat demo is the
              single motion moment. */}
          <Badge
            variant="secondary"
            className="animate-in-up gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-sm ring-1 ring-border/60"
          >
            <span aria-hidden className="relative flex size-2">
              <span className="relative inline-flex size-2 rounded-full bg-success" />
            </span>
            {t("landing.heroBadge")}
          </Badge>

          {/* QA S3 — deterministic accessible name: the inline `{" "}` keeps
              the visual gap, but name-from-contents across the text node +
              accent span still got read joined ("…24/7بالعربية…") by the a11y
              tree. aria-label wins over contents, so the SR name is ALWAYS
              the two phrases joined by one explicit space. Identical copy to
              what is rendered — no SR/visual mismatch. */}
          <h1
            aria-label={`${t("landing.heroTitle1")} ${t("landing.heroTitle2")}`}
            className={cn(
              // text-pretty (not balance): balance's even-line spreading
              // could break the accent phrase mid-phrase at 375; pretty only
              // avoids orphans, keeping heroTitle2 on one line.
              "animate-in-up mt-4 text-4xl font-bold text-pretty sm:text-5xl",
              isAr
                ? // Arabic: glyph density earns the xl 6xl step-up (still ~3
                  // lines) but NOT the 7xl step — at 72px it stacks 4-5 lines
                  // in the lg column. Leading stays loose: tightening would
                  // collide diacritics (390px AR wrap audit, docs/archive/
                  // UX-RESEARCH.md §6).
                  "leading-[1.35] tracking-normal xl:text-6xl"
                : // W1 display scale (docs/archive/DESIGN-DECISIONS.md §1.1):
                  // EN takes the full
                  // 4xl→7xl staircase — text-pretty + the smaller text-base
                  // sub keep the CTAs inside the first screen at lg/xl.
                  "leading-[1.15] tracking-tight lg:text-6xl xl:text-7xl",
            )}
            style={{ animationDelay: "0.08s" }}
          >
            {t("landing.heroTitle1")}{" "}
            {/* Accent phrase: static two-tone gradient (.gradient-text —
                paint-only, glyph shaping intact, theme-adaptive via
                color-mix). The panning sheen animation was removed with
                the hero's ambient loops (ISSUE-089). */}
            <span className="gradient-text">{t("landing.heroTitle2")}</span>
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
            <Button
              size="lg"
              className="h-12 rounded-full px-8 text-base shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/30"
              onClick={() => onAuth("signup")}
            >
              {t("landing.ctaStart")}
              {/* No size class — Button auto-sizes svg icons. */}
              <ArrowRight className="flip-rtl" aria-hidden />
            </Button>
            {/* "Try the agent" opens the embedded public demo widget that
                floats on this page — it used to open the auth dialog instead,
                which was both surprising (wrong target) and redundant (the
                widget was right there). Uses the shared launcher from
                sections/shared (the final CTA's secondary button mirrors
                this one, WAVE-F); falls back to the SIGN-UP form if the
                widget hasn't booted (blocked script, slow network) — a try
                intent must not dead-end on the sign-in form. */}
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-full bg-card/60 px-8 text-base backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:bg-card hover:shadow-sm"
              onClick={() => openDemoWidget(onAuth)}
            >
              <MessageCircle aria-hidden />
              {t("landing.ctaDemo")}
            </Button>
          </div>

          {/* Glass trust pills — three chips on one composited backdrop
              layer (WAVE-F). Mobile: 2-col grid where the widest chip (the
              setup promise) spans both columns — a centered 1-over-2 pyramid,
              never a ragged wrap; sm+: one nowrap centered row (no 3+1 wrap
              at 1440); lg: pinned to the inline start with the copy. */}
          <ul
            className="animate-in-up mx-auto mt-7 grid w-fit max-w-full grid-cols-2 items-center justify-items-center gap-2 rounded-3xl p-2 backdrop-blur sm:flex sm:flex-nowrap sm:justify-center lg:mx-0 lg:justify-start"
            style={{ animationDelay: "0.32s" }}
          >
            {TRUST_KEYS.map((key, i) => (
              <li
                key={key}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground",
                  i === 0 && "col-span-2",
                )}
              >
                <Check className="size-3.5 text-primary" aria-hidden />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        <div className="animate-in-up" style={{ animationDelay: "0.28s" }}>
          <HeroChat />
        </div>
      </div>

      {/* Hairline fade that hands off to the proof band (symmetric, so the
          same line reads identically in RTL and LTR). */}
      <div
        aria-hidden
        className="relative mx-auto h-px max-w-6xl bg-gradient-to-r from-transparent via-border/80 to-transparent"
      />
    </section>
  );
}
