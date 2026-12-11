import { BillingPlan } from "../types";

export interface PlanEntitlements {
  plan: BillingPlan;
  maxAgents: number;
  maxSourcesPerAgent: number;
  /** Workspace members, owner included (Better Auth `membershipLimit`). */
  maxMembers: number;
  /** AI credits per UTC month: the fair-use ceiling under the quota. */
  maxMonthlyMessages: number;
  /** Conversations the agent answers per UTC month: the plan quota (#350). */
  maxMonthlyConversations: number;
  maxStorageBytes: number;
  maxCrawlPages: number;
  allowTools: boolean;
  /** May set an hourly, daily or weekly source re-sync (else manual only). */
  allowScheduledResync: boolean;
  /** May hide the widget's "Powered by" badge (`branding.showPoweredBy`). */
  allowHidePoweredBy: boolean;
  /** Agent web searches and page reads per UTC month (issue #509). */
  maxMonthlyWebLookups: number;
  defaultMonthlySpendCapUsd: number;
  workspaceRequestsPerMinute: number;
}

export const PLAN_ENTITLEMENTS: Record<BillingPlan, PlanEntitlements> = {
  [BillingPlan.FREE]: {
    plan: BillingPlan.FREE,
    maxAgents: 3,
    maxSourcesPerAgent: 20,
    maxMembers: 2,
    maxMonthlyMessages: 100,
    maxMonthlyConversations: 50,
    maxStorageBytes: 25 * 1024 * 1024,
    maxCrawlPages: 10,
    allowTools: false,
    allowScheduledResync: false,
    allowHidePoweredBy: false,
    maxMonthlyWebLookups: 50,
    defaultMonthlySpendCapUsd: 5,
    workspaceRequestsPerMinute: 120,
  },
  [BillingPlan.PREMIUM]: {
    plan: BillingPlan.PREMIUM,
    maxAgents: 10,
    maxSourcesPerAgent: 50,
    maxMembers: 5,
    maxMonthlyMessages: 5_000,
    maxMonthlyConversations: 500,
    maxStorageBytes: 500 * 1024 * 1024,
    maxCrawlPages: 50,
    allowTools: true,
    allowScheduledResync: true,
    allowHidePoweredBy: true,
    maxMonthlyWebLookups: 2_000,
    defaultMonthlySpendCapUsd: 100,
    workspaceRequestsPerMinute: 300,
  },
  [BillingPlan.ENTERPRISE]: {
    plan: BillingPlan.ENTERPRISE,
    maxAgents: 50,
    maxSourcesPerAgent: 250,
    maxMembers: 15,
    maxMonthlyMessages: 100_000,
    maxMonthlyConversations: 2_000,
    maxStorageBytes: 5 * 1024 * 1024 * 1024,
    maxCrawlPages: 50,
    allowTools: true,
    allowScheduledResync: true,
    allowHidePoweredBy: true,
    maxMonthlyWebLookups: 20_000,
    defaultMonthlySpendCapUsd: 1000,
    workspaceRequestsPerMinute: 1200,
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

/** A new workspace gets the top plan's limits for this many days, no card. */
export const TRIAL_DAYS = 14;

/** The plan whose limits a trial grants. */
export const TRIAL_PLAN: BillingPlan = BillingPlan.ENTERPRISE;

/** When a trial started at `start` ends. */
export const trialEndsAtFrom = (start: Date) =>
  new Date(start.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

export interface WorkspaceTrial {
  endsAt: Date;
  isActive: boolean;
}

export interface ResolvedEntitlements {
  limits: PlanEntitlements;
  /** The workspace trial, if it ever had one; null when it never did. */
  trial: WorkspaceTrial | null;
}

/**
 * The limits a workspace gets: its paid plan's, else the trial plan's while
 * the trial runs, else the free plan's.
 */
export function resolveEntitlements({
  plan,
  trialEndsAt,
  now = new Date(),
}: {
  plan?: string | null;
  trialEndsAt: Date | null;
  now?: Date;
}): ResolvedEntitlements {
  const limits = getPlanEntitlements(plan);
  if (!trialEndsAt) return { limits, trial: null };
  const isActive = trialEndsAt.getTime() > now.getTime();
  const trial = { endsAt: trialEndsAt, isActive };
  if (isActive && limits.plan === BillingPlan.FREE) {
    return { limits: PLAN_ENTITLEMENTS[TRIAL_PLAN], trial };
  }
  return { limits, trial };
}
