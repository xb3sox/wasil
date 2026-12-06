import { describe, expect, it } from "vitest";

import {
  getPlanEntitlements,
  PLAN_ENTITLEMENTS,
} from "../../config/entitlements";
import { BillingPlan } from "../../types";

describe("Billing Plan Entitlements", () => {
  it("defines monotonic entitlements across free, premium, and enterprise plans", () => {
    const free = PLAN_ENTITLEMENTS[BillingPlan.FREE];
    const premium = PLAN_ENTITLEMENTS[BillingPlan.PREMIUM];
    const enterprise = PLAN_ENTITLEMENTS[BillingPlan.ENTERPRISE];

    expect(free.maxAgents).toBe(3);
    expect(free.maxMonthlyMessages).toBe(100);
    expect(free.allowTools).toBe(false);
    expect(free.allowScheduledResync).toBe(false);
    expect(free.allowHidePoweredBy).toBe(false);
    expect(free.defaultMonthlySpendCapUsd).toBe(5);
    expect(free.workspaceRequestsPerMinute).toBe(120);

    expect(premium.maxAgents).toBeGreaterThan(free.maxAgents);
    expect(premium.maxSourcesPerAgent).toBeGreaterThan(free.maxSourcesPerAgent);
    expect(premium.maxMonthlyMessages).toBeGreaterThan(free.maxMonthlyMessages);
    expect(premium.maxStorageBytes).toBeGreaterThan(free.maxStorageBytes);
    expect(premium.allowTools).toBe(true);
    expect(premium.allowScheduledResync).toBe(true);
    expect(premium.allowHidePoweredBy).toBe(true);
    expect(premium.defaultMonthlySpendCapUsd).toBeGreaterThan(
      free.defaultMonthlySpendCapUsd,
    );
    expect(premium.workspaceRequestsPerMinute).toBeGreaterThan(
      free.workspaceRequestsPerMinute,
    );

    expect(enterprise.maxAgents).toBeGreaterThan(premium.maxAgents);
    expect(enterprise.maxSourcesPerAgent).toBeGreaterThan(
      premium.maxSourcesPerAgent,
    );
    expect(enterprise.maxMonthlyMessages).toBeGreaterThan(
      premium.maxMonthlyMessages,
    );
    expect(enterprise.maxStorageBytes).toBeGreaterThan(premium.maxStorageBytes);
    expect(enterprise.allowTools).toBe(true);
    expect(enterprise.allowScheduledResync).toBe(true);
    expect(enterprise.allowHidePoweredBy).toBe(true);
    expect(enterprise.defaultMonthlySpendCapUsd).toBeGreaterThan(
      premium.defaultMonthlySpendCapUsd,
    );
    expect(enterprise.workspaceRequestsPerMinute).toBeGreaterThan(
      premium.workspaceRequestsPerMinute,
    );
  });

  it("resolves known plans and defaults unknown or missing plans to free", () => {
    expect(getPlanEntitlements(BillingPlan.PREMIUM)).toEqual(
      PLAN_ENTITLEMENTS[BillingPlan.PREMIUM],
    );
    expect(getPlanEntitlements(BillingPlan.ENTERPRISE)).toEqual(
      PLAN_ENTITLEMENTS[BillingPlan.ENTERPRISE],
    );
    expect(getPlanEntitlements(BillingPlan.FREE)).toEqual(
      PLAN_ENTITLEMENTS[BillingPlan.FREE],
    );
    expect(getPlanEntitlements("unknown")).toEqual(
      PLAN_ENTITLEMENTS[BillingPlan.FREE],
    );
    expect(getPlanEntitlements(null)).toEqual(
      PLAN_ENTITLEMENTS[BillingPlan.FREE],
    );
    expect(getPlanEntitlements(undefined)).toEqual(
      PLAN_ENTITLEMENTS[BillingPlan.FREE],
    );
  });
});
