"use client";

/* ── Final CTA — "The next message is yours" ───────────────────────
   The close becomes a conversation the visitor finishes: a two-bubble
   exchange (customer asks when they can launch; the agent answers now),
   a caption that frames the primary CTA as the VISITOR'S reply, and a
   send-shaped button. The product's own grammar (chat) lands the page's
   emotional peak. Static by law — bubbles and the typing-dots beat never
   animate (the hero chat owns the motion budget). Flat by law: the panel
   is a quiet primary tint (same [0.04] language as the comparison/pricing
   accents), the bubbles carry themselves on border + bg, and the primary
   pill shares the hero CTA's exact geometry and press physics. */

import { MessageCircle, SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { openDemoWidget, Reveal, SECTION_WRAP } from "./shared";

export function FinalCta({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  /* No border-t: Faq (bg-muted band) directly precedes and its border-b
     already draws this joint — stacking both made the only 2px line on an
     otherwise 1px-joint page. */
  /* ISSUE-127 P18: rhythm on-tier — py-16/md:py-24 like every standard
     paper section (features, night-band); the 16/20 pair pre-dated the
     tier system. The panel's own py-14/20 still carries the closer's
     visual mass, so only the band clearance changes. */
  return (
    <section className="py-16 md:py-24">
      <div className={SECTION_WRAP}>
        <Reveal>
          {/* ISSUE-127 P18: rounded-2xl — was the only rounded-3xl surface in
              the marketing tree; the tier system is 2xl tiles / xl inner /
              lg rows, and pricing's twin primary-tint strip (the [0.04]
              language cited below) is already 2xl. */}
          <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] px-6 py-14 text-center md:py-20">
            {/* Display step up on md+; tracking-tight pairs with
                rtl:tracking-normal per the type-scale law. */}
            <h2 className="text-3xl font-bold text-balance tracking-tight md:text-5xl rtl:tracking-normal">{t("landing.finalTitle")}</h2>

            {/* The closing exchange — centered, mirror-safe (bubbles use
                the established logical-corner grammar). Flat: border + bg
                carry the bubbles, no shadows. */}
            <div className="mx-auto mt-7 flex w-fit max-w-xs flex-col items-center gap-2.5">
              <p className="w-fit max-w-full rounded-2xl rounded-es-md border bg-card px-4 py-2 text-sm leading-relaxed">
                {t("landing.finalChatQ")}
              </p>
              <p className="ms-auto w-fit max-w-full rounded-2xl rounded-ee-md bg-primary px-4 py-2 text-sm leading-relaxed text-primary-foreground">
                {t("landing.finalChatA")}
              </p>
            </div>

            {/* Primary pill — the send icon completes the composer framing
                (the button IS the visitor's reply); identical geometry +
                press physics as the hero CTA (one CTA grammar page-wide). */}
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                size="lg"
                className="h-12 rounded-full px-8 text-base transition active:scale-[0.97]"
                onClick={() => onAuth("signup")}
              >
                {t("landing.finalCta")}
                <SendHorizontal className="flip-rtl" aria-hidden />
              </Button>
              {/* Same shared demo-widget launcher as the hero's "Try the
                  agent" (sections/shared — WAVE-F mirror); falls back to
                  the SIGN-UP path when the widget hasn't booted. */}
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
            {/* Micro-trust line — the no-card fact (REV-A A18: trustReady's
                5-minute claim sat directly under a bubble saying the same
                thing near-verbatim; that story moved to the FAQ side card,
                so the strongest unstacked closer here is no-card). */}
            <p className={cn("mt-5 text-xs text-muted-foreground", lang === "ar" && "leading-loose")}>{t("landing.trustNoCard")}</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
