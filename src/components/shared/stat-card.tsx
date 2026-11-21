// StatCard — KPI card with optional sparkline (ISSUE-101 B3). Split out of
// shared/ui-bits (ISSUE-109 A3-12 follow-up): ui-bits is imported by the
// MARKETING bundle (IconChip), and StatCard's recharts dependency was dragging
// the whole charting library into the landing page's entry chunks. Only
// dashboard views consume StatCard — they live in the code-split app chunk.

import * as React from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartContainer } from "@/components/ui/chart";
import { Area, AreaChart } from "recharts";
import { IconChip } from "@/components/shared/ui-bits";
import type { LucideIcon } from "lucide-react";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  loading,
  tone = "default",
  spark,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: LucideIcon;
  loading?: boolean;
  tone?: "default" | "primary" | "warning" | "success";
  /** Optional mini trend line (ISSUE-101 B3): kit ChartContainer + AreaChart,
   *  axes off, dir pinned ltr (charts read left→old→new in both locales).
   *  Only pass a REAL per-day series from the analytics payload — cards
   *  without series data stay spark-free, no invented trends. */
  spark?: { label: string; color?: string; data: { v: number }[] };
}) {
  // useId carries colons — sanitize before embedding in an SVG url(#id).
  const gradientId = React.useId().replace(/:/g, "");
  const showSpark = !loading && !!spark && spark.data.length > 1;
  return (
    /* ISSUE-133 P5 (Living Instrument extension): KPI cards carry a 2.5px
       tone hairline on the top edge — the same accent-rule grammar the
       landing's console uses for its zones. Default stays unruled (the KPI
       grid reads quiet; only tonal cards signal). overflow-hidden clips
       the rule to the rounded corners. Purely presentational. */
    <Card className="card-hover relative gap-1 overflow-hidden rounded-xl px-4 py-4 shadow-none">
      {tone !== "default" ? (
        <span
          aria-hidden
          className={
            tone === "primary"
              ? "absolute inset-x-0 top-0 h-[2.5px] bg-primary/60"
              : tone === "warning"
                ? "absolute inset-x-0 top-0 h-[2.5px] bg-warning/60"
                : "absolute inset-x-0 top-0 h-[2.5px] bg-success/60"
          }
        />
      ) : null}
      {/* CardHeader is a CSS grid — the old `flex-row justify-between` classes
          were dead (display:grid wins), stacking label and icon vertically and
          leaving every KPI card tall with dead horizontal space (ISSUE-093).
          The icon rides the kit's CardAction slot: one [1fr_auto] row. */}
      <CardHeader className="gap-1 px-0">
        <CardTitle className="text-xs font-medium text-muted-foreground">{label}</CardTitle>
        {Icon ? (
          <CardAction>
            <IconChip
              icon={Icon}
              size="sm"
              tone={tone === "default" ? "muted" : tone}
            />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="px-0">
        {loading ? (
          <Skeleton className="h-7 w-16" />
        ) : (
          <div className="text-2xl font-bold tabular-nums">{value}</div>
        )}
        {hint ? <CardDescription className="mt-1 text-xs">{hint}</CardDescription> : null}
        {showSpark && spark ? (
          /* Decorative trend — the KPI value above carries the meaning. NOT
             aria-hidden: Recharts' internal tabindex="-1" layers under an
             aria-hidden wrapper trip axe aria-hidden-focus; the unlabeled
             layers are silent when exposed (ISSUE-128). */
          <div dir="ltr" className="mt-2">
            <ChartContainer
              config={{ v: { label: spark.label, color: spark.color ?? "var(--chart-1)" } }}
              className="aspect-auto h-10 w-full"
            >
              <AreaChart data={spark.data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={`spark-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-v)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--color-v)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="v"
                  name={spark.label}
                  stroke="var(--color-v)"
                  strokeWidth={1.5}
                  fill={`url(#spark-${gradientId})`}
                />
              </AreaChart>
            </ChartContainer>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
