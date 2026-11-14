"use client";

/* ── Facts band (honest product capabilities) ────────────────────── */

import { Clock3, Languages, Timer, UserCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { IconTile, Reveal, TILE_SURFACE } from "./shared";

const FACTS: { icon: LucideIcon; valueKey: string; labelKey: string }[] = [
  { icon: Timer, valueKey: "landing.fact1Value", labelKey: "landing.fact1Label" },
  { icon: Clock3, valueKey: "landing.fact2Value", labelKey: "landing.fact2Label" },
  { icon: Languages, valueKey: "landing.fact3Value", labelKey: "landing.fact3Label" },
  { icon: UserCheck, valueKey: "landing.fact4Value", labelKey: "landing.fact4Label" },
];

export function FactsBand() {
  const { t } = useI18n();
  return (
    /* No border-y: the hero already hands off with its hairline fade, so the
       band carried a doubled rule at the top (WAVE-F). */
    <section className="bg-muted/40">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-8 lg:grid-cols-4 lg:gap-5 lg:py-10">
        {FACTS.map((fact, i) => (
          <Reveal key={fact.valueKey} delay={i * 0.06} className="h-full">
            {/* KPI-card band (registry stats pattern, re-derived on our tile
                grammar — ISSUE-081). Values stay textual: no count-up, no
                fabricated numerics (ISSUE-078 rejection stands). Labels wrap
                instead of truncating — Arabic labels used to clip. */}
            <article
              className={cn(
                TILE_SURFACE,
                // Vertical on phones — "عربي/إنجليزي" cannot fit a horizontal
                // icon+text row in a ~170px card (caused 13px overflow at
                // 390px); horizontal from sm up keeps the band compact.
                "flex flex-col items-start gap-2.5 p-4 sm:flex-row sm:items-center sm:gap-3.5 sm:p-5",
              )}
            >
              <IconTile icon={fact.icon} className="size-10 shrink-0 rounded-xl sm:size-11" />
              <div className="min-w-0">
                <p className="text-2xl font-bold tabular-nums text-primary sm:text-3xl">{t(fact.valueKey)}</p>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground sm:text-sm">
                  {t(fact.labelKey)}
                </p>
              </div>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
