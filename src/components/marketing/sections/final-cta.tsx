"use client";

/* ── Final CTA ───────────────────────────────────────────────────── */

import { ArrowRight } from "lucide-react";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Reveal } from "./shared";

export function FinalCta({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  return (
    <section className="py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <Reveal>
          <div className="relative rounded-3xl border border-primary/20 bg-primary/5 px-6 py-14 text-center md:py-16">
            {/* Aurora decorations — grid overlay + drifting glow blobs at
                opposite corners. Clipped by the inner rounded frame. */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
              <div className="grid-pattern absolute inset-0 opacity-30" />
              <div className="aurora-drift absolute -start-24 -top-28 size-80 rounded-full bg-primary/15 blur-3xl" />
              <div className="aurora-drift absolute -bottom-28 -end-24 size-80 rounded-full bg-accent/25 blur-3xl [animation-delay:-5s]" />
            </div>
            <div className="relative z-10">
              <h2 className="text-3xl font-bold text-balance md:text-4xl">{t("landing.finalTitle")}</h2>
              <p
                className={cn(
                  "mx-auto mt-4 max-w-xl text-muted-foreground",
                  lang === "ar" ? "leading-loose" : "leading-relaxed",
                )}
              >
                {t("landing.finalSub")}
              </p>
              {/* ShimmerButton (vendored @magicui, ISSUE-085): pill geometry now
                  matches the hero CTA, and the hover-only sweep reads as feedback
                  — aurora-drift stays this surface's single authored moment. */}
              <ShimmerButton
                shimmerSize="0.25em"
                className="mt-8 h-12 px-8 text-base"
                onClick={() => onAuth("signup")}
              >
                {t("landing.finalCta")}
                {/* No size class — ShimmerButton auto-sizes svg icons like the kit Button. */}
                <ArrowRight className="flip-rtl" aria-hidden />
              </ShimmerButton>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
