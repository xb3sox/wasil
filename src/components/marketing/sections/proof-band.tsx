"use client";

/* ── Proof band (capability stats + disclosed persona marquee) ───── */

// W1 merged band (DESIGN-DECISIONS §2 row 2, O2): one contrast band that
// owns the page's capability facts (big-type StatTiles) AND the persona
// marquee with its honesty disclosure. Replaces FactsBand + TrustStrip
// (orchestrator deletes those once landing.tsx points here) — the old
// adjacency repeated hero-chip semantics right under the hero and put the
// bilingual claim on screen 4× in one scroll (UX-RESEARCH §6.3).
//
// Honesty law (UX-RESEARCH §2): stat values stay TEXTUAL capability facts —
// no count-up, no fabricated traction numerals; the quotes are illustrative
// personas with landing.trustNote rendered adjacent (never unlabeled); the
// marquee is a pausable ticker (WCAG 2.2.2), not ambient motion.

import * as React from "react";
import { useReducedMotion } from "framer-motion";
import { Pause, Play, Quote, Star } from "lucide-react";
import { Marquee } from "@/components/ui/marquee";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { TRUST_QUOTES } from "@/lib/i18n/dicts/marketing";
import { Reveal, StatTile, TILE_SURFACE } from "./shared";

// The four verified platform capabilities, dict-pinned in both locales.
// Rendered 2-col on phones (vertical StatTiles — a horizontal icon+text row
// cannot fit "عربي/إنجليزي" in a ~170px card, the documented ISSUE-081 AR
// overflow), 4-col from lg. No heading on the grid: the tiles are
// self-describing facts and the band's single h2 belongs to the marquee.
const FACTS = [
  { valueKey: "landing.fact1Value", labelKey: "landing.fact1Label" },
  { valueKey: "landing.fact2Value", labelKey: "landing.fact2Label" },
  { valueKey: "landing.fact3Value", labelKey: "landing.fact3Label" },
  { valueKey: "landing.fact4Value", labelKey: "landing.fact4Label" },
] as const;

// Initials for the persona avatar fallback (first letters of the first two
// words — decorative only; the real name sits right beside it). Works for
// Arabic and Latin names alike. Ported verbatim from trust-strip.tsx.
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("");
}

export function ProofBand() {
  const { t, lang, dir } = useI18n();
  // Reduced motion: the CSS marquee is disabled globally, so fall back to
  // the static grid instead of an unreachable (cut-off) ticker.
  const reduce = useReducedMotion();
  // Keyboard/AT pause: a state-driven play-state gate on the marquee tracks.
  // Pointer users already get pauseOnHover; this adds an explicit, focusable
  // control — auto-play text is unreadable at will for keyboard and
  // screen-reader users (WCAG 2.2.2 pause/stop/hide).
  const [paused, setPaused] = React.useState(false);

  // Quote card grammar ported verbatim from trust-strip.tsx — the marquee
  // keeps its exact surface so the merged band changes composition, not the
  // disclosed-persona presentation.
  const quoteCard = (q: (typeof TRUST_QUOTES)[number]) => (
    <figure className={cn(TILE_SURFACE, "flex w-[320px] flex-col p-6 sm:w-[400px]")}>
      <Quote className="size-5 text-primary/50" aria-hidden />
      <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
        {q.quote[lang]}
      </blockquote>
      {/* Persona row: initials Avatar (no fabricated photos — the honesty
          note below still governs) + stacked name/role for a clear
          attribution hierarchy in both languages. */}
      <figcaption className="mt-4 flex items-center gap-3 text-sm">
        <Avatar className="size-9 border">
          <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
            {initialsOf(q.name[lang])}
          </AvatarFallback>
        </Avatar>
        <span className="min-w-0">
          <span className="block font-bold">{q.name[lang]}</span>
          <span className="block text-xs text-muted-foreground">{q.role[lang]}</span>
        </span>
      </figcaption>
      <div className="mt-3 flex gap-0.5" aria-hidden>
        {Array.from({ length: 5 }).map((_, s) => (
          <Star key={s} className="size-4 fill-warning text-warning" />
        ))}
      </div>
      <span className="sr-only">5/5</span>
    </figure>
  );

  return (
    /* Contrast band rhythm (DESIGN-DECISIONS §1.1): one bg-muted/40 band
       between the paper hero and the features section, bordered with
       hairlines; the hero's own fade line hands off at the top edge. */
    <section className="border-y border-border/60 bg-muted/40 py-16 md:py-20">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* Top half — capability stats (facts 1-4). Reveal delay 0; the
            marquee half below staggers ≤ 90ms per the motion budget. */}
        <Reveal>
          <div className="grid grid-cols-2 gap-4 md:gap-6 lg:grid-cols-4">
            {FACTS.map((fact) => (
              <StatTile
                key={fact.valueKey}
                value={t(fact.valueKey)}
                label={t(fact.labelKey)}
              />
            ))}
          </div>
        </Reveal>

        {/* Bottom half — persona marquee under a band-level h2 (smaller
            than the section h2s; this is the band's ONLY heading, so the
            heading semantics stay single-h2). */}
        <Reveal delay={0.09} className="mt-14 md:mt-16">
          <h2 className="text-center text-xl font-semibold tracking-tight rtl:tracking-normal">
            {t("landing.trustTitle")}
          </h2>
          {/* Honesty label + pause control — these are illustrative personas,
              not verifiable customer testimonials; presenting them unlabeled
              is a compliance risk. The note sits ADJACENT to the marquee it
              governs, at the caption-legibility floor (text-xs). */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <p className="text-xs text-muted-foreground">{t("landing.trustNote")}</p>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              aria-pressed={paused}
              aria-label={paused ? t("landing.trustPlay") : t("landing.trustPause")}
              title={paused ? t("landing.trustPlay") : t("landing.trustPause")}
              onClick={() => setPaused((v) => !v)}
            >
              {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
            </Button>
          </div>
          {reduce ? (
            /* Static fallback — full grid, md pairs / lg trios so the
               quotes are always reachable without motion. (The whole half
               is already inside one Reveal — no per-card entrances.) */
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {TRUST_QUOTES.map((q) => (
                <div key={q.role.en}>{quoteCard(q)}</div>
              ))}
            </div>
          ) : (
            /* Infinite testimonial ticker (vendored @magicui/marquee).
               Repeated copies are aria-hidden inside Marquee; RTL reverses
               the scroll so quotes move in the reading direction; edge fade
               keeps cards from hard-clipping at the container sides. The
               tracks are the marquee's direct-child animated divs — the
               state pause and the focus-within gate both target them
               explicitly (pointer hover pause stays delegated to the
               Marquee itself). Cadence 60s → 48s per DESIGN-DECISIONS
               §1.2 — ticker, not ambience. */
            <div className="relative mt-10">
              <Marquee
                pauseOnHover
                reverse={dir === "rtl"}
                className={cn(
                  "[--duration:48s] [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] [&:focus-within>div]:[animation-play-state:paused]",
                  paused && "[&>div]:[animation-play-state:paused]",
                )}
              >
                {TRUST_QUOTES.map((q) => (
                  <div key={q.role.en}>{quoteCard(q)}</div>
                ))}
              </Marquee>
            </div>
          )}
        </Reveal>
      </div>
    </section>
  );
}
