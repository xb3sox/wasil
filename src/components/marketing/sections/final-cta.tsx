"use client";

/* ── Final CTA — "The next message is yours" ───────────────────────
   The close becomes a conversation the visitor finishes: a two-bubble
   exchange (customer asks when they can launch; the agent answers now),
   a caption that frames the primary CTA as the VISITOR'S reply, and a
   send-shaped button. The product's own grammar (chat) lands the page's
   emotional peak. Static by law — bubbles and the typing-dots beat never
   animate (the hero chat owns the motion budget). */

import { MessageCircle, SendHorizontal, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { openDemoWidget, Reveal, SECTION_WRAP } from "./shared";

export function FinalCta({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  return (
    <section className="border-t border-border/60 py-16 md:py-20">
      <div className={SECTION_WRAP}>
        <Reveal>
          <div className="relative rounded-3xl border border-primary/20 bg-primary/5 px-6 py-14 text-center md:py-20">
            {/* Aurora decorations — grid overlay + spotlight beam + static
                glows, clipped by the inner rounded frame. All static =
                reduced-motion safe by construction. */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
              {/* Spotlight beam — static echo of the hero's (same conic
                  geometry, no entrance motion): the page closes under the
                  same light it opened with. */}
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
              {/* Static glows (ISSUE-107): the blobs stay, the motion goes. */}
              <div className="absolute -start-24 -top-28 size-80 rounded-full bg-primary/15 blur-3xl" />
              <div className="absolute -bottom-28 -end-24 size-80 rounded-full bg-accent/25 blur-3xl" />
            </div>
            <div className="relative z-10">
              {/* Display step up on md+; tracking-tight pairs with
                  rtl:tracking-normal per the type-scale law. */}
              <h2 className="text-3xl font-bold text-balance tracking-tight md:text-5xl rtl:tracking-normal">{t("landing.finalTitle")}</h2>

              {/* The closing exchange — centered, mirror-safe (bubbles use
                  the established logical-corner grammar). */}
              <div className="mx-auto mt-7 flex w-fit max-w-xs flex-col items-center gap-2.5">
                <p className="w-fit max-w-full rounded-2xl rounded-es-md border bg-card px-4 py-2 text-sm leading-relaxed shadow-sm">
                  {t("landing.finalChatQ")}
                </p>
                <p className="ms-auto w-fit max-w-full rounded-2xl rounded-ee-md bg-primary px-4 py-2 text-sm leading-relaxed text-primary-foreground shadow-sm">
                  {t("landing.finalChatA")}
                </p>
              </div>

              {/* The reply framing — the caption + resting typing dots set
                  up the CTA as the visitor's next message. */}
              <p className="mt-7 flex items-center justify-center gap-1.5 text-2xs font-semibold text-muted-foreground">
                <User className="size-3.5" aria-hidden />
                {t("landing.finalYours")}
              </p>
              <div aria-hidden className="mt-2 flex items-center justify-center gap-1.5">
                <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                <span className="size-1.5 rounded-full bg-muted-foreground/70" />
                <span className="size-1.5 rounded-full bg-muted-foreground" />
              </div>

              {/* ShimmerButton (vendored @magicui, ISSUE-085): the send icon
                  completes the composer framing — the button IS the visitor's
                  reply. Hover-only sweep reads as feedback. */}
              <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <ShimmerButton
                  shimmerSize="0.25em"
                  className="h-12 px-8 text-base shadow-lg shadow-primary/25"
                  onClick={() => onAuth("signup")}
                >
                  {t("landing.finalCta")}
                  {/* No size class — ShimmerButton auto-sizes svg icons like the kit Button. */}
                  <SendHorizontal className="flip-rtl" aria-hidden />
                </ShimmerButton>
                {/* Same shared demo-widget launcher as the hero's "Try the
                    agent" (sections/shared — WAVE-F mirror); falls back to
                    the SIGN-UP path when the widget hasn't booted. */}
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 rounded-full bg-card/60 px-8 text-base backdrop-blur-sm hover:bg-card"
                  onClick={() => openDemoWidget(onAuth)}
                >
                  <MessageCircle aria-hidden />
                  {t("landing.ctaDemo")}
                </Button>
              </div>
              {/* Micro-trust line — the no-card fact (REV-A A18: trustReady's
                  5-minute claim sat directly under a bubble saying the same
                  thing near-verbatim; that story moved to the FAQ side card,
                  so the strongest unstacked closer here is no-card). */}
              <p className={cn("mt-5 text-xs text-muted-foreground", lang === "ar" && "leading-loose")}>{t("landing.trustNoCard")}</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
