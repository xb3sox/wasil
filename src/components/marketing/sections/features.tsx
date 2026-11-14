"use client";

/* ── Features / differentiators ──────────────────────────────────── */

import { BarChart3, Languages, ShieldCheck, Target, TrendingUp, Users, Wand2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { IconTile, Reveal, SectionHead, TILE_SURFACE } from "./shared";

const FEATURES: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: Languages, titleKey: "landing.feature1Title", descKey: "landing.feature1Desc" },
  { icon: Target, titleKey: "landing.feature2Title", descKey: "landing.feature2Desc" },
  { icon: Wand2, titleKey: "landing.feature3Title", descKey: "landing.feature3Desc" },
  { icon: ShieldCheck, titleKey: "landing.feature4Title", descKey: "landing.feature4Desc" },
  { icon: Users, titleKey: "landing.feature5Title", descKey: "landing.feature5Desc" },
  { icon: BarChart3, titleKey: "landing.feature6Title", descKey: "landing.feature6Desc" },
];

// Decorative sample heights (of a 72-unit viewBox) for the 7-day bar chart.
const CHART_BARS = [30, 42, 36, 52, 44, 62, 50];
const CHART_FILLS = ["fill-chart-1", "fill-chart-2", "fill-chart-3", "fill-chart-4", "fill-chart-5"];

// Sample outcome stat chip for the featured analytics tile. Each chip carries
// the honesty micro-caption (landing.sampleCaption) so the illustrative
// figures never read as measured results (WAVE-F).
function MetricChip({
  value,
  delta,
  label,
  caption,
  lang,
}: {
  value: number;
  delta: string;
  label: string;
  caption: string;
  lang: string;
}) {
  return (
    <div className="rounded-xl border bg-background/60 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-xl font-bold tabular-nums">{fmtNumber(value, lang)}</span>
        {/* dir="ltr" keeps "+18%" as a single LTR run inside RTL copy. */}
        <span className="flex items-center gap-1 text-xs font-semibold text-success" dir="ltr">
          <TrendingUp className="size-3.5" aria-hidden />
          {delta}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
      <p className="text-3xs text-muted-foreground/70">{caption}</p>
    </div>
  );
}

export function Features() {
  const { t, lang } = useI18n();
  return (
    <section id="features" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead
          eyebrow={t("landing.featuresEyebrow")}
          title={t("landing.featuresTitle")}
          sub={t("landing.featuresSub")}
        />
        {/* Bento: analytics (2-col) + chat tiles lead; the wide compact slots
            keep every lg row gap-free. md:col-span-2 on tile A also covers lg
            and avoids a sparse-grid hole at md. */}
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <Reveal className="md:col-span-2">
            <article className={cn(TILE_SURFACE, "bg-gradient-to-b from-primary/5 to-transparent p-6")}>
              <IconTile icon={BarChart3} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature6Title")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("landing.feature6Desc")}</p>
              {/* Bars grow bottom-up, left→right in both directions (SVG is
                  never mirrored); the caption stays logical via text-end. */}
              <div className="mt-5 rounded-xl border bg-muted/30 p-4">
                <span className="sr-only">
                  {`${t("landing.metricConvos")}: ${fmtNumber(128, lang)} · ${t("landing.metricLeads")}: ${fmtNumber(34, lang)} · ${t("landing.metricAppts")}: ${fmtNumber(12, lang)} · ${t("landing.chartLast7")} · ${t("landing.chartSampleNote")}`}
                </span>
                <svg viewBox="0 0 280 72" className="h-20 w-full" aria-hidden="true" focusable="false">
                  {/* One-shot entrance: each bar rises bottom-up (transform-box:
                      fill-box scopes the transform to the rect's own box —
                      required inside SVG; transform-origin bottom pins the
                      grow direction). Staggered delays; the global
                      reduced-motion blanket disables the animation. */}
                  {CHART_BARS.map((h, i) => (
                    <g
                      key={i}
                      className="animate-in-up"
                      style={{
                        transformBox: "fill-box",
                        transformOrigin: "bottom",
                        animationDelay: `${i * 60}ms`,
                      }}
                    >
                      <rect
                        x={i * 40 + 8}
                        y={72 - h}
                        width={24}
                        height={h}
                        rx={3}
                        className={CHART_FILLS[i % CHART_FILLS.length]}
                      />
                    </g>
                  ))}
                  <polyline
                    points={CHART_BARS.map((h, i) => `${i * 40 + 20},${72 - h}`).join(" ")}
                    className="stroke-foreground/50"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </svg>
                <p className="mt-2 text-end text-xs text-muted-foreground">
                  {t("landing.chartLast7")} · {t("landing.chartSampleNote")}
                </p>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <MetricChip value={128} delta="+18%" label={t("landing.metricConvos")} caption={t("landing.sampleCaption")} lang={lang} />
                <MetricChip value={34} delta="+12%" label={t("landing.metricLeads")} caption={t("landing.sampleCaption")} lang={lang} />
                <MetricChip value={12} delta="+25%" label={t("landing.metricAppts")} caption={t("landing.sampleCaption")} lang={lang} />
              </div>
            </article>
          </Reveal>
          <Reveal className="md:col-span-2 lg:col-span-1" delay={0.07}>
            <article className={cn(TILE_SURFACE, "bg-gradient-to-b from-primary/5 to-transparent p-6")}>
              <IconTile icon={Languages} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature1Title")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("landing.feature1Desc")}</p>
              {/* Self-contained demo exchange: customer bubble at inline-start,
                  agent reply pushed to inline-end via ms-auto. */}
              {/* Bubble corners match the hero chat mock (rounded-es/ee-md,
                  WAVE-F). */}
              <div className="mt-5 flex flex-col gap-2.5">
                <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md border bg-card px-3.5 py-2 text-sm leading-relaxed shadow-sm">
                  {t("landing.bentoArQ")}
                </p>
                <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground">
                  {t("landing.bentoArReply")}
                </p>
              </div>
            </article>
          </Reveal>
          {FEATURES.slice(1, 5).map((f, i) => (
            <Reveal
              key={f.titleKey}
              delay={(i % 3) * 0.07}
              className={cn(i === 0 || i === 3 ? "lg:col-span-2" : undefined)}
            >
              <article className={cn(TILE_SURFACE, "p-6")}>
                <IconTile icon={f.icon} />
                <h3 className="mt-4 text-lg font-bold">{t(f.titleKey)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(f.descKey)}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
