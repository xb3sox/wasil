import { describe, expect, it } from "vitest";

import {
  getPlanEntitlements,
  PLAN_ENTITLEMENTS,
  resolveEntitlements,
  TRIAL_DAYS,
  TRIAL_PLAN,
  trialEndsAtFrom,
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

  it("matches the approved conversation quotas and member limits (#71)", () => {
    expect(PLAN_ENTITLEMENTS[BillingPlan.FREE].maxMonthlyConversations).toBe(
      50,
    );
    expect(PLAN_ENTITLEMENTS[BillingPlan.PREMIUM].maxMonthlyConversations).toBe(
      500,
    );
    expect(
      PLAN_ENTITLEMENTS[BillingPlan.ENTERPRISE].maxMonthlyConversations,
    ).toBe(2_000);
    expect(PLAN_ENTITLEMENTS[BillingPlan.PREMIUM].maxMembers).toBeGreaterThan(
      PLAN_ENTITLEMENTS[BillingPlan.FREE].maxMembers,
    );
    expect(
      PLAN_ENTITLEMENTS[BillingPlan.ENTERPRISE].maxMembers,
    ).toBeGreaterThan(PLAN_ENTITLEMENTS[BillingPlan.PREMIUM].maxMembers);
  });

  it("gives a free workspace the trial plan's limits until its trial ends", () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const ends = trialEndsAtFrom(now);
    expect(ends.getTime() - now.getTime()).toBe(TRIAL_DAYS * 86_400_000);
    expect(TRIAL_DAYS).toBe(14);

    expect(
      resolveEntitlements({ plan: BillingPlan.FREE, trialEndsAt: ends, now }),
    ).toEqual({
      limits: PLAN_ENTITLEMENTS[TRIAL_PLAN],
      trial: { endsAt: ends, isActive: true },
    });

    const after = new Date(ends.getTime() + 1);
    expect(
      resolveEntitlements({
        plan: BillingPlan.FREE,
        trialEndsAt: ends,
        now: after,
      }),
    ).toEqual({
      limits: PLAN_ENTITLEMENTS[BillingPlan.FREE],
      trial: { endsAt: ends, isActive: false },
    });

    // A paid plan wins over the trial; no trial means plain plan limits.
    expect(
      resolveEntitlements({
        plan: BillingPlan.PREMIUM,
        trialEndsAt: ends,
        now,
      }).limits,
    ).toEqual(PLAN_ENTITLEMENTS[BillingPlan.PREMIUM]);
    expect(
      resolveEntitlements({ plan: BillingPlan.FREE, trialEndsAt: null, now }),
    ).toEqual({ limits: PLAN_ENTITLEMENTS[BillingPlan.FREE], trial: null });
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
