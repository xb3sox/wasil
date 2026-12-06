import {
  BillingModel,
  BillingPlan,
  RecurringInterval,
  SubscriptionStatus,
  MobileStore,
  BillingType,
} from "../types";
import { FEATURES } from "./features";
import { billingConfigSchema } from "./schema";

import type { BillingConfig } from "./schema";

/**
 * Wasil's SAR catalog (#350, #115). Costs are in halalas, before 15% VAT.
 * Annual = 10 x monthly ("2 months free"); never a separately invented price.
 * `limits.conversations` is the monthly conversation quota shown on the
 * pricing page (soft cap, #106).
 */
const SAR = "sar";
const ANNUAL_MONTHS_CHARGED = 10;

const sarPlanVariants = (plan: string, monthlyHalalas: number) =>
  [
    {
      id: `${plan}-month-sar`,
      cost: monthlyHalalas,
      currency: SAR,
      type: BillingType.FLAT,
      interval: RecurringInterval.MONTH,
      model: BillingModel.RECURRING,
    },
    {
      id: `${plan}-year-sar`,
      cost: monthlyHalalas * ANNUAL_MONTHS_CHARGED,
      currency: SAR,
      type: BillingType.FLAT,
      interval: RecurringInterval.YEAR,
      model: BillingModel.RECURRING,
    },
  ] as const;

export const config = billingConfigSchema.parse({
  plans: [
    {
      id: BillingPlan.FREE,
      name: "plan.free.name",
      description: "plan.free.description",
      features: Object.values(FEATURES[BillingPlan.FREE]),
      limits: { conversations: 50 },
      variants: [
        {
          id: "free-month-sar",
          cost: 0,
          currency: SAR,
          type: BillingType.FLAT,
          interval: RecurringInterval.MONTH,
          model: BillingModel.RECURRING,
        },
      ],
    },
    {
      id: BillingPlan.STARTER,
      name: "plan.starter.name",
      description: "plan.starter.description",
      badge: "plan.starter.badge",
      features: Object.values(FEATURES[BillingPlan.STARTER]),
      limits: { conversations: 500 },
      variants: sarPlanVariants(BillingPlan.STARTER, 14_900),
    },
    {
      id: BillingPlan.GROWTH,
      name: "plan.growth.name",
      description: "plan.growth.description",
      features: Object.values(FEATURES[BillingPlan.GROWTH]),
      limits: { conversations: 2_000 },
      variants: sarPlanVariants(BillingPlan.GROWTH, 44_900),
    },
  ],
}) satisfies BillingConfig;

export * from "./entitlements";
export * from "./features";
export * from "./schema";

export const ACTIVE_SUBSCRIPTION_STATUSES = [
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.TRIALING,
];

/**
 * Stores whose subscription rows are paid periods with no provider-side
 * renewal (Moyasar invoices): active only until `periodEndsAt`.
 */
export const PERIOD_BOUND_STORES: readonly string[] = ["moyasar"];

export const MOBILE_STORE_LINKS = {
  [MobileStore.APP_STORE]: "https://apps.apple.com/account/subscriptions",
  [MobileStore.PLAY_STORE]:
    "https://play.google.com/store/account/subscriptions",
} as const satisfies Record<MobileStore, string>;
