"use client";

/* ── Testimonials (mid-page proof — disclosed illustrative personas) ── */

// ISSUE-108 D36c: the persona quotes moved out of the hero-adjacent proof
// band to here, mid-page (R1 research: re-seed proof in the middle of the
// scroll, where doubts about "will this work for a business like mine"
// actually arise). Static 3×2 grid — no marquee, no autoplay; with nothing
// moving, the old WCAG 2.2.2 pause control is unnecessary machinery.
//
// Honesty law: these are illustrative personas, not verifiable customers.
// landing.trustNote renders directly under the grid it governs — never
// unlabeled. No star ratings: a fabricated 5/5 on an invented persona is
// a claim with no shipped behavior behind it.

import { Quote } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { TRUST_QUOTES } from "@/lib/i18n/dicts/marketing";
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

// Initials for the persona avatar fallback (first letters of the first two
// words — decorative only; the real name sits right beside it). Works for
// Arabic and Latin names alike. Ported verbatim from the retired marquee.
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("");
}

export function Testimonials() {
  const { t, lang } = useI18n();
  return (
    // Paper band in the page rhythm (showcase above is muted, comparison
    // below is muted — this keeps the strict alternation unbroken).
    <section className="py-20 md:py-28">
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.testiEyebrow")}
          title={t("landing.testiTitle")}
          sub={t("landing.testiSub")}
        />
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {TRUST_QUOTES.map((q, i) => (
            <Reveal key={q.role.en} delay={Math.min(i * 0.06, 0.18)} className="h-full">
              <figure className={cn(TILE_SURFACE, "flex h-full flex-col p-6")}>
                <Quote className="size-5 text-primary/50" aria-hidden />
                <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
                  {q.quote[lang]}
                </blockquote>
                {/* Persona row: initials Avatar (no fabricated photos — the
                    honesty note below still governs) + stacked name/role for
                    a clear attribution hierarchy in both languages. */}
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
              </figure>
            </Reveal>
          ))}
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
