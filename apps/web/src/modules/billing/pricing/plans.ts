import { BillingModel, RecurringInterval, config } from "@workspace/billing";

import type { BillingConfig, BillingPlan } from "@workspace/billing";

/** One plan as the pricing page shows it; every number comes from config. */
export interface PricingPlan {
  readonly id: BillingPlan;
  readonly name: string;
  readonly description: string;
  readonly badge: string | null;
  readonly features: readonly string[];
  readonly conversations: number | null;
  /** Smallest currency unit (halalas), before VAT. */
  readonly monthly: number;
  readonly yearly: number | null;
  readonly currency: string;
}

const flatRecurringCost = (
  plan: BillingConfig["plans"][number],
  interval: (typeof RecurringInterval)[keyof typeof RecurringInterval],
) => {
  const variant = plan.variants.find(
    (v) =>
      !v.hidden &&
      !v.custom &&
      v.model === BillingModel.RECURRING &&
      v.interval === interval &&
      "cost" in v,
  );
  return variant && !variant.custom && "cost" in variant
    ? { cost: variant.cost, currency: variant.currency }
    : null;
};

export const getPricingPlans = (
  billing: BillingConfig = config,
): PricingPlan[] =>
  billing.plans.flatMap((plan) => {
    const monthly = flatRecurringCost(plan, RecurringInterval.MONTH);
    if (!monthly) {
      return [];
    }
    const yearly = flatRecurringCost(plan, RecurringInterval.YEAR);
    const conversations = plan.limits?.conversations;
    return [
      {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        badge: plan.badge,
        features: plan.features,
        conversations: typeof conversations === "number" ? conversations : null,
        monthly: monthly.cost,
        yearly: yearly?.cost ?? null,
        currency: monthly.currency.toUpperCase(),
      },
    ];
  });

/** Months of the year a yearly price saves against paying monthly. */
export const freeMonthsPerYear = (plan: PricingPlan) =>
  plan.yearly && plan.monthly > 0
    ? Math.round(12 - plan.yearly / plan.monthly)
    : 0;
