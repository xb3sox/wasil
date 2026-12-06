import { BillingPlan } from "../types";

export interface PlanEntitlements {
  plan: BillingPlan;
  maxAgents: number;
  maxSourcesPerAgent: number;
  maxMonthlyMessages: number;
  maxStorageBytes: number;
  maxCrawlPages: number;
  allowTools: boolean;
  /** May hide the widget's "Powered by" badge (`branding.showPoweredBy`). */
  allowHidePoweredBy: boolean;
  defaultMonthlySpendCapUsd: number;
  workspaceRequestsPerMinute: number;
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
    allowHidePoweredBy: false,
    defaultMonthlySpendCapUsd: 5,
    workspaceRequestsPerMinute: 120,
  },
  [BillingPlan.STARTER]: {
    plan: BillingPlan.STARTER,
    maxAgents: 10,
    maxSourcesPerAgent: 50,
    maxMonthlyMessages: 5_000,
    maxStorageBytes: 500 * 1024 * 1024,
    maxCrawlPages: 50,
    allowTools: true,
    allowHidePoweredBy: true,
    defaultMonthlySpendCapUsd: 100,
    workspaceRequestsPerMinute: 300,
  },
  [BillingPlan.GROWTH]: {
    plan: BillingPlan.GROWTH,
    maxAgents: 50,
    maxSourcesPerAgent: 250,
    maxMonthlyMessages: 100_000,
    maxStorageBytes: 5 * 1024 * 1024 * 1024,
    maxCrawlPages: 50,
    allowTools: true,
    allowHidePoweredBy: true,
    defaultMonthlySpendCapUsd: 1000,
    workspaceRequestsPerMinute: 1200,
  },
};

export function getPlanEntitlements(planId?: string | null): PlanEntitlements {
  if (planId === BillingPlan.GROWTH) {
    return PLAN_ENTITLEMENTS[BillingPlan.GROWTH];
  }
  if (planId === BillingPlan.STARTER) {
    return PLAN_ENTITLEMENTS[BillingPlan.STARTER];
  }
  return PLAN_ENTITLEMENTS[BillingPlan.FREE];
}
