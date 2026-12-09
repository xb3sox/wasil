import { BillingPlan, PLAN_ENTITLEMENTS } from "@workspace/billing";

import type { PlanEntitlements } from "@workspace/billing";

/**
 * Issue #591: plans and limits for AI assistants (`/pricing.json`,
 * `/llms.txt`), read from the same entitlements the API enforces. Prices
 * are an open owner decision: none are listed until payments are live.
 */
export interface PricingManifestPlan {
  id: BillingPlan;
  name: string;
  limits: {
    agents: number;
    sourcesPerAgent: number;
    monthlyAiReplies: number;
    storageMb: number;
    crawlPagesPerSite: number;
    monthlyWebLookups: number;
    requestsPerMinute: number;
  };
  features: {
    tools: boolean;
    scheduledResync: boolean;
    hidePoweredBy: boolean;
  };
}

export interface PricingManifest {
  name: string;
  url: string;
  pricingPage: string;
  currency: "SAR";
  pricesPublished: boolean;
  limitsReset: string;
  plans: PricingManifestPlan[];
  developer: {
    openapi: string;
    mcp: string;
    docs: string;
    requestsPerMinutePerKey: number;
  };
}

export interface MachineReadableInput {
  baseUrl: string;
  appName: string;
  pricesPublished: boolean;
  /** Public API and MCP: requests a minute per key (and per client IP). */
  apiRequestsPerMinute: number;
}

const PLAN_NAMES: Record<BillingPlan, string> = {
  [BillingPlan.FREE]: "Free",
  [BillingPlan.PREMIUM]: "Premium",
  [BillingPlan.ENTERPRISE]: "Enterprise",
};

const PLAN_ORDER: BillingPlan[] = [
  BillingPlan.FREE,
  BillingPlan.PREMIUM,
  BillingPlan.ENTERPRISE,
];

export const MCP_DOCS_SLUG = "mcp-server";

/** Mirrors `PUBLIC_V1_REQUESTS_PER_MINUTE` in `@workspace/api` (server-only). */
export const API_REQUESTS_PER_MINUTE = 30;

const toPlan = (entitlements: PlanEntitlements): PricingManifestPlan => ({
  id: entitlements.plan,
  name: PLAN_NAMES[entitlements.plan],
  limits: {
    agents: entitlements.maxAgents,
    sourcesPerAgent: entitlements.maxSourcesPerAgent,
    monthlyAiReplies: entitlements.maxMonthlyMessages,
    storageMb: Math.round(entitlements.maxStorageBytes / (1024 * 1024)),
    crawlPagesPerSite: entitlements.maxCrawlPages,
    monthlyWebLookups: entitlements.maxMonthlyWebLookups,
    requestsPerMinute: entitlements.workspaceRequestsPerMinute,
  },
  features: {
    tools: entitlements.allowTools,
    scheduledResync: entitlements.allowScheduledResync,
    hidePoweredBy: entitlements.allowHidePoweredBy,
  },
});

export function buildPricingManifest(
  input: MachineReadableInput,
): PricingManifest {
  const base = input.baseUrl.replace(/\/+$/, "");
  return {
    name: input.appName,
    url: base,
    pricingPage: `${base}/en/pricing`,
    currency: "SAR",
    pricesPublished: input.pricesPublished,
    limitsReset:
      "Monthly limits reset at the start of each calendar month (UTC).",
    plans: PLAN_ORDER.map((plan) => toPlan(PLAN_ENTITLEMENTS[plan])),
    developer: {
      openapi: `${base}/api/v1/openapi.json`,
      mcp: `${base}/api/v1/mcp`,
      docs: `${base}/en/docs/${MCP_DOCS_SLUG}`,
      requestsPerMinutePerKey: input.apiRequestsPerMinute,
    },
  };
}

const formatCount = (value: number) => value.toLocaleString("en-US");

export function buildLlmsTxt(input: MachineReadableInput): string {
  const manifest = buildPricingManifest(input);
  const base = manifest.url;
  const plans = manifest.plans.map(({ name, limits, features }) => {
    const extras = [
      features.tools && "agent tools",
      features.scheduledResync && "scheduled re-sync",
      features.hidePoweredBy && "no Powered by badge",
    ].filter(Boolean);
    return `- ${name}: ${formatCount(limits.agents)} agents, ${formatCount(limits.sourcesPerAgent)} knowledge sources per agent, ${formatCount(limits.monthlyAiReplies)} AI replies a month, ${formatCount(limits.storageMb)} MB storage${extras.length ? `; ${extras.join(", ")}` : ""}`;
  });
  const prices = manifest.pricesPublished
    ? `Prices in SAR: ${manifest.pricingPage}`
    : "Prices are not published yet; plans and limits below are current.";

  return [
    `# ${manifest.name}`,
    "",
    "> AI customer-service agents for businesses in Arabic and English: answers from your own knowledge, on your website and other channels.",
    "",
    "## Plans and limits",
    "",
    prices,
    "",
    ...plans,
    "",
    manifest.limitsReset,
    "",
    "## Machine-readable",
    "",
    `- [Plans and limits (JSON)](${base}/pricing.json)`,
    `- [Public API (OpenAPI)](${manifest.developer.openapi})`,
    `- [MCP server](${manifest.developer.mcp}): streamable HTTP, \`Authorization: Bearer <workspace API key>\`; tools list_agents, add_knowledge_source, get_conversation_stats`,
    "",
    "## Docs",
    "",
    `- [Connect an AI assistant (MCP)](${manifest.developer.docs})`,
    `- [Arabic docs](${base}/ar/docs)`,
    `- [English docs](${base}/en/docs)`,
    "",
  ].join("\n");
}
