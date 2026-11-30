"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { useTranslation } from "@workspace/i18n";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@workspace/ui-web/chart";

import { formatCount, formatDay } from "../lib/format";

import type { ChartConfig } from "@workspace/ui-web/chart";

export interface ConversationsChartProps {
  series: readonly { date: string; conversations: number }[];
}

/**
 * Conversations per day as bars. Hidden from assistive tech and out of the
 * tab order (no accessibility layer): the card carries a text summary and a
 * table with the same numbers. Recharts has no
 * RTL mode, so in Arabic the time axis runs right-to-left and the value axis
 * sits on the right.
 */
export default function ConversationsChart({
  series,
}: ConversationsChartProps) {
  const { t, i18n } = useTranslation("dashboard");
  const locale = i18n.language;
  const rtl = i18n.dir(locale) === "rtl";
  const config = {
    conversations: {
      label: t("home.chart.conversations"),
      color: "var(--chart-1)",
    },
  } satisfies ChartConfig;

  return (
    <ChartContainer
      config={config}
      className="aspect-auto h-56 w-full"
      aria-hidden
    >
      <BarChart
        data={[...series]}
        margin={{ top: 8, left: 0, right: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          reversed={rtl}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={16}
          tickFormatter={(value: string) => formatDay(value, locale)}
        />
        <YAxis
          orientation={rtl ? "right" : "left"}
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={32}
          tickFormatter={(value: number) => formatCount(value, locale)}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(value) => formatDay(String(value), locale)}
            />
          }
        />
        <Bar
          dataKey="conversations"
          fill="var(--color-conversations)"
          radius={4}
          isAnimationActive={false}
        />
      </BarChart>
    </ChartContainer>
  );
}
