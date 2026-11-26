"use client";
// KpiTile — stats-10-pattern KPI card (blocks.so/efferd reference): label,
// value + delta chip, and a flush-bottom mini area sparkline. Re-authored on
// WASIL tokens: the spark rides the kit ChartContainer (shared chart-config
// tokens), delta direction maps to success/destructive semantics (no raw
// palette), Lucide icons only, and the chart strip stays dir=ltr so the trend
// reads old→new in both locales. Only pass REAL series in `spark` — tiles
// without per-day data stay spark-free (honest-empty law).

import * as React from "react";
import { Area, AreaChart, XAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartContainer } from "@/components/ui/chart";
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

/** How the signed delta number is rendered. */
export type DeltaFormat = "pct" | "pp" | "raw";

export interface KpiDelta {
  /** Signed change. `pct` = relative %, `pp` = percentage points, `raw` = absolute. */
  value: number;
  format?: DeltaFormat;
  /** Which direction is good news — picks the chip tone. Defaults to "up". */
  goodDirection?: "up" | "down" | "neutral";
  /** Comparison caption rendered inside the chip: "vs previous period". */
  label?: string;
}

/** Relative % change, null when it cannot be computed honestly (no base). */
export function pctDelta(cur: number | null | undefined, prev: number | null | undefined): number | null {
  if (cur == null || prev == null || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

/** Absolute percentage-point change (rates), null when either side is missing. */
export function ppDelta(cur: number | null | undefined, prev: number | null | undefined): number | null {
  if (cur == null || prev == null) return null;
  return cur - prev;
}

/**
 * Delta chip — the efferd delta.tsx badge pattern re-authored on our tokens:
 * trend arrows (Lucide), positive/negative via success/destructive semantics,
 * screen-reader direction word, Latin-digit signed value pinned dir=ltr so the
 * sign never scrambles in RTL.
 */
export function DeltaChip({
  delta,
  loading = false,
  className,
}: {
  delta: KpiDelta | null | undefined;
  loading?: boolean;
  className?: string;
}) {
  const { t, lang } = useI18n();
  if (loading) {
    return <Skeleton aria-hidden className={cn("h-5 w-20 rounded-full", className)} />;
  }
  if (!delta || !Number.isFinite(delta.value)) return null;
  const v = delta.value;
  const up = v > 0;
  const flat = v === 0;
  const dir = delta.goodDirection ?? "up";
  const good = dir === "neutral" ? null : (dir === "up") === up;
  const tone =
    flat || good === null
      ? "bg-muted text-muted-foreground"
      : good
        ? "bg-success/10 text-success"
        : "bg-destructive/10 text-destructive";
  const Icon = flat ? Minus : up ? TrendingUp : TrendingDown;
  const word = flat ? t("an.deltaNone") : up ? t("an.deltaUp") : t("an.deltaDown");
  const format = delta.format ?? "pct";
  const suffix = format === "pp" ? t("an.deltaPpUnit") : format === "pct" ? "%" : "";
  const num = new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-US", {
    maximumFractionDigits: 1,
  }).format(Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        tone,
        className,
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="sr-only">{word}</span>
      <span dir="ltr" className="shrink-0">
        {`${up ? "+" : flat ? "" : "-"}${num}${suffix}`}
      </span>
      {/* Label at FULL muted-foreground (no opacity): at 12px inside the
          tinted chip, opacity-75 tone text measured 2.97–3.13:1 (axe
          color-contrast fail — ISSUE-107 P3-6). Muted-foreground on the
          /10 tints and on bg-muted passes in both themes; the chip's
          colored +num keeps the trend semantics. */}
      {delta.label ? <span className="min-w-0 truncate font-normal text-muted-foreground">{delta.label}</span> : null}
    </span>
  );
}

export interface KpiSpark {
  /** Accessible/tooltip name — pass t(...) output. */
  label: string;
  /** Token color; defaults to the first chart token. */
  color?: string;
  /** REAL per-day series, oldest first. */
  data: { v: number }[];
}

export function KpiTile({
  label,
  value,
  hint,
  icon: Icon,
  loading = false,
  tone = "default",
  delta,
  deltaLoading = false,
  spark,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  loading?: boolean;
  tone?: "default" | "primary" | "warning" | "success";
  /** Change vs the comparison period; null/undefined renders no chip. */
  delta?: KpiDelta | null;
  /** True while the comparison period is still loading (geometry-stable skeleton). */
  deltaLoading?: boolean;
  spark?: KpiSpark;
  className?: string;
}) {
  // useId carries colons — sanitize before embedding in an SVG url(#id).
  const gradientId = React.useId().replace(/:/g, "");
  const showSpark = !loading && !!spark && spark.data.length > 1;
  const hasDeltaRow = !!delta || deltaLoading;
  return (
    /* ISSUE-133 P5 tone hairline grammar (same as the StatCard it replaces):
       default stays unruled; tonal cards carry the 2.5px top rule, clipped by
       overflow-hidden. The stats-10 spark strip is flush to the bottom edge. */
    <Card className={cn("relative gap-0 overflow-hidden rounded-xl p-0 shadow-none", className)}>
      {tone !== "default" ? (
        <span
          aria-hidden
          className={
            tone === "primary"
              ? "absolute inset-x-0 top-0 z-10 h-[2.5px] bg-primary/60"
              : tone === "warning"
                ? "absolute inset-x-0 top-0 z-10 h-[2.5px] bg-warning/60"
                : "absolute inset-x-0 top-0 z-10 h-[2.5px] bg-success/60"
          }
        />
      ) : null}
      <div className={cn("flex min-w-0 flex-col gap-1.5 p-4", showSpark ? "pb-2" : "pb-4")}>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{label}</span>
          {Icon ? <Icon className="size-4 shrink-0 text-muted-foreground/70" aria-hidden /> : null}
        </div>
        {loading ? (
          <div className="flex flex-col gap-2" aria-hidden>
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
        ) : (
          <>
            <div className="text-2xl font-bold leading-none tabular-nums">{value}</div>
            {hasDeltaRow ? (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <DeltaChip delta={delta} loading={deltaLoading} />
              </div>
            ) : null}
          </>
        )}
        {hint && !loading ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {showSpark && spark ? (
        /* Decorative trend — the KPI value above carries the meaning. NOT
           aria-hidden: Recharts' internal tabindex="-1" layers under an
           aria-hidden wrapper trip axe aria-hidden-focus (ISSUE-128). */
        <div dir="ltr" className="h-12 w-full overflow-hidden">
          <ChartContainer
            config={{ v: { label: spark.label, color: spark.color ?? "var(--chart-1)" } }}
            className="aspect-auto h-12 w-full"
          >
            <AreaChart data={spark.data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={`kpi-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-v)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="var(--color-v)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis dataKey="v" hide />
              <Area
                type="monotone"
                dataKey="v"
                name={spark.label}
                stroke="var(--color-v)"
                strokeWidth={1.5}
                fill={`url(#kpi-${gradientId})`}
              />
            </AreaChart>
          </ChartContainer>
        </div>
      ) : null}
    </Card>
  );
}
