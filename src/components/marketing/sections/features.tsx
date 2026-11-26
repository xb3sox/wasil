"use client";

/* ── Features / differentiators — the "Working Surfaces" bento ──────
   Every tile demonstrates instead of describes: the Arabic tile pairs a
   token-tinted cobe globe (pure decoration — Saudi origin, world-bound,
   Riyadh marker) with the live language pill + bilingual reply specimen,
   the outcomes tile a conversion funnel, no-code a source-chips picker,
   guardrails a permission switchboard, teamwork a handoff strip, and
   transparency a decorative recharts usage strip (Wave P23 — the retired
   semicircle gauge became a token-charted area series riding the ui/chart
   kit). Titles only (REV-D copy cut the descriptions) — the show-tile
   visuals anchor to the tile bottom (mt-auto) so the titles read as one
   aligned row across the weave. Static by law (ISSUE-089 — Reveal
   entrances only; the hero chat owns the motion; the globe's slow drift
   is the one sanctioned ambient exception and pauses on reduced motion
   and offscreen). */

import {
  ArrowLeftRight,
  BarChart3,
  CalendarCheck,
  Contact,
  Headphones,
  Languages,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import createGlobe from "cobe";
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { Area, AreaChart } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { IconTile, LangPill, Reveal, SECTION_WRAP, SectionHead, SourceChips, TILE_SURFACE } from "./shared";

// Show-tile surface for the two "show, don't tell" tiles (Arabic
// intelligence + outcomes funnel): the rare .feature-ring decoration
// (docs/archive/DESIGN-DECISIONS.md §1.1 — hero-adjacent showcase tiles
// only; 2 of 6 tiles here keeps it rare). The utility paints its own 1px
// transparent border + card fill via `background`, so TILE_SURFACE's
// `border bg-card` pair must NOT be layered on top of it.
const SHOW_TILE = "h-full rounded-2xl feature-ring";

/** Conversion funnel — the outcome tile's visual. Sample-grade figures (the
 *  honesty caption renders under the funnel; values mirror the retired chart's
 *  128/34/12 so nothing new is being asserted). Bars grow from the inline
 *  start at decreasing widths — the shape IS the "every conversation ends in
 *  a result" story, direction-safe in both RTL and LTR. No per-tier icons
 *  (ISSUE-127 P9): they echoed the tier labels the chips already carry. */
const FUNNEL: {
  value: number;
  labelKey: string;
  width: string;
  fill: string;
}[] = [
  {
    value: 128,
    labelKey: "landing.metricConvos",
    width: "100%",
    fill: "color-mix(in oklch, var(--primary) 22%, transparent)",
  },
  {
    value: 34,
    labelKey: "landing.metricLeads",
    width: "58%",
    fill: "color-mix(in oklch, var(--primary) 48%, transparent)",
  },
  {
    value: 12,
    labelKey: "landing.metricAppts",
    width: "34%",
    fill: "var(--primary)",
  },
];

/** Permission switchboard rows — the guardrails tile's visual. The OFF row
 *  (marketing messages) is the honesty story: the product does not do it. */
const PERMS: { icon: LucideIcon; key: string; on: boolean }[] = [
  { icon: CalendarCheck, key: "landing.bentoPermAppts", on: true },
  { icon: Contact, key: "landing.bentoPermLead", on: true },
  { icon: Megaphone, key: "landing.bentoPermMktg", on: false },
];

/** Decorative usage strip — the transparency tile's visual (Wave P23). A
 *  STATIC sample series (chartLast7 · sampleCaption honesty captions ride
 *  along): seven days of messages averaging ~110/day, coherent with the
 *  3,180-of-5,000 month quota printed beside it. Recharts rides the
 *  ui/chart kit so the series color is the sanctioned --chart-1 token in
 *  both themes; no axes, no tooltip, no entrance animation (ISSUE-089 —
 *  the strip is scenery, not a dashboard). */
const USAGE_SERIES = [
  { v: 96 },
  { v: 104 },
  { v: 99 },
  { v: 112 },
  { v: 108 },
  { v: 121 },
  { v: 128 },
];

const USAGE_CHART: ChartConfig = {
  msgs: { color: "var(--chart-1)" },
};

// Module-unique gradient id — one chart instance per page (verified single
// import site), so a constant id cannot collide.
const USAGE_GRAD_ID = "features-usage-grad";

/** Pure-CSS toggle — decorative (role="img" on the panel), static, and
 *  mirror-safe: the knob slides toward the inline end via translate-x with
 *  an rtl: mirror (physical translate, logical intent). Flat by law — the
 *  knob's bg-background reads on both track tints without a shadow. */
function PermSwitch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-5 w-9 shrink-0 items-center rounded-full px-0.5",
        on ? "bg-primary" : "border bg-muted",
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-background",
          on && "translate-x-4 rtl:-translate-x-4",
        )}
      />
    </span>
  );
}

/** Token-tinted cobe globe — pure decoration for the Arabic-intelligence
 *  tile (Riyadh marker: Saudi origin, world-bound — the marketing
 *  dictionary's own positioning line). Re-authored from the features-6
 *  scaffold's CobeGlobe (read-only reference): its hardcoded blue markers
 *  and white glow broke the token law, so this copy resolves
 *  --primary / --muted-foreground / --card at runtime (a 1×1 canvas
 *  fillStyle round-trip converts oklch tokens to the sRGB triples cobe
 *  wants) and re-tints when the theme flips. Rotation is a slow drift:
 *  prefers-reduced-motion gets one static frame, and an IntersectionObserver
 *  stops the loop while the tile is offscreen. */
function GlobeDecor({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // oklch token → [r,g,b] 0-1 triple. fillStyle accepts any CSS color the
    // browser knows; reading the pixel back is the one conversion path that
    // never has to parse a color function. Unresolvable token → mid gray.
    const tokenRGB = (name: string): [number, number, number] => {
      try {
        const ctx = document.createElement("canvas").getContext("2d");
        if (!ctx) return [0.5, 0.5, 0.5];
        const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        ctx.fillStyle = "#808080";
        if (raw) ctx.fillStyle = raw;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0] / 255, d[1] / 255, d[2] / 255];
      } catch {
        return [0.5, 0.5, 0.5];
      }
    };

    const palette = () => ({
      baseColor: tokenRGB("--muted-foreground"),
      markerColor: tokenRGB("--primary"),
      glowColor: tokenRGB("--card"),
    });

    let globe: ReturnType<typeof createGlobe> | null = null;
    let raf = 0;
    let onScreen = true;
    // Start facing the Riyadh hemisphere, not the empty Pacific.
    let phi = 1.15;

    const paint = () => {
      globe?.update({ phi, ...palette() });
    };
    const loop = () => {
      phi += 0.0035;
      paint();
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!raf && !reduce && onScreen) loop();
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const init = () => {
      const side = canvas.offsetWidth;
      if (!side || globe) return;
      globe = createGlobe(canvas, {
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        width: side,
        height: side,
        phi,
        theta: 0.32,
        dark: 1,
        diffuse: 1.6,
        mapSamples: 14_000,
        mapBrightness: 5,
        ...palette(),
        markers: [{ location: [24.7136, 46.6753], size: 0.05 }],
      });
      // Reduced motion → one painted frame, no loop.
      if (reduce) paint();
      else start();
    };

    let ro: ResizeObserver | null = null;
    if (canvas.offsetWidth > 0) {
      init();
    } else {
      ro = new ResizeObserver((entries) => {
        if (entries[0]?.contentRect.width) {
          ro?.disconnect();
          ro = null;
          init();
        }
      });
      ro.observe(canvas);
    }

    // Below-fold landing: no idle GL work while the tile is away.
    const io = new IntersectionObserver((entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
      if (onScreen) start();
      else stop();
    });
    io.observe(canvas);

    // Theme flips swap token values under us — re-tint the live globe.
    const mo = new MutationObserver(() => paint());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });

    return () => {
      ro?.disconnect();
      io.disconnect();
      mo.disconnect();
      stop();
      globe?.destroy();
      globe = null;
    };
  }, [reduce]);

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none select-none opacity-60",
        "[mask-image:radial-gradient(circle_at_center,black_52%,transparent_98%)]",
        className,
      )}
    >
      <canvas ref={canvasRef} className="size-full" />
    </div>
  );
}

export function Features() {
  const { t, lang } = useI18n();
  return (
    <section
      id="features"
      tabIndex={-1}
      className="scroll-mt-24 py-16 md:py-24"
    >
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.featuresEyebrow")}
          title={t("landing.featuresTitle")}
        />
        {/* Woven bento (Wave P23 re-author): lg rows pair 2+1 / 1+2 / 1+2 so
            every lg row stays gap-free and the mixed spans break card-grid
            monotony without inventing new section shapes; md (2 cols)
            resolves to complete [2][1+1][2][1+1] rows. The two feature-ring
            show tiles (Arabic intelligence + outcomes) lead; the four
            demonstrative tiles follow. */}
        <div className="mt-10 grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
          {/* ── Arabic intelligence (wide, show tile) — content on the
                  inline start, the token-tinted globe beside it from md;
                  phones crown the tile with a smaller globe. ── */}
          <Reveal className="md:col-span-2">
            <article
              className={cn(
                SHOW_TILE,
                "flex flex-col gap-5 p-6 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10",
              )}
            >
              <div className="flex min-w-0 flex-col">
                <IconTile icon={Languages} />
                <h3 className="mt-4 text-lg font-bold">{t("landing.feature1Title")}</h3>
                {/* The bilingual toggle as a control the visitor recognizes —
                    static segmented pill (shared with the how-it-works rail).
                    The pill + specimen anchor to the tile bottom with the
                    other tiles' visuals (mt-auto). */}
                <div className="mt-auto flex flex-col gap-4 pt-5">
                  <LangPill />
                  {/* BILINGUAL SPECIMEN (REV-D): one order confirmed twice — the
                      EN reply card at the logical START, the AR reply card
                      (primary-tinted) at the logical END; stacked (the globe
                      tile's content column stays narrow at every breakpoint).
                      Both replies and both tag chips are LOCALE-INVARIANT dict
                      values (the same sentences in the ar and en trees by
                      design — the specimen demonstrates the language pair, not
                      the visitor's locale); each card carries its own dir guard
                      so the Arabic reads RTL and the English LTR inside either
                      page locale. */}
                  <div className="grid gap-2.5">
                    <div dir="ltr" className="rounded-xl border bg-card p-3 text-start">
                      <span className="text-3xs font-mono uppercase tracking-wide text-muted-foreground">
                        {t("landing.specTagEn")}
                      </span>
                      <p className="mt-1 text-sm leading-relaxed">{t("landing.bentoEnReply")}</p>
                    </div>
                    {/* Solid primary tint (color-mix over --card, opaque): the
                        globe decoration can never bleed through the reply and
                        dent its AA contrast. */}
                    <div
                      dir="rtl"
                      className="rounded-xl p-3"
                      style={{ background: "color-mix(in oklch, var(--primary) 10%, var(--card))" }}
                    >
                      <span className="text-3xs font-mono uppercase tracking-wide text-muted-foreground">
                        {t("landing.specTagAr")}
                      </span>
                      <p className="mt-1 text-sm leading-relaxed">{t("landing.bentoArReply")}</p>
                    </div>
                  </div>
                </div>
              </div>
              <GlobeDecor className="order-first mx-auto size-32 shrink-0 sm:size-36 md:order-none md:size-44 lg:size-52" />
            </article>
          </Reveal>

          {/* ── Outcomes (show tile, single column) ── */}
          <Reveal delay={0.07}>
            <article className={cn(SHOW_TILE, "flex flex-col p-6")}>
              <IconTile icon={Target} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature2Title")}</h3>
              {/* Funnel — SR text mirrors the visuals for screen readers
                  (same figures, same honesty captions). */}
              <div className="mt-auto rounded-xl border border-border/70 bg-muted/30 p-4 pt-5">
                <span className="sr-only">
                  {`${t("landing.metricConvos")}: ${fmtNumber(128, lang)} · ${t("landing.metricLeads")}: ${fmtNumber(34, lang)} · ${t("landing.metricAppts")}: ${fmtNumber(12, lang)} · ${t("landing.chartLast7")} · ${t("landing.sampleCaption")}`}
                </span>
                <div className="flex flex-col gap-2.5" aria-hidden="true">
                  {FUNNEL.map((tier) => (
                    <div key={tier.labelKey} className="flex items-center gap-2.5">
                      <div className="h-8 flex-1 overflow-hidden rounded-lg bg-muted/60">
                        <div
                          className="h-full rounded-lg animate-in-up"
                          style={{ width: tier.width, background: tier.fill }}
                        />
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-semibold">
                        <span className="tabular-nums">{fmtNumber(tier.value, lang)}</span>
                        <span className="text-muted-foreground">{t(tier.labelKey)}</span>
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-end text-xs font-medium text-muted-foreground">
                  {t("landing.chartLast7")} · {t("landing.sampleCaption")}
                </p>
              </div>
            </article>
          </Reveal>

          {/* ── No-code setup ── the embed mock: source picker chips, then
              the one-line script tag the customer actually pastes (the real
              deploy step — widget.js on any site). Fills the tile to its
              siblings' density (VLM audit: chips alone read empty). */}
          <Reveal delay={0.05}>
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={Wand2} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature3Title")}</h3>
              <div className="mt-auto flex flex-col gap-3 pt-5">
                <SourceChips />
                <div dir="ltr" className="flex flex-col gap-1.5">
                  <div className="overflow-x-auto rounded-xl border bg-muted/40 px-3.5 py-2.5 font-mono text-2xs leading-5 text-muted-foreground">
                    <span className="text-primary">&lt;script</span> src="/widget.js" data-agent="…" defer
                    <span className="text-primary">&gt;&lt;/script&gt;</span>
                  </div>
                  <p className="px-1 text-2xs font-medium text-muted-foreground">{t("landing.bentoEmbedCaption")}</p>
                </div>
              </div>
            </article>
          </Reveal>

          {/* ── Guardrails (wide) ── */}
          <Reveal delay={0.07} className="md:col-span-2">
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={ShieldCheck} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature4Title")}</h3>
              {/* Permission switchboard — a settings surface the customer
                  recognizes: rows, hairlines, and two ON states plus the
                  honest OFF (no marketing messages). Anchored bottom. */}
              <div
                role="img"
                aria-label={t("landing.bentoPermAria")}
                className="mt-auto grid gap-2 pt-5 sm:grid-cols-1"
              >
                {PERMS.map((p) => (
                  <div
                    key={p.key}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border bg-background px-3.5 py-2.5",
                      !p.on && "opacity-75",
                    )}
                  >
                    <p.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <p className="flex-1 truncate text-xs font-medium">{t(p.key)}</p>
                    <PermSwitch on={p.on} />
                  </div>
                ))}
              </div>
            </article>
          </Reveal>

          {/* ── Teamwork ── */}
          <Reveal delay={0.05}>
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={Users} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature5Title")}</h3>
              {/* Handoff strip: AI avatar → dashed connector with a swap node
                  → teammate avatar, plus the paused pill. Mirror-safe (the
                  connector is symmetric dash-node-dash). */}
              <div className="mt-auto flex flex-col gap-3 pt-5">
                <div className="flex items-center gap-3">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Sparkles className="size-4.5" aria-hidden />
                    </span>
                    <span className="text-2xs font-bold">{t("landing.bentoBotTag")}</span>
                  </div>
                  <div className="flex flex-1 items-center" aria-hidden>
                    <span className="h-px flex-1 border-t-2 border-dashed border-border" />
                    <span className="mx-1 flex size-6 items-center justify-center rounded-full border bg-card">
                      <ArrowLeftRight className="size-3 text-muted-foreground" />
                    </span>
                    <span className="h-px flex-1 border-t-2 border-dashed border-border" />
                  </div>
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="flex size-10 items-center justify-center rounded-full bg-warning/15 text-warning">
                      <Headphones className="size-4.5" aria-hidden />
                    </span>
                    <span className="text-2xs font-bold">{t("landing.bentoHumanTag")}</span>
                  </div>
                </div>
                <p className="mx-auto flex w-fit items-center gap-1.5 rounded-full bg-warning/10 px-3 py-1 text-2xs font-semibold text-warning">
                  <span className="size-1.5 rounded-full bg-warning" aria-hidden />
                  {t("landing.bentoPaused")}
                </p>
              </div>
            </article>
          </Reveal>

          {/* ── Transparency (wide at lg only — REV-B #1: the md-wide span
                  left an empty cell beside Teamwork on the 2-col md grid;
                  lg keeps the 1+2 weave). The retired usage gauge is now a
                  decorative recharts strip beside the month-quota readout. ── */}
          <Reveal delay={0.07} className="lg:col-span-2">
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={BarChart3} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature6Title")}</h3>
              {/* Usage strip — sample-labeled 7-day series (chart tokens via
                  the ui/chart kit) + the GROWTH quota readout (3,180 of
                  5,000 messages). SVG never mirrors, so the strip reads
                  identically in RTL and LTR. Anchored bottom. */}
              <div className="mt-auto grid items-center gap-5 rounded-xl border border-border/70 bg-muted/30 p-4 pt-5 sm:grid-cols-[minmax(0,1fr)_auto]">
                <span className="sr-only">
                  {`${t("landing.bentoUsageLabel")}: ${fmtNumber(3180, lang)} ${t("landing.bentoUsageOf", { n: fmtNumber(5000, lang) })} · ${t("landing.sampleCaption")}`}
                </span>
                {/* Exposed, not aria-hidden: Recharts' internal tabindex="-1"
                    layers under aria-hidden trip axe aria-hidden-focus
                    (ISSUE-128 precedent, kpi-tile). The sr-only span above
                    carries the chart's accessible description. */}
                <div className="min-w-0">
                  <ChartContainer config={USAGE_CHART} className="h-24 w-full aspect-auto">
                    <AreaChart data={USAGE_SERIES} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                      <defs>
                        <linearGradient id={USAGE_GRAD_ID} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--color-msgs)" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="var(--color-msgs)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <Area
                        dataKey="v"
                        stroke="var(--color-msgs)"
                        strokeWidth={2}
                        fill={`url(#${USAGE_GRAD_ID})`}
                        type="natural"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ChartContainer>
                  <p className="mt-1.5 text-end text-2xs font-medium text-muted-foreground">
                    {t("landing.chartLast7")} · {t("landing.sampleCaption")}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{t("landing.bentoUsageLabel")}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
                    <TrendingUp className="size-3.5 shrink-0 text-success" aria-hidden />
                    <span className="tabular-nums">
                      {fmtNumber(3180, lang)} {t("landing.bentoUsageOf", { n: fmtNumber(5000, lang) })}
                    </span>
                  </p>
                  <p className="mt-2 text-2xs font-medium text-muted-foreground">{t("landing.sampleCaption")}</p>
                </div>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
