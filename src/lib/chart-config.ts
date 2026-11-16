import type { ChartConfig } from "@/components/ui/chart";

// ── Shared chart-config tokens (ISSUE-101 B3) ────────────────────────────────
// One module so every chart in the app reads its series colors from the same
// CSS-var design tokens (globals.css --chart-1…--chart-5, light + dark) —
// never raw hex, and nothing can drift toward a hardcoded palette.

/**
 * Ordered chart series colors from the theme tokens. Recharts props accept
 * `var(--chart-n)` directly, and ChartContainer's ChartStyle additionally
 * exposes per-series `--color-<key>` tokens built from the config below.
 */
export const CHART_TOKENS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

/** Token color by index — wraps around the 5-token palette. */
export function chartToken(index: number): string {
  return CHART_TOKENS[index % CHART_TOKENS.length];
}

export interface SeriesSpec {
  /** Series key (becomes the `--color-<key>` token + tooltip dataKey). */
  key: string;
  /** Localized label — callers pass `t(...)` output; never a raw string. */
  label: string;
  /** Token color; defaults to the palette slot matching the entry order. */
  color?: string;
}

/**
 * Build a shadcn ChartConfig from an ordered series list. Colors default to
 * the shared token palette so a chart without explicit colors still matches
 * every other chart in the app.
 */
export function buildChartConfig(series: readonly SeriesSpec[]): ChartConfig {
  return Object.fromEntries(
    series.map((s, i) => [s.key, { label: s.label, color: s.color ?? chartToken(i) }]),
  ) satisfies ChartConfig;
}

/**
 * Small helper for single-series charts (donut sectors, radial gauge): pairs
 * one data entry per config key so each sector/segment resolves its own
 * `--color-<key>` token.
 */
export function perEntryConfig(
  entries: readonly { key: string; label: string; color: string }[],
): ChartConfig {
  return Object.fromEntries(
    entries.map((e) => [e.key, { label: e.label, color: e.color }]),
  ) satisfies ChartConfig;
}
