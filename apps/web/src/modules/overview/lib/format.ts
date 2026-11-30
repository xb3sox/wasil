/**
 * Number and date formatting for the workspace Home. Everything goes through
 * `Intl` with the UI language, like the rest of the app; days are the API's
 * UTC day keys (`YYYY-MM-DD`), so they are formatted in UTC too.
 */

export const OVERVIEW_PERIODS = [7, 30] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

/** `?period=30` → 30; anything else is the default 7 days. */
export function parsePeriod(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return OVERVIEW_PERIODS.find((p) => String(p) === raw) ?? 7;
}

export function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** Share as a whole percent in the UI language; null when there is no base. */
export function formatShare(
  part: number,
  total: number,
  locale: string,
): string | null {
  if (total <= 0) return null;
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(part / total);
}

const dayDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** A UTC day key as "3 Dec" (short) or "3 Dec 2026" (long). */
export function formatDay(
  day: string,
  locale: string,
  style: "short" | "long" = "short",
): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(style === "long" ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(dayDate(day));
}

/** Total and busiest day of a daily series (the first one on a tie). */
export function summarizeSeries(
  series: readonly { date: string; conversations: number }[],
) {
  let total = 0;
  let busiest: { date: string; conversations: number } | null = null;
  for (const point of series) {
    total += point.conversations;
    if (
      point.conversations > 0 &&
      (!busiest || point.conversations > busiest.conversations)
    ) {
      busiest = point;
    }
  }
  return { total, busiest };
}
