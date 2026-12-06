import { RecurringInterval } from "@workspace/billing";

interface PricedVariant {
  cost?: number;
  interval?: string;
}

const MONTHS_PER_INTERVAL: Record<string, number> = {
  [RecurringInterval.DAY]: 12 / 365,
  [RecurringInterval.WEEK]: 12 / 52,
  [RecurringInterval.MONTH]: 1,
  [RecurringInterval.YEAR]: 12,
};

/**
 * Monthly recurring revenue of one variant, in the config's minor unit
 * (halalas). One-time and unknown variants add nothing.
 */
export const monthlyRevenue = (variant: PricedVariant | undefined) => {
  const months = variant?.interval
    ? MONTHS_PER_INTERVAL[variant.interval]
    : undefined;
  if (!variant?.cost || !months) return 0;
  return Math.round(variant.cost / months);
};
