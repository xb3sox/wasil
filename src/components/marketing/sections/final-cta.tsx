"use client";

/* ── Final CTA ───────────────────────────────────────────────────── */

import { ArrowRight, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Reveal } from "./shared";

export function FinalCta({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  // Same public demo-widget launcher the hero's "Try the agent" uses
  // (window.WasilWidget), with the same auth fallback when the widget hasn't
  // booted (WAVE-F: the final panel's secondary CTA mirrors the hero).
  const openDemoWidget = () => {
    const w = window as unknown as { WasilWidget?: { open?: () => void } };
    if (w.WasilWidget?.open) w.WasilWidget.open();
    else onAuth();
  };
  return (
    <section className="border-t border-border/60 py-20 md:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="relative rounded-3xl border border-primary/20 bg-primary/5 px-6 py-14 text-center md:py-20">
            {/* Aurora decorations — grid overlay + drifting glow blobs at
                opposite corners. Clipped by the inner rounded frame. */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
              {/* Spotlight beam — static echo of the hero's (same conic
                  geometry, no entrance motion): the page closes under the same
                  light it opened with. Static = reduced-motion safe by
                  construction. */}
              <div
                className="pointer-events-none absolute -top-24 left-1/2 h-[430px] w-[min(720px,110vw)] -translate-x-1/2 blur-xl"
                style={{
                  background:
                    "conic-gradient(from 180deg at 50% 0%, transparent 38%, color-mix(in oklab, var(--primary) 22%, transparent) 50%, transparent 62%)",
                  maskImage: "linear-gradient(to bottom, black, transparent 92%)",
                  WebkitMaskImage: "linear-gradient(to bottom, black, transparent 92%)",
                }}
              />
              <div className="grid-pattern absolute inset-0 opacity-30" />
              {/* Static glows (ISSUE-107): the aurora-drift infinite loop was
                  a second ambient motion moment against ISSUE-082's law — the
                  blobs stay, the motion goes (reduced-motion safe by default). */}
              <div className="absolute -start-24 -top-28 size-80 rounded-full bg-primary/15 blur-3xl" />
              <div className="absolute -bottom-28 -end-24 size-80 rounded-full bg-accent/25 blur-3xl" />
            </div>
            <div className="relative z-10">
              {/* Display step up on md+; tracking-tight pairs with
                  rtl:tracking-normal per the type-scale law (EN-only
                  tightening — Arabic letterforms don't track). */}
              <h2 className="text-3xl font-bold text-balance tracking-tight md:text-5xl rtl:tracking-normal">{t("landing.finalTitle")}</h2>
              <p
                className={cn(
                  "mx-auto mt-4 max-w-xl text-base text-muted-foreground",
                  lang === "ar" ? "leading-loose" : "leading-relaxed",
                )}
              >
                {t("landing.finalSub")}
              </p>
              {/* ShimmerButton (vendored @magicui, ISSUE-085): pill geometry now
                  matches the hero CTA, and the hover-only sweep reads as feedback
                  — aurora-drift stays this surface's single authored moment.
                  shadow-lg shadow-primary/25 grounds it like the hero CTA. */}
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <ShimmerButton
                  shimmerSize="0.25em"
                  className="h-12 px-8 text-base shadow-lg shadow-primary/25"
                  onClick={() => onAuth("signup")}
                >
                  {t("landing.finalCta")}
                  {/* No size class — ShimmerButton auto-sizes svg icons like the kit Button. */}
                  <ArrowRight className="flip-rtl" aria-hidden />
                </ShimmerButton>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 rounded-full bg-card/60 px-8 text-base backdrop-blur-sm hover:bg-card"
                  onClick={openDemoWidget}
                >
                  <MessageCircle aria-hidden />
                  {t("landing.ctaDemo")}
                </Button>
              </div>
              {/* Micro-trust line — reuses the hero's verified 5-minute fact;
                  no invented claims. */}
              <p className="mt-5 text-xs text-muted-foreground">{t("landing.trustReady")}</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
