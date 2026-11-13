"use client";
// Landing hero — headline, CTAs, trust chips, and the animated chat mock.

import { ArrowRight, Check, MessageCircle, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AnimatedGridPattern } from "@/components/ui/animated-grid-pattern";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { HeroChat } from "./hero-chat";

const TRUST_KEYS = ["landing.trustReady", "landing.trustBilingual", "landing.trustHandoff", "landing.trustNoCode", "landing.trustPricing"] as const;

export function Hero({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  const isAr = lang === "ar";

  return (
    <section id="top" className="relative scroll-mt-24 overflow-hidden">
      {/* Decorative background — animated grid squares (@magicui block, see
          ISSUE-078). Static grid lines render under prefers-reduced-motion;
          the radial mask keeps the same fade-out as the old .grid-pattern. */}
      <AnimatedGridPattern
        aria-hidden
        className="text-primary [mask-image:radial-gradient(ellipse_80%_60%_at_50%_0%,black_30%,transparent_75%)]"
        width={44}
        height={44}
        numSquares={28}
        maxOpacity={0.35}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-28 start-[12%] size-96 rounded-full bg-primary/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-40 end-[5%] size-72 rounded-full bg-accent/40 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-14 pt-10 md:pb-20 md:pt-16 lg:grid-cols-2">
        <div className="text-center lg:text-start">
          <Badge
            variant="secondary"
            className="animate-in-up gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-sm ring-1 ring-border/60"
          >
            <Sparkles className="size-3.5 text-primary" aria-hidden />
            {t("landing.heroBadge")}
          </Badge>

          <h1
            className="animate-in-up mt-4 text-4xl font-bold text-balance md:text-5xl"
            style={{ animationDelay: "0.08s", lineHeight: isAr ? 1.35 : 1.15 }}
          >
            {/* Arabic glyphs are denser → it earns the xl step-up and still
                wraps to 3 lines; the longer English headline at 60px wrapped
                to 6 lines and pushed the CTAs out of the first screen, so EN
                caps at 5xl (≈3 lines at the lg column width). */}
            <span className={isAr ? "xl:text-6xl" : undefined}>
              {t("landing.heroTitle1")}{" "}
              {/* Accent phrase: gradient sheen instead of flat text-primary —
                  paint-only (glyph shaping intact), theme-adaptive via
                  color-mix, pan direction identical in RTL/LTR (see
                  .gradient-pan CSS). */}
              <span className="gradient-pan">{t("landing.heroTitle2")}</span>
            </span>
          </h1>

          <p
            className={cn(
              "animate-in-up mx-auto mt-4 max-w-xl text-lg text-muted-foreground lg:mx-0",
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
              className="h-12 px-7 text-base shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/30"
              onClick={() => onAuth("signup")}
            >
              {t("landing.ctaStart")}
              {/* No size class — Button auto-sizes svg icons. */}
              <ArrowRight className="flip-rtl" aria-hidden />
            </Button>
            {/* "Try the agent" opens the embedded public demo widget that
                floats on this page — it used to open the auth dialog instead,
                which was both surprising (wrong target) and redundant (the
                widget was right there). Falls back to auth if the widget
                hasn't booted (blocked script, slow network). */}
            <Button
              size="lg"
              variant="outline"
              className="h-12 bg-card/60 px-7 text-base backdrop-blur-sm hover:bg-card"
              onClick={() => {
                const w = window as unknown as { WasilWidget?: { open?: () => void } };
                if (w.WasilWidget?.open) w.WasilWidget.open();
                else onAuth();
              }}
            >
              <MessageCircle aria-hidden />
              {t("landing.ctaDemo")}
            </Button>
          </div>

          <ul
            className="animate-in-up mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 lg:justify-start"
            style={{ animationDelay: "0.32s" }}
          >
            {TRUST_KEYS.map((key) => (
              <li key={key} className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                <Check className="size-4 text-primary" aria-hidden />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        <div className="animate-in-up" style={{ animationDelay: "0.28s" }}>
          <HeroChat />
        </div>
      </div>
    </section>
  );
}
