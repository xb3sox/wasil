import { BillingPlan } from "../types";

export interface PlanEntitlements {
  plan: BillingPlan;
  maxAgents: number;
  maxSourcesPerAgent: number;
  maxMonthlyMessages: number;
  maxStorageBytes: number;
  maxCrawlPages: number;
  allowTools: boolean;
}

export const PLAN_ENTITLEMENTS: Record<BillingPlan, PlanEntitlements> = {
  [BillingPlan.FREE]: {
    plan: BillingPlan.FREE,
    maxAgents: 3,
    maxSourcesPerAgent: 20,
    maxMonthlyMessages: 100,
    maxStorageBytes: 25 * 1024 * 1024,
    maxCrawlPages: 10,
    allowTools: false,
  },
  [BillingPlan.PREMIUM]: {
    plan: BillingPlan.PREMIUM,
    maxAgents: 10,
    maxSourcesPerAgent: 50,
    maxMonthlyMessages: 5_000,
    maxStorageBytes: 500 * 1024 * 1024,
    maxCrawlPages: 50,
    allowTools: true,
  },
  [BillingPlan.ENTERPRISE]: {
    plan: BillingPlan.ENTERPRISE,
    maxAgents: 50,
    maxSourcesPerAgent: 250,
    maxMonthlyMessages: 100_000,
    maxStorageBytes: 5 * 1024 * 1024 * 1024,
    maxCrawlPages: 50,
    allowTools: true,
  },
};

export function getPlanEntitlements(planId?: string | null): PlanEntitlements {
  if (planId === BillingPlan.ENTERPRISE) {
    return PLAN_ENTITLEMENTS[BillingPlan.ENTERPRISE];
  }
  if (planId === BillingPlan.PREMIUM) {
    return PLAN_ENTITLEMENTS[BillingPlan.PREMIUM];
  }
  return PLAN_ENTITLEMENTS[BillingPlan.FREE];
}
