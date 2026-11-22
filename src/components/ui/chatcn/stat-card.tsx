"use client"

import type * as React from "react"
import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "@/lib/chatcn-icons"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

type StatValueFormat = "number" | "compact" | "percent" | "currency"

interface StatDelta {
  /** Signed change. `0.124` with `format="percent"` reads +12.4%. */
  value: number
  format?: StatValueFormat
  /** The period it compares against: "vs last week". */
  label?: string
}

interface StatCardProps extends Omit<React.ComponentProps<"div">, "children"> {
  label: React.ReactNode
  /** The figure. Numbers are formatted with `format`; strings render as is. */
  value?: number | string | null
  format?: StatValueFormat
  /** Unit after the value, joined with a non-breaking space. */
  unit?: string
  currency?: string
  locale?: string
  delta?: StatDelta
  /** Which direction is good news. Picks the delta tone. Defaults to `up`. */
  goodDirection?: "up" | "down" | "neutral"
  /** Recent values, oldest first. Drawn as a sparkline; the last point is the current value. */
  trend?: number[]
  /** One quiet line under the value. */
  hint?: React.ReactNode
  loading?: boolean
  streaming?: boolean
  size?: "default" | "lg"
  variant?: "card" | "plain"
}

/* -------------------------------------------------------------------------------------------------
 * Helpers
 * -----------------------------------------------------------------------------------------------*/

const NBSP = " "

function formatValue(
  value: number,
  format: StatValueFormat = "number",
  { currency = "USD", locale = "en-US", signed = false } = {},
) {
  const options: Intl.NumberFormatOptions =
    format === "currency"
      ? { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }
      : format === "percent"
        ? { style: "percent", maximumFractionDigits: 1 }
        : format === "compact"
          ? { notation: "compact", maximumFractionDigits: 1 }
          : { maximumFractionDigits: 2 }
  return new Intl.NumberFormat(locale, {
    ...options,
    ...(signed ? { signDisplay: "exceptZero" } : {}),
  }).format(value)
}

/* -------------------------------------------------------------------------------------------------
 * Sparkline
 * -----------------------------------------------------------------------------------------------*/

interface SparklineProps extends Omit<React.ComponentProps<"svg">, "values"> {
  values: number[]
  /** Draw a 10% wash under the line. */
  area?: boolean
}

/** 2 px line in a quiet gray, the latest point in ink. Scales to its box without stretching strokes. */
function Sparkline({ values, area = true, className, ...props }: SparklineProps) {
  const points = values.filter((v) => Number.isFinite(v))
  if (points.length < 2) {
    return <svg aria-hidden="true" className={cn("h-8 w-24", className)} {...props} />
  }
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  // 100 x 32 box with 3 units of air so the end dot is never clipped.
  const xy = points.map((v, i) => [
    (i / (points.length - 1)) * 94 + 3,
    29 - ((v - min) / span) * 26,
  ])
  const d = xy.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join("")
  const [lx, ly] = xy[xy.length - 1] as [number, number]
  const [fx] = xy[0] as [number, number]
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      data-slot="sparkline"
      className={cn("h-8 w-24 overflow-visible", className)}
      {...props}
    >
      {area ? (
        <path d={`${d}L${lx},32L${fx},32Z`} fill="var(--chatcn-chart-1)" opacity="0.12" />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke="var(--chatcn-chart-1)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* A non-scaling dot: a zero-length round-capped line keeps its shape in a stretched box. */}
      <path
        d={`M${lx},${ly}h0`}
        stroke="var(--chatcn-card)"
        strokeWidth="9"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={`M${lx},${ly}h0`}
        stroke="var(--chatcn-chart-1)"
        strokeWidth="6"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/* -------------------------------------------------------------------------------------------------
 * StatCard
 * -----------------------------------------------------------------------------------------------*/

function StatCard({
  label,
  value,
  format = "number",
  unit,
  currency,
  locale,
  delta,
  goodDirection = "up",
  trend,
  hint,
  loading = false,
  streaming = false,
  size = "default",
  variant = "card",
  className,
  ...props
}: StatCardProps) {
  const hasValue = value !== undefined && value !== null && value !== ""
  const shown =
    typeof value === "number"
      ? formatValue(value, format, { currency, locale })
      : String(value ?? "")
  const pending = loading || (!hasValue && streaming)

  let tone = "text-chatcn-fg-muted"
  let DeltaIcon = MinusIcon
  let deltaWord = "No change"
  if (delta && delta.value !== 0) {
    const up = delta.value > 0
    DeltaIcon = up ? ArrowUpRightIcon : ArrowDownRightIcon
    deltaWord = up ? "Up" : "Down"
    if (goodDirection !== "neutral") {
      const good = (goodDirection === "up") === up
      // Green for good news, red for bad; the arrow and the screen reader word carry it without color.
      tone = good ? "text-chatcn-green font-medium" : "text-chatcn-red"
    }
  }
  const deltaText = delta
    ? formatValue(delta.value, delta.format ?? "percent", { currency, locale, signed: true })
    : ""

  const trendLabel =
    trend && trend.length > 1
      ? `Trend over ${trend.length} periods, from ${formatValue(trend[0] as number, format, { currency, locale })} to ${formatValue(trend[trend.length - 1] as number, format, { currency, locale })}.`
      : undefined

  return (
    <div
      data-slot="stat-card"
      aria-busy={pending || undefined}
      className={cn(
        "chatcn-text-14 text-chatcn-fg flex min-w-0 flex-col gap-1",
        variant === "card" && "rounded-chatcn-lg bg-chatcn-card shadow-chatcn-sm p-4",
        className,
      )}
      {...props}
    >
      <div className="chatcn-text-13 text-chatcn-fg-subtle flex min-w-0 items-center gap-2">
        <span className="truncate">{label}</span>
      </div>
      {/* Value and sparkline share a row; the delta gets the full width under them. */}
      <div className="flex min-w-0 items-end justify-between gap-3">
        {pending ? (
          <span
            aria-hidden="true"
            className={cn(
              "bg-chatcn-fill rounded-chatcn-xs block",
              // Bars sit in the figure's own line box (44 / 32 px), so the card keeps its height when data lands.
              size === "lg" ? "my-1.5 h-8 w-28" : "my-1 h-6 w-20",
            )}
          />
        ) : (
          <span
            data-slot="stat-card-value"
            className={cn(
              // The figure wins the row and never truncates: the sparkline gives up its width first.
              "text-chatcn-fg shrink-0 font-semibold tracking-tight whitespace-nowrap tabular-nums",
              size === "lg" ? "chatcn-text-40" : "chatcn-text-24",
            )}
          >
            {hasValue ? shown : "-"}
            {unit && hasValue ? (
              <span className="chatcn-text-14 text-chatcn-fg-subtle ms-0.5 font-normal tracking-normal">
                {NBSP}
                {unit}
              </span>
            ) : null}
          </span>
        )}
        {trend && trend.length > 1 ? (
          <>
            <Sparkline
              values={trend}
              className={cn(
                "mb-1 min-w-6 flex-1",
                size === "lg" ? "h-10 max-w-32" : "h-7 max-w-20",
              )}
            />
            <span className="sr-only">{trendLabel}</span>
          </>
        ) : null}
      </div>
      {delta ? (
        <span className={cn("chatcn-text-13 flex min-w-0 items-center gap-1 tabular-nums", tone)}>
          <DeltaIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only">{deltaWord}</span>
          <span className="shrink-0 font-medium">{deltaText}</span>
          {delta.label ? (
            <span className="text-chatcn-fg-subtle truncate">{delta.label}</span>
          ) : null}
        </span>
      ) : pending ? (
        <span aria-hidden="true" className="bg-chatcn-fill rounded-chatcn-xs my-1 block h-3 w-24" />
      ) : null}
      {hint ? <p className="chatcn-text-12 text-chatcn-fg-subtle text-pretty">{hint}</p> : null}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Group: a row of stats split by hairlines instead of nested cards.
 * -----------------------------------------------------------------------------------------------*/

function StatCardGroup({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of figures, not form controls
    <div
      data-slot="stat-card-group"
      role="group"
      className={cn(
        "rounded-chatcn-lg bg-chatcn-card shadow-chatcn-sm flex min-w-0 flex-wrap overflow-hidden",
        // Hairlines between cells, however they wrap: every cell draws its start and top edge and
        // pulls back 1 px, so the outer edges fall outside the clip.
        "[&>[data-slot=stat-card]]:-ms-px [&>[data-slot=stat-card]]:-mt-px [&>[data-slot=stat-card]]:flex-[1_1_11rem]",
        "[&>[data-slot=stat-card]]:border-chatcn-border [&>[data-slot=stat-card]]:border-s [&>[data-slot=stat-card]]:border-t",
        "[&>[data-slot=stat-card]]:rounded-none [&>[data-slot=stat-card]]:shadow-none",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export type { SparklineProps, StatCardProps, StatDelta, StatValueFormat }
export { Sparkline, StatCard, StatCardGroup }
