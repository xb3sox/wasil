import { BillingPlan, getPlanEntitlements } from "@workspace/billing";

import type { PlanEntitlements } from "@workspace/billing";

/**
 * Demo bots from a store URL (issue #580). Unclaimed demo agents live in one
 * shared system workspace with no members; claiming moves an agent out.
 * Light module (no database), so billing and the worker can import it.
 */
export const DEMO_WORKSPACE_ID = "wasil_demo";
export const DEMO_WORKSPACE_SLUG = "wasil-demo";
export const DEMO_WORKSPACE_NAME = "Wasil demo bots";

export const isDemoWorkspace = (workspaceId: string) =>
  workspaceId === DEMO_WORKSPACE_ID;

/** A demo link works this long; then the worker deletes the unclaimed bot. */
export const DEMO_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/** Website reading of a demo: the home page and the pages it links to. */
export const DEMO_CRAWL_MAX_DEPTH = 1;
export const DEMO_CRAWL_MAX_PAGES = 10;

/** Public form: demos per client IP, per store domain and in total. */
export const DEMO_CREATE_IP_LIMIT_PER_HOUR = 3;
export const DEMO_CREATE_DOMAIN_LIMIT_PER_DAY = 3;
export const DEMO_CREATE_GLOBAL_LIMIT_PER_HOUR = 60;

/** Anonymous chat: visitor turns per demo bot, per client IP and in total. */
export const DEMO_CHAT_TURNS_PER_BOT_PER_DAY = 40;
export const DEMO_CHAT_TURNS_PER_IP_PER_HOUR = 30;
export const DEMO_CHAT_TURNS_GLOBAL_PER_HOUR = 600;

/** Sales mode: store URLs one admin request may turn into demos. */
export const DEMO_SALES_BATCH_MAX = 20;

/**
 * The demo workspace's limits, in place of a plan: they cap every anonymous
 * demo together. The monthly message and spend caps are the cost ceiling of
 * anonymous AI use; tools and web lookups are off.
 */
export const DEMO_WORKSPACE_ENTITLEMENTS: PlanEntitlements = {
  ...getPlanEntitlements(BillingPlan.FREE),
  maxAgents: 10_000,
  maxSourcesPerAgent: 1,
  maxMonthlyMessages: 3_000,
  maxStorageBytes: 1024 * 1024 * 1024,
  maxCrawlPages: DEMO_CRAWL_MAX_PAGES,
  allowTools: false,
  allowScheduledResync: false,
  allowHidePoweredBy: false,
  maxMonthlyWebLookups: 0,
  defaultMonthlySpendCapUsd: 30,
};
