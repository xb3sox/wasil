"use client";

/* ── Testimonials — the quote spread (disclosed illustrative personas) ──
   The old 3×2 grid of six identical cards was the audit's worst section
   (score 4: "no landing point, no reason to scan past card 2"). Now one
   FEATURED quote (large type, quote watermark, accent attribution) plays
   against the other personas' compact hairline rows in a single quiet
   container — asymmetry gives the eye a landing point and halves the
   section height.

   Honesty law: illustrative personas, not verifiable customers. The
   trustNote disclosure renders directly under the grid it governs — never
   unlabeled. No star ratings: a fabricated 5/5 on an invented persona is a
   claim with no shipped behavior behind it. */

import { Quote } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { TRUST_QUOTES } from "@/lib/i18n/dicts/marketing";
import { cn } from "@/lib/utils";
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

// Initials for the persona avatar fallback (first letters of the first two
// words — decorative only; the real name sits right beside it). Works for
// Arabic and Latin names alike.
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("");
}

export function Testimonials() {
  const { t, lang } = useI18n();
  // First quote is the featured voice; the rest render as compact rows
  // (TRUST_QUOTES holds four personas since the REV-C R1 dedupe; the
  // component just maps whatever it holds. Array order is stable — the
  // e-commerce owner leads.)
  const [featured, ...rest] = TRUST_QUOTES;
  return (
    // Paper band in the page rhythm (showcase above is muted, comparison
    // below is muted — strict alternation). A MINOR beat: the quiet trust
    // moment between two loud sections.
    <section className="py-14 md:py-20">
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.testiEyebrow")}
          title={t("landing.testiTitle")}
        />
        <div className="mt-8 grid gap-4 md:gap-6 lg:grid-cols-5">
          {/* ── Featured quote ── */}
          <Reveal className="lg:col-span-3">
            <figure
              className={cn(
                TILE_SURFACE,
                "relative flex h-full flex-col border-primary/20 bg-primary/[0.04] p-8 dark:bg-primary/10",
              )}
            >
              {/* Oversized quote watermark — layered depth, logical end inset
                  so it mirrors in RTL. */}
              <Quote aria-hidden className="absolute end-6 top-6 size-14 text-primary/10" />
              <blockquote
                className={cn(
                  "flex-1 text-lg font-medium text-foreground/90 md:text-2xl",
                  lang === "ar" ? "leading-loose" : "leading-relaxed",
                )}
              >
                {featured.quote[lang]}
              </blockquote>
              {/* Attribution — the inline-start accent bar ties the persona
                  row to the quote above it. Quick-Wins: the persona's
                  industry/role string is promoted from the old uppercase
                  sub-line into a Badge beside the name (same string, no
                  duplication, scannable at the new quote size). */}
              <figcaption className="mt-6 flex items-center gap-3 border-s-2 border-primary/20 ps-4">
                <Avatar className="size-10 border">
                  <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                    {initialsOf(featured.name[lang])}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold">{featured.name[lang]}</span>
                    <Badge
                      variant="outline"
                      className="h-5 rounded-full bg-card/60 px-2 text-2xs font-semibold"
                    >
                      {featured.role[lang]}
                    </Badge>
                  </span>
                </span>
              </figcaption>
            </figure>
          </Reveal>

          {/* ── Compact voice rows ── the remaining personas in one divided
              container; each row is a flex-1 voice, not a card. */}
          <Reveal delay={0.07} className="lg:col-span-2">
            <div className="flex h-full flex-col divide-y divide-border/70 rounded-2xl border bg-card">
              {rest.map((q) => (
                <figure key={q.role.en} className="flex flex-1 items-start gap-3 px-5 py-4">
                  <Avatar className="size-9 shrink-0 border">
                    <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
                      {initialsOf(q.name[lang])}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm font-bold">
                      {q.name[lang]}
                      <span className="text-xs font-normal text-muted-foreground">· {q.role[lang]}</span>
                    </p>
                    <blockquote
                      className={cn(
                        // REV-B #7: quotes at text-sm (12px Arabic sat
                        // below the comfortable legibility floor), clamped
                        // to two lines so each row stays a one-glance voice.
                        "mt-1 line-clamp-2 text-sm text-muted-foreground",
                        lang === "ar" ? "leading-loose" : "leading-relaxed",
                      )}
                    >
                      {q.quote[lang]}
                    </blockquote>
                  </div>
                </figure>
              ))}
            </div>
          </Reveal>
        </div>
        {/* Honesty label — adjacent to the grid it governs, at the caption
            legibility floor. */}
        <p className="mt-6 text-center text-xs text-muted-foreground">
          {t("landing.trustNote")}
        </p>
      </div>
    </section>
  );
}
