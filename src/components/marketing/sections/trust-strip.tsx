"use client";

/* ── Trust strip (anonymized customer quotes) ─────────────────────── */

import { useReducedMotion } from "framer-motion";
import { Quote, Star } from "lucide-react";
import { Marquee } from "@/components/ui/marquee";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { TRUST_QUOTES } from "@/lib/i18n/dicts/marketing";
import { Reveal, TILE_SURFACE } from "./shared";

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

// Quotes live in the dict module (@/lib/i18n/dicts/marketing → TRUST_QUOTES)
// so ALL landing copy resolves from the i18n layer — t() only resolves
// strings, so the array surface is a typed bilingual export with the same
// ar/en parity contract.

export function TrustStrip() {
  const { t, lang, dir } = useI18n();
  // Reduced motion: the CSS marquee is disabled globally, so fall back to the
  // static grid instead of an unreachable (cut-off) ticker.
  const reduce = useReducedMotion();

  const quoteCard = (q: (typeof TRUST_QUOTES)[number]) => (
    <figure className={cn(TILE_SURFACE, "flex w-[320px] flex-col p-6 sm:w-[400px]")}>
      <Quote className="size-5 text-primary/50" aria-hidden />
      <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
        {q.quote[lang]}
      </blockquote>
      {/* Persona row: initials Avatar (no fabricated photos — the honesty
          note above still governs) + stacked name/role for a clear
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
    <section
      className="py-16 md:py-24"
      aria-label={t("landing.trustAria")}
    >
      <div className="mx-auto max-w-7xl px-4">
        {/* Same h2 scale as every other section (SectionHead) — this proof
            section used to carry the weakest heading on the page. */}
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold text-balance md:text-4xl">
            {t("landing.trustTitle")}
          </h2>
          {/* Honesty label — these are illustrative personas, not verifiable
              customer testimonials; presenting them unlabeled is a compliance risk. */}
          <p className="mt-2 text-xs text-muted-foreground">{t("landing.trustNote")}</p>
        </Reveal>
        {reduce ? (
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {TRUST_QUOTES.map((q) => (
              <Reveal key={q.role.en} className="h-full">
                {quoteCard(q)}
              </Reveal>
            ))}
          </div>
        ) : (
          /* Infinite testimonial ticker (@magicui/marquee — ISSUE-078).
             Repeated copies are aria-hidden inside Marquee; RTL reverses the
             scroll so quotes move in the reading direction; edge fade keeps
             cards from hard-clipping at the container sides. */
          <Reveal className="relative mt-10">
            <Marquee
              pauseOnHover
              reverse={dir === "rtl"}
              className="[--duration:60s] [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
            >
              {TRUST_QUOTES.map((q) => (
                <div key={q.role.en} className="pe-0">
                  {quoteCard(q)}
                </div>
              ))}
            </Marquee>
          </Reveal>
        )}
      </div>
    </section>
  );
}
