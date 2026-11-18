"use client";

/* ── Features / differentiators ──────────────────────────────────── */

import { BarChart3, Languages, ShieldCheck, Target, TrendingUp, Users, Wand2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { IconTile, Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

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

// Show-tile surface for the two "show, don't tell" tiles (analytics +
// bilingual demo): the rare .feature-ring decoration (DESIGN-DECISIONS §1.1 —
// hero-adjacent showcase tiles only; 2 of 6 tiles here keeps it rare). The
// utility paints its own 1px transparent border + card fill via `background`,
// so TILE_SURFACE's `border bg-card` pair must NOT be layered on top of it.
const SHOW_TILE = "h-full rounded-2xl feature-ring";

// Sample outcome stat chip for the featured analytics tile. Each chip carries
// the honesty caption (landing.sampleCaption) so the illustrative figures
// never read as measured results (honesty law, UX-RESEARCH §2).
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
      <p className="mt-0.5 text-xs font-medium">{label}</p>
      {/* Legibility fix (UX-RESEARCH §6.6): was text-3xs — honesty captions
          must be readable at text-xs text-muted-foreground. */}
      <p className="text-xs text-muted-foreground">{caption}</p>
    </div>
  );
}

export function Features() {
  const { t, lang } = useI18n();
  return (
    <section
      id="features"
      tabIndex={-1}
      className="scroll-mt-24 py-20 md:py-28"
    >
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.featuresEyebrow")}
          title={t("landing.featuresTitle")}
          sub={t("landing.featuresSub")}
        />
        {/* Bento v3 (ISSUE-108, message-driven order): the wide show tile is
            feature2 — BUSINESS OUTCOMES — with the analytics mock, because
            "what it achieves" leads over "what it is"; the Arabic-intelligence
            demo tile (the core differentiator) sits beside it. The four
            standard tiles (no-code, guardrails, teamwork, transparency)
            alternate 2/1 spans so every lg row stays gap-free. The mixed
            spans break the uniform card-grid monotony (UX-RESEARCH §6.1)
            without inventing new section shapes. */}
        <div className="mt-12 grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
          <Reveal className="md:col-span-2">
            <article className={cn(SHOW_TILE, "p-6")}>
              <IconTile icon={Target} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature2Title")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("landing.feature2Desc")}</p>
              {/* Bars grow bottom-up, left→right in both directions (SVG is
                  never mirrored); the caption stays logical via text-end. */}
              <div className="mt-5 rounded-xl border border-border/70 bg-muted/30 p-4">
                <span className="sr-only">
                  {`${t("landing.metricConvos")}: ${fmtNumber(128, lang)} · ${t("landing.metricLeads")}: ${fmtNumber(34, lang)} · ${t("landing.metricAppts")}: ${fmtNumber(12, lang)} · ${t("landing.chartLast7")} · ${t("landing.chartSampleNote")}`}
                </span>
                <svg viewBox="0 0 280 72" className="h-20 w-full" aria-hidden="true" focusable="false">
                  <defs>
                    {/* Brand-token gradient (no new hue): primary fades downward
                        into the panel. Default objectBoundingBox units give every
                        bar its own full-height ramp. */}
                    <linearGradient id="features-bar-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="color-mix(in oklch, var(--primary) 80%, transparent)" />
                      <stop offset="100%" stopColor="color-mix(in oklch, var(--primary) 10%, transparent)" />
                    </linearGradient>
                  </defs>
                  {/* One-shot entrance: each bar rises bottom-up (transform-box:
                      fill-box scopes the transform to the rect's own box —
                      required inside SVG; transform-origin bottom pins the
                      grow direction). Staggered ≤90ms; the global reduced-motion
                      blanket disables the animation. Softer corners + gradient
                      replace the old flat multi-color fills (W2 bento v2). */}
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
                        rx={6}
                        fill="url(#features-bar-grad)"
                      />
                    </g>
                  ))}
                  <polyline
                    points={CHART_BARS.map((h, i) => `${i * 40 + 20},${72 - h}`).join(" ")}
                    className="stroke-primary/70"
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
          <Reveal delay={0.07}>
            <article className={cn(SHOW_TILE, "p-6")}>
              <IconTile icon={Languages} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature1Title")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("landing.feature1Desc")}</p>
              {/* Self-contained demo exchange: customer bubble at inline-start,
                  agent reply pushed to inline-end via ms-auto. */}
              {/* Bubble corners match the hero chat mock (rounded-es/ee-md). */}
              <div className="mt-5 flex flex-col gap-2.5">
                <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md border bg-card px-3.5 py-2 text-sm leading-relaxed shadow-sm">
                  {t("landing.bentoArQ")}
                </p>
                <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground">
                  {t("landing.bentoArReply")}
                </p>
                {/* "Agent is composing" beat under the reply — echoes the hero
                    mock's TypingBubble shape but is STATIC (one-ambient-motion
                    law, A1-07: the hero chat demo is the page's only allowed
                    loop). Resting opacities (40/70/100) give the dots a quiet
                    rhythm with zero animation.
                    aria-hidden: nothing to announce. */}
                <div
                  aria-hidden="true"
                  className="ms-auto flex items-center gap-1.5 rounded-2xl rounded-ee-md bg-primary/10 px-3.5 py-2.5"
                >
                  <span className="size-1.5 rounded-full bg-primary/70 opacity-40" />
                  <span className="size-1.5 rounded-full bg-primary/70 opacity-70" />
                  <span className="size-1.5 rounded-full bg-primary/70 opacity-100" />
                </div>
              </div>
            </article>
          </Reveal>
          {/* Standard tiles: static by law (ISSUE-089) — no card-hover lift on
              non-clickable content. The first and last tiles span 2 columns so
              the lg rows pair 2+1 / 1+2 (and md fills its final row).
              slice(2) = no-code, guardrails, teamwork, transparency — the
              outcome and Arabic tiles above already took the show slots. */}
          {FEATURES.slice(2).map((f, i) => (
            <Reveal
              key={f.titleKey}
              delay={(i % 3) * 0.07}
              className={cn(i === 0 && "lg:col-span-2", i === 3 && "md:col-span-2")}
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
